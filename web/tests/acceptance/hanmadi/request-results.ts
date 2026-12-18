// 한마디 요청 결과(flows 7 "한마디 요청 결과 (12-17 #546 #545)", flows 11 "남의 아지트" 경계 표 "한마디 요청 결과(모든 응답)").
// 같은 테스트를 두 화면(넘겨보기 카드, 남의 아지트 시즌 안 화면)에 돌린다: defineRequestResultTests(surface).
// 자리·역할은 docs/design/system.md 8-5(쓰기 실패·거절 오류 줄 role="alert", 429 줄 role="status", 둘 다 입력 줄 바로 위).
// 문구는 GONE_LINE("이 답의 한마디를 이제 볼 수도 쓸 수도 없어요.", Q7-485a A) 하나만 본다. 다른 문구는 보지 않는다.
// 계약: contracts/comments.md(GET·POST 검사 순서, 401은 인증이 먼저라 DELETE는 지워지지 않는다).
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FakeApi, Reply } from "../flow-03/fake-api";
import { DELETE_COMMENT, GET_COMMENTS, POST_COMMENT, type FakeComments } from "./fake-comments";
import { GONE_LINE, WROTE_TOAST, confirmDelete, deleteIn, deleteSheet } from "./helpers";
import { C, othersOnGaram, withMineOnGaram } from "./scenarios";
import type { Surface } from "./surface";

export const DRAFT = "보내지 못해도 남아 있어야 하는 한마디";

export const UNAUTHORIZED: Reply = {
  status: 401,
  body: { error: "unauthorized" },
  headers: { "www-authenticate": "Bearer" },
};

/** 세션이 끝났다(다른 기기 계정 삭제·다른 탭 로그아웃·만료). 이 뒤 모든 요청이 401이다. 아지트 가짜는 요청마다 api.loggedIn을 따른다 */
export function endSession(api: FakeApi): void {
  api.loggedIn = false;
}

/** 이 답의 한마디 GET 횟수 */
export function getsOf(comments: FakeComments, answerId: string): number {
  return comments.callsTo(GET_COMMENTS).filter((c) => c.path === `/answers/${answerId}/comments`).length;
}

// ----- 알림 줄과 자리 -----

/** 이 범위 안 알림 줄(role=alert·status, 글이 있다). 넘겨보기 aria-live 문장은 뺀다 */
export const noticeLines = (scope: Locator | Page, role?: "alert" | "status") =>
  scope
    .locator(role ? `[role="${role}"]` : '[role="alert"], [role="status"]')
    .filter({ hasText: /\S/ })
    .filter({ hasNotText: /님의 답\. / });

interface Box {
  y: number;
  height: number;
}

async function boxesOf(lines: Locator): Promise<{ box: Box; text: string }[]> {
  const out: { box: Box; text: string }[] = [];
  const n = await lines.count();
  for (let i = 0; i < n; i += 1) {
    const box = await lines.nth(i).boundingBox();
    if (box && box.height > 0) out.push({ box, text: (await lines.nth(i).innerText()).trim() });
  }
  return out;
}

/** 줄의 아래 끝이 입력칸 위 끝보다 위이고 120px 안 */
const isAbove = (b: Box, input: Box) => b.y + b.height <= input.y + 1 && b.y + b.height >= input.y - 120;

/**
 * 입력칸 바로 위(120px 안)에 이 역할의 줄이 보일 때까지 기다리고 그 글을 돌려준다.
 * 아래에 있는 줄은 받지 않는다(system.md 8-5 "입력 줄 바로 위", flows 7 "입력 줄 위 오류 줄").
 */
export async function expectLineAbove(scope: Locator, input: Locator, role: "alert" | "status"): Promise<string> {
  let found = "";
  await expect
    .poll(
      async () => {
        const ib = await input.boundingBox();
        if (!ib) return false;
        const hit = (await boxesOf(noticeLines(scope, role))).find((l) => isAbove(l.box, ib));
        found = hit?.text ?? "";
        return hit !== undefined;
      },
      { timeout: 5_000, message: `입력칸 바로 위에 role="${role}" 줄이 없다` },
    )
    .toBe(true);
  return found;
}

/** 입력칸 위 끝보다 아래에 있는 알림 줄(role=alert·status)의 글. 쓰기 실패·거절 줄이 입력 아래에 있으면 여기에 걸린다 */
export async function linesBelowInput(scope: Locator, input: Locator): Promise<string[]> {
  const ib = await input.boundingBox();
  if (!ib) return [];
  return (await boxesOf(noticeLines(scope))).filter((l) => l.box.y >= ib.y + ib.height - 1).map((l) => l.text);
}

/** 화면 어디든, 입력칸 바로 위 줄이 아닌 알림 글(토스트 등) */
export async function noticesAwayFromInput(page: Page, input: Locator): Promise<string[]> {
  const ib = await input.boundingBox();
  const all = await boxesOf(noticeLines(page));
  return all.filter((l) => !ib || !isAbove(l.box, ib)).map((l) => l.text);
}

// ----- 401 -----

/** history를 감싸 다른 주소에서 `/`로 가는 pushState·replaceState와, `/`에서 다시 `/`로 pushState를 알린다 */
function wrapHistory(): void {
  const w = window as unknown as { __arrivalsWrapped?: boolean; __arrivedAt?: (path: string) => void };
  if (w.__arrivalsWrapped) return;
  w.__arrivalsWrapped = true;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const target = (url: string | URL | null | undefined) =>
    url === null || url === undefined ? location.pathname : new URL(String(url), location.href).pathname;
  history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    w.__arrivedAt?.(target(url));
    push(data, unused, url);
  };
  history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    // 같은 주소 안의 replaceState(라우터가 상태를 적는 것)는 이동이 아니다
    if (target(url) !== location.pathname) w.__arrivedAt?.(target(url));
    replace(data, unused, url);
  };
}

/**
 * 이 페이지가 웹 첫 주소(`/`)로 간 횟수를 센다. 페이지를 열기 전에 부른다.
 * 센다: 문서 이동 요청(main frame, `/`) + history.pushState(`/`) + 다른 주소에서 `/`로 가는 replaceState.
 * 세지 않는다: `/`를 불러온 뒤 라우터가 같은 주소에 하는 replaceState(framenavigated는 이것까지 세서 첫 주소 하나를 불러도 3이 된다).
 */
export async function watchArrivals(page: Page): Promise<() => number> {
  let n = 0;
  await page.exposeFunction("__arrivedAt", (path: string) => {
    if (path === "/") n += 1;
  });
  await page.addInitScript(wrapHistory);
  page.on("request", (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame() && new URL(r.url()).pathname === "/") n += 1;
  });
  return () => n;
}

/** 이 기기 저장소(localStorage·sessionStorage)의 키와 값 */
export async function storedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const s of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < s.length; i += 1) {
        const k = s.key(i);
        if (k !== null) out.push(k, s.getItem(k) ?? "");
      }
    }
    return out.join("\n");
  });
}

/**
 * 웹 첫 주소(`/`)로 한 번만 갔고, 문장·토스트가 없다(flows 7 표 "모든 요청 × 401").
 * 토스트·alert 없음은 그 화면을 새로 불러온 모양(로그아웃 상태의 첫 주소)과 견준다: 새로 불러온 화면에 없는 알림 글이 없어야 한다.
 */
export async function expectFirstAddressOnce(page: Page, arrivals: () => number): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 10_000 }).toBe("/");
  await page.waitForTimeout(1_500);
  expect(new URL(page.url()).pathname, "첫 주소에 머문다").toBe("/");
  expect(arrivals(), "첫 주소로 한 번만 간다").toBe(1);
  const after401 = (await noticeLines(page).allInnerTexts()).map((t) => t.trim());
  await page.reload();
  await page.waitForTimeout(1_000);
  const fresh = (await noticeLines(page).allInnerTexts()).map((t) => t.trim());
  expect(
    after401.filter((t) => !fresh.includes(t)),
    "401 뒤 첫 주소에 문장·토스트가 없다",
  ).toEqual([]);
}

// ----- 테스트 -----

const GET_GONE: readonly (readonly [string, Reply])[] = [
  ["not_found_404", { status: 404, body: { error: "not_found" } }],
  ["not_participant_403", { status: 403, body: { error: "not_participant" } }],
];

const GET_RETRYABLE: readonly (readonly [string, Reply])[] = [
  ["not_revealed_409", { status: 409, body: { error: "not_revealed" } }],
  ["bad_gateway_502", { status: 502, body: { error: "unavailable" } }],
  ["network_lost", { status: 0, abort: true }],
];

const POST_FAILED: readonly (readonly [string, Reply])[] = [
  ["server_error_500", { status: 500, body: { error: "unavailable" } }],
  ["network_lost", { status: 0, abort: true }],
  ["invalid_body_400", { status: 400, body: { error: "invalid_comment_body" } }],
  ["not_revealed_409", { status: 409, body: { error: "not_revealed" } }],
];

const POST_GONE: readonly (readonly [string, Reply])[] = [
  ["not_found_404", { status: 404, body: { error: "not_found" } }],
  ["not_participant_403", { status: 403, body: { error: "not_participant" } }],
];

const TOO_MANY: Reply = { status: 429, body: { error: "too_many_requests" }, headers: { "retry-after": "37" } };

/** 이 화면에 한마디 요청 결과 테스트를 건다. 테스트 이름은 두 화면이 같다(프로젝트·파일로 나뉜다) */
export function defineRequestResultTests(s: Surface): void {
  test.describe(s.id === "flip" ? "on the flip card" : "on the azit season page", () => {
    defineFor(s);
  });
}

function defineFor(s: Surface): void {
  test.describe("GET 403 and 404: the gone line (Q7-546a A)", () => {
    for (const [id, reply] of GET_GONE) {
      test(`get_${id}_shows_the_gone_line_without_retry_and_keeps_the_answer_body_and_input`, async ({ page }) => {
        const { comments } = await s.install(page, othersOnGaram());
        // 그 답 하나만 읽을 수 없게 됐다(아지트 화면의 다른 답은 그대로)
        const garam = comments.answerIdOf("가람", 0);
        comments.on(GET_COMMENTS, (call) => (call.path === `/answers/${garam}/comments` ? reply : undefined));
        await s.open(page);
        const scope = s.scope(page);
        await expect(scope.getByText(GONE_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
        await expect(s.retry(page)).toHaveCount(0);
        await expect(s.items(page)).toHaveCount(0);
        await expect(scope.getByText(C.skyOnGaram)).toHaveCount(0);
        await expect(scope).toContainText(s.body);
        await expect(s.input(page)).toBeVisible();
        // 토스트가 아니라 그 답 안 한 줄이다
        await expect(page.getByText(GONE_LINE, { exact: true })).toHaveCount(1);
      });

      test(`after_get_${id}_the_input_still_sends_and_the_server_decides`, async ({ page }) => {
        const { comments } = await s.install(page, othersOnGaram());
        comments.on(GET_COMMENTS, () => reply);
        comments.on(POST_COMMENT, () => reply);
        await s.open(page);
        await expect(s.scope(page).getByText(GONE_LINE, { exact: true })).toBeVisible({ timeout: 10_000 });
        await s.input(page).fill(DRAFT);
        await expect(s.send(page)).toBeEnabled();
        await s.send(page).click();
        await expect.poll(() => comments.callsTo(POST_COMMENT).length).toBe(1);
        await expect(s.input(page)).toHaveValue(DRAFT);
      });
    }
  });

  test.describe("GET 409, 5xx and network loss: one line and retry", () => {
    for (const [id, reply] of GET_RETRYABLE) {
      test(`get_${id}_shows_retry_and_pressing_it_calls_get_again`, async ({ page }) => {
        const { comments } = await s.install(page, othersOnGaram());
        let failing = true;
        comments.on(GET_COMMENTS, () => (failing ? reply : undefined));
        await s.open(page);
        await expect(s.retry(page)).toBeVisible({ timeout: 10_000 });
        await expect(s.scope(page).getByText(GONE_LINE)).toHaveCount(0);
        await expect(s.scope(page)).toContainText(s.body);
        await expect(s.input(page)).toBeVisible();
        failing = false;
        const before = comments.callsTo(GET_COMMENTS).length;
        await s.retry(page).click();
        await expect(s.items(page).filter({ hasText: C.skyOnGaram })).toBeVisible();
        await expect(s.retry(page)).toHaveCount(0);
        expect(comments.callsTo(GET_COMMENTS).length).toBeGreaterThan(before);
      });
    }
  });

  test.describe("POST failure: alert line above the input, send again", () => {
    for (const [id, reply] of POST_FAILED) {
      test(`post_${id}_shows_an_alert_line_above_the_input_keeps_the_draft_and_send_again_resends`, async ({
        page,
      }) => {
        const { comments } = await s.install(page, othersOnGaram());
        let n = 0;
        comments.on(POST_COMMENT, () => (n++ === 0 ? reply : undefined));
        await s.open(page);
        const scope = s.scope(page);
        const input = s.input(page);
        await input.fill(DRAFT);
        await s.send(page).click();
        await expectLineAbove(scope, input, "alert");
        expect(await linesBelowInput(scope, input), "입력칸 아래에 오류 줄이 없다").toEqual([]);
        await expect(input).toHaveValue(DRAFT);
        await expect(scope.getByRole("button", { name: /다시 보내기|다시 시도/ })).toHaveCount(0);
        await expect(page.getByText(WROTE_TOAST)).toHaveCount(0);
        await expect(s.send(page)).toBeEnabled();
        await s.send(page).click();
        await expect(page.getByText(WROTE_TOAST, { exact: true })).toBeVisible();
        await expect(s.items(page).first()).toContainText(DRAFT);
        expect(comments.callsTo(POST_COMMENT)).toHaveLength(2);
      });
    }
  });

  test.describe("POST 403 and 404: the gone line above the input", () => {
    for (const [id, reply] of POST_GONE) {
      test(`post_${id}_shows_the_gone_line_above_the_input_without_toast_keeps_draft_and_send_and_does_not_reload`, async ({
        page,
      }) => {
        const { comments } = await s.install(page, othersOnGaram());
        comments.on(POST_COMMENT, () => reply);
        await s.open(page);
        const scope = s.scope(page);
        const input = s.input(page);
        await expect(s.items(page).filter({ hasText: C.skyOnGaram })).toBeVisible();
        const getsBefore = comments.callsTo(GET_COMMENTS).length;
        await input.fill(DRAFT);
        await s.send(page).click();
        const line = await expectLineAbove(scope, input, "alert");
        expect(line).toContain(GONE_LINE);
        expect(await linesBelowInput(scope, input), "입력칸 아래에 오류 줄이 없다").toEqual([]);
        await page.waitForTimeout(800);
        expect(await noticesAwayFromInput(page, input), "토스트 없음").toEqual([]);
        await expect(input).toHaveValue(DRAFT);
        await expect(s.send(page)).toBeEnabled();
        // 한마디 자리는 그대로(목록을 다시 부르지 않는다)
        await expect(s.items(page).filter({ hasText: C.skyOnGaram })).toBeVisible();
        expect(comments.callsTo(GET_COMMENTS).length, "GET을 다시 부르지 않는다").toBe(getsBefore);
        // "쓰기"를 막지 않는다: 다시 누르면 다시 보낸다
        await s.send(page).click();
        await expect.poll(() => comments.callsTo(POST_COMMENT).length).toBe(2);
      });
    }
  });

  test.describe("POST 429: status line above the input", () => {
    test("post_429_shows_a_status_line_above_the_input_not_an_alert_and_without_numbers", async ({ page }) => {
      const { comments } = await s.install(page, othersOnGaram());
      comments.on(POST_COMMENT, () => TOO_MANY);
      await s.open(page);
      const scope = s.scope(page);
      const input = s.input(page);
      await input.fill(DRAFT);
      await s.send(page).click();
      const line = await expectLineAbove(scope, input, "status");
      expect(line).not.toMatch(/\d/);
      expect(line).not.toMatch(/초|개/);
      await expect(noticeLines(scope, "alert"), "429는 alert가 아니다").toHaveCount(0);
      expect(await linesBelowInput(scope, input)).toEqual([]);
      await expect(input).toHaveValue(DRAFT);
      await expect(s.send(page)).toBeEnabled();
    });
  });

  test.describe("401: the web first address, once, nothing kept", () => {
    test("get_401_goes_to_the_first_address_once_without_toast_or_alert", async ({ page }) => {
      const { api, comments } = await s.install(page, othersOnGaram());
      const arrivals = await watchArrivals(page);
      // 화면이 열린 뒤에 401이 닿게 조금 늦춘다
      comments.on(GET_COMMENTS, () => {
        endSession(api);
        return { ...UNAUTHORIZED, delayMs: 1_000 };
      });
      await s.open(page);
      await expectFirstAddressOnce(page, arrivals);
    });

    test("post_401_goes_to_the_first_address_once_and_the_draft_is_not_kept_on_the_device", async ({ page }) => {
      const { api, comments } = await s.install(page, othersOnGaram());
      const arrivals = await watchArrivals(page);
      await s.open(page);
      await s.input(page).fill(DRAFT);
      comments.on(POST_COMMENT, () => {
        endSession(api);
        return undefined;
      });
      await s.send(page).click();
      await expect.poll(() => new URL(page.url()).pathname, { timeout: 10_000 }).toBe("/");
      expect(await storedText(page), "쓴 글을 기기에 저장하지 않는다").not.toContain(DRAFT);
      await expectFirstAddressOnce(page, arrivals);
      expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
      // 다시 로그인해 같은 답을 연다: 입력칸이 비어 있다
      api.loggedIn = true;
      await s.open(page);
      await expect(s.input(page)).toHaveValue("");
      expect(await storedText(page)).not.toContain(DRAFT);
    });

    test("delete_401_closes_the_sheet_goes_to_the_first_address_once_and_sends_delete_once", async ({ page }) => {
      const { api, comments } = await s.install(page, withMineOnGaram());
      const arrivals = await watchArrivals(page);
      await s.open(page);
      await deleteIn(s.items(page).filter({ hasText: C.meOnGaram })).click();
      await expect(deleteSheet(page)).toBeVisible();
      comments.on(DELETE_COMMENT, () => {
        endSession(api);
        return undefined;
      });
      await confirmDelete(page).click();
      await expect(deleteSheet(page)).toHaveCount(0, { timeout: 10_000 });
      await expectFirstAddressOnce(page, arrivals);
      expect(comments.callsTo(DELETE_COMMENT), "DELETE는 한 번").toHaveLength(1);
      // 서버는 인증에서 멈췄다: 한마디는 지워지지 않았다
      expect(comments.comments.some((c) => c.body === C.meOnGaram)).toBe(true);
    });
  });
}
