// 쓰던 글의 주인과 지금 계정이 다를 때(#754 "일어난 일" 15·16, "글의 주인" 표, 문장 22–29. Q1-754d B).
// 이 탭에서 로그인해 계정이 바뀌는 길(12)은 ../leave-other-account가 본다.
import { expect, test, type Page } from "@playwright/test";
import { draftKeys, localStorageText } from "../auth-check-failure/helpers";
import {
  holdNext,
  loginByPhone,
  otpField,
  phoneField,
  phoneLogin,
  releaseAndSettle,
  requestCode,
  settle,
} from "../auth-late-check/helpers";
import {
  myAnswerTextBox,
  nicknameConfirm,
  nicknameField,
} from "../flow-01/helpers";
import { saveButton } from "../flow-02/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { watchStatusText } from "../history-entries/helpers";
import { letFramesPass } from "../invite-card/card-device";
import { chooseDelete, windowConfirm } from "../madang-delete/fixtures";
import { closeLoginSheet as closeLoginDialog } from "../my-answer/session";
import { loginSheet, sheetCloseIn } from "../read-sheet-login/helpers";
import {
  A,
  B,
  CHANGE_SECOND,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  LOGGED_IN,
  Q,
  REMOVE_SECOND,
  SEEN,
  SUMMARY,
  YARD,
  backArrow,
  closeAll,
  endSessionOnServer,
  leaveButton,
  loginElsewhere,
  loginHere,
  newcomer,
  only,
  openSheet,
  openTabs,
  openWriter,
  openYard,
  paper,
  people,
  skipKeepsake,
  toast,
  watch,
  write,
  writeAndAskLogin,
  yardSheet,
  type Account,
  type Tabs,
  type WorldOptions,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "앞 계정이 남기려던 글이다";
const LONGER = `${BODY} 그리고 이어 썼다`;
const OWN = "세션이 끝난 뒤 새로 쓴 글이다";
const friend = { q: 0, by: FRIEND, body: "친구가 남긴 답" };
const ofA = { q: 0, by: A, body: "앞 계정이 남긴 답" };
const ofB = { q: 2, by: B, body: "다른 계정이 남긴 답" };
const linkSeason = (o: WorldOptions = {}): WorldOptions => ({
  loggedIn: A,
  owner: HOST,
  answers: [friend, ofA, ofB],
  seen: [A],
  ...o,
});

const authorsOf = (t: Tabs, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.id);

/** A의 "남기기"가 401을 받아 로그인 시트가 열렸다 */
async function leaveMeets401(t: Tabs): Promise<void> {
  await write(t.a, 1, BODY);
  await expect.poll(() => localStorageText(t.a)).toContain(BODY);
  endSessionOnServer(t);
  await leaveButton(t.a).click();
  await expect(phoneLogin(t.a)).toBeVisible();
  expect(t.world.sent(LEAVE)).toBe(1);
}

async function closeLoginSheet(t: Tabs): Promise<void> {
  await sheetCloseIn(loginSheet(t.a)).click();
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await expect(otpField(t.a)).toHaveCount(0);
}

/** 문장 22의 결과: 글쓰기가 닫히고, 연 시트는 B의 것으로 남고, 앞 계정의 글이 화면과 기기에 없다 */
async function expectOldTextGone(t: Tabs, texts: string[]): Promise<void> {
  await expect(paper(t.a)).toHaveCount(0);
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  await expect(backArrow(t.a)).toHaveCount(1);
  await expect(yardSheet(t.a)).toBeVisible();
  const panel = await people(yardSheet(t.a));
  await expect(panel).toContainText(new RegExp(`${B.nickname}\\s*\\(나\\)`));
  await expect(panel).not.toContainText(
    new RegExp(`${A.nickname}\\s*\\(나\\)`),
  );
  // 기다리던 저장(0.5초)이 있었다면 지금 돈다. 지운 글을 다시 적지 않는다
  await t.a.clock.runFor(1000);
  expect(await draftKeys(t.a)).toEqual([]);
  const kept = await localStorageText(t.a);
  for (const text of texts) {
    expect(kept).not.toContain(text);
    expect(authorsOf(t, text)).toEqual([]);
    await expect(t.a.getByText(text)).toHaveCount(0);
  }
}

/** 그 질문의 글쓰기를 다시 열면 빈 칸이다 */
async function expectEmptyWriter(t: Tabs, q: number): Promise<void> {
  await closeAll(t.a);
  await openWriter(t.a, q);
  await expect(paper(t.a)).toHaveValue("");
}

const TOASTS = { 로그인했어요: only(LOGGED_IN), 남겼어요: only(LEFT) };

for (const sheet of ["login_sheet_closed", "login_sheet_open"] as const) {
  test(`s22_another_account_logging_in_elsewhere_after_the_401_closes_the_writer_and_erases_the_text__${sheet}`, async ({
    context,
  }) => {
    const t = await openTabs(context, linkSeason());
    await openYard(t);
    await leaveMeets401(t);
    if (sheet === "login_sheet_closed") await closeLoginSheet(t);
    const seen = await watch(t.a, TOASTS);
    await loginElsewhere(t, B);
    await expectOldTextGone(t, [BODY]);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(seen()).toEqual([]);
    await expectEmptyWriter(t, 1);
    // 닫았다 다시 연 시트의 줄도 B의 것이다
    await closeAll(t.a);
    await expect(
      (await openSheet(t.a)).getByRole("button", {
        name: `${Q[2]}, 내 답 보기`,
        exact: true,
      }),
    ).toBeVisible();
  });
}

test("s23_text_written_on_after_closing_the_login_sheet_is_erased_too_when_another_account_logs_in_elsewhere", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason());
  await openYard(t);
  await leaveMeets401(t);
  await closeLoginSheet(t);
  await paper(t.a).fill(LONGER);
  const seen = await watch(t.a, TOASTS);
  await loginElsewhere(t, B);
  await expectOldTextGone(t, [BODY, LONGER]);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(seen()).toEqual([]);
  await expectEmptyWriter(t, 1);
});

test("s24_text_written_anew_after_emptying_stays_and_is_left_by_the_account_that_logged_in_elsewhere", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason());
  await openYard(t);
  await leaveMeets401(t);
  await closeLoginSheet(t);
  await paper(t.a).fill("");
  await paper(t.a).fill(OWN);
  const seen = await watch(t.a, TOASTS);
  await loginElsewhere(t, B);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toBeVisible();
  await expect(paper(t.a)).toHaveValue(OWN);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(seen()).toEqual([]);
  await skipKeepsake(t.a);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, OWN)).toEqual([B.id]);
  expect(authorsOf(t, BODY)).toEqual([]);
  expect(t.world.sent(LEAVE)).toBe(2);
});

test("s25_the_unseen_reveal_of_the_account_logged_in_elsewhere_waits_for_the_next_entry", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason({ revealed: true }));
  await openYard(t);
  await leaveMeets401(t);
  await closeLoginSheet(t);
  const seen = await watch(t.a, { ...TOASTS, 연출: "건너뛰기" });
  await loginElsewhere(t, B);
  await expectOldTextGone(t, [BODY]);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(t.world.sent(SEEN)).toBe(0);
  expect(seen()).toEqual([]);
  await t.a.reload();
  await expect(skipButton(t.a)).toBeVisible();
  await expect.poll(() => t.world.sent(SEEN)).toBe(1);
});

const OTHER_DRAFT = "앞 계정이 다른 질문에 쓰던 글이다";

test("row15_drafts_of_the_previous_account_on_other_questions_are_erased_too", async ({
  context,
}) => {
  const t = await openTabs(
    context,
    linkSeason({ answers: [friend, ofA, { ...ofB, q: 0 }] }),
  );
  await openYard(t);
  await write(t.a, 2, OTHER_DRAFT);
  await expect.poll(() => localStorageText(t.a)).toContain(OTHER_DRAFT);
  await closeAll(t.a);
  await leaveMeets401(t);
  await closeLoginSheet(t);
  await loginElsewhere(t, B);
  await expectOldTextGone(t, [BODY, OTHER_DRAFT]);
  await expectEmptyWriter(t, 2);
  await expectEmptyWriter(t, 1);
  expect(t.world.sent(LEAVE)).toBe(1);
});

test("row15_a_draft_written_before_any_login_on_another_question_stays", async ({
  context,
}) => {
  const t = await openTabs(
    context,
    linkSeason({ loggedIn: null, answers: [friend, ofA, { ...ofB, q: 0 }] }),
  );
  await openYard(t);
  await write(t.a, 2, OWN);
  await expect.poll(() => localStorageText(t.a)).toContain(OWN);
  await closeAll(t.a);
  await loginElsewhere(t, A);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await leaveMeets401(t);
  await closeLoginSheet(t);
  await loginElsewhere(t, B);
  await expect(paper(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  await t.a.clock.runFor(1000);
  const kept = await localStorageText(t.a);
  expect(kept).not.toContain(BODY);
  expect(kept).toContain(OWN);
  await closeAll(t.a);
  await openWriter(t.a, 2);
  await expect(paper(t.a)).toHaveValue(OWN);
  expect(t.world.sent(LEAVE)).toBe(1);
});

/** 인증번호를 확인했고 GET /me/profile이 멈춘 사이 로그인 시트를 닫는다. 그 뒤 응답이 온다 */
async function closeWhileProfileIsHeld(t: Tabs, who: Account): Promise<void> {
  t.world.next = who;
  await skipKeepsake(t.a);
  await phoneLogin(t.a).click();
  await phoneField(t.a).fill("01012345678");
  await requestCode(t.a).click();
  const held = holdNext(t.world.api, "GET /me/profile", { page: t.a });
  await otpField(t.a).fill("123456");
  await held.arrived;
  await closeLoginSheet(t);
  await releaseAndSettle(t.a, held, "/me/profile", t.tracker);
}

const NEW_NAME = "새사람";

test("s26_closing_the_login_sheet_before_the_account_is_known_still_erases_the_text_of_the_previous_account", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason());
  const loggedIn = await watchStatusText(t.a, "__loggedIn754", LOGGED_IN);
  await openYard(t);
  await leaveMeets401(t);
  const seen = await watch(t.a, {
    남겼어요: only(LEFT),
    "닉네임 짓기": "이 이름으로 남기기",
  });
  await closeWhileProfileIsHeld(t, newcomer(t));
  await expect(paper(t.a)).toHaveCount(0);
  await expect(t.a.getByRole("dialog")).toHaveCount(0);
  await expect(toast(t.a, LOGGED_IN)).toBeVisible();
  await settle(t.a, t.tracker);
  await t.a.clock.runFor(1000);
  expect(loggedIn()).toBe(1);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(authorsOf(t, BODY)).toEqual([]);
  expect(await localStorageText(t.a)).not.toContain(BODY);
  expect(seen()).toEqual([]);
  await expectEmptyWriter(t, 1);
});

test("s27_closing_the_login_sheet_before_the_account_is_known_keeps_the_text_written_before_any_login", async ({
  context,
}) => {
  const t = await openTabs(
    context,
    linkSeason({ loggedIn: null, answers: [friend] }),
  );
  await openYard(t);
  await writeAndAskLogin(t.a, 1, BODY);
  const seen = await watch(t.a, {
    ...TOASTS,
    "닉네임 짓기": "이 이름으로 남기기",
  });
  const who = newcomer(t);
  await closeWhileProfileIsHeld(t, who);
  await expect(paper(t.a)).toBeVisible();
  await expect(paper(t.a)).toHaveValue(BODY);
  expect(t.world.sent(LEAVE)).toBe(0);
  expect(seen()).toEqual([]);
  await leaveButton(t.a).click();
  await expect(nicknameField(t.a)).toBeVisible();
  await nicknameField(t.a).fill(NEW_NAME);
  await nicknameConfirm(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, BODY)).toEqual([who.id]);
  expect(t.world.sent(LEAVE)).toBe(1);
});

test("row16_closing_the_login_sheet_before_the_same_account_is_known_keeps_the_text_and_sends_nothing", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason());
  await openYard(t);
  await leaveMeets401(t);
  const seen = await watch(t.a, TOASTS);
  await closeWhileProfileIsHeld(t, A);
  await expect(paper(t.a)).toBeVisible();
  await expect(paper(t.a)).toHaveValue(BODY);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(seen()).toEqual([]);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, BODY)).toEqual([A.id]);
  expect(t.world.sent(LEAVE)).toBe(2);
});

test("s28_an_edit_that_met_401_is_erased_when_another_account_logs_in_elsewhere", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason());
  await openYard(t);
  await (
    await openSheet(t.a)
  )
    .getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true })
    .click();
  await myAnswerTextBox(t.a).click();
  await expect(paper(t.a)).toBeEditable();
  await paper(t.a).fill(LONGER);
  await expect.poll(() => localStorageText(t.a)).toContain(LONGER);
  endSessionOnServer(t);
  await saveButton(t.a).click();
  await expect(phoneLogin(t.a)).toBeVisible();
  expect(t.world.sent(CHANGE_SECOND)).toBe(1);
  await closeLoginSheet(t);
  const seen = await watch(t.a, { ...TOASTS, 고침: "고쳐 남겼어요" });
  await loginElsewhere(t, B);
  await expectOldTextGone(t, [LONGER]);
  await expect(t.a.getByText(ofA.body)).toHaveCount(0);
  expect(t.world.sent(CHANGE_SECOND)).toBe(1);
  expect(t.world.sent(LEAVE)).toBe(0);
  expect(authorsOf(t, ofA.body)).toEqual([A.id]);
  expect(seen()).toEqual([]);
  await expectEmptyWriter(t, 0);
});

test("s29_leave_pressed_while_the_account_is_being_checked_sends_nothing_and_ends_like_s22", async ({
  context,
}) => {
  const t = await openTabs(context, linkSeason());
  await openYard(t);
  await leaveMeets401(t);
  await closeLoginSheet(t);
  const seen = await watch(t.a, TOASTS);
  t.world.next = B;
  await t.b.goto("/");
  const held = holdNext(t.world.api, "GET /auth/me", { page: t.a });
  await loginByPhone(t.b);
  await held.arrived;
  await t.a.bringToFront();
  await leaveButton(t.a).click();
  expect(t.world.sent(LEAVE)).toBe(1);
  await releaseAndSettle(t.a, held, "/auth/me", t.tracker);
  await expectOldTextGone(t, [BODY]);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(seen()).toEqual([]);
  await expectEmptyWriter(t, 1);
});

/**
 * 지금부터 이 탭의 시즌 요약 요청은 네트워크를 거치지 않고 바로 답을 받는다. 내용은 부른 때의 계정으로 정한다.
 * 요약이 가장 빨리 오는 순서를 만든다. 돌려주는 값: 그렇게 답한 요청 수
 */
async function answerSummaryAtOnce(t: Tabs): Promise<() => Promise<number>> {
  const path = `${YARD.replace("/i/", "/invites/")}/summary`;
  const { api } = t.world;
  const reply = await api.overrides.get(SUMMARY)?.(
    { method: "GET", path, url: `http://api${path}`, body: null, headers: {} },
    api,
  );
  expect(reply?.status).toBe(200);
  await t.a.evaluate(
    ([suffix, body]) => {
      const w = window as unknown as { __atOnce626: number };
      w.__atOnce626 = 0;
      const usual = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!new URL(url, location.href).pathname.endsWith(suffix))
          return usual(input, init);
        w.__atOnce626 += 1;
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        );
      };
    },
    [path, JSON.stringify(reply?.body)] as const,
  );
  return () =>
    t.a.evaluate(
      () => (window as unknown as { __atOnce626: number }).__atOnce626,
    );
}

/**
 * 지금부터 이 탭의 기록 되돌리기를 미룬다. 브라우저는 되돌리기를 늘 나중에 끝내므로 느린 기기와 같다.
 * 글쓰기를 닫기로 정한 뒤 실제로 닫히기까지의 틈을 만든다. 돌려주는 함수를 부르면 미룬 것을 차례로 한다
 */
async function delayHistoryBack(p: Page): Promise<() => Promise<void>> {
  await p.evaluate(() => {
    const go = history.go.bind(history);
    const waiting: number[] = [];
    history.back = () => void waiting.push(-1);
    history.go = (n = 0) => void waiting.push(n);
    (window as unknown as { __goOn626: () => void }).__goOn626 = () => {
      history.back = () => go(-1);
      history.go = go;
      for (const n of waiting.splice(0)) go(n);
    };
  });
  return () =>
    p.evaluate(() =>
      (window as unknown as { __goOn626: () => void }).__goOn626(),
    );
}

/** 다른 탭에서 인증번호까지 넣는다. 닉네임이 없는 계정은 시즌 탭으로 가지 않으므로 그 뒤 화면을 기다리지 않는다 */
async function enterCodeElsewhere({ b }: Tabs): Promise<void> {
  await b.goto("/");
  await b.bringToFront();
  await phoneLogin(b).click();
  await phoneField(b).fill("01012345678");
  await requestCode(b).click();
  await otpField(b).fill("123456");
}

// "일어난 일" 15 × 01-entry 1-C "로그인 전 모습 × 다른 탭 로그인 알림의 다시 확인이 도는 중 × '남기기'"(#626).
// 응답의 순서와 상관없이 결과는 같다:
// summary_first 요약이 바로 온다. summary_late 요약이 가장 늦게 온다. writer_closes_late 요약이 바로 오고 글쓰기가 닫히는 일이 더 늦다
for (const who of ["another_account", "new_account", "same_account"] as const) {
  for (const order of [
    "summary_first",
    "summary_late",
    "writer_closes_late",
  ] as const) {
    test(`row15_leave_pressed_during_the_recheck_after_the_401_${who === "same_account" ? "is_left_exactly_once" : "sends_nothing"}__${who}__${order}`, async ({
      context,
    }) => {
      const t = await openTabs(context, linkSeason());
      const left = await watchStatusText(t.a, "__left626", LEFT);
      await openYard(t);
      await leaveMeets401(t);
      await closeLoginSheet(t);
      const seen = await watch(t.a, {
        "로그인 시트": only("휴대폰 번호로 로그인"),
        "닉네임 짓기": "이 이름으로 남기기",
        "남기기 실패 띠": "남기지 못했어요",
        로그인했어요: only(LOGGED_IN),
      });

      // 다른 탭에서 로그인한다. 이 탭의 다시 확인은 응답을 기다린다
      t.world.next =
        who === "same_account"
          ? A
          : who === "another_account"
            ? B
            : newcomer(t);
      const held = holdNext(t.world.api, "GET /auth/me", { page: t.a });
      await enterCodeElsewhere(t);
      await held.arrived;
      await t.a.bringToFront();
      const first = order !== "summary_late";
      const atOnce = first ? await answerSummaryAtOnce(t) : null;
      const goOn =
        order === "writer_closes_late" ? await delayHistoryBack(t.a) : null;
      const late = first ? null : t.world.hold(SUMMARY);

      await leaveButton(t.a).click();
      await letFramesPass(t.a);
      await expect(paper(t.a)).toHaveValue(BODY);
      expect(t.world.sent(LEAVE)).toBe(1);
      held.release();

      if (atOnce) await expect.poll(atOnce).toBeGreaterThan(0);
      if (goOn) {
        if (who === "same_account")
          await expect.poll(() => t.world.sent(LEAVE)).toBe(2);
        await settle(t.a, t.tracker);
        // 닫히기를 기다리는 사이에도 로그인 시트와 닉네임 짓기는 열리지 않는다
        expect(seen()).toEqual([]);
        await goOn();
      }
      if (late) {
        await expect.poll(late.count).toBeGreaterThan(0);
        // 앞 계정의 글은 요약을 기다리지 않고 닫힌다(이 탭이 그 로그인을 아는 순간)
        if (who !== "same_account") await expect(paper(t.a)).toHaveCount(0);
        await letFramesPass(t.a);
        late.release();
      }

      await expect(paper(t.a)).toHaveCount(0);
      if (who === "same_account") await expect(toast(t.a, LEFT)).toBeVisible();
      await settle(t.a, t.tracker);
      await t.a.clock.runFor(1000);
      await settle(t.a, t.tracker);

      expect(seen()).toEqual([]);
      expect(await localStorageText(t.a)).not.toContain(BODY);
      await expect(yardSheet(t.a)).toBeVisible();
      if (who === "same_account") {
        expect(authorsOf(t, BODY)).toEqual([A.id]);
        expect(t.world.sent(LEAVE)).toBe(2);
        expect(left()).toBe(1);
      } else {
        expect(authorsOf(t, BODY)).toEqual([]);
        expect(t.world.sent(LEAVE)).toBe(1);
        expect(left()).toBe(0);
      }
    });
  }
}

const OF_B = "새로 로그인한 계정이 쓴 글이다";

// "일어난 일" 12·15 뒤, 지금 계정의 요약이 아직 오지 않은 사이에 새로 쓴 글("글의 주인" 표: 로그인한 채 쓴 글은 그 계정의 것이다).
// 앞 글이 막힌 일이 새 글까지 막지 않는다. 요약을 기다린 뒤에 보내도 된다
for (const way of ["this_tab", "other_tab"] as const) {
  for (const who of ["another_account", "new_account"] as const) {
    test(`row${way === "this_tab" ? "12" : "15"}_new_text_written_before_the_late_summary_is_left_once_as_the_account_that_logged_in__${way}__${who}`, async ({
      context,
    }) => {
      const t = await openTabs(context, linkSeason());
      const left = await watchStatusText(t.a, "__leftNew626", LEFT);
      await openYard(t);
      await leaveMeets401(t);
      const late = t.world.hold(SUMMARY);
      const account = who === "another_account" ? B : newcomer(t);
      if (way === "this_tab") {
        await loginHere(t, account);
        if (who === "new_account") {
          await expect(nicknameField(t.a)).toBeVisible();
          await sheetCloseIn(loginSheet(t.a)).click();
        }
        await expect(t.a.getByRole("dialog")).toHaveCount(0);
      } else {
        await closeLoginSheet(t);
        t.world.next = account;
        await enterCodeElsewhere(t);
        await t.a.bringToFront();
        await expect(paper(t.a)).toHaveCount(0);
        await expect(yardSheet(t.a)).toBeVisible();
      }
      await expect.poll(late.count).toBeGreaterThan(0);

      await openWriter(t.a, 1);
      await expect(paper(t.a)).toHaveValue("");
      await paper(t.a).fill(OF_B);
      await leaveButton(t.a).click();
      await letFramesPass(t.a);
      late.release();

      if (who === "new_account") {
        await expect(nicknameField(t.a)).toBeVisible();
        await expect(paper(t.a)).toHaveValue(OF_B);
        expect(t.world.sent(LEAVE)).toBe(1);
        await nicknameField(t.a).fill(NEW_NAME);
        await nicknameConfirm(t.a).click();
      }
      await expect.poll(() => authorsOf(t, OF_B)).toEqual([account.id]);
      await expect(toast(t.a, LEFT)).toBeVisible();
      await expect(paper(t.a)).toHaveCount(0);
      await settle(t.a, t.tracker);
      expect(authorsOf(t, OF_B)).toEqual([account.id]);
      expect(authorsOf(t, BODY)).toEqual([]);
      expect(t.world.sent(LEAVE)).toBe(2);
      expect(left()).toBe(1);
      await expect(phoneLogin(t.a)).toHaveCount(0);
      expect(await localStorageText(t.a)).not.toContain(BODY);
    });
  }
}

// ----- 내 답 지우기의 한마디 판정이 401을 받은 뒤("일어난 일" 6·15, 03-answer.md "실패와 경계" 표 `401` 줄, #755) -----

/** answers의 둘째 답(ofA)의 한마디를 묻는 요청. 지우기 창의 한마디 줄을 정한다 */
const COMMENTS_OF_MINE =
  "GET /answers/00000000-0000-4000-8000-000000000002/comments";

/** 답이 하나뿐이면 지울 수 없다(마지막 보이는 답). 그래서 둘이다 */
const twoAnswersOfA = (): WorldOptions =>
  linkSeason({
    revealed: true,
    answers: [friend, ofA, ofB, { q: 1, by: A, body: "앞 계정의 둘째 답" }],
  });

/** 공개 후 마당 → 내 답 → ⋯ → 지우기 → "지우기"에서 한마디 판정이 401이다. 로그인 시트가 열릴 때까지 */
async function deleteCheckMeets401(t: Tabs): Promise<void> {
  await openYard(t);
  const sheet = await openSheet(t.a);
  await sheet
    .getByRole("button", { name: `${Q[0]}, 내 답 있음`, exact: true })
    .click();
  await sheet.getByText(ofA.body).first().click();
  t.world.api.on(COMMENTS_OF_MINE, () => ({
    status: 401,
    body: { error: "unauthorized" },
  }));
  endSessionOnServer(t);
  await chooseDelete(t.a);
  await windowConfirm(t.a).click();
  await expect(phoneLogin(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
  await expect(phoneLogin(t.a)).toBeVisible();
}

const deleted = (t: Tabs) => authorsOf(t, ofA.body).length === 0;

/** 탭이 마당에 있고, 지우기도 다시 보내기도 없고, 연출과 토스트가 없다 */
function expectStillInTheYard(t: Tabs, seen: () => string[]): void {
  expect(t.a.url()).toContain(YARD);
  expect(t.world.sent(REMOVE_SECOND)).toBe(0);
  expect(deleted(t)).toBe(false);
  expect(seen()).toEqual([]);
}

const DELETE_TOASTS = {
  ...TOASTS,
  "답을 지웠어요": only("답을 지웠어요"),
  연출: "건너뛰기",
};

for (const sheet of ["login_sheet_open", "login_sheet_closed"] as const) {
  test(`row15_delete_check_401_then_another_account_logs_in_elsewhere_closes_the_answer_and_keeps_the_read_sheet__${sheet}`, async ({
    context,
  }) => {
    const t = await openTabs(context, twoAnswersOfA());
    await deleteCheckMeets401(t);
    if (sheet === "login_sheet_closed")
      await closeLoginDialog(t.a, "close_button");
    const seen = await watch(t.a, DELETE_TOASTS);
    await loginElsewhere(t, B);
    await expect(phoneLogin(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    expectStillInTheYard(t, seen);
    await expectOldTextGone(t, []);
    await expect(t.a.getByRole("dialog")).toHaveCount(1);
  });

  test(`row6_delete_check_401_then_the_same_account_logs_in_elsewhere_keeps_the_answer_open_and_deletes_nothing__${sheet}`, async ({
    context,
  }) => {
    const t = await openTabs(context, twoAnswersOfA());
    await deleteCheckMeets401(t);
    if (sheet === "login_sheet_closed")
      await closeLoginDialog(t.a, "close_button");
    const seen = await watch(t.a, DELETE_TOASTS);
    await loginElsewhere(t, A);
    await expect(phoneLogin(t.a)).toHaveCount(0);
    await expect(backArrow(t.a)).toHaveCount(1);
    await settle(t.a, t.tracker);
    expectStillInTheYard(t, seen);
    await expect(myAnswerTextBox(t.a)).toBeVisible();
    await expect(myAnswerTextBox(t.a)).toContainText(ofA.body);
  });
}

test("delete_check_401_then_closing_the_login_sheet_stays_on_the_answer_and_deletes_nothing", async ({
  context,
}) => {
  const t = await openTabs(context, twoAnswersOfA());
  await deleteCheckMeets401(t);
  const seen = await watch(t.a, DELETE_TOASTS);
  await closeLoginDialog(t.a, "close_button");
  await settle(t.a, t.tracker);
  expectStillInTheYard(t, seen);
  await expect(myAnswerTextBox(t.a)).toBeVisible();
  await expect(myAnswerTextBox(t.a)).toContainText(ofA.body);
  await expect(t.a.getByText("이 답을 지울까요?")).toHaveCount(0);
});
