// 계약 12·13 명확화(6afd75e, PM 12-20)와 남은 싼 줄.
// 12 "20초 뒤 늦은 응답의 화면": 웹 첫 주소는 상태를 따른다(in이면 시즌 탭). 오류 상태를 보이는 다른 화면은 상태가 in이 되어도
//    "다시 시도하기"를 누를 때까지 오류 상태를 둔다. 상태가 out(401)이 되면 웹 첫 주소로 간다. 20초는 setTimeout 계열 시계(page.clock).
// 12 확인 실패: 로그아웃 알림을 보내지 않는다(다른 탭은 그대로). flows 1-C "세션 확인 실패 × 화면" 표 계정 삭제 줄,
//    "오류 상태 × 다른 탭에서 로그인" 줄(세션을 다시 확인한다, 로그인함 → 그 화면을 불러온다).
// 13 명확화: 로그아웃이 이 마당의 동작이 보낸 요청의 401이면 그 동작의 규칙이 먼저다. 글쓰기는 닫지 않고(쓰던 글은 남는다) 로그인 시트를 연다.
import { expect, test, type Page } from "@playwright/test";
import {
  API_ORIGIN,
  draftKeys,
  endSession,
  expectFirstAddress,
  failNext,
  hang,
  installSharedApi,
  leaveButton,
  logoutRow,
  meInYard,
  NOW,
  OWNER_NICKNAME,
  paper,
  pathname,
  phoneLogin,
  questionSheet,
  retry,
  serveEmptyDiary,
  settle,
  tab,
  trackApi,
  tree,
} from "./helpers";
import { loginByPhone } from "../auth-late-check/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const WAIT_MS = 20_000;

/** 시계를 가짜로 두고 GET /auth/me를 붙잡은 채 `where`를 연 뒤 20초를 흘린다 */
async function timedOutCheck(page: Page, where: string) {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    seasons: [{}],
  });
  serveEmptyDiary(api);
  await page.clock.install({ time: NOW });
  const h = await hang(page, "/auth/me");
  await page.goto(where);
  await h.arrived;
  await page.clock.runFor(WAIT_MS);
  return { api, h };
}

/** 붙잡은 확인을 놓고 그 응답(200이면 이어지는 GET /me/profile도)이 탭에 닿을 때까지 */
async function releaseLateCheck(
  page: Page,
  h: { release: () => Promise<void> },
  expectProfile: boolean,
) {
  const me = page.waitForResponse((r) => r.url() === `${API_ORIGIN}/auth/me`);
  const profile = expectProfile
    ? page.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/profile`)
    : null;
  await h.release();
  await (await me).finished();
  if (profile) await (await profile).finished();
  // 응답이 화면에 반영될 차례(가짜 시계의 타이머·그리기를 돌린다)
  await page.clock.runFor(100);
}

test.describe("late response after the 20s check timeout (contract 12, 6afd75e)", () => {
  test("diary_error_state_stays_after_late_200_until_try_again_then_loads", async ({
    page,
  }) => {
    const { api, h } = await timedOutCheck(page, "/diary");
    await expect(retry(page).first()).toBeVisible();
    await releaseLateCheck(page, h, true);
    await page.clock.runFor(1_000);
    // 상태가 in이 되어도 다시 시도하기를 누를 때까지 오류 상태 그대로
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/diary");
    expect(api.callsTo("GET /me/diary")).toHaveLength(0);
    await retry(page).first().click();
    await expect
      .poll(() => api.callsTo("GET /me/diary").length)
      .toBeGreaterThan(0);
    await expect(retry(page)).toHaveCount(0);
    expect(pathname(page)).toBe("/diary");
  });

  test("diary_error_state_goes_to_web_first_address_on_late_401", async ({
    page,
  }) => {
    const { api, h } = await timedOutCheck(page, "/diary");
    await expect(retry(page).first()).toBeVisible();
    // 붙잡은 요청은 놓을 때 서버에 닿는다: 그 사이 세션이 끝나 401
    endSession(api);
    await releaseLateCheck(page, h, false);
    await expectFirstAddress(page);
    await expect(retry(page)).toHaveCount(0);
  });

  test("first_address_after_timeout_goes_to_season_tab_on_late_200", async ({
    page,
  }) => {
    const { h } = await timedOutCheck(page, "/");
    await expect(phoneLogin(page)).toBeVisible();
    await releaseLateCheck(page, h, true);
    await expect.poll(() => pathname(page)).toBe("/seasons");
  });
});

test.describe("check failure leftovers (contract 12, flows 1-C)", () => {
  test("check_failure_in_one_tab_does_not_log_out_another_tab", async ({
    context,
  }) => {
    await installSharedApi(context, { loggedIn: true, seasons: [{}] });
    const b = await context.newPage();
    const bTracker = trackApi(b);
    await b.goto("/more");
    await expect(logoutRow(b)).toBeVisible();
    await settle(b, bTracker);
    const a = await context.newPage();
    const aTracker = trackApi(a);
    const fail = await failNext(a, "/auth/me", "cut");
    await a.goto("/seasons");
    await expect.poll(() => fail.failed()).toBe(1);
    await settle(a, aTracker);
    await b.bringToFront();
    await settle(b, bTracker);
    expect(pathname(b)).toBe("/more");
    await expect(logoutRow(b)).toBeVisible();
    await expect(
      b.getByText(OWNER_NICKNAME, { exact: true }).first(),
    ).toBeVisible();
    expect(bTracker.navigations.filter((p) => p === "/")).toEqual([]);
  });

  for (const mode of ["cut", "503"] as const) {
    test(`more_delete_check_${mode === "cut" ? "cut" : "server_error"}_shows_its_error_state_and_stays_on_its_address`, async ({
      page,
    }) => {
      await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
      const tracker = trackApi(page);
      const fail = await failNext(page, "/auth/me", mode);
      await page.goto("/more/delete");
      await expect.poll(() => fail.failed()).toBe(1);
      await expect(retry(page).first()).toBeVisible();
      await settle(page, tracker);
      expect(pathname(page)).toBe("/more/delete");
      expect(tracker.navigations.filter((p) => p === "/")).toEqual([]);
      await expect(phoneLogin(page)).toHaveCount(0);
    });
  }

  test("seasons_error_state_loads_when_another_tab_logs_in", async ({
    context,
  }) => {
    const api = await installSharedApi(context, {
      loggedIn: false,
      nickname: OWNER_NICKNAME,
      isNewUser: false,
      seasons: [{}],
    });
    const a = await context.newPage();
    const tracker = trackApi(a);
    const fail = await failNext(a, "/auth/me", "cut");
    await a.goto("/seasons");
    await expect.poll(() => fail.failed()).toBe(1);
    await expect(retry(a).first()).toBeVisible();
    await settle(a, tracker);
    const b = await context.newPage();
    await b.goto("/");
    await expect(phoneLogin(b)).toBeVisible();
    await loginByPhone(b);
    await a.bringToFront();
    await expect(
      a.getByText(api.season.title, { exact: true }).first(),
    ).toBeVisible();
    await expect(retry(a)).toHaveCount(0);
    expect(pathname(a)).toBe("/seasons");
    await expect(tab(a, "더보기")).toBeVisible();
  });
});

test.describe("yard action 401 keeps the writer and opens login sheet (contract 13, 6afd75e)", () => {
  test("leave_401_in_yard_keeps_the_writer_open_with_its_text_and_opens_login_sheet", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    const tracker = trackApi(page);
    const yard = `/i/${api.season.invite_code}`;
    await page.goto(yard);
    await expect(meInYard(page)).toBeVisible();
    await settle(page, tracker);
    await tree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    await questionSheet(page)
      .getByRole("button", { name: /, 쓰기$/ })
      .first()
      .click();
    await expect(paper(page)).toBeEditable();
    const body = "로그인한 채 쓰던 글";
    await paper(page).fill(body);
    await expect.poll(() => draftKeys(page)).toHaveLength(1);
    endSession(api);
    await leaveButton(page).click();
    await expect(phoneLogin(page)).toBeVisible();
    // 글쓰기는 닫히지 않고 글이 그대로, 쓰던 글도 기기에 남는다
    await expect(paper(page)).toHaveCount(1);
    await expect(paper(page)).toHaveValue(body);
    expect(await draftKeys(page)).toHaveLength(1);
    expect(pathname(page)).toBe(yard);
    // 로그인 시트를 닫으면 글쓰기가 그대로 보인다
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "닫기", exact: true })
      .click();
    await expect(phoneLogin(page)).toHaveCount(0);
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(body);
  });
});
