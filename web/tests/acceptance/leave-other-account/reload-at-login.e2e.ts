// 새 답을 쓰고 "남기기"로 연 로그인 시트에서 새로고침(#744 QA).
// 명세: 03-answer.md "글쓰기·로그인 중 새로고침", 04-login.md "번호·닉네임 단계에서 새로고침", PM 결정 12-26(저절로 보내지 않는다),
// 03-answer.md "새 답 남기기의 401과 계정"(#757). 문장과 시험의 짝은 README.md에 있다.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { realReload } from "../clock";
import { draftKeys, localStorageText } from "../auth-check-failure/helpers";
import {
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
  settle,
} from "../auth-late-check/helpers";
import { nicknameConfirm, nicknameField } from "../flow-01/helpers";
import { loginSheet, sheetCloseIn } from "../read-sheet-login/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  YARD,
  type WorldOptions,
  type Yard,
  endSessionOnServer,
  esc,
  leaveButton,
  loginHere,
  newcomer,
  only,
  openTab,
  openWriter,
  openYard,
  paper,
  toast,
  tree,
  watch,
  write,
  writeAndAskLogin,
  yardSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "로그인하기 전에 적은 한 줄";
const friend = { q: 0, by: FRIEND, body: "친구가 남긴 답" };
const ofA = { q: 0, by: A, body: "앞 계정이 남긴 답" };
const authorsOf = (t: Yard, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.nickname);

async function open(
  context: BrowserContext,
  o: WorldOptions = {},
): Promise<Yard> {
  const t = await openTab(context, { owner: HOST, answers: [friend], ...o });
  await openYard(t);
  return t;
}

/** 로그인 전에 쓰고 "남기기" → 로그인 시트. 글은 기기에 있다 */
async function askLogin(t: Yard): Promise<void> {
  await writeAndAskLogin(t.a, 1, BODY);
  await expect.poll(() => localStorageText(t.a)).toContain(BODY);
}

/** 로그인 시트 없이 글쓰기에 쓴 글이 그대로 있고, 보낸 것이 없고, 글이 기기에도 있다 */
async function expectWriterKept(t: Yard, sent = 0): Promise<void> {
  await expect(loginSheet(t.a).filter({ has: phoneLogin(t.a) })).toHaveCount(0);
  await expect(paper(t.a)).toHaveValue(BODY);
  await expect(leaveButton(t.a)).toBeEnabled();
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toHaveValue(BODY);
  expect(t.world.sent(LEAVE), "저절로 보내지 않는다").toBe(sent);
  expect(await localStorageText(t.a)).toContain(BODY);
}

const back = (p: Page) => p.evaluate(() => history.back());

/** 글쓰기 → 시트 → 마당 → 연 곳(빈 문서)이 뒤로 한 번씩이다: 빈 기록 칸이 없다 */
async function expectBacksOneByOne(p: Page): Promise<void> {
  await back(p);
  await expect(paper(p), "뒤로 한 번에 글쓰기가 닫힌다").toHaveCount(0);
  await expect(yardSheet(p)).toBeVisible();
  await back(p);
  await expect(yardSheet(p), "뒤로 한 번에 시트가 닫힌다").toHaveCount(0);
  await expect(tree(p)).toBeVisible();
  expect(new URL(p.url()).pathname).toBe(YARD);
  await back(p);
  await expect
    .poll(() => p.url(), { message: "마당을 떠난다" })
    .toBe("about:blank");
}

for (const [when, revealed] of [
  ["before_reveal", false],
  ["after_reveal", true],
] as const) {
  test(`login_after_a_reload_keeps_the_writer_and_sends_only_when_leave_is_pressed_again__${when}`, async ({
    context,
  }) => {
    const t = await open(context, { revealed, seen: [A] });
    await askLogin(t);
    await realReload(t.a);
    await expect(phoneLogin(t.a), "로그인 시트가 다시 열린다").toBeVisible();
    await expect(paper(t.a), "글쓰기도 그대로").toHaveValue(BODY);
    const seen = await watch(t.a, { 남겼어요: only(LEFT) });
    await loginHere(t, A);
    await expectWriterKept(t);
    expect(authorsOf(t, BODY)).toEqual([]);
    expect(seen()).toEqual([]);
    await leaveButton(t.a).click();
    await expect(toast(t.a, LEFT)).toBeVisible();
    await expect(paper(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(authorsOf(t, BODY)).toEqual([A.nickname]);
    expect(await draftKeys(t.a), "남긴 뒤에는 기기의 글을 지운다").toEqual([]);
  });

  // --- 새로고침 사이에 다른 계정이 됨(#754 #757): 앞 계정의 글을 보이지도 보내지도 않는다 ---

  test(`text_of_the_previous_account_is_not_shown_or_sent_when_the_reload_finds_another_account__${when}`, async ({
    context,
  }) => {
    const t = await open(context, {
      revealed,
      loggedIn: A,
      answers: [friend, ofA, { q: 2, by: B, body: "다른 계정이 남긴 답" }],
      seen: [A, B],
    });
    await write(t.a, 1, BODY);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY);
    t.world.become(B);
    const seen = await watch(
      t.a,
      { "앞 계정의 글": esc(BODY) },
      { fromStart: true },
    );
    await realReload(t.a);
    await settle(t.a, t.tracker);
    await expect.poll(() => localStorageText(t.a)).not.toContain(BODY);
    if ((await paper(t.a).count()) === 0) await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue("");
    expect(seen()).toEqual([]);
    expect(t.world.sent(LEAVE)).toBe(0);
  });

  test(`text_that_met_401_is_erased_when_another_account_logs_in_after_a_reload__${when}`, async ({
    context,
  }) => {
    const t = await open(context, {
      revealed,
      loggedIn: A,
      answers: [friend, ofA, { q: 2, by: B, body: "다른 계정이 남긴 답" }],
      seen: [A, B],
    });
    await write(t.a, 1, BODY);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY);
    endSessionOnServer(t);
    await leaveButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    expect(t.world.sent(LEAVE)).toBe(1);
    await realReload(t.a);
    await expect(phoneLogin(t.a)).toBeVisible();
    await loginHere(t, B);
    await expect(paper(t.a), "앞 계정의 글쓰기를 닫는다").toHaveCount(0);
    await settle(t.a, t.tracker);
    expect(await localStorageText(t.a)).not.toContain(BODY);
    await expect(t.a.getByText(BODY)).toHaveCount(0);
    expect(t.world.sent(LEAVE), "로그인한 뒤 보낸 남기기가 없다").toBe(1);
    expect(authorsOf(t, BODY)).toEqual([]);
  });
}

// --- 다시 여는 단계는 그때의 로그인 상태를 따른다(PM 12-26) ---

for (const step of ["number", "code"] as const) {
  test(`login_sheet_reloaded_at_the_${step}_step_while_logged_out_starts_from_the_first_step`, async ({
    context,
  }) => {
    const t = await open(context);
    await askLogin(t);
    await phoneLogin(t.a).click();
    await phoneField(t.a).fill("01012345678");
    if (step === "code") {
      await requestCode(t.a).click();
      await expect(otpField(t.a)).toBeVisible();
    }
    await realReload(t.a);
    // 처음 단계는 로그인 방법 고르기이거나 번호 입력이다. 번호 칸이면 비어 있다(04 314줄)
    const first = phoneLogin(t.a).or(phoneField(t.a));
    await expect(first).toBeVisible();
    await settle(t.a, t.tracker);
    await expect(first).toBeVisible();
    await expect(otpField(t.a)).toHaveCount(0);
    if ((await phoneField(t.a).count()) > 0)
      await expect(phoneField(t.a)).toHaveValue("");
    await expect(paper(t.a)).toHaveValue(BODY);
    await sheetCloseIn(loginSheet(t.a).last()).click();
    await expectWriterKept(t);
    await expectBacksOneByOne(t.a);
  });
}

test("login_sheet_reloaded_at_the_naming_step_opens_it_again_and_finishing_it_does_not_send", async ({
  context,
}) => {
  const t = await open(context);
  await askLogin(t);
  await loginHere(t, newcomer(t));
  await expect(nicknameField(t.a)).toBeVisible();
  await realReload(t.a);
  await expect(nicknameField(t.a), "닉네임 단계가 다시 열린다").toBeVisible();
  await settle(t.a, t.tracker);
  await expect(nicknameField(t.a)).toBeVisible();
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await expect(phoneField(t.a)).toHaveCount(0);
  await expect(paper(t.a)).toHaveValue(BODY);
  // 단계를 마쳐도 답을 보내지 않는다. "남기기"를 다시 누르면 나간다(PM 12-26)
  const seen = await watch(t.a, { 남겼어요: only(LEFT) });
  await nicknameField(t.a).fill("새이름");
  await nicknameConfirm(t.a).click();
  await expect(nicknameField(t.a)).toHaveCount(0);
  await expectWriterKept(t);
  expect(seen()).toEqual([]);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(t.world.rows.filter((r) => r.body === BODY)).toHaveLength(1);
});

test("login_sheet_reloaded_after_a_login_elsewhere_goes_to_the_writer_without_an_empty_entry", async ({
  context,
}) => {
  const t = await open(context);
  await askLogin(t);
  t.world.become(A);
  await realReload(t.a);
  await expect(paper(t.a)).toHaveValue(BODY);
  await expect(phoneLogin(t.a), "이미 로그인했다").toHaveCount(0);
  await expectWriterKept(t);
  await expectBacksOneByOne(t.a);
});

// --- 새로고침한 뒤 로그인 상태를 모른다(503): 글쓰기와 글이 남고, 로그인 시트의 칸이 남지 않는다 ---

/** 이 탭의 요청 하나가 풀 때까지 503이다 */
async function failing(p: Page, path: string): Promise<() => void> {
  let on = true;
  const origin = new URL(p.url()).origin;
  await p.route(
    (u) => u.pathname === path,
    (r) =>
      on && r.request().method() !== "OPTIONS"
        ? r.fulfill({
            status: 503,
            headers: {
              "access-control-allow-origin": origin,
              "access-control-allow-credentials": "true",
            },
            json: { error: "unavailable" },
          })
        : r.fallback(),
  );
  return () => {
    on = false;
  };
}

for (const [name, path, who] of [
  ["session_check", "/auth/me", null],
  ["profile", "/me/profile", A],
] as const) {
  test(`login_sheet_reloaded_while_the_${name}_answers_503_keeps_the_writer_without_an_empty_entry`, async ({
    context,
  }) => {
    const t = await open(context);
    await askLogin(t);
    t.world.become(who);
    await failing(t.a, path);
    await realReload(t.a);
    await expect(paper(t.a)).toHaveValue(BODY);
    await settle(t.a, t.tracker);
    await expect(paper(t.a)).toHaveValue(BODY);
    expect(t.world.sent(LEAVE)).toBe(0);
    await expectBacksOneByOne(t.a);
  });
}

test("leave_pressed_after_a_reload_with_a_503_session_check_opens_one_login_sheet_that_closes_at_once", async ({
  context,
}) => {
  const t = await open(context);
  await askLogin(t);
  const recover = await failing(t.a, "/auth/me");
  await realReload(t.a);
  await expect(paper(t.a)).toHaveValue(BODY);
  await settle(t.a, t.tracker);
  recover();
  await leaveButton(t.a).click();
  await expect(phoneLogin(t.a), "로그인 시트는 하나").toHaveCount(1);
  await expect(phoneLogin(t.a)).toBeVisible();
  await sheetCloseIn(loginSheet(t.a).last()).click();
  await expect(phoneLogin(t.a), "한 번에 닫힌다").toHaveCount(0);
  await expectWriterKept(t);
  await expectBacksOneByOne(t.a);
});
