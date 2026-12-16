// 흐름 03 ① 인수 테스트의 가짜 API(이슈 #201). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/auth.md("웹 세션"), seasons.md(InviteSeason: 공개 전 after_reveal text null, 공개부터 글),
// answers.md(#76 3덩어리: can_read_answer·answer_list_scope·write_problem·reveal_seen_problem, AnswerItem.is_private,
// PATCH {"body"?, "is_private"?}, viewer.reveal_seen, POST /invites/{code}/reveal-seen, 페이지 나누기 #44).
// 서버 계약이 아직 없는 이름은 대표 결정(#201 12-09 C-201a A)과 #168 결정 그대로 쓴다:
//   - summary.ornament_roster: [{"nickname": str, "icon": Icon, "is_me": bool}] — 공개 뒤에만, 공개 전 null.
//     함께하지 않은 사람에게는 summary 자체가 null이다. 명단 = 공개 시각 전에 답을 남긴 계정(flows 0-5, 지금 나만 보는 답이어도).
//     명단의 순서는 정해지지 않았다. 이 가짜는 일부러 가나다순이 아닌 순서로 준다(화면이 순서에 기대지 않게).
//   - summary.has_new_answers: bool(#168).
// 공개 시각·서버 시계는 고정한다(REVEAL_AT, NOW). installApi는 브라우저 시계도 NOW에서 흐르게 둔다(page.clock.install).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from "node:crypto";
import type { Page, Route } from "@playwright/test";
import { markTourSeen } from "../tour-seen";
import {
  API_ORIGIN,
  CODE,
  SAVED_ICON,
  candidateBatch,
  isWebRequest,
  nicknameKey,
  normalizeInviteCode,
  otherIcon,
  type Call,
  type Icon,
  type Question,
  type Reply,
} from "../flow-01/fake-api";
import {
  ANSWER_ITEM_KEYS,
  routeKey,
  type AnswerItem,
} from "../flow-02/fake-api";

export {
  API_ORIGIN,
  ANSWER_ITEM_KEYS,
  CODE,
  routeKey,
  type AnswerItem,
  type Call,
  type Icon,
  type Question,
  type Reply,
};

export const CODE_NORMAL = "7K3MQ9TD";

/** 공개 시각: 12월 25일 저녁 7시(서울, flows 6 Q6-1) */
export const REVEAL_AT = "2026-12-25T19:00:00+09:00";
/** 서버 시계와 브라우저 시계의 시작: 공개 다음 날 낮(공개 후, 같은 해) */
export const NOW = "2026-12-26T12:00:00+09:00";
/** 이미 본 연출 기록의 시각(공개 뒤) */
export const SEEN_AT = "2026-12-25T19:10:00+09:00";

/** 보는 계정의 기본 닉네임 */
export const ME = "털실";
/** 기본 시즌 주인(답 없음). 함께한 사람에 들지만 얼굴 장식은 없다(flows 0-5 "답 없음") */
export const OWNER = "솔방울";

/** 흐름 03 질문. 글에 숫자가 없다(개수 표시 검사가 질문 글에 걸리지 않게). 마지막은 공개일 질문(기본 문장, flows 7 "공개일 질문 기본 문장"). */
export const QUESTIONS: Question[] = [
  {
    id: randomUUID(),
    position: 1,
    text: "올해 나를 가장 많이 웃게 한 것은 무엇인가요?",
    answer_phase: "before_reveal",
  },
  {
    id: randomUUID(),
    position: 2,
    text: "요즘 아침마다 하는 작은 일은 무엇인가요?",
    answer_phase: "before_reveal",
  },
  {
    id: randomUUID(),
    position: 3,
    text: "다가올 해에 배워 보고 싶은 것은 무엇인가요?",
    answer_phase: "before_reveal",
  },
  {
    id: randomUUID(),
    position: 4,
    text: "지금 이 답들을 읽는 기분은?",
    answer_phase: "after_reveal",
  },
];

export const BEFORE_REVEAL = QUESTIONS.filter(
  (x) => x.answer_phase === "before_reveal",
);
export const REVEAL_QUESTION = QUESTIONS.find(
  (x) => x.answer_phase === "after_reveal",
) as Question;

/** 공개 전 질문 i번(0부터) */
export function q(i: number): Question {
  const x = BEFORE_REVEAL[i];
  if (!x) throw new Error(`공개 전 질문 ${i}번이 없다`);
  return x;
}

export const DEFAULT_TITLE = "우리들의 크리스마스";

/** 시험 답 하나. by는 쓴 사람 닉네임(보는 계정의 닉네임이면 내 답) */
export interface Seed {
  by: string;
  /** 공개 전 질문 번호, 또는 공개일 질문 */
  q: number | "reveal";
  body: string;
  /** created_at(ISO, 오프셋 포함) */
  at: string;
  /** 나만 보는 답. 기본 false */
  private?: boolean;
}

/**
 * 기본 시즌(15명 이하). 본문에 숫자가 없고 사람마다 다르다.
 * - 털실(나): 질문 0·1에 공개 전 답.
 * - 하늘: 질문 0(12-01 23:59:59 서울 = "12월 1일"), 질문 2. 서버 순서(created_at)에서 가장 이르다.
 * - 가람: 질문 0(12-02 00:00:00 서울 = "12월 2일"), 질문 1.
 * - 눈오리: 질문 0·1.
 * - 몽글: 나만 보는 답만 있는 사람(배포 전 데이터, 12-15 #420). 함께한 사람이 아니고 얼굴 장식 명단에도 없다(공개 전에 만든 보이는 답이 없다).
 *   본문은 누구에게도 가지 않는다. 배포 전에 이미 고정된 명단에 든 경우(P10)는 테스트가 roster로 덮는다.
 * - 다온: 공개 후에 처음 남김(얼굴 장식 없음, 함께한 사람에는 듦).
 * - 솔방울: 시즌 주인, 답 없음.
 */
export const BODY = {
  meQ0: "뜨개질로 만든 목도리를 선물한 날",
  meQ1: "창문을 열고 숨을 크게 쉬기",
  skyQ0: "하늘이 처음 남긴 답, 바다에서 본 노을",
  skyQ2: "하늘은 첼로를 배우고 싶어요",
  garamQ0: "가람이 남긴 답, 친구와 끓인 어묵탕",
  garamQ1: "가람은 아침마다 화분에 물을 줘요",
  duckQ0: "눈오리의 답, 눈사람 만들기 대회",
  duckQ1: "눈오리는 아침에 스트레칭을 해요",
  monglQ0: "몽글만 아는 비밀 이야기 하나",
  monglQ1: "몽글만 아는 비밀 이야기 둘",
  daonQ1: "다온이 공개 후에 남긴 아침 이야기",
} as const;

export function standardSeeds(): Seed[] {
  return [
    { by: "하늘", q: 0, body: BODY.skyQ0, at: "2026-12-01T14:59:59Z" },
    { by: "가람", q: 0, body: BODY.garamQ0, at: "2026-12-01T15:00:00Z" },
    { by: ME, q: 0, body: BODY.meQ0, at: "2026-12-02T01:00:00Z" },
    {
      by: "몽글",
      q: 0,
      body: BODY.monglQ0,
      at: "2026-12-03T01:00:00Z",
      private: true,
    },
    { by: ME, q: 1, body: BODY.meQ1, at: "2026-12-03T02:00:00Z" },
    { by: "가람", q: 1, body: BODY.garamQ1, at: "2026-12-04T01:00:00Z" },
    { by: "눈오리", q: 0, body: BODY.duckQ0, at: "2026-12-05T01:00:00Z" },
    { by: "눈오리", q: 1, body: BODY.duckQ1, at: "2026-12-05T02:00:00Z" },
    {
      by: "몽글",
      q: 1,
      body: BODY.monglQ1,
      at: "2026-12-06T01:00:00Z",
      private: true,
    },
    { by: "하늘", q: 2, body: BODY.skyQ2, at: "2026-12-07T01:00:00Z" },
    { by: "다온", q: 1, body: BODY.daonQ1, at: "2026-12-26T00:30:00Z" },
  ];
}

/** 기본 시즌에서 얼굴 장식이 되는 남(공개 전 참여, 나 빼고) */
export const ROSTER_OTHERS = ["하늘", "가람", "눈오리"] as const;
/** 나만 보는 답만 있는 남(배포 전 데이터, 12-15 #420): 함께한 사람·명단 밖 */
export const PRIVATE_ONLY_OTHER = "몽글";
/**
 * 12-15 배포 전에 이미 고정된 명단(P10): 그때는 나만 보는 답만 있는 몽글도 명단에 들었다. 고정된 명단은 바꾸지 않으므로
 * 몽글의 얼굴 장식은 남고, 누르면 "아직 남겨 둔 답이 없어요"(07-after-reveal.md 195줄). 순서는 기본 명단과 같은 꼴(가나다순의 거꾸로)
 */
export const PRE_CHANGE_ROSTER = ["하늘", ME, "몽글", "눈오리", "가람"] as const;
/** 몽글의 본문(어디에도 나오면 안 된다) */
export const PRIVATE_BODIES_OF_OTHERS = [BODY.monglQ0, BODY.monglQ1] as const;

/** 기본 시즌에서 내 답(털실)을 뺀 시드: 함께하지 않은 사람·시즌 주인 시점에 쓴다 */
export function seedsWithoutMe(): Seed[] {
  return standardSeeds().filter((s) => s.by !== ME);
}

export interface FakeApiOptions {
  /** #462: 둘러보기 봄 키를 미리 적는다(기본 true). 둘러보기를 보는 테스트(yard-tour)만 false */
  tourSeen?: boolean;
  /** 세션이 있다. 기본 true */
  loggedIn?: boolean;
  /** 보는 계정의 닉네임(null이면 닉네임 짓기 전). 기본 ME */
  nickname?: string | null;
  /** 보는 계정이 시즌 주인이다. 기본 false(그러면 주인은 owner) */
  viewerIsOwner?: boolean;
  /** 보는 계정이 주인이 아닐 때 시즌 주인 닉네임(null이면 주인 없는 시즌). 기본 OWNER */
  owner?: string | null;
  /** 기본 공개일 질문 뒤에 붙는 공개일 질문 글(#296) */
  extraRevealQuestions?: string[];
  /** 답(내 답 포함). 기본 standardSeeds() */
  seeds?: Seed[];
  /** 얼굴 장식 명단을 덮는다(기본: 공개 시각 전에 답을 남긴 계정) */
  roster?: string[];
  /** 연출 본 기록. 기본: 볼 수 있는 계정이면 SEEN_AT(연출을 지난 상태, ①의 범위), 아니면 null */
  revealSeenAt?: string | null;
  /** summary.has_new_answers(#168). 기본 false */
  hasNewAnswers?: boolean;
  title?: string;
  /** InviteSeason.people_count를 덮는다(기본: 함께한 사람 수) */
  peopleCount?: number;
  /** 공개 시각. 기본 REVEAL_AT */
  revealAt?: string;
  /** 서버 시계. 기본 NOW 고정 */
  clock?: () => Date;
  /** 계약을 어긴 서버: 답 목록에 늘 끼워 주는 행(비밀 지킴 검사에만) */
  contractBreakingRows?: AnswerItem[];
}

/** "METHOD /path" 하나를 덮어쓴다. undefined를 돌려주면 기본 동작. */
export type Override = (
  call: Call,
  api: FakeApi,
) => Reply | undefined | Promise<Reply | undefined>;

interface Stored {
  id: string;
  question_id: string;
  by: string;
  created_at: string;
  body: string;
  is_private: boolean;
}

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** 이 가짜가 쓰는 불투명 커서: 정렬 열쇠(created_at, id)를 base64url로 */
function encodeCursor(a: { created_at: string; id: string }): string {
  return Buffer.from(JSON.stringify([a.created_at, a.id]), "utf8").toString(
    "base64url",
  );
}
function decodeCursor(s: string): [string, string] | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
    if (
      Array.isArray(v) &&
      v.length === 2 &&
      typeof v[0] === "string" &&
      typeof v[1] === "string"
    ) {
      return [v[0], v[1]];
    }
  } catch {
    /* 해석할 수 없다 */
  }
  return null;
}

const sortKey = (a: { created_at: string; id: string }) =>
  `${Date.parse(a.created_at).toString().padStart(16, "0")}|${a.id}`;

export class FakeApi {
  readonly calls: Call[] = [];
  readonly overrides = new Map<string, Override>();
  loggedIn: boolean;
  nickname: string | null;
  readonly viewerIsOwner: boolean;
  readonly owner: string | null;
  readonly userId = randomUUID();
  readonly revealAt: string;
  readonly clock: () => Date;
  revealSeenAt: string | null;
  hasNewAnswers: boolean;
  title: string;
  peopleCountOverride: number | undefined;
  readonly questions: Question[];
  readonly answers: Stored[] = [];
  readonly rosterOverride: string[] | undefined;
  readonly leaked: AnswerItem[];
  /** 처음 나온 순서의 남 닉네임(아이콘 번호) */
  private readonly people: string[] = [];

  constructor(o: FakeApiOptions = {}) {
    this.loggedIn = o.loggedIn ?? true;
    this.nickname = o.nickname === undefined ? ME : o.nickname;
    this.viewerIsOwner = o.viewerIsOwner ?? false;
    this.questions = [
      ...QUESTIONS,
      ...(o.extraRevealQuestions ?? []).map((text, index) => ({
        id: randomUUID(),
        position: QUESTIONS.length + index + 1,
        text,
        answer_phase: "after_reveal" as const,
      })),
    ];
    this.owner = this.viewerIsOwner
      ? this.nickname
      : o.owner === undefined
        ? OWNER
        : o.owner;
    this.revealAt = o.revealAt ?? REVEAL_AT;
    const fixed = new Date(NOW);
    this.clock = o.clock ?? (() => fixed);
    this.hasNewAnswers = o.hasNewAnswers ?? false;
    this.title = o.title ?? DEFAULT_TITLE;
    this.peopleCountOverride = o.peopleCount;
    this.rosterOverride = o.roster;
    this.leaked = o.contractBreakingRows ?? [];
    for (const s of o.seeds ?? standardSeeds()) {
      const question = s.q === "reveal" ? REVEAL_QUESTION : q(s.q);
      this.answers.push({
        id: randomUUID(),
        question_id: question.id,
        by: s.by,
        created_at: new Date(s.at).toISOString(),
        body: s.body,
        is_private: s.private ?? false,
      });
      this.note(s.by);
    }
    if (this.owner !== null) this.note(this.owner);
    this.revealSeenAt =
      o.revealSeenAt === undefined
        ? this.canView()
          ? SEEN_AT
          : null
        : o.revealSeenAt;
  }

  private note(nickname: string): void {
    if (nickname !== this.nickname && !this.people.includes(nickname))
      this.people.push(nickname);
  }

  on(key: string, fn: Override): this {
    this.overrides.set(key, fn);
    return this;
  }

  callsTo(key: string): Call[] {
    return this.calls.filter((c) => routeKey(c.method, c.path) === key);
  }

  /** 닉네임의 지금 아이콘: 나는 SAVED_ICON, 남은 처음 나온 순서로 otherIcon(n) */
  iconOf(nickname: string): Icon {
    if (nickname === this.nickname) return SAVED_ICON;
    const n = this.people.indexOf(nickname);
    return otherIcon(n < 0 ? 99 : n);
  }

  isMine(a: Stored): boolean {
    return this.loggedIn && this.nickname !== null && a.by === this.nickname;
  }

  /** 공개(answers 계약 is_revealed: now >= reveal_at) */
  isRevealed(): boolean {
    return this.clock().getTime() >= Date.parse(this.revealAt);
  }

  /** 참여자: 보이는 답(나만 보는 답이 아닌 답)이 하나 이상(12-15 #420 A, 공개 전후 같다). 흐름 03의 질문은 모두 보이는 질문이다 */
  hasAnswers(nickname: string | null): boolean {
    return (
      nickname !== null &&
      this.answers.some((a) => a.by === nickname && !a.is_private)
    );
  }

  /** 볼 수 있는 계정(can_view_season): 시즌 주인 또는 참여자. 로그인 전은 아니다 */
  canView(): boolean {
    if (!this.loggedIn || this.nickname === null) return false;
    return this.viewerIsOwner || this.hasAnswers(this.nickname);
  }

  /** 함께한 사람(answers 계약 participants): 주인(닉네임 있음) + 보이는 답이 있는 계정(12-15 #420). nickname_key 오름차순 */
  participants(): { nickname: string; icon: Icon; is_me: boolean }[] {
    const names = new Set<string>();
    if (this.owner !== null) names.add(this.owner);
    for (const a of this.answers) if (!a.is_private) names.add(a.by);
    return [...names]
      .map((nickname) => ({
        nickname,
        icon: this.iconOf(nickname),
        is_me: this.loggedIn && nickname === this.nickname,
      }))
      .sort((a, b) =>
        nicknameKey(a.nickname) < nicknameKey(b.nickname) ? -1 : 1,
      );
  }

  /** 얼굴 장식 명단(reveal-job 계약 "공개 전 참여자", 12-15 #420): created_at < reveal_at인 보이는 답이 있는 계정. 가나다순이 아닌 순서 */
  rosterNames(): string[] {
    if (this.rosterOverride) return [...this.rosterOverride];
    const reveal = Date.parse(this.revealAt);
    const names: string[] = [];
    for (const a of this.answers) {
      if (
        Date.parse(a.created_at) < reveal &&
        !a.is_private &&
        !names.includes(a.by)
      )
        names.push(a.by);
    }
    // 가나다순의 거꾸로(명단 순서는 정해지지 않았다)
    return names.sort((a, b) => (nicknameKey(a) < nicknameKey(b) ? 1 : -1));
  }

  ornamentRoster(): { nickname: string; icon: Icon; is_me: boolean }[] {
    return this.rosterNames().map((nickname) => ({
      nickname,
      icon: this.iconOf(nickname),
      is_me: this.loggedIn && nickname === this.nickname,
    }));
  }

  season() {
    const revealed = this.isRevealed();
    return {
      invite_code: CODE,
      title: this.title,
      theme: null,
      object_type: "tree",
      reveal_at: this.revealAt,
      questions: this.questions.map((x) => ({
        ...x,
        text: x.answer_phase === "after_reveal" && !revealed ? null : x.text,
      })),
      people_count: this.peopleCountOverride ?? this.participants().length,
      owner_nickname: this.owner,
    };
  }

  summaryBody() {
    return {
      season: this.season(),
      viewer: {
        is_owner: this.loggedIn && this.viewerIsOwner,
        is_participant: this.loggedIn && this.hasAnswers(this.nickname),
        reveal_seen: this.revealSeenAt !== null,
      },
      summary: this.canView()
        ? {
            questions: this.questions.map((x) => ({
              question_id: x.id,
              has_mine: this.answers.some(
                (a) => a.question_id === x.id && this.isMine(a),
              ),
            })),
            participants: this.participants(),
            has_new_answers: this.hasNewAnswers,
            ornament_roster: this.isRevealed() ? this.ornamentRoster() : null,
          }
        : null,
    };
  }

  toItem(a: Stored): AnswerItem {
    return {
      id: a.id,
      question_id: a.question_id,
      author_nickname: a.by,
      author_icon: this.iconOf(a.by),
      created_at: a.created_at,
      body: a.body,
      is_mine: this.isMine(a),
      is_private: a.is_private,
    };
  }

  /** 답 목록 범위(answer_list_scope): 볼 수 없으면 내 답만, 공개 전 내 답만, 공개면 내 답 모두 + 남의 나만 보는 답이 아닌 답 */
  visibleAnswers(): Stored[] {
    // 볼 수 있는 계정이 아니면 보는 계정의 답만("mine", 나만 보는 답 포함, 12-15 #420). 답이 없으면 빈 목록
    if (!this.canView())
      return this.answers
        .filter((a) => this.isMine(a))
        .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
    const revealed = this.isRevealed();
    return this.answers
      .filter((a) => this.isMine(a) || (revealed && !a.is_private))
      .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
  }

  /** 쓴 사람의 답을 나만 보기로 바꾼다(다른 기기에서 한 일을 흉내) */
  makePrivate(by: string, question: Question): void {
    const a = this.answers.find(
      (x) => x.by === by && x.question_id === question.id,
    );
    if (!a) throw new Error(`${by}의 답이 없다`);
    a.is_private = true;
  }

  private unauthorized(): Reply {
    return {
      status: 401,
      body: { error: "unauthorized" },
      headers: { "www-authenticate": "Bearer" },
    };
  }

  /** 계약의 기본 동작 */
  defaultReply(call: Call): Reply {
    const key = routeKey(call.method, call.path);
    const code = inviteCodeOf(call.path);
    // CSRF(auth 계약 "웹 세션"): 쿠키 세션의 상태 바꾸는 요청은 Origin과 X-Client: web이 있어야 한다.
    if (
      this.loggedIn &&
      STATE_CHANGING.has(call.method) &&
      !key.startsWith("POST /auth/otp/") &&
      call.headers["authorization"] === undefined &&
      (!isWebRequest(call) ||
        !call.headers["origin"] ||
        call.headers["origin"] === "null")
    ) {
      return { status: 403, body: { error: "forbidden" } };
    }
    switch (key) {
      case "GET /auth/me":
        return this.loggedIn
          ? {
              status: 200,
              body: { user: { id: this.userId, phone: "+8210****5678" } },
            }
          : this.unauthorized();
      case "GET /me/nickname":
        return this.loggedIn
          ? { status: 200, body: { nickname: this.nickname } }
          : this.unauthorized();
      case "GET /me/profile":
        return this.loggedIn
          ? {
              status: 200,
              body: {
                nickname: this.nickname,
                icon: this.nickname === null ? null : SAVED_ICON,
                nickname_changeable: this.nickname !== null,
                icon_changeable: this.nickname !== null,
              },
            }
          : this.unauthorized();
      case "POST /me/icon-candidates":
        return this.loggedIn
          ? { status: 200, body: { candidates: candidateBatch(0) } }
          : this.unauthorized();
      case "GET /invites/{code}":
        // seasons 계약: 로그인 없이 연다
        return code === CODE_NORMAL
          ? { status: 200, body: { season: this.season() } }
          : { status: 404, body: { error: "not_found" } };
      case "GET /invites/{code}/summary":
        if (!this.loggedIn) return this.unauthorized();
        return code === CODE_NORMAL
          ? { status: 200, body: this.summaryBody() }
          : { status: 404, body: { error: "not_found" } };
      case "GET /invites/{code}/answers":
        return this.listAnswers(call, code);
      case "POST /invites/{code}/answers":
        return this.createAnswer(call, code);
      case "PATCH /answers/{answer_id}":
        return this.patchAnswer(call);
      case "POST /invites/{code}/reveal-seen": {
        // 401 → 404 → 409 not_revealed → 403 not_participant(answers 계약 reveal_seen_problem)
        if (!this.loggedIn) return this.unauthorized();
        if (code !== CODE_NORMAL)
          return { status: 404, body: { error: "not_found" } };
        if (!this.isRevealed())
          return { status: 409, body: { error: "not_revealed" } };
        if (!this.canView())
          return { status: 403, body: { error: "not_participant" } };
        if (this.revealSeenAt !== null)
          return { status: 200, body: { reveal_seen_at: this.revealSeenAt } };
        this.revealSeenAt = this.clock().toISOString();
        return { status: 201, body: { reveal_seen_at: this.revealSeenAt } };
      }
      default:
        return { status: 404, body: { error: "not_found" } };
    }
  }

  private listAnswers(call: Call, code: string | null): Reply {
    if (!this.loggedIn) return this.unauthorized();
    if (code !== CODE_NORMAL)
      return { status: 404, body: { error: "not_found" } };
    const params = new URL(call.url).searchParams;
    const limits = params.getAll("limit");
    let limit = 50;
    if (limits.length > 1)
      return { status: 400, body: { error: "invalid_limit" } };
    if (limits.length === 1) {
      const raw = limits[0] ?? "";
      if (!/^[0-9]+$/.test(raw))
        return { status: 400, body: { error: "invalid_limit" } };
      limit = Number(raw);
      if (limit < 1 || limit > 100)
        return { status: 400, body: { error: "invalid_limit" } };
    }
    const cursors = params.getAll("cursor");
    let after: [string, string] | null = null;
    if (cursors.length > 1)
      return { status: 400, body: { error: "invalid_cursor" } };
    if (cursors.length === 1) {
      const raw = cursors[0] ?? "";
      after = raw.length >= 1 && raw.length <= 200 ? decodeCursor(raw) : null;
      if (after === null)
        return { status: 400, body: { error: "invalid_cursor" } };
    }
    const qids = params.getAll("question_id");
    if (qids.length > 1)
      return { status: 400, body: { error: "invalid_question" } };
    const qid = qids[0] ?? null;
    if (qids.length === 1 && !this.questions.some((x) => x.id === qid)) {
      return { status: 400, body: { error: "invalid_question" } };
    }
    let rows = this.visibleAnswers().filter(
      (a) => qid === null || a.question_id === qid,
    );
    if (after !== null) {
      const k = sortKey({ created_at: after[0], id: after[1] });
      rows = rows.filter((a) => sortKey(a) > k);
    }
    const page = rows.slice(0, limit);
    const more = rows.length > limit;
    const last = page.at(-1);
    const items: AnswerItem[] = page.map((a) => this.toItem(a));
    // 계약을 어긴 서버를 흉내 낼 때만: 첫 페이지에 끼워 준다
    if (after === null)
      items.push(
        ...this.leaked.filter((x) => qid === null || x.question_id === qid),
      );
    return {
      status: 200,
      body: {
        answers: items,
        next_cursor: more && last ? encodeCursor(last) : null,
      },
    };
  }

  private createAnswer(call: Call, code: string | null): Reply {
    if (!this.loggedIn) return this.unauthorized();
    if (code !== CODE_NORMAL)
      return { status: 404, body: { error: "not_found" } };
    const b = call.body as { question_id?: unknown; body?: unknown } | null;
    if (b === null || typeof b !== "object" || Array.isArray(b)) {
      return { status: 400, body: { error: "invalid_body" } };
    }
    if (this.nickname === null)
      return { status: 409, body: { error: "nickname_required" } };
    const question = this.questions.find((x) => x.id === b.question_id);
    if (!question) return { status: 400, body: { error: "invalid_question" } };
    const text = typeof b.body === "string" ? b.body.trim() : "";
    if (text.length < 1 || [...text].length > 2000) {
      return { status: 400, body: { error: "invalid_answer_body" } };
    }
    // write_problem(answers 계약): 공개 뒤 질문은 공개 전 409, 볼 수 없는 계정 403. 공개 전 질문은 공개 후에도 받는다
    if (question.answer_phase === "after_reveal") {
      if (!this.isRevealed())
        return { status: 409, body: { error: "question_not_open" } };
      if (!this.canView())
        return { status: 403, body: { error: "not_participant" } };
    }
    if (
      this.answers.some((a) => a.question_id === question.id && this.isMine(a))
    ) {
      return { status: 409, body: { error: "already_answered" } };
    }
    const a: Stored = {
      id: randomUUID(),
      question_id: question.id,
      by: this.nickname,
      created_at: this.clock().toISOString(),
      body: text,
      is_private: false,
    };
    this.answers.push(a);
    return { status: 201, body: { answer: this.toItem(a) } };
  }

  private patchAnswer(call: Call): Reply {
    if (!this.loggedIn) return this.unauthorized();
    const id = call.path.split("/").at(-1) ?? "";
    const a = this.answers.find((x) => x.id === id && this.isMine(x));
    if (!a) return { status: 404, body: { error: "not_found" } };
    const b = call.body;
    if (b === null || typeof b !== "object" || Array.isArray(b)) {
      return { status: 400, body: { error: "invalid_body" } };
    }
    const o = b as Record<string, unknown>;
    const hasBody = Object.hasOwn(o, "body");
    const hasPrivate = Object.hasOwn(o, "is_private");
    if (!hasBody && !hasPrivate)
      return { status: 400, body: { error: "invalid_body" } };
    if (hasPrivate && typeof o["is_private"] !== "boolean") {
      return { status: 400, body: { error: "invalid_body" } };
    }
    let text: string | undefined;
    if (hasBody) {
      text = typeof o["body"] === "string" ? o["body"].trim() : "";
      if (text.length < 1 || [...text].length > 2000) {
        return { status: 400, body: { error: "invalid_answer_body" } };
      }
    }
    // hide_problem(12-15 #420, 공개 전후 같다): 링크 시즌에서 보이는 답을 나만 보기로 바꿔 내 보이는 답이 0개가 되면 409, 아무것도 바꾸지 않는다.
    // 흐름 03 시즌은 모두 링크 시즌이고 질문은 모두 보이는 질문이다
    if (
      hasPrivate &&
      o["is_private"] === true &&
      !a.is_private &&
      !this.answers.some((x) => x.id !== a.id && this.isMine(x) && !x.is_private)
    ) {
      return { status: 409, body: { error: "last_visible_answer" } };
    }
    if (text !== undefined) a.body = text;
    if (hasPrivate) a.is_private = o["is_private"] === true;
    return { status: 200, body: { answer: this.toItem(a) } };
  }
}

function inviteCodeOf(path: string): string | null {
  const m = /^\/invites\/([^/]+)/.exec(path);
  if (!m?.[1]) return null;
  try {
    return normalizeInviteCode(decodeURIComponent(m[1]));
  } catch {
    return null;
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
 * 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 * 브라우저 시계는 NOW에서 시작해 그대로 흐른다(page.clock.install). 화면의 "공개 후" 판단과 날짜 "12월 N일"(같은 해)이 늘 같게.
 */
export async function installApi(
  page: Page,
  options: FakeApiOptions = {},
): Promise<FakeApi> {
  const api = new FakeApi(options);
  if (options.tourSeen !== false) await markTourSeen(page); // #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절)
  await page.clock.install({ time: new Date(NOW) });
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const headers = cors(req.headers()["origin"]);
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
      body,
      headers: req.headers(),
    };
    api.calls.push(call);
    const override = api.overrides.get(routeKey(call.method, call.path));
    const reply =
      (override ? await override(call, api) : undefined) ??
      api.defaultReply(call);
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

/** 서울 날짜 "12월 N일"(flows 7 Q7-11, 같은 해) */
export function seoulDay(iso: string): string {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

/** 계약을 어긴 서버가 끼워 주는 남의 답(본문에 표식). 함께하지 않은 사람 검사에 쓴다 */
export function leakedRows(marker: string, by = "가람"): AnswerItem[] {
  return BEFORE_REVEAL.map((x, i) => ({
    id: randomUUID(),
    question_id: x.id,
    author_nickname: by,
    author_icon: otherIcon(1),
    created_at: `2026-12-0${i + 1}T03:00:00Z`,
    body: `${marker}-${i}`,
    is_mine: false,
    is_private: false,
  }));
}

/** 15명 시즌: 나 + 남 14명이 공개 전 질문 셋과 공개일 질문에 모두 답함(답 60개, 한 페이지 50개를 넘는다) */
export const FIFTEEN = [
  "가온",
  "나래",
  "다솜",
  "라온",
  "마루",
  "바다",
  "사랑",
  "아라",
  "자두",
  "차돌",
  "카라",
  "타래",
  "파랑",
  "하람",
] as const;

export function fifteenSeeds(): Seed[] {
  const out: Seed[] = [];
  const people = [ME, ...FIFTEEN];
  people.forEach((by, n) => {
    [0, 1, 2].forEach((qi) => {
      out.push({
        by,
        q: qi,
        body: `${by}의 답 ${"가나다"[qi]}`,
        at: new Date(
          Date.parse("2026-12-01T00:00:00Z") + (n * 3 + qi) * 3_600_000,
        ).toISOString(),
      });
    });
    out.push({
      by,
      q: "reveal",
      body: `${by}의 공개일 답`,
      at: new Date(
        Date.parse("2026-12-25T11:00:00Z") + n * 60_000,
      ).toISOString(),
    });
  });
  return out;
}

/**
 * 공개 후에 처음 남긴 86명(한글 두 글자, 가나다순 = 코드 포인트순). 얼굴 장식 명단에 들지 않아 마당은 15명 모양 그대로다(flows 7 Q7-5).
 * FIFTEEN·ME·OWNER와 겹치지 않는다.
 */
export const LATE_JOINERS: readonly string[] = [
  ..."고노도로모보소오조초코토포호",
]
  .flatMap((a) => [..."은을운울윤율음"].map((b) => `${a}${b}`))
  .slice(0, 86);

/** 공개일 질문에도 답한 공개 후 참여자 수(LATE_JOINERS 앞에서부터) */
export const LATE_JOINERS_ON_REVEAL = 84;

/**
 * 답 230개 시즌(페이지 넘김 검사, M11). fifteenSeeds(60개) + 공개 후 참여 86명이 질문 0에 86개, 공개일 질문에 84개.
 * - 질문별 개수: 질문 0 = 101, 질문 1 = 15, 질문 2 = 15, 공개일 질문 = 99.
 * - limit=100이면 한꺼번에 100 + 100 + 30, 질문별이면 질문 0이 100 + 1. 어느 쪽이든 next_cursor를 따라가야 한다.
 * - created_at은 가나다 거꾸로라 서버 순서가 화면 순서(나 → 가나다순)와 다르다.
 */
export function overHundredSeeds(): Seed[] {
  const out = fifteenSeeds();
  const start = Date.parse("2026-12-25T12:00:00Z");
  [...LATE_JOINERS].reverse().forEach((by, n) => {
    out.push({
      by,
      q: 0,
      body: `${by}가 공개 후 남긴 답`,
      at: new Date(start + n * 2 * 60_000).toISOString(),
    });
  });
  LATE_JOINERS.slice(0, LATE_JOINERS_ON_REVEAL)
    .reverse()
    .forEach((by, n) => {
      out.push({
        by,
        q: "reveal",
        body: `${by}의 공개일 답`,
        at: new Date(start + (n * 2 + 1) * 60_000).toISOString(),
      });
    });
  return out;
}
