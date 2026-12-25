// 세션 확인의 세 끝(401·확인 실패·중단), 로그아웃 뒤 초대 마당·글쓰기, 떠난 화면의 늦은 401(#609 #607 #605 #612)의 손잡이.
// 계약: docs/architecture/web-client-auth.md 2-2 "늦은 세션 확인" 12–15, 2-3 "401"·"세션 확인 실패" 줄.
// flows: 01-entry 1-C "세션 확인 실패와 다른 탭 로그아웃", 00-common-states 0-10, 03-answer 3절 "다른 탭에서 로그아웃".
//
// 가짜 서버는 ../auth-late-check/helpers.ts의 installSharedApi(BrowserContext에 건 FakeApi)를 그대로 쓴다.
// 여기서 더하는 것은 page 길(page.route)뿐이다. Playwright는 page 길을 context 길보다 먼저 부르고,
// route.fallback()은 그 요청을 context 길(공유 가짜 서버)로 넘긴다. 그래서:
// - 끊김·503: 이 탭의 요청을 서버에 닿기 전에 끊거나 503으로 답한다(서버 상태는 그대로).
// - 늦춤(delay): 이 탭의 요청을 서버에 닿기 전에 붙잡는다. 놓으면 그때의 서버 상태로 답한다
//   (예: 그 사이 다른 탭이 로그아웃했으면 401. 요청이 서버에 늦게 닿은 것과 같다).
// 고정 시간 기다림은 쓰지 않는다. 순서는 붙잡기·놓기·page.clock으로 정한다.
import { expect, type Page, type Request, type Route } from "@playwright/test";
import { API_ORIGIN, type FakeApi } from "../flow-04/fake-api";

export {
  installSharedApi,
  logoutFromMore,
  pathname,
  phoneField,
  phoneLogin,
  settle,
  tab,
  trackApi,
  endSession,
  holdNext,
  NOW,
  OWNER_NICKNAME,
} from "../auth-late-check/helpers";
export { API_ORIGIN } from "../flow-04/fake-api";

// --- 정한 이름 ---
/** 오류 상태의 "다시 시도하기"(flows 11 다이어리 "처음 불러오기 실패", 14 "목록 받기 실패", 1-3) */
export const retry = (p: Page) =>
  p
    .getByRole("button", { name: "다시 시도하기", exact: true })
    .or(p.getByRole("link", { name: "다시 시도하기", exact: true }));
/** 1-3 연결 끊김 화면 제목(시즌 관리의 세션 확인 실패, flows 10절 #609) */
export const YARD_LOAD_FAILED = "마당을 불러오지 못했어요";
/** 마당의 "나" 버튼("{닉네임}(나)") */
export const meInYard = (p: Page) => p.getByRole("button", { name: /\(나\)$/ });
/** 마당 머리의 ←(로그인한 사람만, flows 01-entry 1-A 분기표) */
export const backInYard = (p: Page) =>
  p.getByRole("button", { name: "시즌 목록으로", exact: true });
/** 시즌 주인 마당 머리의 "관리"(flows 1-A "시즌 주인 × 자기 링크") */
export const manageInYard = (p: Page) =>
  p
    .getByRole("button", { name: "관리", exact: true })
    .or(p.getByRole("link", { name: "관리", exact: true }));
export const tree = (p: Page) =>
  p.getByRole("button", { name: "트리: 질문 보기" });
export const questionSheet = (p: Page) =>
  p.getByRole("dialog", { name: "질문에 답하기" });
export const paper = (p: Page) => p.locator("textarea");
/** 글쓰기 머리의 주 버튼(동사 "남기기") */
export const leaveButton = (p: Page) =>
  p.getByRole("button", { name: "남기기", exact: true });
/** 더보기 "로그아웃" 줄 */
export const logoutRow = (p: Page) =>
  p
    .getByRole("button", { name: /^로그아웃(\s*›)?$/ })
    .or(p.getByRole("link", { name: /^로그아웃(\s*›)?$/ }));

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers()["origin"];
  return {
    "access-control-allow-origin": origin ?? "*",
    ...(origin ? { "access-control-allow-credentials": "true" } : {}),
    "access-control-expose-headers": "Retry-After, X-Request-Id",
    vary: "Origin",
    "cache-control": "no-store",
  };
}

export type FailMode = "cut" | "503";

/**
 * 이 탭의 `GET {path}` 다음 `times`번을 실패시킨다: cut = 응답 없음(네트워크 끊김), 503 = 서버 오류.
 * 그 뒤의 요청은 공유 가짜 서버가 답한다. 실패시킨 요청은 서버에 닿지 않는다(api.calls에 남지 않는다).
 * 돌려주는 값: 실패시킨 수.
 */
export async function failNext(
  page: Page,
  path: "/auth/me" | "/me/profile",
  mode: FailMode,
  times = 1,
): Promise<{ failed: () => number }> {
  let failed = 0;
  await page.route(`${API_ORIGIN}${path}`, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "GET" || failed >= times) {
      await route.fallback();
      return;
    }
    failed += 1;
    if (mode === "cut") {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: 503,
      headers: { ...corsHeaders(req), "content-type": "application/json" },
      body: JSON.stringify({ error: "unavailable" }),
    });
  });
  return { failed: () => failed };
}

export interface Delayed {
  /** 첫 요청이 붙잡혔다(서버에는 아직 닿지 않았다) */
  arrived: Promise<string>;
  /** 붙잡은 요청의 경로들 */
  paths: () => string[];
  /** 이제부터 오는 요청은 붙잡지 않는다 */
  stop: () => void;
  /** 붙잡은 요청을 모두 서버로 보낸다(그때의 서버 상태로 답한다) */
  release: () => Promise<void>;
  /** 붙잡은 요청에 서버 대신 이 상태로 답한다(예: 401, 옛 세션 쿠키라 서버가 거절함) */
  answerAll: (status: number) => Promise<void>;
}

/**
 * 이 탭의 API 요청 중 `match`에 맞는 것을 서버에 닿기 전에 붙잡는다(stop 전까지 오는 것 모두).
 * 세션 확인(`/auth/me`, `/me/profile`)과 CORS 미리 묻기(OPTIONS)는 붙잡지 않는다.
 * 앱이 시작할 때 세션 확인과 함께 가는 `GET /auth/methods`(#649, web-client-auth.md 2-7 1)도 붙잡지 않는다.
 * 그 요청은 화면의 불러오기 요청이 아니다. 붙잡으면 로그인 버튼이 그려지지 않는다(2-7 3).
 */
export async function delayRequests(
  page: Page,
  match: (method: string, path: string) => boolean = (m) => m === "GET",
): Promise<Delayed> {
  let active = true;
  const held: { route: Route; path: string }[] = [];
  let first!: (p: string) => void;
  const arrived = new Promise<string>((r) => (first = r));
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (
      !active ||
      req.method() === "OPTIONS" ||
      path === "/auth/me" ||
      path === "/me/profile" ||
      path === "/auth/methods" ||
      !match(req.method(), path)
    ) {
      await route.fallback();
      return;
    }
    held.push({ route, path });
    first(path);
  });
  return {
    arrived,
    paths: () => held.map((h) => h.path),
    stop: () => {
      active = false;
    },
    release: async () => {
      active = false;
      for (const h of held.splice(0))
        await h.route.fallback().catch(() => undefined);
    },
    answerAll: async (status: number) => {
      active = false;
      for (const h of held.splice(0)) {
        const req = h.route.request();
        await h.route
          .fulfill({
            status,
            headers: {
              ...corsHeaders(req),
              "content-type": "application/json",
            },
            body: JSON.stringify({
              error: status === 401 ? "unauthorized" : "error",
            }),
          })
          .catch(() => undefined);
      }
    },
  };
}

/**
 * 이 탭의 다음 `GET {path}` 하나를 응답 없이 붙잡아 둔다(20초 시험용). 놓으면 서버로 보낸다.
 * 시계(page.clock)를 흘려 20초를 넘기는 것과 함께 쓴다.
 */
export async function hang(
  page: Page,
  path: "/auth/me",
): Promise<{ arrived: Promise<void>; release: () => Promise<void> }> {
  let route: Route | undefined;
  let used = false;
  let arrive!: () => void;
  const arrived = new Promise<void>((r) => (arrive = r));
  await page.route(`${API_ORIGIN}${path}`, async (r: Route) => {
    if (r.request().method() !== "GET" || used) {
      await r.fallback();
      return;
    }
    used = true;
    route = r;
    arrive();
  });
  return {
    arrived,
    release: async () => {
      await route?.fallback().catch(() => undefined);
    },
  };
}

/** GET /me/diary(계약 contracts/diary.md): 답이 없는 계정. flow-04 가짜 서버에는 이 끝점이 없다 */
export function serveEmptyDiary(api: FakeApi): void {
  api.on("GET /me/diary", (_c, a) =>
    a.loggedIn
      ? { status: 200, body: { seasons: [], next_cursor: null } }
      : undefined,
  );
}

/** POST /invites/{code}/answers(계약 answers.md): 201 AnswerItem. flow-04 가짜 서버에는 이 끝점이 없다 */
export function serveLeaveAnswer(api: FakeApi): void {
  api.on("POST /invites/{code}/answers", (call, a) => {
    if (!a.loggedIn) return undefined;
    const b = (call.body ?? {}) as Record<string, unknown>;
    return {
      status: 201,
      body: {
        answer: {
          id: "0f0e0d0c-0b0a-4908-8706-050403020100",
          question_id: String(b["question_id"]),
          author_nickname: a.nickname,
          author_icon: a.icon,
          created_at: new Date(a.now()).toISOString(),
          body: typeof b["body"] === "string" ? b["body"].trim() : "",
          is_mine: true,
          is_private: false,
        },
      },
    };
  });
}

/** localStorage의 draft:* 키(쓰던 글, web-client.md 3-2) */
export async function draftKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k?.startsWith("draft:")) out.push(k);
    }
    return out;
  });
}

/** localStorage 전체를 글로(쓴 글이 키 이름이 바뀌어 남는지도 본다) */
export async function localStorageText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const parts: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k !== null) parts.push(`${k}=${localStorage.getItem(k) ?? ""}`);
    }
    return parts.join("\n");
  });
}

/**
 * 화면을 떠나는 순간을 흉내 낸다(visibilitychange hidden + pagehide). 글쓰기의 "화면이 숨을 때 저장"을 부른다
 * (flows 03-answer 3절, client-reports/helpers.ts hide와 같은 방법). 뒤에 show로 되돌린다.
 */
export async function hideAndShow(page: Page): Promise<void> {
  await page.evaluate(() => {
    const set = (hidden: boolean) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => (hidden ? "hidden" : "visible"),
      });
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => hidden,
      });
    };
    set(true);
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: false }),
    );
    set(false);
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: false }),
    );
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
}

/** 웹 첫 주소 화면(로그인 전, flows 1-C): 주소 `/`, 로그인 버튼 */
export async function expectFirstAddress(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  await expect(
    page.getByRole("button", { name: "휴대폰 번호로 로그인", exact: true }),
  ).toBeVisible();
}
