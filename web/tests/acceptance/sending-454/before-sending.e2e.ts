// 보내기 전 기다림(#454): 단추는 보내는 중과 같은 모양이고, 닫기는 평소대로 되며 그 누름을 취소한다.
// 명세: 03-answer.md "상태마다 보이는 것"과 분기표의 "보내기 전 기다림" 칸. 새 답을 닫는 길은 ../check-pending-actions/close-while-waiting.e2e.ts에도 있다.
import {
  expect,
  test,
  type BrowserContext,
  type Page,
  type Route,
} from "@playwright/test";
import { failNext } from "../auth-check-failure/helpers";
import { holdNext, settle } from "../auth-late-check/helpers";
import { API_ORIGIN } from "../flow-01/fake-api";
import { q as qAfter } from "../flow-03/fake-api";
import {
  A,
  B,
  CHANGE_SECOND,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  Q,
  SUMMARY,
  endSessionOnServer,
  openSheet,
  openTabs,
  openWriter,
  openYard,
  skipKeepsake,
  toast,
  write,
  type Tabs,
} from "../login-change/helpers";
import {
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
} from "../auth-late-check/helpers";
import {
  deleteWindow,
  installLinkAfter,
  openDeleteWindow,
  openMineAfter,
} from "../madang-delete/fixtures";
import {
  browserBack,
  discardKeep,
  discardSheet,
  tapToEdit,
} from "../my-answer/helpers";
import {
  EDIT,
  EDITED,
  LIMIT_MS,
  NEW,
  NEW_BODY,
  REMOVE,
  WAYS,
  busyButton,
  expectBusy,
  expectCloseUsual,
  expectIdle,
  idleButton,
  letFramesPass,
  line,
  paper,
  press,
  wireAnswers,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const friend = { q: 0, by: FRIEND, body: "친구가 남긴 답" };

/** 첫 확인이 실패한 마당에서 새 답의 "남기기"를 눌렀다. 그 누름이 보낸 확인과 시즌 요약을 붙잡는다 */
async function newAnswerWaiting(context: BrowserContext) {
  const t = await openTabs(context, {
    loggedIn: B,
    owner: HOST,
    answers: [friend, { q: 0, by: B, body: "전에 남긴 내 답" }],
    seen: [B],
  });
  const fail = await failNext(t.a, "/auth/me", "cut");
  await openYard(t);
  expect(fail.failed()).toBe(1);
  await write(t.a, 1, NEW_BODY);
  await skipKeepsake(t.a);
  const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
  const summary = t.world.hold(SUMMARY);
  await idleButton(t.a, NEW).click();
  await check.arrived;
  return { t, check, summary };
}

for (const phase of ["check", "summary"] as const) {
  test(`new_answer_looks_busy_with_a_usual_close_and_another_press_does_nothing_during_${phase}`, async ({
    context,
  }) => {
    const { t, check, summary } = await newAnswerWaiting(context);
    if (phase === "summary") {
      check.release();
      await expect.poll(summary.count).toBeGreaterThan(0);
    }
    await expectBusy(t.a, NEW);
    await expectCloseUsual(NEW.close(t.a));
    for (const way of WAYS) await press(t.a, busyButton(t.a, NEW), way);
    await expectBusy(t.a, NEW);
    expect(t.world.sent(LEAVE)).toBe(0);
    check.release();
    summary.release();
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(t.world.sent(LEAVE)).toBe(1);
  });
}

// 기다린 시간은 20초에 들지 않는다: 요청을 보낸 때부터 잰다
test("the_20_seconds_start_when_the_answer_request_is_sent", async ({
  context,
}) => {
  const { t, check, summary } = await newAnswerWaiting(context);
  const wire = await wireAnswers(t.a);
  wire.hold();
  check.release();
  await expect.poll(summary.count).toBeGreaterThan(0);
  const now = await t.a.evaluate(() => Date.now());
  await t.a.clock.pauseAt(now + 5_000);
  summary.release();
  await expect.poll(() => wire.sent.length).toBe(1);
  await t.a.clock.runFor(LIMIT_MS - 1);
  await expectBusy(t.a, NEW);
  expect(wire.ended()).toBe(0);
  await t.a.clock.runFor(1);
  await expect(line(t.a, NEW.unsure)).toBeVisible();
  expect(wire.ended()).toBe(1);
});

/**
 * 고치기(바뀐 글 있음)에서 "저장"을 눌렀고 세션 확인이 돈다.
 * 다른 탭이 같은 계정으로 다시 로그인하면 이 탭이 세션을 다시 확인한다. 그 확인을 붙잡는다.
 */
async function editWaiting(context: BrowserContext) {
  const t = await openTabs(context, {
    loggedIn: A,
    owner: HOST,
    answers: [friend, { q: 0, by: A, body: "전에 남긴 내 답" }],
    seen: [A],
  });
  await openYard(t);
  await skipKeepsake(t.a);
  await (
    await openSheet(t.a)
  )
    .getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true })
    .click();
  await tapToEdit(t.a);
  await paper(t.a).fill(EDITED);
  const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
  await loginAgainElsewhere(t);
  await check.arrived;
  await t.a.bringToFront();
  await expect(paper(t.a)).toHaveValue(EDITED);
  await idleButton(t.a, EDIT).click();
  await letFramesPass(t.a);
  return { t, check };
}

async function loginAgainElsewhere(t: Tabs): Promise<void> {
  endSessionOnServer(t);
  t.world.next = A;
  await t.b.goto("/");
  await t.b.bringToFront();
  await phoneLogin(t.b).click();
  await phoneField(t.b).fill("01012345678");
  await requestCode(t.b).click();
  await otpField(t.b).fill("123456");
}

const LEAVE_BY: Record<string, (p: Page) => Promise<unknown>> = {
  close_button: (p) => EDIT.close(p).click(),
  escape: (p) => paper(p).press("Escape"),
  browser_back: browserBack,
};
for (const [how, leave] of Object.entries(LEAVE_BY)) {
  test(`save_edit_${how}_while_waiting_asks_and_that_press_is_never_sent`, async ({
    context,
  }) => {
    const { t, check } = await editWaiting(context);
    await expectBusy(t.a, EDIT);
    await expectCloseUsual(EDIT.close(t.a));
    expect(t.world.sent(CHANGE_SECOND)).toBe(0);
    await leave(t.a);
    await expect(discardSheet(t.a)).toBeVisible();
    check.release();
    await settle(t.a, t.tracker);
    expect(t.world.sent(CHANGE_SECOND), "그 누름은 취소되었다").toBe(0);
    await discardKeep(t.a).click();
    await expect(discardSheet(t.a)).toHaveCount(0);
    await expect(paper(t.a)).toHaveValue(EDITED);
    await expectIdle(t.a, EDIT);
    await idleButton(t.a, EDIT).click();
    await expect(toast(t.a, EDIT.done)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(t.world.sent(CHANGE_SECOND)).toBe(1);
  });
}

/** 공개 후 답 지우기 창에서 "지우기"를 눌렀고 한마디 판정이 아직 오지 않았다 */
async function deleteWaiting(page: Page) {
  const { d } = await installLinkAfter(page);
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  let asked = 0;
  await page.route(`${API_ORIGIN}/answers/*/comments`, async (route: Route) => {
    if (route.request().method() === "GET") {
      asked += 1;
      await gate;
    }
    await route.fallback();
  });
  await openMineAfter(page, qAfter(0));
  await openDeleteWindow(page);
  await expect.poll(() => asked).toBe(1);
  await idleButton(page, REMOVE).click();
  await letFramesPass(page);
  return { d, release };
}

test("delete_looks_busy_while_the_comments_are_awaited_and_is_sent_once_after", async ({
  page,
}) => {
  const { d, release } = await deleteWaiting(page);
  await expectBusy(page, REMOVE);
  for (const way of WAYS) await press(page, busyButton(page, REMOVE), way);
  expect(d.deletes()).toEqual([]);
  release();
  await expect(toast(page, REMOVE.done)).toBeVisible();
  expect(d.deletes()).toHaveLength(1);
});

const CLOSE_WINDOW: Record<string, (p: Page) => Promise<unknown>> = {
  keep_button: async (p) => REMOVE.keep?.(p).click(),
  scrim: (p) => p.mouse.click(4, 4),
  escape: (p) => p.keyboard.press("Escape"),
  browser_back: browserBack,
};
for (const [how, close] of Object.entries(CLOSE_WINDOW)) {
  test(`delete_window_${how}_while_the_comments_are_awaited_closes_only_the_window_and_deletes_nothing`, async ({
    page,
  }) => {
    const { d, release } = await deleteWaiting(page);
    await close(page);
    await expect(deleteWindow(page)).toHaveCount(0);
    const answered = page.waitForResponse((r) => r.url().endsWith("/comments"));
    release();
    await (await answered).finished();
    await letFramesPass(page);
    expect(d.deletes()).toEqual([]);
    await expect(writer(page)).toBeVisible();
    await expectCloseUsual(REMOVE.close(page));
  });
}

test("a_new_answer_closed_while_waiting_can_be_opened_again_and_is_idle", async ({
  context,
}) => {
  const { t, check, summary } = await newAnswerWaiting(context);
  await NEW.close(t.a).click();
  await expect(writer(t.a)).toHaveCount(0);
  await openWriter(t.a, 1);
  await expect(paper(t.a)).toHaveValue(NEW_BODY);
  await expectIdle(t.a, NEW);
  check.release();
  summary.release();
  await settle(t.a, t.tracker);
  expect(t.world.sent(LEAVE)).toBe(0);
});
