// "남기기"를 누르고 기다리는 동안 글쓰기를 닫는다(#626 QA).
// 명세: flows 01-entry 1-C "세션 확인 중 × 로그인이 필요한 동작" 표 "기다리는 동안 글쓰기를 닫음(닫기 ×·Esc·뒤로)" 줄:
// 로그인 시트·닉네임 짓기를 열지 않고 남기지도 않는다. 쓴 글은 기기에 남는다. 그 뒤에 연 글쓰기는 앞 누름과 상관없다.
// 기다림은 둘이다. check: 세션 확인이 돈다. summary: 확인은 로그인함으로 끝났고 시즌 요약이 아직 오지 않았다.
// 가짜 서버는 ../login-change/helpers.ts World. 순서는 붙잡기와 놓기로 만든다. 고정 시간 기다림은 없다.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { failNext, localStorageText } from "../auth-check-failure/helpers";
import {
  holdNext,
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
  settle,
} from "../auth-late-check/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  B,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  SUMMARY,
  closeWriter,
  leaveButton,
  newcomer,
  only,
  openTabs,
  openWriter,
  openYard,
  paper,
  skipKeepsake,
  toast,
  watch,
  write,
  type Tabs,
} from "../login-change/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "누른 뒤에 닫은 글이다";
const SECOND = "닫은 뒤 다른 질문에 쓴 글이다";
const PHASES = ["check", "summary"] as const;
type Phase = (typeof PHASES)[number];

const authorsOf = (t: Tabs, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.id);

interface Waiting {
  t: Tabs;
  /** 붙잡은 응답을 모두 보내고 화면이 조용해질 때까지 */
  finish: () => Promise<void>;
  /** 누른 뒤 한 번이라도 나온 것(로그인 시트, 닉네임 짓기, 실패 띠, "남겼어요") */
  seen: () => string[];
}

/**
 * "남기기"를 누르고 phase에서 멈춘 마당.
 * other_tab_login: 로그인 전 마당에서 쓰고, 다른 탭 로그인의 다시 확인이 도는 중에 누른다.
 * failed_check: 로그인했지만 첫 세션 확인이 실패한 마당에서 쓰고 누른다. 누름이 다시 확인을 보낸다.
 */
async function pressedAndWaiting(
  context: BrowserContext,
  phase: Phase,
  o: { from?: "other_tab_login" | "failed_check"; unnamed?: boolean } = {},
): Promise<Waiting> {
  const failed = o.from === "failed_check";
  const t = await openTabs(context, {
    loggedIn: failed ? B : null,
    owner: HOST,
    answers: [
      { q: 0, by: FRIEND, body: "친구가 남긴 답" },
      { q: 0, by: B, body: "전에 남긴 내 답" },
    ],
    seen: [B],
  });
  const fail = failed ? await failNext(t.a, "/auth/me", "cut") : null;
  await openYard(t);
  if (fail) expect(fail.failed()).toBe(1);
  await write(t.a, 1, BODY);
  await skipKeepsake(t.a);
  const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
  const summary = t.world.hold(SUMMARY);
  if (!failed) {
    t.world.next = o.unnamed ? newcomer(t) : B;
    await t.b.goto("/");
    await t.b.bringToFront();
    await phoneLogin(t.b).click();
    await phoneField(t.b).fill("01012345678");
    await requestCode(t.b).click();
    await otpField(t.b).fill("123456");
    await check.arrived;
    await t.a.bringToFront();
  }
  const seen = await watch(t.a, {
    "로그인 시트": only("휴대폰 번호로 로그인"),
    "닉네임 짓기": "이 이름으로 남기기",
    "남기기 실패 띠": "남기지 못했어요",
    남겼어요: only(LEFT),
  });
  await leaveButton(t.a).click();
  await check.arrived;
  // 누르면 쓰던 글을 기기에 바로 저장한다(같은 표 첫 줄)
  await expect.poll(() => localStorageText(t.a)).toContain(BODY);
  await letFramesPass(t.a);
  if (phase === "summary") {
    check.release();
    await expect.poll(summary.count).toBeGreaterThan(0);
    await letFramesPass(t.a);
  }
  await expect(paper(t.a)).toHaveValue(BODY);
  expect(t.world.sent(LEAVE)).toBe(0);
  return {
    t,
    seen,
    finish: async () => {
      check.release();
      await expect.poll(summary.count).toBeGreaterThan(0);
      await letFramesPass(t.a);
      summary.release();
      await settle(t.a, t.tracker);
      // 기다리던 저장(0.5초)이 있으면 지금 돈다
      await t.a.clock.runFor(1000);
      await settle(t.a, t.tracker);
    },
  };
}

const CLOSE: Record<string, (p: Page) => Promise<unknown>> = {
  close_button: (p) => closeWriter(p).click(),
  // 입력칸에서 누른다(../writer-esc와 같다). WebKit은 버튼을 누르면 포커스가 입력칸을 떠난다
  escape: (p) => paper(p).press("Escape"),
  browser_back: (p) => p.evaluate(() => history.back()),
};

async function close(t: Tabs, how = "close_button"): Promise<void> {
  await CLOSE[how]?.(t.a);
  await expect(paper(t.a)).toHaveCount(0);
}

async function expectNothingLeft({ t, seen }: Waiting): Promise<void> {
  expect(t.world.sent(LEAVE)).toBe(0);
  expect(authorsOf(t, BODY)).toEqual([]);
  expect(seen()).toEqual([]);
  expect(await localStorageText(t.a)).toContain(BODY);
}

for (const how of Object.keys(CLOSE)) {
  test(`closing_the_writer_while_the_summary_is_awaited_leaves_nothing_and_keeps_the_text__${how}`, async ({
    context,
  }) => {
    const w = await pressedAndWaiting(context, "summary");
    await close(w.t, how);
    await w.finish();
    await expectNothingLeft(w);
    await expect(paper(w.t.a)).toHaveCount(0);
  });
}

test("closing_the_writer_while_the_summary_is_awaited_opens_no_naming_for_an_account_without_nickname", async ({
  context,
}) => {
  const w = await pressedAndWaiting(context, "summary", { unnamed: true });
  await close(w.t);
  await w.finish();
  await expectNothingLeft(w);
  await expect(paper(w.t.a)).toHaveCount(0);
});

for (const phase of PHASES) {
  test(`another_question_written_after_closing_stays_open_with_its_text_and_is_left_only_when_pressed__closed_during_${phase}`, async ({
    context,
  }) => {
    const w = await pressedAndWaiting(context, phase);
    const { t } = w;
    await close(t);
    await openWriter(t.a, 2);
    await expect(paper(t.a)).toHaveValue("");
    await paper(t.a).fill(SECOND);
    await w.finish();
    await expectNothingLeft(w);
    await expect(paper(t.a)).toHaveValue(SECOND);
    expect(await localStorageText(t.a)).toContain(SECOND);

    await leaveButton(t.a).click();
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(authorsOf(t, SECOND)).toEqual([B.id]);
    expect(authorsOf(t, BODY)).toEqual([]);
    expect(t.world.sent(LEAVE)).toBe(1);
  });

  test(`the_same_question_opened_again_after_closing_is_not_left_by_the_earlier_press_and_is_left_once_when_pressed__closed_during_${phase}`, async ({
    context,
  }) => {
    const w = await pressedAndWaiting(context, phase);
    const { t } = w;
    await close(t);
    await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue(BODY);
    await w.finish();
    await expectNothingLeft(w);
    await expect(paper(t.a)).toHaveValue(BODY);

    await leaveButton(t.a).click();
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(authorsOf(t, BODY)).toEqual([B.id]);
    expect(t.world.sent(LEAVE)).toBe(1);
  });

  test(`closing_the_writer_after_a_failed_check_is_retried_leaves_nothing_and_keeps_the_text__closed_during_${phase}`, async ({
    context,
  }) => {
    const w = await pressedAndWaiting(context, phase, { from: "failed_check" });
    await close(w.t);
    await w.finish();
    await expectNothingLeft(w);
    await expect(paper(w.t.a)).toHaveCount(0);
  });
}

// 앞 누름의 기다림이 끝나기 전에 새 글쓰기에서 다시 누른다. 새 누름은 말없이 버려지지 않고 그 글만 한 번 남는다
for (const again of ["another_question", "same_question"] as const) {
  test(`leave_pressed_again_after_closing_while_the_summary_is_still_awaited_is_left_exactly_once__${again}`, async ({
    context,
  }) => {
    const w = await pressedAndWaiting(context, "summary");
    const { t } = w;
    await close(t);
    const other = again === "another_question";
    await openWriter(t.a, other ? 2 : 1);
    if (other) await paper(t.a).fill(SECOND);
    await leaveButton(t.a).click();
    await letFramesPass(t.a);
    await w.finish();
    await expect
      .poll(() => authorsOf(t, other ? SECOND : BODY))
      .toEqual([B.id]);
    await expect(paper(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    expect(w.seen()).toEqual(["남겼어요"]);
    expect(t.world.sent(LEAVE)).toBe(1);
    if (other) {
      expect(authorsOf(t, BODY)).toEqual([]);
      expect(await localStorageText(t.a)).toContain(BODY);
    }
  });
}
