// 다이어리 인수 테스트의 가짜 API(이슈 #281). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 흐름 04 fake-api.ts(#171)의 방식을 본떠 새로 썼다(다른 폴더 파일은 고치지 않고 import하지도 않는다).
// 계약: docs/architecture/contracts/diary.md(GET /me/diary, DiarySeason, DiaryAnswer, 페이지 나누기, "화면이 셀 수 있는 것",
// #322 "질문 상태와 닫힌 시즌": question_state, is_closed, #544 "초대 코드": invite_code), answers.md(PATCH /answers/{answer_id} 검사 순서 ①–⑦과
// #353 ⑤a question_deleted·question_archived, ⑤b season_closed("PATCH 검사 순서 표", #426이 ⑤b를 고침),
// DELETE /answers/{answer_id}, hide_problem(보이는 답 = 보이는 질문의 나만 보는 답 아닌 답), private_change_problem, AnswerItem,
// GET /invites/{code}/summary·answers), seasons.md(InviteSeason), auth.md("웹 세션": X-Client·Origin, 401).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from "node:crypto";
import type { Page, Request, Route } from "@playwright/test";
import { refuseOtherAccount } from "../x-account";
import { installClock } from "../clock";

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(
  process.env.VITE_API_BASE_URL ?? "https://api.retro.dogu.im",
).origin;

/** 테스트의 "지금"(서울 2026-12-11 금요일 10:00). page.clock.install로 브라우저 시계를 여기에 둔다. */
export const NOW = new Date("2026-12-11T10:00:00+09:00");

/** 보는 계정(나)의 닉네임 */
export const MY_NICKNAME = "털실";
/** 다른 계정의 닉네임·답(다이어리에 나오면 안 된다) */
export const OTHER_NICKNAME = "귤껍질";
export const OTHER_BODY = "남의 답 본문: 귤껍질이 쓴 비밀 이야기";

/** seasons 계약 초대 코드 글자(0-9, A-Z에서 I·L·O·U 뺀 32자) */
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 시드에 코드가 없을 때 i번째 시즌의 초대 코드(보여주는 형 "XXXX-XXXX"). 시즌마다 다르다 */
export function defaultInviteCode(i: number): string {
  const a = CODE_ALPHABET[Math.floor(i / 32) % 32] ?? "0";
  const b = CODE_ALPHABET[i % 32] ?? "0";
  return `D1AR-YZ${a}${b}`;
}

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null */
export function normalizeInviteCode(raw: string): string | null {
  const t = raw
    .replace(/[- \t]/g, "")
    .replace(/[a-z]/g, (c) => c.toUpperCase())
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(t) ? t : null;
}

export type Phase = "before_reveal" | "after_reveal";
/** 계약 DiaryAnswer.question_state(#322) */
export type QuestionState = "visible" | "archived" | "deleted";

/** 계약 DiaryAnswer(키는 정확히 이것뿐) */
export interface DiaryAnswer {
  id: string;
  question_id: string;
  question_text: string;
  answer_phase: Phase;
  question_state: QuestionState;
  body: string;
  created_at: string;
  is_private: boolean;
}

/** 계약 DiarySeason(키는 정확히 이것뿐) */
export interface DiarySeason {
  id: string;
  title: string;
  reveal_at: string;
  revealed: boolean;
  is_solo: boolean;
  is_deleted: boolean;
  is_closed: boolean;
  /** #544: 보여주는 형 "XXXX-XXXX". 지운 시즌이면 null */
  invite_code: string | null;
  answers: DiaryAnswer[];
}

/** 가짜 서버가 들고 있는 시즌(revealed는 응답 때 계산) */
interface StoredSeason {
  id: string;
  title: string;
  reveal_at: string;
  is_solo: boolean;
  is_deleted: boolean;
  is_closed: boolean;
  /** 그 시즌의 초대 코드(보여주는 형). 응답에서는 지운 시즌이면 null로 준다 */
  code: string;
  /** #544 2차: 보는 계정(나)이 이 링크 시즌의 주인이다(마당 "관리"). 기본 false */
  is_owned: boolean;
  answers: DiaryAnswer[];
}

export interface SeedAnswer {
  question: string;
  body: string;
  /** 처음 남긴 시각(ISO). 기본: NOW 하루 전 */
  createdAt?: string;
  private?: boolean;
  phase?: Phase;
  /** 질문 상태(#322). 기본 "visible" */
  questionState?: QuestionState;
}

export interface SeedSeason {
  title: string;
  revealAt: string;
  /** 혼자 시즌(visibility "private") */
  solo?: boolean;
  /** 지운 시즌 */
  deleted?: boolean;
  /** 닫힌 시즌(#322). 기본 false */
  closed?: boolean;
  /** 초대 코드(#544, 보여주는 형). 기본 defaultInviteCode(시드 차례) */
  code?: string;
  /**
   * #544 2차: 내가 주인인 링크 시즌(기본 false). 켜면 요약 viewer.is_owner true, InviteSeason에 closed·zone과 공개일 질문 하나,
   * GET /seasons·GET /seasons/{id}·POST /seasons/{id}/close(관리 화면)를 흉내 낸다. 남의 답이 있는 시즌으로 둔다(others_answered)
   * QA 6차(12-17): `solo`와 함께 켜면 혼자 시즌(visibility "private") 주인이다. seasons 계약대로 GET /invites/{code}는 404,
   * 시즌 요약은 주인에게 열리고, SeasonDetail·GET /seasons 항목의 visibility는 "private", others_answered는 false, people_count는 1이다.
   * `solo`만 켠 시드(owned 없음)의 응답은 전과 같다
   */
  owned?: boolean;
  answers: SeedAnswer[];
}

export interface Call {
  method: string;
  path: string;
  url: string;
  query: URLSearchParams;
  body: unknown;
  headers: Record<string, string>;
}

export interface Reply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  delayMs?: number;
  /** 응답 대신 연결을 끊는다(네트워크 끊김) */
  abort?: boolean;
}

export type Override = (
  call: Call,
  api: FakeApi,
) => Reply | undefined | Promise<Reply | undefined>;

export interface FakeApiOptions {
  loggedIn?: boolean;
  seasons?: SeedSeason[];
}

const MY_ICON = {
  skin: 1,
  hair_style: 0,
  hair_color: 2,
  headwear: 0,
  headwear_color: 3,
  accessory: 0,
  accessory_color: 4,
  outfit_color: 5,
  scarf_color: 6,
};
const OTHER_ICON = { ...MY_ICON, skin: 3, hair_color: 6 };

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const PUBLIC_ROUTES = new Set([
  "POST /auth/otp/request",
  "POST /auth/otp/verify",
]);
const DAY = 86_400_000;

/** 가짜 API가 실제로 준 응답(덮는 함수의 응답 포함). 테스트가 거절 코드를 받았는지 직접 본다 */
export interface Sent {
  key: string;
  status: number;
  /** 본문의 error 값(없으면 undefined) */
  error: string | undefined;
}

export class FakeApi {
  readonly calls: Call[] = [];
  readonly sent: Sent[] = [];
  readonly overrides = new Map<string, Override>();
  loggedIn: boolean;
  readonly userId = randomUUID();
  /** 계약 순서(지운 시즌 아닌 묶음 먼저, 각 무리 안 reveal_at 내림차순, 같으면 id 오름차순)로 들고 있다 */
  readonly seasons: StoredSeason[] = [];
  /** 실제 시간으로 잰, 가짜 API를 만든 때(브라우저 시계는 NOW에서 같이 흐른다) */
  private readonly startedAt = Date.now();

  constructor(o: FakeApiOptions = {}) {
    this.loggedIn = o.loggedIn ?? true;
    this.setSeasons(o.seasons ?? []);
  }

  /** 가짜 서버의 시즌을 모두 바꾼다(같은 페이지에서 다시 여는 성질 테스트용) */
  setSeasons(seeds: SeedSeason[]): void {
    this.seasons.splice(0, this.seasons.length);
    for (const [i, seed] of seeds.entries()) {
      this.seasons.push({
        id: randomUUID(),
        title: seed.title,
        reveal_at: seed.revealAt,
        is_solo: seed.solo ?? false,
        is_deleted: seed.deleted ?? false,
        is_closed: seed.closed ?? false,
        code: seed.code ?? defaultInviteCode(i),
        is_owned: seed.owned ?? false,
        answers: seed.answers.map((a) => ({
          id: randomUUID(),
          question_id: randomUUID(),
          question_text: a.question,
          answer_phase: a.phase ?? "before_reveal",
          question_state: a.questionState ?? "visible",
          body: a.body,
          created_at:
            a.createdAt ?? new Date(NOW.getTime() - DAY).toISOString(),
          is_private: a.private ?? false,
        })),
      });
    }
    this.seasons.sort(
      (x, y) =>
        Number(x.is_deleted) - Number(y.is_deleted) ||
        Date.parse(y.reveal_at) - Date.parse(x.reveal_at) ||
        (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
    );
  }

  /** 브라우저 시계와 같은 "지금"(NOW + 흐른 실제 시간) */
  now(): number {
    return NOW.getTime() + (Date.now() - this.startedAt);
  }

  on(key: string, fn: Override): this {
    this.overrides.set(key, fn);
    return this;
  }

  off(key: string): this {
    this.overrides.delete(key);
    return this;
  }

  callsTo(key: string): Call[] {
    return this.calls.filter((c) => routeKey(c.method, c.path) === key);
  }

  /** 제목으로 시즌 찾기(테스트 편의) */
  season(title: string): StoredSeason {
    const s = this.seasons.find((x) => x.title === title);
    if (!s) throw new Error(`시즌이 없다: ${title}`);
    return s;
  }

  /** 질문 글로 내 답 찾기(테스트 편의) */
  answer(question: string): DiaryAnswer {
    for (const s of this.seasons) {
      const a = s.answers.find((x) => x.question_text === question);
      if (a) return a;
    }
    throw new Error(`답이 없다: ${question}`);
  }

  /** 계약 모양 DiarySeason(지금 상태, revealed는 지금 시각으로) */
  diarySeason(s: StoredSeason): DiarySeason {
    return {
      id: s.id,
      title: s.title,
      reveal_at: s.reveal_at,
      revealed: this.now() >= Date.parse(s.reveal_at),
      is_solo: s.is_solo,
      is_deleted: s.is_deleted,
      is_closed: s.is_closed,
      invite_code: s.is_deleted ? null : s.code,
      answers: s.answers.map((a) => ({ ...a })),
    };
  }

  private findAnswer(
    id: string | undefined,
  ): { s: StoredSeason; a: DiaryAnswer } | undefined {
    for (const s of this.seasons) {
      const a = s.answers.find((x) => x.id === id);
      if (a) return { s, a };
    }
    return undefined;
  }

  /**
   * answers 계약 hide_problem(12-15 #420): 혼자 시즌 아님, 지운 시즌 아님, 보이는 답, 다른 보이는 답 0개. 공개 여부는 보지 않는다.
   * 보이는 답 = 보이는 질문(question_state "visible")의 나만 보는 답이 아닌 답(answers 계약 #280, diary 계약 #322). 닫힌 시즌은 들지 않는다.
   */
  private hideProblem(s: StoredSeason, a: DiaryAnswer): string | null {
    const visible = (x: DiaryAnswer) =>
      x.question_state === "visible" && !x.is_private;
    const otherVisible = s.answers.filter(
      (x) => x.id !== a.id && visible(x),
    ).length;
    return !s.is_solo && !s.is_deleted && visible(a) && otherVisible === 0
      ? "last_visible_answer"
      : null;
  }

  private answerItem(a: DiaryAnswer) {
    return {
      id: a.id,
      question_id: a.question_id,
      author_nickname: MY_NICKNAME,
      author_icon: MY_ICON,
      created_at: a.created_at,
      body: a.body,
      is_mine: true,
      is_private: a.is_private,
    };
  }

  /** GET /me/diary: limit 1–50(기본 20), 커서는 이 가짜가 정한 불투명 문자열 */
  private diary(query: URLSearchParams): Reply {
    const rawLimit = query.get("limit");
    const limit =
      rawLimit === null
        ? 20
        : /^[0-9]+$/.test(rawLimit)
          ? Number(rawLimit)
          : NaN;
    if (!(limit >= 1 && limit <= 50))
      return { status: 400, body: { error: "invalid_limit" } };
    const cursor = query.get("cursor");
    let offset = 0;
    if (cursor !== null) {
      const m = /^diary-p([0-9]+)$/.exec(cursor);
      if (!m) return { status: 400, body: { error: "invalid_cursor" } };
      offset = Number(m[1]);
    }
    const page = this.seasons.slice(offset, offset + limit);
    const end = offset + page.length;
    return {
      status: 200,
      body: {
        seasons: page.map((s) => this.diarySeason(s)),
        next_cursor: end < this.seasons.length ? `diary-p${end}` : null,
      },
    };
  }

  private patchAnswer(id: string | undefined, raw: unknown): Reply {
    const found = this.findAnswer(id);
    if (!found) return { status: 404, body: { error: "not_found" } };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return { status: 400, body: { error: "invalid_body" } };
    }
    const b = raw as Record<string, unknown>;
    const hasBody = "body" in b;
    const hasPrivate = "is_private" in b;
    if (!hasBody && !hasPrivate)
      return { status: 400, body: { error: "invalid_body" } };
    if (hasPrivate && typeof b["is_private"] !== "boolean")
      return { status: 400, body: { error: "invalid_body" } };
    const text =
      hasBody && typeof b["body"] === "string" ? b["body"].trim() : "";
    if (hasBody && (text.length < 1 || [...text].length > 1000)) {
      return { status: 400, body: { error: "invalid_answer_body" } };
    }
    const { s, a } = found;
    if (s.is_deleted) return { status: 409, body: { error: "season_deleted" } };
    // ⑤a(answers 계약 #353, Q-322b): 지운 질문은 요청 키와 상관없이, 보관한 질문은 body 키나 is_private false면 막는다
    if (a.question_state === "deleted") {
      return { status: 409, body: { error: "question_deleted" } };
    }
    if (
      a.question_state === "archived" &&
      (hasBody || b["is_private"] === false)
    ) {
      return { status: 409, body: { error: "question_archived" } };
    }
    // ⑤b(answers 계약 #426, Q-426a 12-15 대표): 닫힌 시즌에서 is_private false, 또는 body 키가 있는 요청을 막는다
    // (어느 답이든, is_private 값과 상관없이). 받는 것은 {is_private: true}만이다(⑦은 그대로 든다)
    if (s.is_closed && (b["is_private"] === false || hasBody)) {
      return { status: 409, body: { error: "season_closed" } };
    }
    if (hasPrivate && s.is_solo && b["is_private"] !== a.is_private) {
      return { status: 409, body: { error: "solo_season" } };
    }
    if (b["is_private"] === true) {
      const problem = this.hideProblem(s, a);
      if (problem) return { status: 409, body: { error: problem } };
    }
    if (hasBody) a.body = text;
    if (hasPrivate) a.is_private = b["is_private"] as boolean;
    return { status: 200, body: { answer: this.answerItem(a) } };
  }

  private deleteAnswer(id: string | undefined): Reply {
    const found = this.findAnswer(id);
    if (!found) return { status: 404, body: { error: "not_found" } };
    const { s, a } = found;
    const problem = this.hideProblem(s, a);
    if (problem) return { status: 409, body: { error: problem } };
    s.answers.splice(s.answers.indexOf(a), 1);
    if (s.answers.length === 0) this.seasons.splice(this.seasons.indexOf(s), 1);
    return { status: 204 };
  }

  /**
   * 주소의 초대 코드(정규형으로 맞춤)가 가리키는 시즌(#544). 지운 시즌은 모든 초대 코드 경로에서 404(seasons 계약 "지운 시즌").
   * 마당의 모양은 이 폴더가 보지 않는다. 다이어리에서 누른 길이 그 시즌 마당을 부르는지만 본다.
   */
  private yardSeason(rawCode: string | undefined): StoredSeason | undefined {
    let code: string | null = null;
    try {
      code = normalizeInviteCode(decodeURIComponent(rawCode ?? ""));
    } catch {
      code = null;
    }
    if (code === null) return undefined;
    return this.seasons.find(
      (s) => !s.is_deleted && normalizeInviteCode(s.code) === code,
    );
  }

  /** #544 2차: 주인 시즌에 더하는 공개일 질문(관리 화면의 "공개일 질문" 줄) */
  private readonly revealQuestionId = randomUUID();

  /** #544 2차: 주인 시즌의 질문(SeasonDetail 일곱 키). 답의 질문 + 공개일 질문 하나 */
  private ownedQuestions(s: StoredSeason) {
    const rows = s.answers.map((a) => ({
      id: a.question_id,
      text: a.question_text,
      answer_phase: a.answer_phase,
      zone: a.answer_phase === "after_reveal" ? null : ("present" as const),
      archived: false,
      has_answers: true,
    }));
    if (!rows.some((x) => x.answer_phase === "after_reveal"))
      rows.push({
        id: this.revealQuestionId,
        text: "지금 이 답들을 읽는 기분은?",
        answer_phase: "after_reveal",
        zone: null,
        archived: false,
        has_answers: false,
      });
    return rows.map((x, i) => ({ ...x, position: i + 1 }));
  }

  /** #544 2차: seasons 계약 SeasonDetail(주인 시즌만) */
  seasonDetail(s: StoredSeason) {
    const reveal = Date.parse(s.reveal_at);
    return {
      id: s.id,
      title: s.title,
      theme: null,
      object_type: "tree",
      visibility: s.is_solo ? "private" : "link",
      question_set: "year_end",
      reveal_at: s.reveal_at,
      contribute_closes_at: new Date(reveal).toISOString(),
      past_season_at: new Date(reveal + 14 * DAY).toISOString(),
      created_at: new Date(NOW.getTime() - 30 * DAY).toISOString(),
      invite_code: s.code,
      questions: this.ownedQuestions(s),
      closed: s.is_closed,
      others_answered: !s.is_solo,
    };
  }

  private ownedSeasonItem(s: StoredSeason) {
    const now = this.now();
    const reveal = Date.parse(s.reveal_at);
    const stage =
      now < reveal ? "before_reveal" : now < reveal + 14 * DAY ? "revealed" : "past";
    return { ...this.seasonDetail(s), is_owner: true, stage };
  }

  private inviteSeason(s: StoredSeason) {
    const revealed = this.now() >= Date.parse(s.reveal_at);
    if (s.is_owned) {
      return {
        invite_code: s.code,
        title: s.title,
        theme: null,
        object_type: "tree",
        reveal_at: s.reveal_at,
        questions: this.ownedQuestions(s).map((x) => ({
          id: x.id,
          position: x.position,
          text: x.answer_phase === "after_reveal" && !revealed ? null : x.text,
          answer_phase: x.answer_phase,
          zone: x.zone,
        })),
        people_count: s.is_solo ? 1 : 2,
        owner_nickname: MY_NICKNAME,
        closed: s.is_closed,
      };
    }
    return {
      invite_code: s.code,
      title: s.title,
      theme: null,
      object_type: "tree",
      reveal_at: s.reveal_at,
      questions: s.answers.map((a, i) => ({
        id: a.question_id,
        position: i + 1,
        text:
          a.answer_phase === "after_reveal" && !revealed
            ? null
            : a.question_text,
        answer_phase: a.answer_phase,
      })),
      people_count: 2,
      owner_nickname: OTHER_NICKNAME,
    };
  }

  defaultReply(call: Call): Reply {
    const key = routeKey(call.method, call.path);
    const parts = call.path.split("/");
    if (
      this.loggedIn &&
      STATE_CHANGING.has(call.method) &&
      !PUBLIC_ROUTES.has(key) &&
      call.headers["authorization"] === undefined &&
      (call.headers["x-client"] !== "web" ||
        !call.headers["origin"] ||
        call.headers["origin"] === "null")
    ) {
      return { status: 403, body: { error: "forbidden" } };
    }
    const open = PUBLIC_ROUTES.has(key) || key === "GET /invites/{code}";
    if (!open && !this.loggedIn) {
      return {
        status: 401,
        body: { error: "unauthorized" },
        headers: { "www-authenticate": "Bearer" },
      };
    }
    const yard = parts[1] === "invites" ? this.yardSeason(parts[2]) : undefined;
    switch (key) {
      case "GET /auth/me":
        return {
          status: 200,
          body: { user: { id: this.userId, phone: "+8210****5678" } },
        };
      case "GET /me/nickname":
        return { status: 200, body: { nickname: MY_NICKNAME } };
      case "GET /me/profile":
        return {
          status: 200,
          body: {
            nickname: MY_NICKNAME,
            icon: MY_ICON,
            nickname_changeable: true,
            icon_changeable: true,
          },
        };
      case "GET /seasons":
        // #544 2차: 내가 주인인 시즌만 OwnedSeasonItem으로(주인 시즌이 없으면 지금처럼 빈 목록)
        return {
          status: 200,
          body: {
            seasons: this.seasons
              .filter((x) => x.is_owned && !x.is_deleted)
              .map((x) => this.ownedSeasonItem(x)),
            next_cursor: null,
          },
        };
      case "GET /seasons/{id}": {
        const own = this.seasons.find((x) => x.id === parts[2] && x.is_owned && !x.is_deleted);
        return own
          ? { status: 200, body: { season: this.seasonDetail(own) } }
          : { status: 404, body: { error: "not_found" } };
      }
      case "POST /seasons/{id}/close": {
        const own = this.seasons.find((x) => x.id === parts[2] && x.is_owned && !x.is_deleted);
        if (!own) return { status: 404, body: { error: "not_found" } };
        own.is_closed = true;
        return { status: 200, body: { season: this.seasonDetail(own) } };
      }
      case "GET /me/diary":
        return this.diary(call.query);
      case "PATCH /answers/{answer_id}":
        return this.patchAnswer(parts[2], call.body);
      case "DELETE /answers/{answer_id}":
        return this.deleteAnswer(parts[2]);
      case "GET /invites/{code}":
        // QA 6차: 내가 주인인 혼자 시즌의 초대 코드 경로는 404(seasons 계약 "혼자 시즌의 초대 코드 경로", flow-04 가짜와 같다)
        if (yard?.is_owned && yard.is_solo) return { status: 404, body: { error: "not_found" } };
        return yard
          ? { status: 200, body: { season: this.inviteSeason(yard) } }
          : { status: 404, body: { error: "not_found" } };
      case "GET /invites/{code}/summary":
        if (!yard) return { status: 404, body: { error: "not_found" } };
        return {
          status: 200,
          body: {
            season: this.inviteSeason(yard),
            viewer: {
              is_owner: yard.is_solo || yard.is_owned, // 혼자 시즌 묶음을 받는 계정은 늘 주인이다(diary 계약 #544). #544 2차 주인 시드
              is_participant: true,
              reveal_seen: true,
            },
            summary: {
              questions: yard.answers.map((a) => ({
                question_id: a.question_id,
                has_mine: true,
              })),
              participants: yard.is_solo
                ? [{ nickname: MY_NICKNAME, icon: MY_ICON, is_me: true }]
                : [
                    {
                      nickname: OTHER_NICKNAME,
                      icon: OTHER_ICON,
                      is_me: false,
                    },
                    { nickname: MY_NICKNAME, icon: MY_ICON, is_me: true },
                  ],
            },
          },
        };
      case "GET /invites/{code}/answers": {
        if (!yard) return { status: 404, body: { error: "not_found" } };
        const mine = yard.answers.map((a) => this.answerItem(a));
        // 남의 답: 다이어리 화면이 이 요청을 부르면 안 된다(principles.e2e.ts가 본다). 공개 뒤에만 준다(계약).
        const revealed = this.now() >= Date.parse(yard.reveal_at);
        const others = revealed
          ? [
              {
                id: randomUUID(),
                question_id: yard.answers[0]?.question_id ?? randomUUID(),
                author_nickname: OTHER_NICKNAME,
                author_icon: OTHER_ICON,
                created_at: new Date(NOW.getTime() - DAY).toISOString(),
                body: OTHER_BODY,
                is_mine: false,
                is_private: false,
              },
            ]
          : [];
        return {
          status: 200,
          body: { answers: [...mine, ...others], next_cursor: null },
        };
      }
      default:
        return { status: 404, body: { error: "not_found" } };
    }
  }
}

/** 계약 경로 틀로 바꾼 "METHOD /path" */
export function routeKey(method: string, path: string): string {
  const tpl = path
    .replace(
      /^\/invites\/[^/]+(\/summary|\/answers|\/reveal-seen)?$/,
      (_m, tail: string | undefined) => `/invites/{code}${tail ?? ""}`,
    )
    .replace(/^\/answers\/[^/]+$/, "/answers/{answer_id}")
    .replace(
      /^\/seasons\/[^/]+(\/close)?$/,
      (_m, tail: string | undefined) => `/seasons/{id}${tail ?? ""}`,
    );
  return `${method} ${tpl}`;
}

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

/**
 * 브라우저 시계를 NOW에 두고(시간은 흐른다) 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 */
export async function installApi(
  page: Page,
  options: FakeApiOptions = {},
): Promise<FakeApi> {
  await installClock(page, { time: NOW });
  const api = new FakeApi(options);
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const headers = cors(req);
    if (req.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          ...headers,
          "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE",
          "access-control-allow-headers":
            req.headers()["access-control-request-headers"] ?? "*",
          "access-control-max-age": "600",
        },
      });
      return;
    }
    const url = new URL(req.url());
    let body: unknown = null;
    const raw = req.postData();
    if (raw !== null && raw !== "") {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const call: Call = {
      method: req.method(),
      path: url.pathname,
      url: req.url(),
      query: url.searchParams,
      body,
      headers: req.headers(),
    };
    api.calls.push(call);
    const override = api.overrides.get(routeKey(call.method, call.path));
    const reply =
      refuseOtherAccount(call, api) ??
      (override ? await override(call, api) : undefined) ??
      api.defaultReply(call);
    const replyError =
      typeof reply.body === "object" && reply.body !== null
        ? (reply.body as Record<string, unknown>)["error"]
        : undefined;
    api.sent.push({
      key: routeKey(call.method, call.path),
      status: reply.abort ? 0 : reply.status,
      error: typeof replyError === "string" ? replyError : undefined,
    });
    if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
    if (reply.abort) {
      await route.abort("internetdisconnected");
      return;
    }
    await route.fulfill({
      status: reply.status,
      headers: {
        ...headers,
        ...(reply.body === undefined
          ? {}
          : { "content-type": "application/json" }),
        ...(reply.headers ?? {}),
      },
      body: reply.body === undefined ? "" : JSON.stringify(reply.body),
    });
  });
  return api;
}
