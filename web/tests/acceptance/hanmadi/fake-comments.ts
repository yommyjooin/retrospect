// 한마디 가짜 API(이슈 #481). 흐름 03 ①의 가짜(../flow-03/fake-api.ts)는 그대로 두고, 그 위에 한마디 경로 네 개만 더 받는다.
// 계약: docs/architecture/contracts/comments.md (GET·POST /answers/{answer_id}/comments, DELETE·PATCH /comments/{comment_id}), 12-17 동작 변경(내 답에 쓰기, 최신순, 혼자 시즌, 요청 수 429) 반영.
// 답·시즌·보는 계정의 상태는 흐름 03 가짜(FakeApi)에서 읽는다. 그래서 api.makePrivate(...)처럼 다른 기기에서 한 일도 그대로 판정된다.
// MSW에 기대지 않는다: page.route로 브라우저의 실제 fetch를 가로챈다. installApi 뒤에 부르면 이 경로만 여기서 받는다
// (Playwright는 나중에 등록한 route를 먼저 부르고, 이 가짜는 한마디가 아닌 요청을 route.fallback()으로 흐름 03 가짜에 넘긴다).
import { randomUUID } from "node:crypto";
import type { Page, Route } from "@playwright/test";
import { isWebRequest } from "../flow-01/fake-api";
import { API_ORIGIN, REVEAL_QUESTION, q, type Call, type FakeApi, type Icon, type Reply } from "../flow-03/fake-api";
import {
  canToggleHidden,
  cleanCommentBody,
  commentsFor,
  isHiddenFor,
  isRateLimited,
  retryAfterSeconds,
  type StoredComment,
} from "./comment-rules";
import { refuseOtherAccount } from "../x-account";

/** CommentItem(계약 "한마디"). 키는 정확히 이것뿐이다 */
export interface CommentItem {
  id: string;
  answer_id: string;
  author_nickname: string;
  author_icon: Icon;
  created_at: string;
  body: string;
  is_mine: boolean;
  is_hidden: boolean | null;
}

export const COMMENT_ITEM_KEYS = [
  "answer_id",
  "author_icon",
  "author_nickname",
  "body",
  "created_at",
  "id",
  "is_hidden",
  "is_mine",
] as const;

export const GET_COMMENTS = "GET /answers/{answer_id}/comments";
export const POST_COMMENT = "POST /answers/{answer_id}/comments";
export const DELETE_COMMENT = "DELETE /comments/{comment_id}";
export const PATCH_COMMENT = "PATCH /comments/{comment_id}";

/** 한마디 경로면 계약 틀의 "METHOD /path", 아니면 null */
export function commentRouteKey(method: string, path: string): string | null {
  if (/^\/answers\/[^/]+\/comments$/.test(path)) return `${method} /answers/{answer_id}/comments`;
  if (/^\/comments\/[^/]+$/.test(path)) return `${method} /comments/{comment_id}`;
  return null;
}

/** 시험 한마디 하나 */
export interface CommentSeed {
  /** 한마디가 달린 답: 그 답을 쓴 사람과 질문(공개 전 질문 번호 또는 공개일 질문) */
  on: { by: string; q: number | "reveal" };
  /** 쓴 사람 닉네임 */
  by: string;
  body: string;
  /** created_at(ISO, 오프셋 포함) */
  at: string;
  /** 답 주인이 숨겼다. 기본 false */
  hidden?: boolean;
}

/** "METHOD /path" 하나를 덮어쓴다. undefined를 돌려주면 기본 동작 */
export type CommentOverride = (call: Call, fake: FakeComments) => Reply | undefined | Promise<Reply | undefined>;

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const notFound: Reply = { status: 404, body: { error: "not_found" } };

export class FakeComments {
  readonly calls: Call[] = [];
  readonly overrides = new Map<string, CommentOverride>();
  readonly comments: StoredComment[] = [];

  constructor(
    readonly api: FakeApi,
    seeds: readonly CommentSeed[] = [],
  ) {
    for (const s of seeds) {
      this.comments.push({
        id: randomUUID(),
        answerId: this.answerIdOf(s.on.by, s.on.q),
        by: s.by,
        body: s.body,
        createdAt: new Date(s.at).toISOString(),
        isHidden: s.hidden ?? false,
      });
    }
  }

  /** 이 사람이 이 질문에 남긴 답의 id */
  answerIdOf(by: string, question: number | "reveal"): string {
    const qid = question === "reveal" ? REVEAL_QUESTION.id : q(question).id;
    const a = this.api.answers.find((x) => x.by === by && x.question_id === qid);
    if (!a) throw new Error(`${by}의 답이 없다`);
    return a.id;
  }

  on(key: string, fn: CommentOverride): this {
    this.overrides.set(key, fn);
    return this;
  }

  callsTo(key: string): Call[] {
    return this.calls.filter((c) => commentRouteKey(c.method, c.path) === key);
  }

  /** 이 답에 달린 한마디(저장된 그대로, 숨긴 것 포함) */
  commentsOn(answerId: string): StoredComment[] {
    return this.comments.filter((c) => c.answerId === answerId);
  }

  private viewer(): string {
    return this.api.nickname ?? "";
  }

  toItem(c: StoredComment, answerOwner: string): CommentItem {
    const viewer = this.viewer();
    return {
      id: c.id,
      answer_id: c.answerId,
      author_nickname: c.by,
      author_icon: this.api.iconOf(c.by),
      created_at: c.createdAt,
      body: c.body,
      is_mine: this.api.loggedIn && c.by === viewer,
      is_hidden: isHiddenFor(viewer, answerOwner, c),
    };
  }

  /** 계약의 기본 동작 */
  defaultReply(call: Call): Reply {
    const key = commentRouteKey(call.method, call.path);
    // CSRF(auth 계약 "웹 세션"): 흐름 03 가짜와 같은 판정
    if (
      this.api.loggedIn &&
      STATE_CHANGING.has(call.method) &&
      call.headers["authorization"] === undefined &&
      (!isWebRequest(call) || !call.headers["origin"] || call.headers["origin"] === "null")
    ) {
      return { status: 403, body: { error: "forbidden" } };
    }
    if (!this.api.loggedIn) {
      return { status: 401, body: { error: "unauthorized" }, headers: { "www-authenticate": "Bearer" } };
    }
    switch (key) {
      case GET_COMMENTS:
        return this.list(call);
      case POST_COMMENT:
        return this.create(call);
      case DELETE_COMMENT:
        return this.remove(call);
      case PATCH_COMMENT:
        return this.patch(call);
      default:
        return notFound;
    }
  }

  /** GET·POST 공통 2–4: 없는 답 404 → 볼 수 있는 계정 아님 403 → 공개 전 409. 통과하면 그 답 */
  private openAnswer(call: Call): { reply: Reply } | { answer: FakeApi["answers"][number] } {
    const id = decodeURIComponent(call.path.split("/")[2] ?? "");
    const a = this.api.answers.find((x) => x.id === id);
    if (!a) return { reply: notFound };
    if (!this.api.canView()) return { reply: { status: 403, body: { error: "not_participant" } } };
    if (!this.api.isRevealed()) return { reply: { status: 409, body: { error: "not_revealed" } } };
    return { answer: a };
  }

  private list(call: Call): Reply {
    const r = this.openAnswer(call);
    if ("reply" in r) return r.reply;
    const a = r.answer;
    // 5: 남의 나만 보는 답은 404(흐름 03의 질문은 모두 보이는 질문이다)
    if (!this.api.isMine(a) && a.is_private) return notFound;
    const items = commentsFor(this.viewer(), a.by, this.commentsOn(a.id)).map((c) => this.toItem(c, a.by));
    return { status: 200, body: { items } };
  }

  private create(call: Call): Reply {
    const r = this.openAnswer(call);
    if ("reply" in r) return r.reply;
    const a = r.answer;
    // 5 solo_season·6 own_answer는 12-17에 없앴다(혼자 시즌에도, 내 답에도 쓴다)
    // 7: 남의 나만 보는 답은 404. 내 나만 보는 답에는 쓴다(그 한마디는 답 주인만 받는다)
    if (!this.api.isMine(a) && a.is_private) return notFound;
    if (this.api.nickname === null) return { status: 409, body: { error: "nickname_required" } };
    const b = call.body;
    if (b === null || typeof b !== "object" || Array.isArray(b) || !Object.hasOwn(b, "body")) {
      return { status: 400, body: { error: "invalid_body" } };
    }
    const text = cleanCommentBody((b as Record<string, unknown>)["body"]);
    if (text === null) return { status: 400, body: { error: "invalid_comment_body" } };
    // 11: 요청 수 제한(12-17 Q7-481b A). 개수 상한(409 comment_limit)은 없앴다. 거절된 요청은 행이 없어 세지 않는다
    const nowMs = this.api.clock().getTime();
    if (isRateLimited(this.viewer(), nowMs, this.comments)) {
      return {
        status: 429,
        body: { error: "too_many_requests" },
        headers: { "retry-after": String(retryAfterSeconds(this.viewer(), nowMs, this.comments)) },
      };
    }
    const c: StoredComment = {
      id: randomUUID(),
      answerId: a.id,
      by: this.viewer(),
      body: text,
      createdAt: this.api.clock().toISOString(),
      isHidden: false,
    };
    this.comments.push(c);
    return { status: 201, body: this.toItem(c, a.by) };
  }

  private remove(call: Call): Reply {
    const id = decodeURIComponent(call.path.split("/")[2] ?? "");
    const i = this.comments.findIndex((c) => c.id === id && c.by === this.viewer());
    if (i < 0) return notFound;
    this.comments.splice(i, 1);
    return { status: 204 };
  }

  private patch(call: Call): Reply {
    const id = decodeURIComponent(call.path.split("/")[2] ?? "");
    const c = this.comments.find((x) => x.id === id);
    const a = c ? this.api.answers.find((x) => x.id === c.answerId) : undefined;
    // 답 주인이 아니거나, 답 주인이 자기 답에 쓴 한마디면 404(12-17 뒤 PM 판단)
    if (!c || !a || !this.api.isMine(a) || !canToggleHidden(this.viewer(), a.by, c)) return notFound;
    const b = call.body;
    if (b === null || typeof b !== "object" || Array.isArray(b)) return { status: 400, body: { error: "invalid_body" } };
    const v = (b as Record<string, unknown>)["is_hidden"];
    if (typeof v !== "boolean") return { status: 400, body: { error: "invalid_body" } };
    c.isHidden = v;
    return { status: 200, body: this.toItem(c, a.by) };
  }
}

function cors(origin: string | undefined): Record<string, string> {
  return {
    "access-control-allow-origin": origin ?? "*",
    ...(origin ? { "access-control-allow-credentials": "true" } : {}),
    "access-control-expose-headers": "Retry-After",
    vary: "Origin",
    "cache-control": "no-store",
  };
}

/**
 * 한마디 경로를 이 가짜로 보낸다. 흐름 03 installApi 뒤, 페이지를 열기 전에 부른다.
 * OPTIONS와 한마디가 아닌 요청은 흐름 03 가짜에 넘긴다.
 */
export async function installComments(
  page: Page,
  api: FakeApi,
  seeds: readonly CommentSeed[] = [],
): Promise<FakeComments> {
  const fake = new FakeComments(api, seeds);
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const key = commentRouteKey(req.method(), url.pathname);
    if (req.method() === "OPTIONS" || key === null) {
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
    const call: Call = { method: req.method(), path: url.pathname, url: req.url(), body, headers: req.headers() };
    fake.calls.push(call);
    api.calls.push(call);
    const override = fake.overrides.get(key);
    const reply =
      refuseOtherAccount(call, api) ??
      (override ? await override(call, fake) : undefined) ??
      fake.defaultReply(call);
    if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
    if (reply.abort) {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: reply.status,
      headers: {
        ...cors(req.headers()["origin"]),
        ...(reply.body === undefined ? {} : { "content-type": "application/json" }),
        ...(reply.headers ?? {}),
      },
      body: reply.body === undefined ? "" : JSON.stringify(reply.body),
    });
  });
  return fake;
}
