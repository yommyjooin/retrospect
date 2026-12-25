// 받은 확인 실패 뒤의 다음 화면은 새로 확인한다(#609 QA 5차, 계약 web-client-auth.md 2-2 12와 적용 줄 716560e).
// 적용 줄: settleSession()은 앞 확인이 실패였으면 새로 확인한다. 예외는 앱 시작 때 아무 화면도 기다리지 않은 첫 확인의
// 아직 받지 않은 실패 하나뿐이다. 화면이 기다린 확인과 recheckSession으로 시작한 확인(다시 시도하기, 시트 전 다시 확인,
// 다른 탭 로그인)의 실패는 늘 받은 것이다. 같은 확인의 실패가 두 번 와도(20초 시간 초과 뒤 늦은 끊김) 받은 것을 되돌리지 않는다.
// 기대는 모두 같다: 다음 화면이 열릴 때 GET /auth/me가 정확히 1번 더 서버에 닿고(200), 그 화면이 오류 상태 없이 열린다.
// 끊긴 요청은 서버에 닿기 전에 끊으므로 api.callsTo에 남지 않는다(helpers.ts failNext).
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  API_ORIGIN,
  NOW,
  OWNER_NICKNAME,
  expectFirstAddress,
  failNext,
  installSharedApi,
  logoutRow,
  pathname,
  phoneLogin,
  retry,
  serveEmptyDiary,
  settle,
  tab,
  trackApi,
} from "./helpers";
import type { FakeApi } from "../flow-04/fake-api";
import { loginByPhone } from "../auth-late-check/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function seasonsApi(page: Page): Promise<FakeApi> {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    seasons: [{}],
  });
  serveEmptyDiary(api);
  return api;
}

/** 다이어리가 오류 상태 없이 열렸다(불러오기 요청이 갔다) */
async function expectDiaryOpen(page: Page, api: FakeApi): Promise<void> {
  await expect.poll(() => pathname(page)).toBe("/diary");
  await expect
    .poll(() => api.callsTo("GET /me/diary").length)
    .toBeGreaterThan(0);
  await expect(retry(page)).toHaveCount(0);
  await expect(phoneLogin(page)).toHaveCount(0);
}

/**
 * 이 탭의 다음 GET /auth/me 하나를 서버에 닿기 전에 붙잡는다. 놓을 때 끊는다(route.abort).
 * helpers.ts의 hang은 놓을 때 서버로 보낸다. 여기서는 20초 뒤 같은 확인의 늦은 끊김을 만든다.
 */
async function hangThenCut(
  page: Page,
): Promise<{ arrived: Promise<void>; cut: () => Promise<void> }> {
  let held: Route | undefined;
  let used = false;
  let arrive!: () => void;
  const arrived = new Promise<void>((r) => (arrive = r));
  await page.route(`${API_ORIGIN}/auth/me`, async (r: Route) => {
    if (r.request().method() !== "GET" || used) {
      await r.fallback();
      return;
    }
    used = true;
    held = r;
    arrive();
  });
  return {
    arrived,
    cut: async () => {
      if (!held) throw new Error("붙잡은 GET /auth/me가 없다");
      const failed = page.waitForEvent(
        "requestfailed",
        (q) => q.url() === `${API_ORIGIN}/auth/me`,
      );
      await held.abort("internetdisconnected");
      await failed;
    },
  };
}

test.describe("a seen check failure makes the next screen check again (contract 12, 716560e)", () => {
  test("after_try_again_also_fails_on_seasons_tab_to_diary_checks_again_and_opens_diary", async ({
    page,
  }) => {
    const api = await seasonsApi(page);
    const tracker = trackApi(page);
    const fail = await failNext(page, "/auth/me", "cut", 2);
    await page.goto("/seasons");
    await expect.poll(() => fail.failed()).toBe(1);
    await expect(retry(page).first()).toBeVisible();
    await settle(page, tracker);
    // "다시 시도하기"(recheckSession으로 시작한 확인)도 끊긴다: 그 실패는 받은 것이다
    await retry(page).first().click();
    await expect.poll(() => fail.failed()).toBe(2);
    await expect(retry(page).first()).toBeVisible();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/seasons");
    const checksBefore = api.callsTo("GET /auth/me").length;
    await tab(page, "다이어리").click();
    await expect.poll(() => pathname(page)).toBe("/diary");
    await expect
      .poll(() => api.callsTo("GET /auth/me").length, {
        message: "다이어리가 열릴 때 새로 확인하지 않았다",
      })
      .toBe(checksBefore + 1);
    await settle(page, tracker);
    expect(api.callsTo("GET /auth/me")).toHaveLength(checksBefore + 1);
    await expectDiaryOpen(page, api);
  });

  test("late_cut_of_the_timed_out_seasons_check_does_not_undo_seen_and_diary_checks_again", async ({
    page,
  }) => {
    const api = await seasonsApi(page);
    await page.clock.install({ time: NOW });
    const h = await hangThenCut(page);
    await page.goto("/seasons");
    await h.arrived;
    await page.clock.runFor(20_000);
    // 화면이 기다린 확인이 20초로 실패했다: 그 실패는 받은 것이다
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/seasons");
    // 같은 확인의 늦은 끊김(두 번째 실패)
    await h.cut();
    await page.clock.runFor(100);
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/seasons");
    const checksBefore = api.callsTo("GET /auth/me").length;
    expect(checksBefore, "붙잡은 확인은 서버에 닿지 않았다").toBe(0);
    await tab(page, "다이어리").click();
    await expect.poll(() => pathname(page)).toBe("/diary");
    await expect
      .poll(() => api.callsTo("GET /auth/me").length, {
        message: "다이어리가 열릴 때 새로 확인하지 않았다",
      })
      .toBe(checksBefore + 1);
    await expectDiaryOpen(page, api);
    expect(api.callsTo("GET /auth/me")).toHaveLength(checksBefore + 1);
  });

  test("diary_check_failing_after_seasons_failure_then_tab_to_more_checks_again_and_opens_more", async ({
    page,
  }) => {
    const api = await seasonsApi(page);
    const tracker = trackApi(page);
    const fail = await failNext(page, "/auth/me", "cut", 2);
    await page.goto("/seasons");
    await expect.poll(() => fail.failed()).toBe(1);
    await expect(retry(page).first()).toBeVisible();
    await settle(page, tracker);
    // 다이어리가 새로 확인하고(화면이 기다린 확인) 그 확인도 끊긴다
    await tab(page, "다이어리").click();
    await expect.poll(() => pathname(page)).toBe("/diary");
    await expect.poll(() => fail.failed()).toBe(2);
    await expect(retry(page).first()).toBeVisible();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/diary");
    const checksBefore = api.callsTo("GET /auth/me").length;
    await tab(page, "더보기").click();
    await expect.poll(() => pathname(page)).toBe("/more");
    await expect
      .poll(() => api.callsTo("GET /auth/me").length, {
        message: "더보기가 열릴 때 새로 확인하지 않았다",
      })
      .toBe(checksBefore + 1);
    await settle(page, tracker);
    expect(api.callsTo("GET /auth/me")).toHaveLength(checksBefore + 1);
    expect(pathname(page)).toBe("/more");
    await expect(retry(page)).toHaveCount(0);
    await expect(phoneLogin(page)).toHaveCount(0);
    await expect(logoutRow(page)).toBeVisible();
    await expect(
      page.getByText(OWNER_NICKNAME, { exact: true }).first(),
    ).toBeVisible();
  });

  test("after_login_recheck_fails_on_first_address_the_next_screen_checks_again", async ({
    page,
  }) => {
    const api = await seasonsApi(page);
    const tracker = trackApi(page);
    const fail = await failNext(page, "/auth/me", "cut", 2);
    await page.goto("/");
    await expect.poll(() => fail.failed()).toBe(1);
    await expectFirstAddress(page);
    await settle(page, tracker);
    // "로그인": 시트 전 다시 확인(recheckSession)도 끊긴다
    await phoneLogin(page).click();
    await expect.poll(() => fail.failed()).toBe(2);
    await settle(page, tracker);
    expect(pathname(page)).toBe("/");
    // 시트가 열렸으면 닫는다(닫히는지는 이 시험이 보지 않는다)
    if ((await page.getByRole("dialog").count()) > 0) {
      await page.keyboard.press("Escape");
      await settle(page, tracker);
    }
    const checksBefore = api.callsTo("GET /auth/me").length;
    // 웹 첫 주소에는 다이어리로 가는 단추가 없다. 앱 안 링크(SvelteKit이 가로채는 <a>)로 문서를 다시 읽지 않고 간다
    await page.evaluate(() => {
      (window as unknown as { __sameDoc609?: boolean }).__sameDoc609 = true;
      const a = document.createElement("a");
      a.href = "/diary";
      a.textContent = "diary";
      (document.querySelector("body > div") ?? document.body).appendChild(a);
      a.click();
    });
    await expect.poll(() => pathname(page)).toBe("/diary");
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __sameDoc609?: boolean }).__sameDoc609 ===
          true,
      ),
      "문서를 다시 읽지 않았다(앱 안 이동)",
    ).toBe(true);
    await expect
      .poll(() => api.callsTo("GET /auth/me").length, {
        message: "다이어리가 열릴 때 새로 확인하지 않았다",
      })
      .toBe(checksBefore + 1);
    await settle(page, tracker);
    await expectDiaryOpen(page, api);
  });
});

/** 이 탭에서 서버에 닿아 답을 받은 GET /auth/me 수(끊은 요청은 requestfailed라 세지 않는다). 다른 탭의 확인과 가른다 */
function countChecks(page: Page): () => number {
  let n = 0;
  page.on("requestfinished", (r) => {
    if (r.method() === "GET" && r.url() === `${API_ORIGIN}/auth/me`) n += 1;
  });
  return () => n;
}

test.describe("more seen check failures (contract 12 apply line, QA 6th)", () => {
  test("after_other_tab_login_recheck_also_fails_tab_to_diary_checks_again_and_opens_diary", async ({
    context,
  }) => {
    const api = await installSharedApi(context, {
      loggedIn: false,
      nickname: OWNER_NICKNAME,
      isNewUser: false,
      seasons: [{}],
    });
    serveEmptyDiary(api);
    const a = await context.newPage();
    const tracker = trackApi(a);
    const checksOfA = countChecks(a);
    const fail = await failNext(a, "/auth/me", "cut", 2);
    await a.goto("/seasons");
    await expect.poll(() => fail.failed()).toBe(1);
    await expect(retry(a).first()).toBeVisible();
    await settle(a, tracker);
    // 다른 탭이 로그인한다: 이 탭은 알림을 받고 다시 확인(recheckSession)하는데 그 확인도 끊긴다
    const b = await context.newPage();
    const trackerB = trackApi(b);
    await b.goto("/");
    await expect(phoneLogin(b)).toBeVisible();
    await loginByPhone(b);
    await settle(b, trackerB);
    await a.bringToFront();
    await expect
      .poll(() => fail.failed(), {
        message: "다른 탭 로그인 뒤 이 탭이 다시 확인하지 않았다",
      })
      .toBe(2);
    await settle(a, tracker);
    expect(pathname(a)).toBe("/seasons");
    await expect(retry(a).first()).toBeVisible();
    const before = checksOfA();
    expect(before, "이 탭의 확인은 모두 끊겼다").toBe(0);
    await tab(a, "다이어리").click();
    await expect.poll(() => pathname(a)).toBe("/diary");
    await expect
      .poll(() => checksOfA(), {
        message: "다이어리가 열릴 때 새로 확인하지 않았다",
      })
      .toBe(before + 1);
    await settle(a, tracker);
    expect(checksOfA()).toBe(before + 1);
    await expectDiaryOpen(a, api);
  });

  test("late_cut_of_the_first_check_timed_out_before_any_screen_does_not_undo_seen_and_diary_checks_again", async ({
    page,
  }) => {
    const api = await seasonsApi(page);
    // 화면 모듈(SvelteKit nodes/N.js, N >= 2: 0·1은 뿌리 레이아웃·오류 화면)을 첫 확인이 20초를 넘길 때까지 붙잡는다
    const heldNodes: Route[] = [];
    let holding = true;
    await page.route(
      /\/_app\/immutable\/nodes\/(\d+)\.[^/]*\.js$/,
      async (route) => {
        const m = /nodes\/(\d+)\./.exec(route.request().url());
        if (holding && m && Number(m[1]) >= 2) heldNodes.push(route);
        else await route.fallback();
      },
    );
    await page.clock.install({ time: NOW });
    const h = await hangThenCut(page);
    await page.goto("/seasons", { waitUntil: "commit" });
    await h.arrived;
    await expect
      .poll(() => heldNodes.length, {
        message: "첫 확인을 보낸 뒤 화면 모듈이 붙잡히지 않았다",
      })
      .toBeGreaterThan(0);
    // 1. 아무 화면도 붙기 전에 첫 확인이 20초를 넘긴다
    await page.clock.runFor(20_000);
    await expect(retry(page)).toHaveCount(0);
    // 2. 늦게 붙은 첫 화면이 그 실패를 받아 오류 상태를 보인다(예외 갈래)
    holding = false;
    for (const r of heldNodes.splice(0)) await r.fallback();
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/seasons");
    // 3. 같은 확인의 늦은 끊김(두 번째 실패)
    await h.cut();
    await page.clock.runFor(100);
    await expect(retry(page).first()).toBeVisible();
    expect(pathname(page)).toBe("/seasons");
    const before = api.callsTo("GET /auth/me").length;
    expect(before, "붙잡은 확인은 서버에 닿지 않았다").toBe(0);
    // 4. 다음 화면은 새로 확인한다
    await tab(page, "다이어리").click();
    await expect.poll(() => pathname(page)).toBe("/diary");
    await expect
      .poll(() => api.callsTo("GET /auth/me").length, {
        message: "다이어리가 열릴 때 새로 확인하지 않았다",
      })
      .toBe(before + 1);
    await expectDiaryOpen(page, api);
    expect(api.callsTo("GET /auth/me")).toHaveLength(before + 1);
  });
});
