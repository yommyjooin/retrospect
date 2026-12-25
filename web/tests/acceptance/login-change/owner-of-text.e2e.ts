// 쓰던 글의 주인과 지금 계정이 다를 때(#754 "일어난 일" 15·16, "글의 주인" 표, 문장 22–29. Q1-754d B).
// 이 탭에서 로그인해 계정이 바뀌는 길(12)은 ../leave-other-account가 본다.
import { expect, test } from "@playwright/test";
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
  SEEN,
  backArrow,
  closeAll,
  endSessionOnServer,
  leaveButton,
  loginElsewhere,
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
