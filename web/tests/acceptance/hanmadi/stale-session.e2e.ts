// 새 세션 뒤에 온 옛 한마디 요청의 401은 아무것도 하지 않는다(#612, 계약 web-client-auth.md 2-2 15 끝 문장(fec328d)과
// 적용 줄(9370db8): 한마디는 새 세션 뒤 옛 요청의 401을 받으면 아무것도 하지 않는다. 끊김 줄·"쓰지 못했어요"·불러오기 실패 줄·토스트 없음.
// 위 "세션 세대" #485의 "무시").
// 순서: 넘겨보기 카드에서 한마디를 쓰고 "쓰기"를 누른다. POST를 서버에 닿기 전에 붙잡는다. 같은 문서 안에서 더보기로 떠나 로그아웃하고
// 같은 계정으로 다시 로그인한다(새 세션). 붙잡은 POST에 401로 답한다(옛 세션 쿠키라 서버가 거절함).
// 기대: 웹 첫 주소로 가지 않는다, 알림 글(토스트·alert·status)이 새로 생기지 않는다, 상태는 로그인 그대로(더보기에 닉네임).
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { ME } from "../flow-03/fake-api";
import {
  delayRequests,
  logoutRow,
  settle,
  trackApi,
} from "../auth-check-failure/helpers";
import { loginByPhone, logoutFromMore, tab } from "../auth-late-check/helpers";
import { installHanmadi } from "./helpers";
import { flipSurface as s } from "./surface";
import { othersOnGaram } from "./scenarios";
import { POST_COMMENT } from "./fake-comments";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DRAFT = "새 세션 전에 보낸 한마디";

/** 알림 글(role=alert·status, 글이 있음). 로그인 끝 토스트와 넘겨보기 aria-live 문장은 뺀다 */
async function noticeTexts(page: Page): Promise<string[]> {
  const lines = page
    .locator('[role="alert"], [role="status"]')
    .filter({ hasText: /\S/ })
    .filter({ hasNotText: /님의 답\. / })
    .filter({ hasNotText: /^\s*로그인했어요\s*$/ });
  return (await lines.allInnerTexts())
    .map((t) => t.trim())
    .filter((t) => t !== "");
}

test("late_401_of_a_comment_post_sent_before_logout_and_login_again_does_nothing", async ({
  page,
}) => {
  const { api, comments } = await installHanmadi(page, othersOnGaram(), {
    nickname: ME,
  });
  // 이 가짜 서버에 없는 로그아웃·번호 로그인을 계약 모양으로 더한다(auth.md)
  api.on("POST /auth/logout", (_c, a) => {
    a.loggedIn = false;
    return { status: 204 };
  });
  api.on("POST /auth/otp/request", () => ({
    status: 202,
    body: { expires_in: 180, resend_after: 60 },
  }));
  api.on("POST /auth/otp/verify", (c, a) => {
    const b = (c.body ?? {}) as { code?: unknown };
    if (b.code !== "123456")
      return { status: 400, body: { error: "invalid_code" } };
    a.loggedIn = true;
    return {
      status: 200,
      body: {
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        user: { id: a.userId, phone: "+8210****5678", login_method: "phone" },
        is_new_user: false,
      },
      headers: {
        "set-cookie": `__Host-session=TOKEN-${randomUUID().replaceAll("-", "")}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`,
      },
    };
  });
  // 로그인 뒤 가는 시즌 탭의 목록(seasons.md GET /seasons). 없으면 404라 "시즌을 불러오지 못했어요"가 늦은 401과 상관없이 뜬다(#734)
  api.on("GET /seasons", (_c, a) =>
    a.loggedIn
      ? { status: 200, body: { seasons: [], next_cursor: null } }
      : { status: 401, body: { error: "unauthorized" } },
  );
  const tracker = trackApi(page);
  await s.open(page);
  const delayed = await delayRequests(
    page,
    (m, p) => m === "POST" && /^\/answers\/[^/]+\/comments$/.test(p),
  );
  await s.input(page).fill(DRAFT);
  await s.send(page).click();
  await delayed.arrived;
  delayed.stop();
  const heldPaths = delayed.paths();

  // 같은 문서 안에서 더보기로 떠난다 → 로그아웃 → 같은 계정으로 다시 로그인(새 세션)
  await page.evaluate(() => {
    const el = document.createElement("a");
    el.href = "/more";
    el.id = "go-612-hanmadi";
    el.textContent = "go-612-hanmadi";
    (document.querySelector("main") ?? document.body).appendChild(el);
    el.click();
  });
  await expect.poll(() => new URL(page.url()).pathname).toBe("/more");
  await expect(logoutRow(page)).toBeVisible();
  await logoutFromMore(page);
  await loginByPhone(page);
  // 주소는 목록 응답보다 먼저 바뀐다. 시즌 탭이 다 그려진 뒤의 글을 "앞"으로 삼는다(#734). 붙잡은 POST는 아직 답을 기다린다
  await expect
    .poll(() =>
      api.calls.some((c) => c.method === "GET" && c.path === "/seasons"),
    )
    .toBe(true);
  await expect.poll(() => tracker.inFlight()).toBe(heldPaths.length);
  await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
  const before = await noticeTexts(page);
  expect(before, "늦은 401 전의 시즌 탭에는 알림 글이 없다").toEqual([]);
  const mark = tracker.navigations.length;

  // 옛 세션이 보낸 한마디 POST의 늦은 401
  const late = page.waitForResponse(
    (r) =>
      heldPaths.includes(new URL(r.url()).pathname) &&
      r.request().method() === "POST" &&
      r.status() === 401,
  );
  await delayed.answerAll(401);
  await late;
  await settle(page, tracker);
  expect(new URL(page.url()).pathname).toBe("/seasons");
  expect(
    tracker.navigations.slice(mark).filter((p) => p !== "/seasons"),
  ).toEqual([]);
  // 새 알림 글이 없다(끊김 줄·"쓰지 못했어요"·불러오기 실패 줄·토스트)
  const after = await noticeTexts(page);
  expect(after.filter((t) => !before.includes(t))).toEqual([]);
  // 서버에 닿은 한마디 쓰기는 없다(붙잡은 것은 이 시험이 답했다)
  expect(comments.callsTo(POST_COMMENT)).toHaveLength(0);
  // 상태는 로그인 그대로
  await tab(page, "더보기").click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/more");
  await expect(logoutRow(page)).toBeVisible();
  await expect(page.getByText(ME, { exact: true }).first()).toBeVisible();
});
