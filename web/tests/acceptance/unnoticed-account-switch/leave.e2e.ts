// A가 쓴 새 답을, 쿠키가 B의 것으로 바뀐 것을 모르는 탭에서 "남기기"로 보낸다(login-change-754.md 문장 34–42, "확인 결과" 표).
import { deviceText } from "./helpers";
import type { Page } from "@playwright/test";
import { API_ORIGIN } from "../flow-04/fake-api";
import { holdNext, pathname, settle } from "../auth-late-check/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { LEAVE_FAILED } from "../flow-02/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  A,
  B,
  LEAVE,
  LEFT,
  SEEN,
  YARD,
  backArrow,
  closeWriter,
  endSessionOnServer,
  expectLinkError,
  expectNoReveal,
  leaveButton,
  linkError,
  loginElsewhere,
  loginHere,
  logoutElsewhere,
  openMore,
  openTabs,
  openYard,
  paper,
  skipKeepsake,
  toast,
  tree,
  write,
  writeAndAskLogin,
  type Tabs,
  type WorldOptions,
} from "../login-change/helpers";
import {
  CHANGED,
  ORDERS,
  changedToast,
  expect,
  expectNothingOfThePrevious,
  switchUnnoticed,
  test,
  type Seen,
} from "./helpers";
import { season as rows } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "앞 계정이 쓴 글이다";
const season: WorldOptions = {
  ...rows,
  answers: rows.answers?.filter((x) => x.q !== 1) ?? [],
};
const authorsOf = (t: Tabs, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.id);
const leaves = (seen: Seen) =>
  seen.writes.filter((w) => w.key.endsWith("/answers")).map((w) => w.account);

/** A로 마당에서 새 답을 쓴다 */
async function written(t: Tabs): Promise<void> {
  await openYard(t);
  await skipKeepsake(t.a);
  await write(t.a, 1, BODY);
  await expect.poll(() => deviceText(t.a)).toContain(BODY);
}

/** B의 마당이다: 주소 그대로, 글쓰기와 시트가 없고 앞 계정의 글이 없다. W-755a는 한 번 */
async function expectYardOfB(t: Tabs, seen: Seen): Promise<void> {
  await expect(changedToast(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
  await expect(tree(t.a)).toBeVisible();
  await expect(paper(t.a)).toHaveCount(0);
  expect(pathname(t.a)).toBe(YARD);
  await expectNothingOfThePrevious(t.a, seen, { toast: 1, gone: [BODY] });
  expect(authorsOf(t, BODY)).toEqual([]);
  expect(leaves(seen)).toEqual([A.id]);
  expect(t.world.account?.id).toBe(B.id);
}

for (const order of ORDERS) {
  test(`s34_s35_refused_new_answer_shows_the_yard_of_the_current_account__${order}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, season);
    await written(t);
    const finish = await switchUnnoticed(t, B, order);
    await leaveButton(t.a).click();
    await letFramesPass(t.a);
    await finish();
    await expectYardOfB(t, seen);
  });
}

test("s35_toast_is_shown_once_when_the_session_check_ends_before_the_refusal", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  const finish = await switchUnnoticed(t, B, "recheck_running");
  const refusal = holdNext(t.world.api, "POST /invites/{code}/answers", {
    page: t.a,
  });
  await leaveButton(t.a).click();
  await refusal.arrived;
  await finish(false);
  await expect(paper(t.a)).toHaveCount(0);
  expect(seen.times(CHANGED)).toBe(0);
  refusal.release();
  await expectYardOfB(t, seen);
});

test("s36_refused_answer_is_not_sent_again_and_a_new_answer_belongs_to_the_current_account", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  t.world.become(B);
  await leaveButton(t.a).click();
  await expectYardOfB(t, seen);
  await skipKeepsake(t.a);
  await write(t.a, 1, "지금 계정이 쓴 글이다");
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, "지금 계정이 쓴 글이다")).toEqual([B.id]);
  expect(leaves(seen)).toEqual([A.id, B.id]);
});

// ----- 확인 결과 표의 나머지 줄 -----

/** 글쓰기에 글이 그대로 있고 W-755a가 없다. 저절로 다시 보내지 않았다 */
async function expectStillWriting(t: Tabs, seen: Seen): Promise<void> {
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toHaveValue(BODY);
  expect(seen.times(CHANGED)).toBe(0);
  expect(leaves(seen)).toEqual([A.id]);
}

for (const [id, reply] of [
  ["server_error_503", { status: 503, body: { error: "unavailable" } }],
  ["server_error_500", { status: 500, body: { error: "internal" } }],
] as const) {
  test(`s37_failed_check_keeps_the_text_and_the_next_press_is_refused_again__${id}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, season);
    await written(t);
    t.world.become(B);
    const usual = t.world.api.overrides.get("GET /auth/me");
    t.world.api.on("GET /auth/me", () => reply);
    await leaveButton(t.a).click();
    await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
    await expectStillWriting(t, seen);
    if (usual) t.world.api.on("GET /auth/me", usual);
    await leaveButton(t.a).click();
    await expect(changedToast(t.a)).toBeVisible();
    expect(leaves(seen)).toEqual([A.id, A.id]);
    expect(authorsOf(t, BODY)).toEqual([]);
  });
}

/** 거절 뒤의 세션 확인이 20초 동안 답을 받지 못해 "남기지 못했어요"가 뜬다. 돌려준 확인은 아직 붙잡혀 있다 */
async function checkTimedOut(t: Tabs) {
  t.world.become(B);
  const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
  await leaveButton(t.a).click();
  await check.arrived;
  // 확인을 기다리는 동안은 "보내는 중" 모양이다. 남겼다고도 못 남겼다고도 하지 않고, 입력칸은 글을 받지 않는다
  await expect(paper(t.a)).toHaveValue(BODY);
  await expect(paper(t.a)).not.toBeEditable();
  await expect(t.a.getByText(LEAVE_FAILED)).toHaveCount(0);
  await t.a.clock.fastForward(20_500);
  await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
  return check;
}

test("s37_check_that_is_never_answered_keeps_the_text_and_the_next_press_sends_it_again", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  await checkTimedOut(t);
  await letFramesPass(t.a);
  await expect(paper(t.a)).toHaveValue(BODY);
  await expect(paper(t.a)).toBeEditable();
  expect(seen.times(CHANGED)).toBe(0);
  expect(leaves(seen)).toEqual([A.id]);
  await leaveButton(t.a).click();
  await expect.poll(() => leaves(seen)).toEqual([A.id, A.id]);
  expect(authorsOf(t, BODY)).toEqual([]);
});

// 늦게라도 다른 계정으로 확인되면 "일어난 일" 14다(PM 12-26): 글쓰기가 닫히고 앞 계정의 글을 지운다. 토스트는 없다
test("s37_late_answer_after_20_seconds_with_another_account_closes_the_writing_and_removes_the_text", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  const check = await checkTimedOut(t);
  check.release();
  await expect(paper(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  await expect(tree(t.a)).toBeVisible();
  expect(pathname(t.a)).toBe(YARD);
  await expectNothingOfThePrevious(t.a, seen, { toast: 0, gone: [BODY] });
  expect(authorsOf(t, BODY)).toEqual([]);
  expect(leaves(seen)).toEqual([A.id]);
});

test("s37_disconnected_check_keeps_the_text", async ({ context, seen }) => {
  const t = await openTabs(context, season);
  await written(t);
  t.world.become(B);
  await t.a.route(`${API_ORIGIN}/auth/me`, (route) =>
    route.abort("internetdisconnected"),
  );
  await leaveButton(t.a).click();
  await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
  await expectStillWriting(t, seen);
});

// 거절이 왔으므로 닫기는 평소대로 일한다("거절을 받은 뒤", planner 12-26). 닫아도 결과는 같다
const CLOSE: Record<string, (p: Page) => Promise<unknown>> = {
  close_button: (p) => closeWriter(p).click(),
  // WebKit은 단추를 눌러도 포커스를 옮기지 않아, 거절이 없는 평소에도 "남기기"를 누른 뒤의 Esc가 글쓰기에 닿지 않는다(12-26 측정). 포커스를 글쓰기 안에 둔다
  escape: async (p) => {
    await paper(p).focus();
    await p.keyboard.press("Escape");
  },
  browser_back: (p) => p.evaluate(() => history.back()),
};
for (const [how, close] of Object.entries(CLOSE)) {
  test(`writer_can_be_closed_while_the_session_is_checked_and_the_toast_still_comes_once__${how}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, season);
    await written(t);
    t.world.become(B);
    const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
    await leaveButton(t.a).click();
    await check.arrived;
    await close(t.a);
    await expect(paper(t.a)).toHaveCount(0);
    expect(seen.times(CHANGED)).toBe(0);
    check.release();
    await expectYardOfB(t, seen);
  });
}

test("s38_same_account_again_keeps_the_text_and_leaves_it_once_on_the_next_press", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  t.world.become(B);
  // 거절을 정한 뒤, 이 탭이 세션을 확인하기 전에 A로 돌아온다
  const refusal = holdNext(t.world.api, "POST /invites/{code}/answers", {
    page: t.a,
  });
  await leaveButton(t.a).click();
  await refusal.arrived;
  t.world.become(A);
  refusal.release();
  await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
  await expectStillWriting(t, seen);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, BODY)).toEqual([A.id]);
  expect(leaves(seen)).toEqual([A.id, A.id]);
});

test("s39_ended_session_after_the_refusal_keeps_the_text_and_asks_to_log_in", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  t.world.become(B);
  const refusal = holdNext(t.world.api, "POST /invites/{code}/answers", {
    page: t.a,
  });
  await leaveButton(t.a).click();
  await refusal.arrived;
  endSessionOnServer(t);
  refusal.release();
  await expect(
    t.a.getByRole("button", { name: "휴대폰 번호로 로그인", exact: true }),
  ).toBeVisible();
  expect(seen.times(CHANGED)).toBe(0);
  await loginHere(t, A);
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, BODY)).toEqual([A.id]);
  expect(leaves(seen)).toEqual([A.id, A.id]);
});

test("s40_refused_answer_of_a_solo_season_shows_the_link_error_and_the_toast", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, {
    loggedIn: A,
    owner: A,
    visibility: "private",
  });
  await written(t);
  t.world.become(B);
  await leaveButton(t.a).click();
  await expect(linkError(t.a)).toBeVisible();
  await expect(changedToast(t.a)).toBeVisible();
  await expectLinkError(t);
  await expectNothingOfThePrevious(t.a, seen, { toast: 1, gone: [BODY] });
});

test("s42_reveal_does_not_open_after_the_refusal_and_opens_after_a_reload", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { ...season, revealed: true, seen: [A] });
  await written(t);
  t.world.become(B);
  await leaveButton(t.a).click();
  await expectYardOfB(t, seen);
  await expectNoReveal(t.a);
  expect(t.world.sent(SEEN)).toBe(0);
  await skipKeepsake(t.a);
  await t.a.reload();
  await expect(skipButton(t.a)).toBeVisible();
});

// ----- 싣는 계정: 정상으로 남는 것 -----

test("s41_answer_written_before_any_login_is_left_by_the_account_that_logged_in", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { ...season, loggedIn: null });
  await openYard(t);
  await writeAndAskLogin(t.a, 1, BODY);
  await loginHere(t, B);
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(authorsOf(t, BODY)).toEqual([B.id]);
  expect(leaves(seen)).toEqual([B.id]);
  expect(seen.times(CHANGED)).toBe(0);
});

test("answer_written_before_any_login_is_left_by_the_account_that_logged_in_elsewhere", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { ...season, loggedIn: null });
  await openYard(t);
  await write(t.a, 1, BODY);
  await loginElsewhere(t, B);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await skipKeepsake(t.a);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(authorsOf(t, BODY)).toEqual([B.id]);
  expect(leaves(seen)).toEqual([B.id]);
});

test("answer_continues_as_the_same_account_after_a_401", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await written(t);
  endSessionOnServer(t);
  await leaveButton(t.a).click();
  await loginHere(t, A);
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(authorsOf(t, BODY)).toEqual([A.id]);
  expect(leaves(seen)).toEqual([A.id, A.id]);
  expect(seen.times(CHANGED)).toBe(0);
});

for (const order of ["notice_not_sent_yet", "recheck_running"] as const) {
  test(`text_is_left_once_when_the_same_account_logged_in_again_elsewhere__${order}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, season);
    await written(t);
    const finish = await switchUnnoticed(t, A, order);
    await leaveButton(t.a).click();
    await letFramesPass(t.a);
    await finish();
    await expect.poll(() => authorsOf(t, BODY)).toEqual([A.id]);
    expect(leaves(seen)).toEqual([A.id]);
    expect(seen.times(CHANGED)).toBe(0);
  });
}

test("text_of_the_previous_account_is_gone_without_a_toast_when_both_notices_arrived", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await openMore(t);
  await t.a.bringToFront();
  await written(t);
  await logoutElsewhere(t);
  await loginElsewhere(t, B);
  await expect(backArrow(t.a)).toHaveCount(1);
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toHaveCount(0);
  await expectNothingOfThePrevious(t.a, seen, { toast: 0, gone: [BODY] });
  expect(t.world.sent(LEAVE)).toBe(0);
});
