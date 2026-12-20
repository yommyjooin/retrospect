// 확인 실패 상태에서 로그인이 필요한 동작의 다시 확인(#609 QA 1차, 계약 web-client-auth.md 2-2 12).
// flows 01-entry 1-C "세션 확인 실패 × 로그인이 필요한 동작" 표:
// - 웹 첫 주소 "로그인": 다시 실패 → 로그인 시트를 그대로 연다(로그인 안 함과 같게).
// - 마당 "남기기": 다시 실패 → 3절 "네트워크 끊김" 줄(띠 "남기지 못했어요. 다시 남겨 주세요.", 글 그대로). 로그인 시트 없음.
// - 공개 후 읽기 시트 "이미 답을 남겼다면 로그인": 로그인함 → 시트 없이 마당을 로그인한 사람으로(토스트 없음), 401 → 로그인 시트,
//   다시 실패 → 1-A "마당을 본 뒤 네트워크 끊김"(토스트 + "다시 시도"). 로그인 시트 없음.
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
  type FailMode,
} from "./helpers";
import {
  YARD_PATH,
  readSheet,
  readTree,
  outsiderTree,
} from "../flow-03/helpers";
import { ME, SEEN_AT, standardSeeds } from "../flow-03/fake-api";
import {
  installReadSheetApi,
  loggedInToast,
  loginLink,
  loginSheet,
  phoneLogin as sheetPhoneLogin,
  watchLoginToast,
} from "../read-sheet-login/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MODES: FailMode[] = ["cut", "503"];
const modeId = (m: FailMode) => (m === "cut" ? "cut" : "server_error");
/** 3절 글쓰기 띠(flow-02 helpers LEAVE_FAILED와 같은 글) */
const LEAVE_FAILED = /남기지 못했어요\.\s*다시 남겨 주세요\./;
/** 1-A 마당을 본 뒤 끊김 토스트의 "다시 시도"(flow-01b helpers retryButton과 같은 이름 규칙) */
const toastRetry = (p: Page) =>
  p
    .getByRole("button", { name: /^다시 시도/ })
    .or(p.getByRole("link", { name: /^다시 시도/ }));

test.describe("recheck also fails (contract 12, flows 1-C table)", () => {
  for (const mode of MODES) {
    test(`yard_leave_when_recheck_also_${modeId(mode)}_shows_the_leave_failed_band_without_login_sheet`, async ({
      page,
    }) => {
      const api = await installSharedApi(page.context(), {
        loggedIn: true,
        seasons: [{}],
      });
      serveLeaveAnswer(api);
      const tracker = trackApi(page);
      const fail = await failNext(page, "/auth/me", mode, 2);
      const yard = `/i/${api.season.invite_code}`;
      await page.goto(yard);
      await expect(tree(page)).toBeVisible();
      await expect.poll(() => fail.failed()).toBe(1);
      await settle(page, tracker);
      await expect(meInYard(page)).toHaveCount(0);
      await tree(page).click({ force: true });
      await expect(questionSheet(page)).toBeVisible();
      await questionSheet(page)
        .getByRole("button", { name: /, 쓰기$/ })
        .first()
        .click();
      await expect(paper(page)).toBeEditable();
      const body = "다시 확인도 끊긴 글";
      await paper(page).fill(body);
      await leaveButton(page).click();
      await expect.poll(() => fail.failed()).toBe(2);
      await expect(page.getByText(LEAVE_FAILED).first()).toBeVisible();
      await expect(phoneLogin(page)).toHaveCount(0);
      await expect(paper(page)).toHaveValue(body);
      expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
      expect(pathname(page)).toBe(yard);
    });

    test(`first_address_login_when_recheck_also_${modeId(mode)}_opens_the_login_sheet`, async ({
      page,
    }) => {
      await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
      const fail = await failNext(page, "/auth/me", mode, 2);
      await page.goto("/");
      await expect.poll(() => fail.failed()).toBe(1);
      await expectFirstAddress(page);
      await phoneLogin(page).click();
      await expect.poll(() => fail.failed()).toBe(2);
      await expect(
        page.getByLabel("휴대폰 번호", { exact: true }),
      ).toBeVisible();
      expect(pathname(page)).toBe("/");
    });
  }
});

test.describe("read sheet login link after a failed check (contract 12, flows 1-C table)", () => {
  /** 이 시즌 함께한 사람(연출 본 기록 있음)이 로그인한 브라우저. 첫 세션 확인이 실패해 로그인 전 모습의 공개 후 마당과 읽기 시트 */
  async function readSheetAfterFailedCheck(page: Page, times: number) {
    const api = await installReadSheetApi(page, {
      loggedIn: true,
      nickname: ME,
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    const fail = await failNext(page, "/auth/me", "cut", times);
    const toasts = await watchLoginToast(page);
    await page.goto(YARD_PATH);
    await expect.poll(() => fail.failed()).toBe(1);
    await expect(outsiderTree(page)).toBeVisible();
    await outsiderTree(page).click({ force: true });
    await expect(readSheet(page)).toBeVisible();
    await expect(loginLink(readSheet(page))).toBeVisible();
    return { api, fail, toasts };
  }

  test("read_sheet_login_after_failed_check_shows_the_logged_in_yard_without_sheet_or_toast_when_logged_in", async ({
    page,
  }) => {
    const { api, toasts } = await readSheetAfterFailedCheck(page, 1);
    const checksBefore = api.callsTo("GET /auth/me").length;
    await loginLink(readSheet(page)).click();
    await expect
      .poll(() => api.callsTo("GET /auth/me").length)
      .toBe(checksBefore + 1);
    await expect(readTree(page)).toBeVisible();
    await expect(sheetPhoneLogin(loginSheet(page))).toHaveCount(0);
    await expect(loggedInToast(page)).toHaveCount(0);
    expect(toasts()).toBe(0);
  });

  test("read_sheet_login_after_failed_check_opens_login_sheet_when_recheck_is_401", async ({
    page,
  }) => {
    const { api } = await readSheetAfterFailedCheck(page, 1);
    api.loggedIn = false;
    await loginLink(readSheet(page)).click();
    await expect(sheetPhoneLogin(loginSheet(page))).toBeVisible();
  });

  test("read_sheet_login_when_recheck_also_fails_shows_toast_with_retry_and_no_login_sheet", async ({
    page,
  }) => {
    const { fail } = await readSheetAfterFailedCheck(page, 2);
    await loginLink(readSheet(page)).click();
    await expect.poll(() => fail.failed()).toBe(2);
    await expect(toastRetry(page).first()).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: /\S/ }).first(),
    ).toBeVisible();
    await expect(sheetPhoneLogin(page.getByRole("dialog"))).toHaveCount(0);
  });
});
