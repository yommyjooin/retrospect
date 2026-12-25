// 공개 후 읽기 시트 "이미 답을 남겼다면 로그인" × 세션 확인 중(#626, flows 01-entry 1-C "세션 확인 중 × 로그인이 필요한 동작" 표 맨 끝 줄).
// "남기기"와 같은 꼴: 기다리는 동안 로그인 시트 없음(새 GET /auth/me 없음). 로그인함 → 시트 없이 마당을 로그인한 사람으로 다시 받는다(토스트 없음),
// 401 → 로그인 시트, 실패 → 1-A "마당을 본 뒤 네트워크 끊김"(토스트 + "다시 시도").
//
// 확인 중을 만드는 길: 로그인 전 모습의 공개 후 마당(탭 A, 확인 401로 끝남)에서 읽기 시트를 연다. 탭 B가 로그인한다.
// A는 다른 탭 로그인 알림으로 다시 확인을 보낸다(붙잡는다). 표 "로그인 전 모습 × 다른 탭 로그인 알림의 다시 확인이 도는 중" 줄과 같은 때다.
// 가짜 서버는 흐름 03(../read-sheet-login/helpers.ts installReadSheetApi)이고 탭마다 따로 건다. 쿠키를 나눠 쓰는 것은
// B가 로그인한 뒤 A의 가짜 서버도 로그인 상태로 두는 것으로 흉내 낸다. 로그인 알림(BroadcastChannel)은 브라우저가 진짜로 보낸다.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ME, SEEN_AT, standardSeeds } from "../flow-03/fake-api";
import { outsiderTree, readSheet, readTree } from "../flow-03/helpers";
import {
  installReadSheetApi,
  loggedInToast,
  loginLink,
  loginSheet,
  openGuestReadSheet,
  openLoginFromLink,
  phoneLogin as sheetPhoneLogin,
  phoneLoginInSheet,
  sheetCloseIn,
  watchLoginToast,
} from "../read-sheet-login/helpers";
import { holdChecks, settle, trackApi, type HeldChecks } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 1-A 끊김 토스트의 "다시 시도"(recheck-fails.e2e.ts와 같은 셀렉터) */
const toastRetry = (p: Page) =>
  p
    .getByRole("button", { name: /^다시 시도/ })
    .or(p.getByRole("link", { name: /^다시 시도/ }));

async function twoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
}

async function readSheetWithRecheck(context: BrowserContext) {
  const a = await context.newPage();
  const apiA = await installReadSheetApi(a, {
    loggedIn: false,
    nickname: ME,
    seeds: standardSeeds(),
    revealSeenAt: SEEN_AT,
  });
  const toasts = await watchLoginToast(a);
  await openGuestReadSheet(a);
  await expect(loginLink(readSheet(a))).toBeVisible();
  const checks: HeldChecks = await holdChecks(a);
  const b = await context.newPage();
  const apiB = await installReadSheetApi(b, {
    loggedIn: false,
    nickname: ME,
    seeds: standardSeeds(),
    revealSeenAt: SEEN_AT,
  });
  await openGuestReadSheet(b);
  await openLoginFromLink(b);
  await phoneLoginInSheet(b);
  await expect.poll(() => apiB.loggedIn, { message: "B 로그인" }).toBe(true);
  apiA.loggedIn = true;
  await a.bringToFront();
  await expect
    .poll(checks.count, { message: "다른 탭 로그인 알림의 다시 확인" })
    .toBe(1);
  await expect(loginLink(readSheet(a))).toBeVisible();
  return { a, apiA, checks, toasts };
}

/** 버튼을 누르고, 기다리는 동안의 모습: 로그인 시트 없음, 새 확인 없음 */
async function pressAndExpectWaiting(
  a: Page,
  checks: HeldChecks,
): Promise<void> {
  await loginLink(readSheet(a)).click();
  await twoFrames(a);
  await expect(sheetPhoneLogin(loginSheet(a)), "로그인 시트 없음").toHaveCount(
    0,
  );
  expect(checks.count(), "도는 확인을 기다린다(새 GET /auth/me 없음)").toBe(1);
}

test.describe("read sheet login button while the session check is running (flows 1-C #626)", () => {
  test("read_sheet_login_while_checking_shows_the_logged_in_yard_without_sheet_or_toast_when_logged_in", async ({
    context,
  }) => {
    const { a, checks, toasts } = await readSheetWithRecheck(context);
    await pressAndExpectWaiting(a, checks);
    await checks.answer(0, "server");
    await expect(readTree(a)).toBeVisible();
    await expect(sheetPhoneLogin(loginSheet(a))).toHaveCount(0);
    await expect(loggedInToast(a)).toHaveCount(0);
    expect(toasts()).toBe(0);
    expect(checks.count()).toBe(1);
  });

  test("read_sheet_login_while_checking_opens_login_sheet_when_the_check_is_401", async ({
    context,
  }) => {
    const { a, apiA, checks } = await readSheetWithRecheck(context);
    await pressAndExpectWaiting(a, checks);
    apiA.loggedIn = false;
    await checks.answer(0, 401);
    await expect(sheetPhoneLogin(loginSheet(a))).toBeVisible();
  });

  test("read_sheet_login_while_checking_shows_toast_with_retry_and_no_sheet_when_the_check_is_cut", async ({
    context,
  }) => {
    const { a, checks } = await readSheetWithRecheck(context);
    await pressAndExpectWaiting(a, checks);
    await checks.answer(0, "cut");
    await expect(toastRetry(a).first()).toBeVisible();
    await expect(sheetPhoneLogin(a.getByRole("dialog"))).toHaveCount(0);
    expect(checks.count(), "다시 확인을 더 보내지 않는다").toBe(1);
  });

  // 1-C "위 줄에서 기다리는 동안 읽기 시트를 닫음" 줄(PM 12-26)
  const CLOSE: Record<string, (a: Page) => Promise<unknown>> = {
    close_button: (a) => sheetCloseIn(readSheet(a)).click(),
    escape: (a) => readSheet(a).press("Escape"),
    browser_back: (a) => a.evaluate(() => history.back()),
  };
  for (const how of Object.keys(CLOSE)) {
    test(`closing_the_read_sheet_while_waiting_opens_no_login_sheet_and_keeps_the_yard_when_the_check_is_401__${how}`, async ({
      context,
    }) => {
      const { a, apiA, checks, toasts } = await readSheetWithRecheck(context);
      const tracker = trackApi(a);
      await pressAndExpectWaiting(a, checks);
      await CLOSE[how]?.(a);
      await expect(readSheet(a)).toHaveCount(0);
      apiA.loggedIn = false;
      await checks.answer(0, 401);
      await settle(a, tracker);
      await expect(a.getByRole("dialog")).toHaveCount(0);
      await expect(outsiderTree(a)).toBeVisible();
      expect(toasts()).toBe(0);
      // 앞 누름을 잊었다. 다시 열어 누르면 로그인 시트가 열린다
      checks.stop();
      await outsiderTree(a).click({ force: true });
      await loginLink(readSheet(a)).click();
      await expect(sheetPhoneLogin(loginSheet(a))).toBeVisible();
    });
  }

  test("the_read_sheet_opened_again_after_closing_is_not_followed_by_a_login_sheet_when_the_check_is_401", async ({
    context,
  }) => {
    const { a, apiA, checks } = await readSheetWithRecheck(context);
    const tracker = trackApi(a);
    await pressAndExpectWaiting(a, checks);
    await CLOSE["close_button"]?.(a);
    await expect(readSheet(a)).toHaveCount(0);
    await outsiderTree(a).click({ force: true });
    await expect(readSheet(a)).toBeVisible();
    apiA.loggedIn = false;
    await checks.answer(0, 401);
    await settle(a, tracker);
    await expect(sheetPhoneLogin(a.getByRole("dialog"))).toHaveCount(0);
    await expect(readSheet(a)).toBeVisible();
  });

  test("closing_the_read_sheet_while_waiting_still_turns_the_yard_into_the_logged_in_look_without_sheet_or_toast", async ({
    context,
  }) => {
    const { a, checks, toasts } = await readSheetWithRecheck(context);
    const tracker = trackApi(a);
    await pressAndExpectWaiting(a, checks);
    await CLOSE["close_button"]?.(a);
    await expect(readSheet(a)).toHaveCount(0);
    await checks.answer(0, "server");
    await expect(readTree(a)).toBeVisible();
    await settle(a, tracker);
    await expect(readTree(a)).toBeVisible();
    await expect(a.getByRole("dialog")).toHaveCount(0);
    expect(toasts()).toBe(0);
  });
});
