// 마당 내 답 지우기(#525) 인수 테스트의 시험 장치.
// 명세: docs/design/flows/03-answer.md "내 답 읽기의 [지우기] (12-17 대표 #525)", 문구 docs/content/my-answer-read-edit-copy.md "#525 마당 내 답 지우기".
// 계약: contracts/answers.md DELETE /answers/{answer_id}(① 401 ② 404 ③ hide_problem → 409 last_visible_answer), contracts/comments.md
// GET /answers/{answer_id}/comments(401 → 404 → 409 not_revealed → 200 {"items"}), contracts/azits.md GET /me/azit(MyKeepsake.sole_answer_id),
// contracts/diary.md GET /me/diary(DiarySeason, DiaryAnswer).
//
// 다른 폴더의 가짜 API는 고치지 않는다. 그 위에 이 파일의 page.route 하나(addDeleteLayer)를 더 건다. Playwright는 나중에 건 route를 먼저
// 부르므로 이 층이 모든 API 요청을 먼저 보고 기록한다(log). 이 층은 아래 넷만 답하고 나머지는 route.fallback()으로 아래 가짜에 넘긴다.
//   - DELETE /answers/{id}: 계약 검사 순서대로. 지우면 아래 가짜의 내 답 목록에서 뺀다(그다음 요청부터 마당·다이어리에 없다).
//   - GET /answers/{id}/comments: comments에 넣은 한마디. 공개 전 409 not_revealed.
//   - GET /me/azit: keepsakes 함수(부를 때마다 만든다) 또는 실패 응답.
//   - GET /me/diary: 아래 가짜의 내 답으로 만든 시즌 하나(같은 서버 상태를 다이어리에서 본다).
// 아래 가짜: 링크 시즌 공개 전 = ../flow-02/fake-api.ts, 공개 후 = ../flow-03/fake-api.ts(시계 고정), 닫힌 시즌 = ../closed-season/helpers.ts,
// 혼자 시즌 = ../flow-04/fake-api.ts(시즌 주인) + 시즌 요약·답 목록 덮어쓰기(../hanmadi/solo.e2e.ts와 같은 방식).
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { API_ORIGIN, type Question } from "../flow-01/fake-api";
import {
  installApi as installBeforeApi,
  type FakeApi as BeforeApi,
  type FakeApiOptions as BeforeOptions,
} from "../flow-02/fake-api";
import {
  installApi as installAfterApi,
  type FakeApi as AfterApi,
  type FakeApiOptions as AfterOptions,
} from "../flow-03/fake-api";
import {
  installApi as installFlow04,
  OWNER_ICON,
  OWNER_NICKNAME,
  type FakeApi as Flow04Api,
} from "../flow-04/fake-api";
import {
  installBefore as installClosedBefore,
  installAfter as installClosedAfter,
} from "../closed-season/helpers";
import { openSheet, questionSheet, tree, YARD_PATH } from "../flow-02/helpers";
import {
  myCards,
  openReadSheet,
  openYard as openRevealedYard,
  readSheet,
  readTree,
  unfold,
} from "../flow-03/helpers";
import type { MyKeepsake } from "../azit-tab/fake-api";
import { COPY, keepsakeName } from "../azit-tab/helpers";
import {
  escapeRe,
  installBeforeWithLogin,
  mineRow,
  privateMineRow,
  writer,
  type BeforeLoginOptions,
} from "../my-answer/helpers";
import { refuseOtherAccount } from "../x-account";

// ----- 문구(docs/content/my-answer-read-edit-copy.md "#525 마당 내 답 지우기", 다이어리 문구 그대로) -----

/** W1 ⋯ 버튼의 접근 이름(다이어리 actions 그대로) */
export const ACTIONS = "이 답에 할 수 있는 것";
/** W2 메뉴 한 줄 */
export const ROW_DELETE = "지우기";
/** W3 지운 뒤 토스트 */
export const DELETED = "답을 지웠어요";
/** W4 마지막 보이는 답 토스트 */
export const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";
/** W5a 확인 창 제목 */
export const TITLE = "이 답을 지울까요?";
/** W5b 한 줄(한마디 없음) */
export const LINE = "지운 답은 되돌릴 수 없어요.";
/** W5c 한 줄(한마디 있음). 기존 줄을 바꾼 한 줄(C-525b) */
export const LINE_WITH_COMMENTS =
  "지운 답은 되돌릴 수 없고, 이 답에 남은 한마디도 함께 사라져요.";
/** W5d 버튼 */
export const KEEP = "그대로 두기";
export const CONFIRM = "지우기";
/** W6 기념품 줄 */
export const keepsakeLine = (year = 2026) =>
  COPY.lostDelete(keepsakeName(year));
/** W7 실패 한 문장(끝 마침표는 있어도 없어도 된다, 다이어리 테스트와 같다) */
export const FAILED = /^\s*지우지 못했어요\.\s*다시 해 주세요\.?\s*$/;
/** W8 404 문장(마침표 없음) */
export const GONE = "이 답은 이제 없어요";

export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// ----- 화면 -----

/** 글쓰기 머리의 ⋯(P2, 12-17 PM 결정 Q3-525a) */
export const moreButton = (p: Page) =>
  writer(p).getByRole("button", { name: ACTIONS, exact: true });
/** ⋯ 옆 작은 메뉴(다이어리 메뉴 규칙 그대로: role=menu, 줄은 role=menuitem) */
export const actionMenu = (p: Page) => p.getByRole("menu");
export const menuDelete = (p: Page) =>
  actionMenu(p).getByRole("menuitem", { name: ROW_DELETE, exact: true });
/** 답 지우기 확인 창(다이어리와 같은 부품). dialog 또는 alertdialog, 이름이 정확히 제목 */
export const deleteWindow = (p: Page) =>
  p
    .getByRole("alertdialog", { name: TITLE, exact: true })
    .or(p.getByRole("dialog", { name: TITLE, exact: true }));
export const windowKeep = (p: Page) =>
  deleteWindow(p).getByRole("button", { name: KEEP, exact: true });
export const windowConfirm = (p: Page) =>
  deleteWindow(p).getByRole("button", { name: CONFIRM, exact: true });
export const windowText = (p: Page, text: string) =>
  deleteWindow(p).getByText(text, { exact: true });
/** 확인 창 안의 기념품 줄(어느 해든) */
export const anyKeepsakeLine = (p: Page) =>
  deleteWindow(p).getByText(/방의 .*도 사라져요/);
export const toast = (p: Page, text: string) =>
  p.getByRole("status").filter({ hasText: exactly(text) });

/** ⋯ → 메뉴 → "지우기" */
export async function chooseDelete(page: Page): Promise<void> {
  await expect(moreButton(page), "⋯ 이 답에 할 수 있는 것").toBeVisible();
  await moreButton(page).click();
  await expect(actionMenu(page)).toBeVisible();
  await menuDelete(page).click();
}

/** ⋯ → 지우기 → 확인 창이 열린다 */
export async function openDeleteWindow(page: Page): Promise<void> {
  await chooseDelete(page);
  await expect(deleteWindow(page), "답 지우기 확인 창").toBeVisible();
}

/** 확인 창의 이름·보이는 글·버튼(같은 부품인지 견줄 때) */
export async function windowSnapshot(
  page: Page,
): Promise<{ text: string; buttons: string[] }> {
  const w = deleteWindow(page);
  const text = (await w.innerText()).replace(/\s+/g, " ").trim();
  const buttons = await w
    .getByRole("button")
    .evaluateAll((els) =>
      els.map((e) =>
        (e.getAttribute("aria-label") ?? e.textContent ?? "").trim(),
      ),
    );
  return { text, buttons };
}

/** 페이지에 표시를 남긴다. 새로고침(문서를 다시 불러옴)하면 사라진다 */
export async function markDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __madangDeleteMark?: number }).__madangDeleteMark =
      1;
  });
}
export async function sameDocument(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      (window as unknown as { __madangDeleteMark?: number })
        .__madangDeleteMark === 1,
  );
}

// ----- 마당의 서버 상태(아래 가짜를 감싼다) -----

export type Phase = "before_reveal" | "after_reveal";

export interface MyAnswer {
  id: string;
  question_id: string;
  body: string;
  created_at: string;
  is_private: boolean;
}

/** 아래 가짜 API의 내 답과 시즌. 이 층이 읽고 바꾼다 */
export interface Yard {
  readonly solo: boolean;
  readonly closed: boolean;
  readonly title: string;
  readonly revealAt: string;
  readonly questions: readonly Question[];
  /** 다이어리 시즌 id(GET /me/diary) */
  readonly seasonId: string;
  loggedIn(): boolean;
  /** 지금 세션의 계정 id */
  userId(): string;
  revealed(): boolean;
  mine(): MyAnswer[];
  /** 서버에서 그 답을 지운다(다른 기기에서 지움과 같다) */
  remove(id: string): void;
  /** 다른 기기에서 나만 보기로 바꿈 */
  makePrivate(id: string): void;
}

export interface Reply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  delayMs?: number;
  abort?: boolean;
}

export interface SeenCall {
  method: string;
  path: string;
  at: number;
}

export interface SeedComment {
  by: string;
  body: string;
  mine?: boolean;
  hidden?: boolean;
}

export interface DeleteLayer {
  readonly yard: Yard;
  /** 이 층이 본 모든 API 요청(OPTIONS 빼고), 받은 차례 */
  readonly log: SeenCall[];
  /** 답 id → 그 답의 한마디(서버 상태) */
  readonly comments: Map<string, SeedComment[]>;
  /** GET /me/azit: 받은 기념품 목록을 만드는 함수 또는 실패 응답. 기본 빈 목록 */
  azit: ((yard: Yard) => MyKeepsake[]) | Reply;
  /** GET /answers/{id}/comments를 덮는다(undefined면 계약대로) */
  commentsReply: ((id: string) => Reply | undefined) | undefined;
  /** DELETE /answers/{id}를 덮는다(undefined면 계약대로) */
  deleteReply: ((id: string) => Reply | undefined) | undefined;
  /** DELETE /answers/{id} 응답을 늦춘다(ms, 서버 상태는 계약대로 바뀐다) */
  deleteDelayMs: number;
  /** DELETE를 받았을 때 화면에 확인 창이 보였는가(받은 차례). "확인 창 없이 DELETE 없음"을 본다 */
  readonly windowShownAtDelete: boolean[];
  /** DELETE를 받았을 때 화면에 한마디 문장이 보였는가 */
  readonly commentLineShownAtDelete: boolean[];
  /** GET /answers/{id}/comments에 응답을 보낸 시각(받은 차례) */
  readonly commentsAnsweredAt: number[];
  deletes(): SeenCall[];
  commentCalls(): SeenCall[];
  azitCalls(): SeenCall[];
  /** GET이 아닌 요청 */
  writes(): SeenCall[];
}

function cors(origin: string | undefined): Record<string, string> {
  return {
    "access-control-allow-origin": origin ?? "*",
    ...(origin ? { "access-control-allow-credentials": "true" } : {}),
    "access-control-expose-headers": "Retry-After, X-Request-Id",
    vary: "Origin",
    "cache-control": "no-store",
  };
}

const UNAUTHORIZED: Reply = {
  status: 401,
  body: { error: "unauthorized" },
  headers: { "www-authenticate": "Bearer" },
};
const NOT_FOUND: Reply = { status: 404, body: { error: "not_found" } };

/** 보이는 답이 아닌가(나만 보는 답). 이 시험의 질문은 모두 보이는 질문이다 */
const visible = (a: MyAnswer) => !a.is_private;

/**
 * 아래 가짜 API 위에 이 층을 건다. 아래 가짜를 깐 뒤, 페이지를 열기 전에 부른다.
 */
export async function addDeleteLayer(
  page: Page,
  yard: Yard,
): Promise<DeleteLayer> {
  const log: SeenCall[] = [];
  const layer: DeleteLayer = {
    yard,
    log,
    comments: new Map(),
    azit: () => [],
    commentsReply: undefined,
    deleteReply: undefined,
    deleteDelayMs: 0,
    windowShownAtDelete: [],
    commentLineShownAtDelete: [],
    commentsAnsweredAt: [],
    deletes: () =>
      log.filter(
        (c) => c.method === "DELETE" && /^\/answers\/[^/]+$/.test(c.path),
      ),
    commentCalls: () =>
      log.filter(
        (c) =>
          c.method === "GET" && /^\/answers\/[^/]+\/comments$/.test(c.path),
      ),
    azitCalls: () =>
      log.filter((c) => c.method === "GET" && c.path === "/me/azit"),
    writes: () => log.filter((c) => c.method !== "GET"),
  };

  const commentItems = (answerId: string) =>
    (layer.comments.get(answerId) ?? []).map((c, i) => ({
      id: `c0000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      answer_id: answerId,
      author_nickname: c.by,
      author_icon: OWNER_ICON,
      created_at: new Date(Date.UTC(2026, 11, 26, 3, 0, 0) - i * 60_000)
        .toISOString()
        .replace(".000Z", "Z"),
      body: c.body,
      is_mine: c.mine ?? false,
      is_hidden: c.hidden ?? false,
    }));

  const diarySeason = () => {
    const mine = yard.mine();
    if (mine.length === 0) return [];
    const textOf = (qid: string) =>
      yard.questions.find((x) => x.id === qid) ?? {
        text: "",
        answer_phase: "before_reveal" as Phase,
      };
    return [
      {
        id: yard.seasonId,
        title: yard.title,
        reveal_at: yard.revealAt,
        revealed: yard.revealed(),
        is_solo: yard.solo,
        is_deleted: false,
        is_closed: yard.closed,
        answers: mine.map((a) => ({
          id: a.id,
          question_id: a.question_id,
          question_text: textOf(a.question_id).text,
          answer_phase: textOf(a.question_id).answer_phase,
          question_state: "visible",
          body: a.body,
          created_at: a.created_at,
          is_private: a.is_private,
        })),
      },
    ];
  };

  const handle = (
    method: string,
    path: string,
    headers: Record<string, string>,
  ): Reply | undefined => {
    const del = method === "DELETE" ? /^\/answers\/([^/]+)$/.exec(path) : null;
    if (del) {
      const id = decodeURIComponent(del[1] ?? "");
      const forced = layer.deleteReply?.(id);
      if (forced) return forced;
      if (headers["x-client"] !== "web" || !headers["origin"])
        return { status: 403, body: { error: "forbidden" } };
      if (!yard.loggedIn()) return UNAUTHORIZED;
      const a = yard.mine().find((x) => x.id === id);
      if (!a) return NOT_FOUND;
      const others = yard
        .mine()
        .filter((x) => x.id !== a.id && visible(x)).length;
      if (!yard.solo && visible(a) && others === 0)
        return { status: 409, body: { error: "last_visible_answer" } };
      yard.remove(id);
      return { status: 204 };
    }
    const com =
      method === "GET" ? /^\/answers\/([^/]+)\/comments$/.exec(path) : null;
    if (com) {
      const id = decodeURIComponent(com[1] ?? "");
      const forced = layer.commentsReply?.(id);
      if (forced) return forced;
      if (!yard.loggedIn()) return UNAUTHORIZED;
      if (!yard.mine().some((x) => x.id === id)) return NOT_FOUND;
      if (!yard.revealed())
        return { status: 409, body: { error: "not_revealed" } };
      return { status: 200, body: { items: commentItems(id) } };
    }
    if (method === "GET" && path === "/me/azit") {
      if (!yard.loggedIn()) return UNAUTHORIZED;
      const azit = layer.azit;
      if (typeof azit !== "function") return azit;
      return {
        status: 200,
        body: { nickname: "털실", icon: null, keepsakes: azit(yard), bubbles: [] },
      };
    }
    if (method === "GET" && path === "/me/diary") {
      if (!yard.loggedIn()) return UNAUTHORIZED;
      return {
        status: 200,
        body: { seasons: diarySeason(), next_cursor: null },
      };
    }
    return undefined;
  };

  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      await route.fallback();
      return;
    }
    const url = new URL(req.url());
    const call: SeenCall = {
      method: req.method(),
      path: url.pathname,
      at: Date.now(),
    };
    log.push(call);
    const isDelete =
      call.method === "DELETE" && /^\/answers\/[^/]+$/.test(call.path);
    if (isDelete) {
      layer.windowShownAtDelete.push(
        await deleteWindow(page)
          .isVisible()
          .catch(() => false),
      );
      layer.commentLineShownAtDelete.push(
        await page
          .getByText(LINE_WITH_COMMENTS, { exact: true })
          .isVisible()
          .catch(() => false),
      );
    }
    if (isDelete && layer.deleteDelayMs > 0)
      await new Promise((r) => setTimeout(r, layer.deleteDelayMs));
    const reply =
      refuseOtherAccount(
        { ...call, headers: req.headers() },
        { loggedIn: yard.loggedIn(), userId: yard.userId() },
      ) ?? handle(call.method, call.path, req.headers());
    if (!reply) {
      await route.fallback();
      return;
    }
    if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
    if (/^\/answers\/[^/]+\/comments$/.test(call.path))
      layer.commentsAnsweredAt.push(Date.now());
    if (reply.abort) {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: reply.status,
      headers: {
        ...cors(req.headers()["origin"]),
        ...(reply.body === undefined
          ? {}
          : { "content-type": "application/json" }),
        ...(reply.headers ?? {}),
      },
      body: reply.body === undefined ? "" : JSON.stringify(reply.body),
    });
  });
  return layer;
}

// ----- 아래 가짜마다 Yard -----

function questionsOfBefore(api: BeforeApi): Question[] {
  return api.questions;
}

/** 흐름 02 가짜(링크 시즌, 공개 전) */
export function yardOfBefore(api: BeforeApi, closed = false): Yard {
  const seasonId = randomUUID();
  return {
    solo: false,
    closed,
    title: api.title,
    revealAt: api.revealAt,
    questions: questionsOfBefore(api),
    seasonId,
    loggedIn: () => api.loggedIn,
    userId: () => api.userId,
    revealed: () => api.isRevealed(),
    mine: () =>
      api.mine.map((a) => ({
        id: a.id,
        question_id: a.question_id,
        body: a.body ?? "",
        created_at: a.created_at,
        is_private: a.is_private,
      })),
    remove: (id) => {
      const i = api.mine.findIndex((x) => x.id === id);
      if (i >= 0) api.mine.splice(i, 1);
    },
    makePrivate: (id) => {
      const a = api.mine.find((x) => x.id === id);
      if (a) a.is_private = true;
    },
  };
}

/** 흐름 03 가짜(링크 시즌, 공개 후) */
export function yardOfAfter(api: AfterApi, closed = false): Yard {
  const seasonId = randomUUID();
  return {
    solo: false,
    closed,
    title: api.title,
    revealAt: api.revealAt,
    questions: api.questions,
    seasonId,
    loggedIn: () => api.loggedIn,
    userId: () => api.userId,
    revealed: () => api.isRevealed(),
    mine: () =>
      api.answers
        .filter((a) => api.isMine(a))
        .map((a) => ({
          id: a.id,
          question_id: a.question_id,
          body: a.body,
          created_at: a.created_at,
          is_private: a.is_private,
        })),
    remove: (id) => {
      const i = api.answers.findIndex((x) => x.id === id);
      if (i >= 0) api.answers.splice(i, 1);
    },
    makePrivate: (id) => {
      const a = api.answers.find((x) => x.id === id);
      if (a) a.is_private = true;
    },
  };
}

// ----- 링크 시즌 -----

export interface LinkBefore {
  api: BeforeApi;
  d: DeleteLayer;
}

/** 링크 시즌 공개 전(흐름 02 가짜, 로그인한 털실). closed면 닫힌 시즌 */
export async function installLinkBefore(
  page: Page,
  o: BeforeOptions & { closed?: boolean } = {},
): Promise<LinkBefore> {
  const { closed, ...rest } = o;
  const api =
    closed === undefined
      ? await installBeforeApi(page, rest)
      : await installClosedBefore(page, { ...rest, closed });
  const d = await addDeleteLayer(page, yardOfBefore(api, closed ?? false));
  return { api, d };
}

/** 링크 시즌 공개 전 + 번호·카카오 로그인(my-answer installBeforeWithLogin). makeTempSaved의 install로 쓴다 */
export function linkBeforeWithLogin(): {
  install: (page: Page, opts: BeforeLoginOptions) => Promise<BeforeApi>;
  layer: () => DeleteLayer;
} {
  let d: DeleteLayer | undefined;
  return {
    install: async (page, opts) => {
      const api = await installBeforeWithLogin(page, opts);
      d = await addDeleteLayer(page, yardOfBefore(api));
      return api;
    },
    layer: () => {
      if (!d) throw new Error("install을 먼저 부른다");
      return d;
    },
  };
}

export interface LinkAfter {
  api: AfterApi;
  d: DeleteLayer;
}

/** 링크 시즌 공개 후(흐름 03 가짜, 시계 고정, 연출 봄). closed면 닫힌 시즌 */
export async function installLinkAfter(
  page: Page,
  o: AfterOptions & { closed?: boolean } = {},
): Promise<LinkAfter> {
  const { closed, ...rest } = o;
  const api =
    closed === undefined
      ? await installAfterApi(page, rest)
      : await installClosedAfter(page, { ...rest, closed });
  const d = await addDeleteLayer(page, yardOfAfter(api, closed ?? false));
  return { api, d };
}

// ----- 혼자 시즌(흐름 04 가짜, 보는 계정 = 시즌 주인 솔방울) -----

/** flow-04 NOW = 서울 2026-12-08 10:00. 공개 후 혼자 시즌의 공개일(지난 시즌 전환 12-15 전) */
export const SOLO_REVEALED_AT = "2026-12-01T19:00:00+09:00";
/** 공개 전 혼자 시즌의 공개일(flow-04 기본) */
export const SOLO_BEFORE_AT = "2026-12-25T19:00:00+09:00";

export interface SoloSeed {
  /** 공개 전 질문 차례(0부터) */
  q: number;
  body: string;
  private?: boolean;
}

export interface Solo {
  api: Flow04Api;
  d: DeleteLayer;
  questions: Question[];
  /** 질문 차례 → 그 질문의 내 답 id */
  idOf(q: number): string;
  code: string;
}

/**
 * 혼자 시즌. 시즌 요약·답 목록을 이 파일의 내 답 목록으로 덮는다(../hanmadi/solo.e2e.ts와 같은 방식):
 * viewer.is_participant = 보이는 답이 있음, reveal_seen true, summary.questions.has_mine. summary.participants는 ../flow-04 가짜 그대로(주인 = 나).
 */
export async function installSolo(
  page: Page,
  o: { revealed: boolean; seeds: SoloSeed[] },
): Promise<Solo> {
  const api = await installFlow04(page, {
    loggedIn: true,
    seasons: [
      {
        visibility: "private",
        revealAt: o.revealed ? SOLO_REVEALED_AT : SOLO_BEFORE_AT,
      },
    ],
  });
  const s = api.season;
  const before = s.questions.filter((x) => x.answer_phase === "before_reveal");
  const qAt = (i: number): Question => {
    const x = before[i];
    if (!x) throw new Error(`공개 전 질문 ${i}번이 없다`);
    return x;
  };
  const mine: MyAnswer[] = o.seeds.map((seed, n) => ({
    id: randomUUID(),
    question_id: qAt(seed.q).id,
    body: seed.body,
    created_at: new Date(
      Date.parse("2026-11-20T09:00:00+09:00") + n * 3_600_000,
    ).toISOString(),
    is_private: seed.private ?? false,
  }));
  const item = (a: MyAnswer) => ({
    ...a,
    author_nickname: OWNER_NICKNAME,
    author_icon: OWNER_ICON,
    is_mine: true,
  });
  const revealed = () => api.now() >= Date.parse(s.reveal_at);
  api.on("GET /invites/{code}/summary", (call, a) => {
    const reply = a.defaultReply(call);
    if (reply.status !== 200) return reply;
    const body = reply.body as {
      viewer: { is_participant: boolean; reveal_seen: boolean };
      summary: {
        questions: { question_id: string; has_mine: boolean }[];
      } | null;
    };
    body.viewer.is_participant = mine.some(visible);
    body.viewer.reveal_seen = true;
    if (body.summary) {
      for (const x of body.summary.questions)
        x.has_mine = mine.some((m) => m.question_id === x.question_id);
      // (#679) 얼굴 장식은 서버 모양 그대로 summary.participants(주인 = 나 하나)로 그린다. 공개 전에는 얼굴이 아니다
    }
    return reply;
  });
  api.on("GET /invites/{code}/answers", (call) => {
    const qid = new URL(call.url).searchParams.get("question_id");
    return {
      status: 200,
      body: {
        answers: mine
          .filter((x) => qid === null || x.question_id === qid)
          .map(item),
        next_cursor: null,
      },
    };
  });
  const yard: Yard = {
    solo: true,
    closed: false,
    title: s.title,
    revealAt: s.reveal_at,
    questions: s.questions,
    seasonId: s.id,
    loggedIn: () => api.loggedIn,
    userId: () => api.userId,
    revealed,
    mine: () => mine.map((a) => ({ ...a })),
    remove: (id) => {
      const i = mine.findIndex((x) => x.id === id);
      if (i >= 0) mine.splice(i, 1);
    },
    makePrivate: (id) => {
      const a = mine.find((x) => x.id === id);
      if (a) a.is_private = true;
    },
  };
  const d = await addDeleteLayer(page, yard);
  const ids = new Map(o.seeds.map((seed, n) => [seed.q, mine[n]?.id ?? ""]));
  return {
    api,
    d,
    questions: before,
    idOf: (i) => {
      const id = ids.get(i);
      if (!id) throw new Error(`질문 ${i}번에 내 답이 없다`);
      return id;
    },
    code: s.invite_code,
  };
}

/** 혼자 시즌 질문 i번(공개 전 질문) */
export function soloQ(s: Solo, i: number): Question {
  const x = s.questions[i];
  if (!x) throw new Error(`혼자 시즌 질문 ${i}번이 없다`);
  return x;
}

// ----- 내 답 읽기 열기 -----

/** 공개 전 마당(트리 "질문 보기") → 질문 시트 → 그 질문의 "내 답" 줄 → 내 답 읽기 */
export async function openMineBefore(
  page: Page,
  x: Question,
  o: { private?: boolean; path?: string } = {},
): Promise<void> {
  await page.goto(o.path ?? YARD_PATH);
  await expect(tree(page)).toBeVisible();
  await openSheet(page);
  await (o.private ? privateMineRow(page, x) : mineRow(page, x)).click();
  await expect(writer(page)).toBeVisible();
}

/**
 * 공개 후 마당(트리 "모두의 답 읽기") → 읽기 시트 → 그 질문 줄을 펼쳐 맨 위 내 카드 → 내 답 읽기(⋯ 있음, #870).
 * #714(12-22): 읽는 사람 시트에는 "내 답" 칩이 없다. 내 카드를 누르면 내 답 읽기(07 "펼침" 표). o.private는 #714 뒤 쓰지 않는다
 * (나만 보는 답도 같은 내 카드).
 */
export async function openMineAfter(
  page: Page,
  x: Question,
  o: { private?: boolean; path?: string } = {},
): Promise<void> {
  if (o.path) {
    await page.goto(o.path);
    await expect(readTree(page)).toBeVisible();
  } else await openRevealedYard(page);
  await openReadSheet(page);
  await unfold(page, x);
  await expect(myCards(page)).toHaveCount(1);
  await myCards(page).click();
  await expect(writer(page)).toBeVisible();
}

/** 공개 전 질문 시트의 "쓰기" 줄 */
export const writeRowIn = (p: Page, x: Question) =>
  questionSheet(p).getByRole("button", {
    name: `${x.text}, 쓰기`,
    exact: true,
  });
/** #714: 공개 후 읽는 사람 읽기 시트의 접힌 줄(내 답 없음이면 이름이 질문 글 그대로, 있으면 "{질문}, 내 답 있음") */
export const foldRowIn = (p: Page, x: Question, mine: boolean) =>
  readSheet(p).getByRole("button", {
    name: mine ? `${x.text}, 내 답 있음` : x.text,
    exact: true,
  });

/** scope 안에 본문의 앞 세 낱말이 보이는가(미리보기) */
export const bodyIn = (scope: Locator, body: string) =>
  scope.getByText(
    new RegExp(body.split(/\s+/).slice(0, 3).map(escapeRe).join("\\s+")),
  );
