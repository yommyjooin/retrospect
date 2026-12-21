// 중단된 세션 확인은 아무것도 바꾸지 않는다(#609, 계약 web-client-auth.md 2-2 12 "중단", flows 01-entry 1-C "세션 확인 중단" 줄).
// 12: 페이지를 떠나(문서가 내려감) 세션 확인이 응답 없이 끝나면 상태를 바꾸지 않고, 세션 확인 실패로도 보지 않는다. 화면은 그 결과로 움직이지 않는다.
// 절대 일어나지 않는다: 중단 때문에 로그인이 필요한 화면이 웹 첫 주소로 감.
// #609 원래 증상(#608 trace): /diary의 확인이 끝나기 전에 다른 문서로 떠나면, 떠난 페이지가 replaceState로 /diary 기록을 "/"로 바꿔
// 브라우저 뒤로가 /diary가 아니라 "/"(→ /seasons)로 간다.
// 이 파일은 확인 응답을 붙잡은 채로(확인이 끝나기 전에) 떠난다. 확인을 놓은 뒤 떠나면 중단이 아니다.
import { expect, test, type Page } from "@playwright/test";
import {
  holdNext,
  installSharedApi,
  pathname,
  phoneLogin,
  retry,
  serveEmptyDiary,
  settle,
  trackApi,
} from "./helpers";
import { codeEntryLink } from "../client-reports/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FROM = [
  { id: "diary", where: "/diary" },
  { id: "more", where: "/more" },
  { id: "seasons", where: "/seasons" },
  { id: "azit", where: "/azit" },
];

const HELD = [
  { id: "auth_me", key: "GET /auth/me" as const },
  { id: "profile", key: "GET /me/profile" as const },
];

/** 로그인한 브라우저, 세션 확인 응답을 붙잡은 채 `from`을 연 탭 */
async function openWithHeldCheck(
  page: Page,
  from: string,
  key: "GET /auth/me" | "GET /me/profile",
) {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    seasons: [{}],
  });
  serveEmptyDiary(api);
  const tracker = trackApi(page);
  const held = holdNext(api, key, { page });
  await page.goto(from.replace("{seasonId}", api.season.id));
  expect((await held.arrived).status).toBe(200);
  return { api, tracker, held };
}

test.describe("aborted session check changes nothing (contract 12)", () => {
  for (const f of FROM) {
    for (const h of HELD) {
      test(`leaving_${f.id}_while_${h.id}_check_is_held_then_back_returns_to_${f.id}`, async ({
        page,
      }) => {
        const { api, tracker, held } = await openWithHeldCheck(
          page,
          f.where,
          h.key,
        );
        // 확인이 끝나기 전에 다른 문서로 떠난다(문서가 내려가며 확인이 중단된다)
        const away = `/i/${api.season.invite_code}`;
        await page.goto(away);
        await settle(page, tracker);
        expect(pathname(page)).toBe(away);
        // 떠난 페이지가 기록을 바꾸지 않았다: 뒤로 → 원래 화면
        await page.goBack();
        await settle(page, tracker);
        expect(pathname(page)).toBe(f.where);
        await expect(phoneLogin(page)).toHaveCount(0);
        // 앞으로 → 떠난 곳(기록 두 칸이 그대로)
        await page.goForward();
        await settle(page, tracker);
        expect(pathname(page)).toBe(away);
        held.release();
      });
    }
  }

  // 문서가 살아 있는 채로 요청이 끊기는 중단. WebKit은 떠날 때 문서가 내려가기 전에 fetch를 끊는다(#608 trace).
  // Chromium은 떠날 때 문서와 함께 JS도 내려가 그 순간을 볼 수 없다. 그래서 브라우저 "멈춤"(window.stop: 문서의 진행 중 요청을 끊는다)으로
  // 같은 순간을 만든다. 계약: 중단은 화면을 움직이지 않는다. 이 끝을 확인 실패로 보는지는 이 시험이 정하지 않는다(README 모호한 점 1)
  for (const f of FROM) {
    test(`browser_stopping_the_held_check_on_${f.id}_does_not_go_to_web_first_address`, async ({
      page,
    }) => {
      const { tracker, held } = await openWithHeldCheck(
        page,
        f.where,
        "GET /auth/me",
      );
      const failed = page.waitForEvent(
        "requestfailed",
        (r) => new URL(r.url()).pathname === "/auth/me",
      );
      await page.evaluate(() => window.stop());
      await failed;
      await settle(page, tracker);
      expect(pathname(page)).toBe(f.where);
      expect(tracker.navigations.filter((p) => p === "/")).toEqual([]);
      await expect(phoneLogin(page)).toHaveCount(0);
      held.release();
    });
  }

  test("leaving_diary_while_check_is_held_back_twice_reaches_the_page_before_diary", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: true,
      seasons: [{}],
    });
    serveEmptyDiary(api);
    const tracker = trackApi(page);
    await page.goto("/more");
    await settle(page, tracker);
    const held = holdNext(api, "GET /auth/me", { page });
    await page.goto("/diary");
    expect((await held.arrived).status).toBe(200);
    await page.goto(`/i/${api.season.invite_code}`);
    await settle(page, tracker);
    await page.goBack();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/diary");
    await page.goBack();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/more");
    held.release();
  });

  test("leaving_first_address_while_check_is_held_then_back_shows_first_address_screen", async ({
    page,
  }) => {
    const api = await installSharedApi(page.context(), {
      loggedIn: false,
      seasons: [{}],
    });
    const tracker = trackApi(page);
    const held = holdNext(api, "GET /auth/me", { page });
    await page.goto("/");
    expect((await held.arrived).status).toBe(401);
    const away = `/i/${api.season.invite_code}`;
    await page.goto(away);
    await settle(page, tracker);
    await page.goBack();
    await settle(page, tracker);
    expect(pathname(page)).toBe("/");
    await expect(phoneLogin(page)).toBeVisible();
    await expect(codeEntryLink(page)).toBeVisible();
    await expect(retry(page)).toHaveCount(0);
    held.release();
  });
});
