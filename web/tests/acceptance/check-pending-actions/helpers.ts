// 세션 확인 중 × 로그인이 필요한 동작(#626)의 손잡이.
// 명세: flows 01-entry 1-C "세션 확인 중 × 로그인이 필요한 동작 (#626, 12-21)" 표, 03-answer "빈 상태, 로딩, 오류" 표
// "세션 확인 중(0-10)에 '남기기'를 누름" 줄, web-client-auth.md 2-2 12 "세션 확인 중(`unknown`, 실패 아님)에 같은 동작을 누르면" 줄.
//
// "세션 확인 중"인 마당을 만드는 길(표의 "생기는 길" 첫째, 2026-12-21 화면에서 확인함):
// 탭 A가 초대 마당을 연다. 첫 세션 확인(GET /auth/me)을 붙잡는다. 그 사이 탭 B가 번호로 로그인한다.
// A는 다른 탭 로그인 알림으로 새 확인을 보낸다(이것도 붙잡는다). 첫 확인에 401(보낼 때의 서버 상태)로 답하면
// 마당이 그려진다. 새 확인은 아직 돈다: 로그인했는지 모르는 마당이다(머리 "(나)" 없음, 로그인 시트 없음).
// 둘째 길("앞 확인이 중단됨", `window.stop()` 말고)은 만들지 않았다(README "모호한 점").
//
// 확인 붙잡기는 page 길(page.route)이다. page 길은 context 길(공유 가짜 서버)보다 먼저 불린다.
// 붙잡은 확인에는 서버로 보내기(그때의 서버 상태), 401, 503, 끊김 중 하나로 답한다. 고정 시간 기다림은 쓰지 않는다.
import {
  expect,
  type BrowserContext,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";
import { installClock } from "../clock";
import { API_ORIGIN, NOW, type FakeApi } from "../flow-04/fake-api";
import {
  installSharedApi,
  OWNER_NICKNAME,
  phoneLogin,
} from "../auth-late-check/helpers";
import {
  meInYard,
  paper,
  questionSheet,
  serveLeaveAnswer,
  tree,
} from "../auth-check-failure/helpers";

export {
  draftKeys,
  leaveButton,
  localStorageText,
  meInYard,
  paper,
  serveLeaveAnswer,
  tree,
} from "../auth-check-failure/helpers";
export {
  installSharedApi,
  logoutFromMore,
  OWNER_NICKNAME,
  pathname,
  phoneLogin,
  settle,
  trackApi,
} from "../auth-late-check/helpers";

/** 3절 글쓰기 띠 "남기지 못했어요. 다시 남겨 주세요."(flow-02 helpers LEAVE_FAILED와 같은 글) */
export const LEAVE_FAILED = /남기지 못했어요\.\s*다시 남겨 주세요\./;
/** 닉네임 짓기의 주 버튼(남기기로 연 로그인, 12-05 Q4-7) */
export const leaveWithName = (p: Page) =>
  p.getByRole("button", { name: "이 이름으로 남기기", exact: true });
/** 글쓰기의 닫기 ×(flow-01 helpers closeWriter) */
export const closeWriter = (p: Page) =>
  p.getByRole("button", { name: "쓰지 않고 닫기", exact: true });
export const answerPosts = (api: FakeApi) =>
  api.callsTo("POST /invites/{code}/answers");

function cors(req: Request): Record<string, string> {
  const origin = req.headers()["origin"];
  return {
    "access-control-allow-origin": origin ?? "*",
    ...(origin ? { "access-control-allow-credentials": "true" } : {}),
    "access-control-expose-headers": "Retry-After, X-Request-Id",
    vary: "Origin",
    "cache-control": "no-store",
  };
}

export type CheckAnswer = "server" | 401 | 503 | "cut";

export interface HeldChecks {
  /** 이 탭이 보낸 GET /auth/me 수(붙잡은 것 + 그냥 보낸 것) */
  count: () => number;
  /** i번째(0부터) 붙잡은 확인에 답한다. server = 지금 서버 상태로 */
  answer: (i: number, how: CheckAnswer) => Promise<void>;
  /** 이제부터 오는 확인은 붙잡지 않는다(서버로 보낸다) */
  stop: () => void;
}

/** 이 탭의 GET /auth/me를 모두 붙잡는다(stop 전까지) */
export async function holdChecks(page: Page): Promise<HeldChecks> {
  const held: Route[] = [];
  let sent = 0;
  let active = true;
  await page.route(`${API_ORIGIN}/auth/me`, async (route: Route) => {
    if (route.request().method() !== "GET") {
      await route.fallback();
      return;
    }
    sent += 1;
    if (!active) {
      await route.fallback();
      return;
    }
    held.push(route);
  });
  return {
    count: () => sent,
    stop: () => {
      active = false;
    },
    answer: async (i, how) => {
      const route = held[i];
      if (!route) throw new Error(`붙잡은 확인 ${i}번이 없다`);
      if (how === "server") await route.fallback();
      else if (how === "cut") await route.abort("internetdisconnected");
      else
        await route.fulfill({
          status: how,
          headers: {
            ...cors(route.request()),
            "content-type": "application/json",
          },
          body: JSON.stringify({
            error: how === 401 ? "unauthorized" : "unavailable",
          }),
        });
    },
  };
}

/** 웹 첫 주소에서 번호로 로그인한다(흐름 01 4절). 끝 화면은 기다리지 않는다(닉네임 짓기 전 계정이면 닉네임 짓기) */
export async function loginInTab(page: Page, api: FakeApi): Promise<void> {
  await page.bringToFront();
  await phoneLogin(page).click();
  await page.getByLabel("휴대폰 번호", { exact: true }).fill("01012345678");
  await page.getByRole("button", { name: /^인증번호 받기/ }).click();
  await page.locator('input[autocomplete="one-time-code"]').fill("123456");
  await expect.poll(() => api.loggedIn, { message: "로그인" }).toBe(true);
}

/** 마당의 글쓰기를 열고 글을 쓴다(질문 시트 → 첫 질문 "쓰기") */
export async function writeAnswer(page: Page, body: string): Promise<void> {
  await tree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  await questionSheet(page)
    .getByRole("button", { name: /, 쓰기$/ })
    .first()
    .click();
  await expect(paper(page)).toBeEditable();
  await paper(page).fill(body);
}

/** 기기의 draft:* 값 중 이 글을 담은 것이 있다(쓰던 글 저장, 3절) */
export async function expectDraftHolds(
  page: Page,
  body: string,
): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((b) => {
          for (let i = 0; i < localStorage.length; i += 1) {
            const k = localStorage.key(i);
            if (
              k?.startsWith("draft:") &&
              (localStorage.getItem(k) ?? "").includes(b)
            )
              return true;
          }
          return false;
        }, body),
      { message: "draft:*에 지금 글" },
    )
    .toBe(true);
}

export interface PendingYard {
  api: FakeApi;
  /** 세션 확인 중인 마당 탭 */
  a: Page;
  /** 로그인한 다른 탭 */
  b: Page;
  yard: string;
  checks: HeldChecks;
}

/**
 * 세션 확인 중인 초대 마당(위 "생기는 길"). 끝나면 A의 확인 둘째(다른 탭 로그인 알림이 보낸 것, 0부터 1번)가 붙잡혀 있다.
 * clock: A의 시계를 가짜 서버의 지금(NOW)에서 손으로 흘릴 수 있게 둔다(20초 시험). nickname: 로그인한 계정의 닉네임(null이면 닉네임 짓기 전).
 * before: B가 로그인하기 전에 할 일(다른 탭을 더 열 때).
 */
export async function pendingYard(
  context: BrowserContext,
  o: {
    nickname?: string | null;
    clock?: boolean;
    before?: (api: FakeApi) => Promise<void>;
  } = {},
): Promise<PendingYard> {
  const api = await installSharedApi(context, {
    loggedIn: false,
    nickname: o.nickname === undefined ? OWNER_NICKNAME : o.nickname,
    isNewUser: o.nickname === null,
    seasons: [{}],
  });
  serveLeaveAnswer(api);
  const b = await context.newPage();
  await b.goto("/");
  await expect(phoneLogin(b)).toBeVisible();
  const a = await context.newPage();
  if (o.clock) await installClock(a, { time: NOW });
  const checks = await holdChecks(a);
  const yard = `/i/${api.season.invite_code}`;
  await a.goto(yard);
  await expect.poll(checks.count, { message: "A의 첫 세션 확인" }).toBe(1);
  if (o.before) await o.before(api);
  await loginInTab(b, api);
  await a.bringToFront();
  await expect
    .poll(checks.count, { message: "다른 탭 로그인 알림이 보낸 A의 새 확인" })
    .toBe(2);
  // 첫 확인은 보낼 때의 서버 상태(로그인 전)로 답한다. 새 확인이 있어 이 답은 상태를 바꾸지 않는다(2-2 2)
  await checks.answer(0, 401);
  await expect(tree(a), "확인 중에 그려진 마당").toBeVisible();
  await expect(meInYard(a)).toHaveCount(0);
  return { api, a, b, yard, checks };
}
