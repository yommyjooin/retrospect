// 앞 확인의 실패를 이미 한 화면이 받았으면 다음 화면은 새로 확인한다(#609 QA 4차, 계약 web-client-auth.md 2-2 12와 적용 줄).
// 12: "다시 시도하기"·로그인이 필요한 화면은 세션 확인부터 한다. 실패한 확인 결과를 다음 화면이 그대로 받아 오류 상태를 보이지 않는다.
// 순서: /seasons의 첫 GET /auth/me를 끊는다 → 오류 상태 → 아래 탭으로 다른 화면(다음 GET /auth/me는 200) → 그 화면이 열린다.
// 갈래 지키기(CI 경쟁): 첫 화면의 모듈(JS)이 확인 실패 응답보다 늦게 붙어도 그 화면은 오류 상태를 보인다.
import { expect, test, type Route } from "@playwright/test";
import {
  OWNER_NICKNAME,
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

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEXT = [
  { id: "diary", tab: "다이어리" as const, where: "/diary" },
  { id: "more", tab: "더보기" as const, where: "/more" },
];

test.describe("next screen after a failed check checks again (contract 12)", () => {
  for (const n of NEXT) {
    test(`after_seasons_check_failure_tab_to_${n.id}_checks_again_and_opens_${n.id}`, async ({
      page,
    }) => {
      const api = await installSharedApi(page.context(), {
        loggedIn: true,
        seasons: [{}],
      });
      serveEmptyDiary(api);
      const tracker = trackApi(page);
      const fail = await failNext(page, "/auth/me", "cut");
      await page.goto("/seasons");
      await expect.poll(() => fail.failed()).toBe(1);
      await expect(retry(page).first()).toBeVisible();
      await settle(page, tracker);
      const checksBefore = api.callsTo("GET /auth/me").length;
      await tab(page, n.tab).click();
      await expect.poll(() => pathname(page)).toBe(n.where);
      await expect
        .poll(() => api.callsTo("GET /auth/me").length)
        .toBe(checksBefore + 1);
      await settle(page, tracker);
      expect(pathname(page)).toBe(n.where);
      await expect(retry(page)).toHaveCount(0);
      await expect(phoneLogin(page)).toHaveCount(0);
      if (n.id === "diary") {
        await expect
          .poll(() => api.callsTo("GET /me/diary").length)
          .toBeGreaterThan(0);
      } else {
        await expect(logoutRow(page)).toBeVisible();
        await expect(
          page.getByText(OWNER_NICKNAME, { exact: true }).first(),
        ).toBeVisible();
      }
    });
  }

  test("seasons_screen_attached_after_the_failed_check_still_shows_its_error_state", async ({
    page,
  }) => {
    await installSharedApi(page.context(), { loggedIn: true, seasons: [{}] });
    const tracker = trackApi(page);
    const fail = await failNext(page, "/auth/me", "cut");
    // 화면 모듈(SvelteKit nodes/N.js, N ≥ 2: 0·1은 뿌리 레이아웃·오류 화면)을 확인 실패가 닿을 때까지 붙잡는다
    const held: Route[] = [];
    let holding = true;
    await page.route(
      /\/_app\/immutable\/nodes\/(\d+)\.[^/]*\.js$/,
      async (route) => {
        const m = /nodes\/(\d+)\./.exec(route.request().url());
        if (holding && m && Number(m[1]) >= 2) held.push(route);
        else await route.fallback();
      },
    );
    await page.goto("/seasons", { waitUntil: "commit" });
    await expect
      .poll(() => fail.failed(), {
        message: "화면 모듈을 붙잡은 채 확인이 실패하지 않았다",
      })
      .toBe(1);
    expect(held.length, "확인 실패 전에 화면 모듈이 붙잡혔다").toBeGreaterThan(
      0,
    );
    holding = false;
    for (const r of held.splice(0)) await r.fallback();
    await expect(retry(page).first()).toBeVisible();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/seasons");
    expect(tracker.navigations.filter((p) => p === "/")).toEqual([]);
    await expect(phoneLogin(page)).toHaveCount(0);
  });
});
