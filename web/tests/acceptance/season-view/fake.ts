// 시즌 안 화면 공통(#568)의 가짜 API. 새 세계를 만들지 않고 두 화면의 기존 가짜 위에 한마디 경로 넷만 더 건다(README "테스트 방식").
//   - 남의 아지트: ../azit-visit/fake-api.ts installApi(시즌·요약·답 목록 + author_nickname 거르기·GET /azits/{nickname})
//   - 다이어리: ../diary/fake-api.ts installApi(GET /me/diary, PATCH·DELETE /answers/{id})
//   - 한마디: 이 파일의 installComments. 계약 contracts/comments.md(GET·POST /answers/{answer_id}/comments, DELETE·PATCH /comments/{comment_id}).
//     답마다 응답을 덮어쓸 수 있고(onAnswer), 응답을 붙잡아 두었다가 놓을 수 있다(hold). 요청은 답 id와 함께 모두 남긴다.
// Playwright는 나중에 건 route를 먼저 부른다. 이 파일의 route는 화면 가짜 뒤에 걸려 먼저 불리고, 한마디가 아니면 route.fallback()으로 넘긴다.
// 기존 가짜 파일은 고치지 않는다.
import { randomUUID } from "node:crypto";
import { expect, type Page, type Route } from "@playwright/test";
import {
  API_ORIGIN as AZIT_ORIGIN,
  ME as AZIT_ME,
  MY_ICON,
  iconFor,
  installApi as installAzitApi,
  type FakeApi as AzitApi,
  type Icon,
} from "../azit-visit/fake-api";
import {
  API_ORIGIN as DIARY_ORIGIN,
  MY_NICKNAME,
  installApi as installDiaryApi,
  type FakeApi as DiaryApi,
  type QuestionState,
} from "../diary/fake-api";
import { refuseOtherAccount } from "../x-account";

export const GET_COMMENTS = "GET /answers/{answer_id}/comments";
export const POST_COMMENT = "POST /answers/{answer_id}/comments";
export const DELETE_COMMENT = "DELETE /comments/{comment_id}";
export const PATCH_COMMENT = "PATCH /comments/{comment_id}";

export interface Reply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** 응답 대신 연결을 끊는다(네트워크 끊김) */
  abort?: boolean;
}

export interface CommentCall {
  key: string;
  method: string;
  path: string;
  /** 한마디 목록·쓰기면 그 답 id, 한마디 하나 경로면 그 한마디 id */
  id: string;
  body: unknown;
  /** 요청이 가짜에 닿은 때(실제 시간 ms) */
  at: number;
}

/** 한마디 하나(가짜가 들고 있는 것) */
export interface StoredComment {
  id: string;
  answerId: string;
  by: string;
  body: string;
  createdAt: string;
  isHidden: boolean;
}

/** 시험 한마디: 목록의 몇 번째 답(0부터)에 누가 무엇을 언제 */
export interface CommentSeed {
  on: number;
  by: string;
  body: string;
  at: string;
  hidden?: boolean;
}

/** 답 하나에 대한 덮어쓰기. undefined면 기본 동작 */
export type AnswerOverride = (
  call: CommentCall,
) => Reply | undefined | Promise<Reply | undefined>;

/** 화면 가짜가 알려 주는 답의 사정 */
export interface AnswerWorld {
  /** 보는 계정 닉네임 */
  viewer: string;
  /** 답 주인 닉네임. 없는 답이면 undefined */
  ownerOf(answerId: string): string | undefined;
  /** 계약 GET·POST 검사(공개 전 409, 보관 질문·지운 시즌 404 등). 통과면 null */
  gate(answerId: string): Reply | null;
  iconOf(nickname: string): Icon;
  loggedIn(): boolean;
  /** 지금 세션의 계정 id */
  userId(): string;
  now(): number;
}

const notFound: Reply = { status: 404, body: { error: "not_found" } };

/** 붙잡은 응답. release()를 부를 때까지 그 요청은 응답이 없다 */
export interface Hold {
  release(reply?: Reply): void;
  /** 붙잡힌 요청이 하나라도 닿았는가 */
  reached(): boolean;
}

export class FakeComments {
  readonly calls: CommentCall[] = [];
  readonly comments: StoredComment[] = [];
  private readonly perAnswer = new Map<string, AnswerOverride>();
  private readonly perKey = new Map<string, AnswerOverride>();

  constructor(
    readonly world: AnswerWorld,
    readonly answerIds: readonly string[],
    seeds: readonly CommentSeed[],
  ) {
    for (const s of seeds) {
      const answerId = answerIds[s.on];
      if (!answerId) throw new Error(`${s.on}번 답이 없다`);
      this.comments.push({
        id: randomUUID(),
        answerId,
        by: s.by,
        body: s.body,
        createdAt: new Date(s.at).toISOString(),
        isHidden: s.hidden ?? false,
      });
    }
  }

  /** 이 답의 한마디 요청(GET·POST)을 덮어쓴다 */
  onAnswer(answerId: string, fn: AnswerOverride): this {
    this.perAnswer.set(answerId, fn);
    return this;
  }

  offAnswer(answerId: string): this {
    this.perAnswer.delete(answerId);
    return this;
  }

  /** 경로 하나(모든 답)를 덮어쓴다 */
  on(key: string, fn: AnswerOverride): this {
    this.perKey.set(key, fn);
    return this;
  }

  off(key: string): this {
    this.perKey.delete(key);
    return this;
  }

  /** 이 답의 다음 GET 응답을 붙잡는다. 놓을 때 reply를 주면 그것을, 안 주면 기본 응답을 준다 */
  holdGet(answerId: string): Hold {
    let open: (r: Reply | undefined) => void = () => undefined;
    const gate = new Promise<Reply | undefined>((resolve) => {
      open = resolve;
    });
    let hit = false;
    const prev = this.perAnswer.get(answerId);
    this.perAnswer.set(answerId, async (call) => {
      if (call.method !== "GET") return prev ? prev(call) : undefined;
      hit = true;
      const r = await gate;
      return r;
    });
    return {
      release: (reply?: Reply) => open(reply),
      reached: () => hit,
    };
  }

  /** 이 답 id의 GET 수 */
  getsOf(answerId: string): number {
    return this.calls.filter((c) => c.key === GET_COMMENTS && c.id === answerId)
      .length;
  }

  callsTo(key: string): CommentCall[] {
    return this.calls.filter((c) => c.key === key);
  }

  commentsOn(answerId: string): StoredComment[] {
    return this.comments.filter((c) => c.answerId === answerId);
  }

  /** 계약 CommentItem(보는 계정 시점) */
  toItem(c: StoredComment, owner: string) {
    const viewer = this.world.viewer;
    return {
      id: c.id,
      answer_id: c.answerId,
      author_nickname: c.by,
      author_icon: this.world.iconOf(c.by),
      created_at: c.createdAt,
      body: c.body,
      is_mine: c.by === viewer,
      is_hidden:
        viewer === owner ? (c.by === owner ? false : c.isHidden) : null,
    };
  }

  defaultReply(call: CommentCall): Reply {
    if (!this.world.loggedIn()) {
      return {
        status: 401,
        body: { error: "unauthorized" },
        headers: { "www-authenticate": "Bearer" },
      };
    }
    const viewer = this.world.viewer;
    switch (call.key) {
      case GET_COMMENTS: {
        const owner = this.world.ownerOf(call.id);
        if (owner === undefined) return notFound;
        const g = this.world.gate(call.id);
        if (g) return g;
        const items = this.commentsOn(call.id)
          .filter((c) => !c.isHidden || viewer === owner || c.by === viewer)
          .sort(
            (x, y) =>
              Date.parse(y.createdAt) - Date.parse(x.createdAt) ||
              (x.id < y.id ? 1 : -1),
          )
          .map((c) => this.toItem(c, owner));
        return { status: 200, body: { items } };
      }
      case POST_COMMENT: {
        const owner = this.world.ownerOf(call.id);
        if (owner === undefined) return notFound;
        const g = this.world.gate(call.id);
        if (g) return g;
        const raw = (call.body as Record<string, unknown> | null)?.["body"];
        const text = typeof raw === "string" ? raw.trim() : "";
        if (text.length < 1 || [...text].length > 200) {
          return { status: 400, body: { error: "invalid_comment_body" } };
        }
        const c: StoredComment = {
          id: randomUUID(),
          answerId: call.id,
          by: viewer,
          body: text,
          createdAt: new Date(this.world.now()).toISOString(),
          isHidden: false,
        };
        this.comments.push(c);
        return { status: 201, body: this.toItem(c, owner) };
      }
      case DELETE_COMMENT: {
        const i = this.comments.findIndex(
          (c) => c.id === call.id && c.by === viewer,
        );
        if (i < 0) return notFound;
        this.comments.splice(i, 1);
        return { status: 204 };
      }
      case PATCH_COMMENT: {
        const c = this.comments.find((x) => x.id === call.id);
        const owner = c ? this.world.ownerOf(c.answerId) : undefined;
        if (!c || owner !== viewer || c.by === owner) return notFound;
        const v = (call.body as Record<string, unknown> | null)?.["is_hidden"];
        if (typeof v !== "boolean")
          return { status: 400, body: { error: "invalid_body" } };
        c.isHidden = v;
        return { status: 200, body: this.toItem(c, owner) };
      }
      default:
        return notFound;
    }
  }

  async reply(call: CommentCall): Promise<Reply> {
    const byAnswer =
      call.key === GET_COMMENTS || call.key === POST_COMMENT
        ? this.perAnswer.get(call.id)
        : undefined;
    const r1 = byAnswer ? await byAnswer(call) : undefined;
    if (r1) return r1;
    const byKey = this.perKey.get(call.key);
    const r2 = byKey ? await byKey(call) : undefined;
    return r2 ?? this.defaultReply(call);
  }
}

/** 한마디 경로면 계약 틀 "METHOD /path"와 id, 아니면 null */
function commentRoute(
  method: string,
  path: string,
): { key: string; id: string } | null {
  const a = /^\/answers\/([^/]+)\/comments$/.exec(path);
  if (a?.[1])
    return {
      key: `${method} /answers/{answer_id}/comments`,
      id: decodeURIComponent(a[1]),
    };
  const c = /^\/comments\/([^/]+)$/.exec(path);
  if (c?.[1])
    return {
      key: `${method} /comments/{comment_id}`,
      id: decodeURIComponent(c[1]),
    };
  return null;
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

async function routeComments(
  page: Page,
  origin: string,
  fake: FakeComments,
): Promise<void> {
  await page.route(`${origin}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const hit = commentRoute(req.method(), url.pathname);
    if (req.method() === "OPTIONS" || hit === null) {
      await route.fallback();
      return;
    }
    let body: unknown = null;
    const raw = req.postData();
    if (raw !== null && raw !== "") {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const call: CommentCall = {
      ...hit,
      method: req.method(),
      path: url.pathname,
      body,
      at: Date.now(),
    };
    fake.calls.push(call);
    const reply =
      refuseOtherAccount(
        { method: call.method, path: call.path, headers: req.headers() },
        { loggedIn: fake.world.loggedIn(), userId: fake.world.userId() },
      ) ?? (await fake.reply(call));
    if (reply.abort) {
      await route.abort("internetdisconnected").catch(() => undefined);
      return;
    }
    await route
      .fulfill({
        status: reply.status,
        headers: {
          ...cors(req.headers()["origin"]),
          ...(reply.body === undefined
            ? {}
            : { "content-type": "application/json" }),
          ...(reply.headers ?? {}),
        },
        body: reply.body === undefined ? "" : JSON.stringify(reply.body),
      })
      .catch(() => undefined);
  });
}

// ----- 두 화면의 세계 -----

/** 목록 카드 하나가 될 답: 질문 글과 본문 */
export interface AnswerSeed {
  q: string;
  body: string;
  /** 다이어리만: 나만 보는 답 */
  private?: boolean;
  /** 다이어리만: 질문 상태(#322). 기본 visible */
  questionState?: QuestionState;
}

export interface Opened {
  screen: ScreenId;
  /** 목록 순서대로 답 id */
  ids: string[];
  /** 목록 순서대로 질문 글 */
  questions: string[];
  comments: FakeComments;
  /** 시즌 안 화면 주소 */
  path: string;
  /** 이 시즌 안 화면 바로 앞 화면 주소(방 화면 또는 시즌 목록 화면) */
  parentPath: string;
  /** 한 장의 입력 줄 자리표시 */
  placeholder: string;
  /** 한 장 머리에 보이는 이름(남의 아지트: O 닉네임, 다이어리: 시즌 이름) */
  pageHead: string;
  azit?: AzitApi;
  diary?: DiaryApi;
}

export type ScreenId = "azit" | "diary";

/** 남의 아지트 주인 O */
export const O = "가람";
export const AZIT_CODE = "7K3M-Q9TD";
export const AZIT_TITLE = "우리들의 크리스마스";
/** 아지트 세계의 시즌 공개(서울 12-25 19:00). 가짜의 지금은 서울 12-26 12:00 */
export const AZIT_REVEAL = "2026-12-25T19:00:00+09:00";
/** 다이어리 공개 후 시즌(가짜의 지금은 서울 12-11 10:00) */
export const DIARY_TITLE = "가을 독서 모임";
export const DIARY_REVEAL_PAST = "2026-11-30T19:00:00+09:00";
/** 다이어리 공개 전 시즌 */
export const DIARY_REVEAL_FUTURE = "2026-12-25T19:00:00+09:00";
/** 답이 남겨진 날(두 세계 모두 서울 "12월 1일"). 한마디 날짜와 겹치지 않는다 */
export const ANSWERED_AT = "2026-12-01T03:00:00Z";

export const ME = AZIT_ME;
if (MY_NICKNAME !== AZIT_ME) throw new Error("두 가짜의 내 닉네임이 다르다");

export interface OpenOptions {
  answers: readonly AnswerSeed[];
  comments?: readonly CommentSeed[];
  /** 다이어리 시즌 모양(기본: 링크 시즌, 공개 후, 열림) */
  diarySeason?: {
    revealAt?: string;
    solo?: boolean;
    deleted?: boolean;
    closed?: boolean;
    title?: string;
  };
  /** 주소로 바로 열지 않고 앞 화면을 먼저 연다(기록 확인용) */
  viaParent?: boolean;
  /** 시즌 안 화면을 열지 않는다(가짜만 깐다) */
  noGoto?: boolean;
}

/** 남의 아지트: 가짜를 깔고 O의 시즌 안 화면을 연다 */
export async function openAzit(page: Page, o: OpenOptions): Promise<Opened> {
  const azit = await installAzitApi(page, {
    loggedIn: true,
    seasons: [
      {
        code: AZIT_CODE,
        title: AZIT_TITLE,
        revealAt: AZIT_REVEAL,
        owner: "솔방울",
        questions: o.answers.map((a) => ({ text: a.q })),
        answers: o.answers.map((a, i) => ({
          by: O,
          q: i,
          body: a.body,
          at: ANSWERED_AT,
        })),
      },
    ],
    owners: [
      {
        nickname: O,
        keepsakes: [{ object_type: "tree", year: 2026 }],
        joint: [AZIT_CODE],
      },
    ],
  });
  const season = azit.seasons[0];
  if (!season) throw new Error("아지트 시즌이 없다");
  const ids = season.answers.map((a) => a.id);
  const names = [...new Set(season.answers.map((a) => a.by))];
  const startedAt = Date.now();
  const world: AnswerWorld = {
    viewer: AZIT_ME,
    ownerOf: (id) => season.answers.find((a) => a.id === id)?.by,
    gate: () => null,
    iconOf: (n) =>
      n === AZIT_ME ? MY_ICON : iconFor(names.indexOf(n) + 2 + n.length),
    loggedIn: () => azit.loggedIn,
    userId: () => azit.userId,
    now: () => Date.now() - startedAt + Date.parse("2026-12-26T12:00:00+09:00"),
  };
  const comments = new FakeComments(world, ids, o.comments ?? []);
  await routeComments(page, AZIT_ORIGIN, comments);
  const parentPath = `/azit/${encodeURIComponent(O)}`;
  const path = `${parentPath}/${AZIT_CODE}`;
  if (!o.noGoto) {
    if (o.viaParent) await openParent(page, parentPath, AZIT_TITLE);
    await page.goto(path);
  }
  return {
    screen: "azit",
    ids,
    questions: o.answers.map((a) => a.q),
    comments,
    path,
    parentPath,
    placeholder: `${O}님에게 한마디`,
    pageHead: O,
    azit,
  };
}

/**
 * 앞 화면을 열고, 그 화면이 다 준비될 때까지(세션 확인과 목록이 끝나 이 시즌으로 가는 길이 보일 때까지) 기다린다.
 * 사람은 앞 화면이 그려진 뒤에 눌러 들어간다. 준비 전에 떠나면 앞 화면의 세션 확인이 중단되고,
 * WebKit에서는 그 화면이 자기 기록을 "/"로 바꿔 쓴 일이 있다(#608, trace: GET /auth/me 상태 -1 뒤 두 번째 뒤로 가기가 GET /).
 * 그러면 시험이 보는 것은 시즌 안 화면의 기록이 아니라 앞 화면의 중단이다. 그래서 기다린다.
 * 부모 화면이 준비되기 전에 떠나면 앱이 중단된 세션 확인을 로그아웃으로 읽고 replaceState로 기록을 바꾼다.
 * 이 앱 버그는 #609에서 고친다. 이 기다림은 그 버그를 가리려는 것이 아니라 실제 사용(그린 뒤 눌러 들어감)에 맞춘 것이다.
 */
async function openParent(page: Page, parentPath: string, seasonTitle: string) {
  await page.goto(parentPath);
  await expect(
    page.getByRole("link", { name: seasonTitle }).first(),
    "앞 화면에 이 시즌으로 가는 길이 보인다",
  ).toBeVisible();
}

/** 다이어리: 가짜를 깔고 그 시즌의 시즌 안 화면을 주소로 연다 */
export async function openDiary(page: Page, o: OpenOptions): Promise<Opened> {
  const s = o.diarySeason ?? {};
  const title = s.title ?? DIARY_TITLE;
  const diary = await installDiaryApi(page, {
    loggedIn: true,
    seasons: [
      {
        title,
        revealAt: s.revealAt ?? DIARY_REVEAL_PAST,
        solo: s.solo ?? false,
        deleted: s.deleted ?? false,
        closed: s.closed ?? false,
        answers: o.answers.map((a) => ({
          question: a.q,
          body: a.body,
          createdAt: ANSWERED_AT,
          private: a.private ?? false,
          questionState: a.questionState ?? "visible",
        })),
      },
    ],
  });
  const season = diary.season(title);
  const ids = season.answers.map((a) => a.id);
  const world: AnswerWorld = {
    viewer: MY_NICKNAME,
    ownerOf: (id) =>
      diary.seasons.some((x) => x.answers.some((a) => a.id === id))
        ? MY_NICKNAME
        : undefined,
    // 계약 comments GET·POST: 지운 시즌 404 → 공개 전 409 → 보관·지운 질문 404
    gate: (id) => {
      const x = diary.seasons.find((y) => y.answers.some((a) => a.id === id));
      const a = x?.answers.find((y) => y.id === id);
      if (!x || !a) return notFound;
      if (x.is_deleted) return notFound;
      if (diary.now() < Date.parse(x.reveal_at))
        return { status: 409, body: { error: "not_revealed" } };
      if (a.question_state !== "visible") return notFound;
      return null;
    },
    iconOf: (n) => (n === MY_NICKNAME ? MY_ICON : iconFor(n.length + 3)),
    loggedIn: () => diary.loggedIn,
    userId: () => diary.userId,
    now: () => diary.now(),
  };
  const comments = new FakeComments(world, ids, o.comments ?? []);
  await routeComments(page, DIARY_ORIGIN, comments);
  const path = `/diary/${season.id}`;
  if (!o.noGoto) {
    if (o.viaParent) await openParent(page, "/diary", title);
    await page.goto(path);
  }
  return {
    screen: "diary",
    ids,
    questions: o.answers.map((a) => a.q),
    comments,
    path,
    parentPath: "/diary",
    placeholder: "내 답에 한마디",
    pageHead: title,
    diary,
  };
}

export async function openScreen(
  page: Page,
  screen: ScreenId,
  o: OpenOptions,
): Promise<Opened> {
  return screen === "azit" ? openAzit(page, o) : openDiary(page, o);
}
