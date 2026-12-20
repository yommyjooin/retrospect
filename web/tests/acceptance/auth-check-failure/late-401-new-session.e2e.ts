// 새 세션 뒤에 온 옛 요청의 401은 상태도 바꾸지 않는다(#612, 계약 web-client-auth.md 2-2 15 끝 문장, fec328d).
// 15: 그 요청을 보낸 뒤 새 세션이 생겼으면(로그아웃 뒤 다른 계정·같은 계정으로 다시 로그인) 그 401은 옛 세션 것이다. 상태를 바꾸지 않는다.
// 순서: 이 탭이 시즌 탭을 연다(세션 확인 200). 목록 요청을 서버에 닿기 전에 붙잡는다. 이 탭에서 로그아웃하고 다시 로그인한다.
// 붙잡은 요청에 401로 답한다(옛 세션 쿠키라 서버가 거절함). 로그인 상태 그대로: 시즌 탭·더보기가 "/"로 가지 않고 닉네임이 보인다.
import { expect, test } from "@playwright/test";
import {
  OWNER_NICKNAME,
  delayRequests,
  installSharedApi,
  logoutFromMore,
  logoutRow,
  pathname,
  phoneLogin,
  serveEmptyDiary,
  settle,
  tab,
  trackApi,
} from "./helpers";
import { loginByPhone } from "../auth-late-check/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test("late_401_of_a_request_sent_before_logout_and_login_again_keeps_the_new_session", async ({
  page,
}) => {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    nickname: OWNER_NICKNAME,
    isNewUser: false,
    seasons: [{}],
  });
  const tracker = trackApi(page);
  const delayed = await delayRequests(
    page,
    (m, p) => m === "GET" && p === "/seasons",
  );
  await page.goto("/seasons");
  await delayed.arrived;
  delayed.stop();
  // 이 탭에서 로그아웃 → 웹 첫 주소 → 다시 로그인 → 시즌 탭(새 세션)
  await tab(page, "더보기").click();
  await expect(logoutRow(page)).toBeVisible();
  await logoutFromMore(page);
  await expect(phoneLogin(page)).toBeVisible();
  await loginByPhone(page);
  await expect(
    page.getByText(api.season.title, { exact: true }).first(),
  ).toBeVisible();
  // 옛 세션이 보낸 목록 요청의 늦은 401
  const late = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/seasons" && r.status() === 401,
  );
  await delayed.answerAll(401);
  await late;
  await settle(page, tracker);
  expect(pathname(page)).toBe("/seasons");
  await expect(phoneLogin(page)).toHaveCount(0);
  // 상태가 로그인 그대로: 더보기에 닉네임과 로그아웃 줄
  await tab(page, "더보기").click();
  await expect.poll(() => pathname(page)).toBe("/more");
  await expect(logoutRow(page)).toBeVisible();
  await expect(
    page.getByText(OWNER_NICKNAME, { exact: true }).first(),
  ).toBeVisible();
  await settle(page, tracker);
  expect(pathname(page)).toBe("/more");
});

test("late_401_of_a_diary_request_sent_before_leaving_logout_and_login_again_keeps_the_new_session", async ({
  page,
}) => {
  await installSharedApi(page.context(), {
    loggedIn: true,
    nickname: OWNER_NICKNAME,
    isNewUser: false,
    seasons: [{}],
  }).then(serveEmptyDiary);
  const tracker = trackApi(page);
  const delayed = await delayRequests(
    page,
    (m, p) => m === "GET" && p === "/me/diary",
  );
  await page.goto("/diary");
  await delayed.arrived;
  delayed.stop();
  // 다이어리를 떠나 더보기에서 로그아웃 → 웹 첫 주소 → 같은 계정으로 다시 로그인 → 시즌 탭(새 세션)
  await tab(page, "더보기").click();
  await expect(logoutRow(page)).toBeVisible();
  await logoutFromMore(page);
  await expect(phoneLogin(page)).toBeVisible();
  await loginByPhone(page);
  // 옛 세션이 보낸 다이어리 요청의 늦은 401
  const late = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/me/diary" && r.status() === 401,
  );
  await delayed.answerAll(401);
  await late;
  await settle(page, tracker);
  expect(pathname(page)).toBe("/seasons");
  await expect(phoneLogin(page)).toHaveCount(0);
  await tab(page, "더보기").click();
  await expect.poll(() => pathname(page)).toBe("/more");
  await expect(logoutRow(page)).toBeVisible();
  await expect(
    page.getByText(OWNER_NICKNAME, { exact: true }).first(),
  ).toBeVisible();
  await settle(page, tracker);
  expect(pathname(page)).toBe("/more");
});

test("late_401_of_a_diary_season_request_sent_before_leaving_logout_and_login_again_keeps_the_new_session", async ({
  page,
}) => {
  const api = await installSharedApi(page.context(), {
    loggedIn: true,
    nickname: OWNER_NICKNAME,
    isNewUser: false,
    seasons: [{}],
  });
  serveEmptyDiary(api);
  const tracker = trackApi(page);
  const delayed = await delayRequests(page);
  await page.goto(`/diary/${api.season.id}`);
  await delayed.arrived;
  delayed.stop();
  const heldPaths = delayed.paths();
  // 같은 문서 안에서(앱 안 링크) 더보기로 떠난다 → 로그아웃 → 웹 첫 주소 → 같은 계정으로 다시 로그인 → 시즌 탭(새 세션)
  await page.evaluate(() => {
    const el = document.createElement("a");
    el.href = "/more";
    el.id = "go-612-diary";
    el.textContent = "go-612-diary";
    (document.querySelector("main") ?? document.body).appendChild(el);
    // 불러오는 중 화면이 링크를 덮어 누를 수 없어 DOM click으로 누른다(앱 라우터가 같은 문서 안에서 옮긴다)
    el.click();
  });
  await expect.poll(() => pathname(page)).toBe("/more");
  await expect(logoutRow(page)).toBeVisible();
  await logoutFromMore(page);
  await expect(phoneLogin(page)).toBeVisible();
  await loginByPhone(page);
  // 옛 세션이 보낸 다이어리 시즌 안 요청의 늦은 401
  const late = page.waitForResponse(
    (r) => heldPaths.includes(new URL(r.url()).pathname) && r.status() === 401,
  );
  await delayed.answerAll(401);
  await late;
  await settle(page, tracker);
  expect(pathname(page)).toBe("/seasons");
  await expect(phoneLogin(page)).toHaveCount(0);
  await tab(page, "더보기").click();
  await expect.poll(() => pathname(page)).toBe("/more");
  await expect(logoutRow(page)).toBeVisible();
  await expect(
    page.getByText(OWNER_NICKNAME, { exact: true }).first(),
  ).toBeVisible();
  await settle(page, tracker);
  expect(pathname(page)).toBe("/more");
});
