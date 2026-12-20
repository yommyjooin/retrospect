// 세션 확인 실패 상태에서 로그인이 필요한 동작은 로그인 시트를 열기 전에 세션을 다시 확인한다(#609, 계약 web-client-auth.md 2-2 12).
// 12: 로그인함 → 시트 없이 그 일, 401 → 로그인 시트, 다시 실패 → 그 동작의 끊김 규칙.
// flows 01-entry 1-C "세션 확인 실패 × 로그인이 필요한 동작" 표: 웹 첫 주소 "로그인"(로그인함 → 시트 없이 시즌 탭),
// 마당 "남기기"(로그인함 → 닉네임 있음이면 바로 남긴다). 초대 마당은 확인 실패 때 로그인 전 모습(Q1-609a A).
import { expect, test, type Page } from "@playwright/test";
import {
  expectFirstAddress,
  failNext,
  installSharedApi,
  leaveButton,
  meInYard,
  paper,
  pathname,
  phoneLogin,
  questionSheet,
  serveLeaveAnswer,
  settle,
  trackApi,
  tree,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "올해는 매일 산책을 했다";

/** 로그인한 브라우저에서 초대 마당을 연다. 첫 세션 확인은 끊긴다. 마당은 로그인 전 모습으로 보인다 */
async function yardWithFailedCheck(page: Page) {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    seasons: [{}],
  });
  serveLeaveAnswer(api);
  const tracker = trackApi(page);
  const fail = await failNext(page, "/auth/me", "cut");
  const yard = `/i/${api.season.invite_code}`;
  await page.goto(yard);
  await expect(tree(page)).toBeVisible();
  await expect.poll(() => fail.failed()).toBe(1);
  await settle(page, tracker);
  // Q1-609a A: 연결 끊김 화면이 아니라 로그인 전 모습의 마당
  expect(pathname(page)).toBe(yard);
  await expect(meInYard(page)).toHaveCount(0);
  return { api, tracker, yard };
}

async function writeAnswer(page: Page) {
  await tree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  await questionSheet(page)
    .getByRole("button", { name: /, 쓰기$/ })
    .first()
    .click();
  await expect(paper(page)).toBeEditable();
  await paper(page).fill(BODY);
}

test.describe("login-required actions recheck the session after a failed check (contract 12)", () => {
  test("yard_leave_after_failed_check_rechecks_and_leaves_without_login_sheet_when_logged_in", async ({
    page,
  }) => {
    const { api, tracker } = await yardWithFailedCheck(page);
    await writeAnswer(page);
    const checksBefore = api.callsTo("GET /auth/me").length;
    await leaveButton(page).click();
    await expect
      .poll(() => api.callsTo("GET /auth/me").length)
      .toBe(checksBefore + 1);
    await expect
      .poll(() => api.callsTo("POST /invites/{code}/answers").length)
      .toBe(1);
    await settle(page, tracker);
    await expect(phoneLogin(page)).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")[0]?.body).toMatchObject({
      body: BODY,
    });
  });

  test("yard_leave_after_failed_check_opens_login_sheet_when_recheck_is_401", async ({
    page,
  }) => {
    const { api, tracker, yard } = await yardWithFailedCheck(page);
    await writeAnswer(page);
    api.loggedIn = false;
    await leaveButton(page).click();
    await expect(phoneLogin(page)).toBeVisible();
    await settle(page, tracker);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    expect(pathname(page)).toBe(yard);
  });

  test("first_address_login_after_failed_check_goes_to_season_tab_without_sheet_when_logged_in", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    const fail = await failNext(page, "/auth/me", "503");
    await page.goto("/");
    await expect.poll(() => fail.failed()).toBe(1);
    await expectFirstAddress(page);
    const checksBefore = api.callsTo("GET /auth/me").length;
    await phoneLogin(page).click();
    await expect
      .poll(() => api.callsTo("GET /auth/me").length)
      .toBe(checksBefore + 1);
    await expect.poll(() => pathname(page)).toBe("/seasons");
    await expect(page.getByLabel("휴대폰 번호", { exact: true })).toHaveCount(
      0,
    );
    expect(api.callsTo("POST /auth/otp/request")).toHaveLength(0);
  });

  test("first_address_login_after_failed_check_opens_login_sheet_when_recheck_is_401", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    const fail = await failNext(page, "/auth/me", "cut");
    await page.goto("/");
    await expect.poll(() => fail.failed()).toBe(1);
    await expectFirstAddress(page);
    api.loggedIn = false;
    await phoneLogin(page).click();
    await expect(page.getByLabel("휴대폰 번호", { exact: true })).toBeVisible();
    expect(pathname(page)).toBe("/");
  });
});
