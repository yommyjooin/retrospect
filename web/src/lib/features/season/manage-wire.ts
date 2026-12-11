// 계약 밖 임시 이름(★), #171·#194. 서버 계약이 나오면 이 파일에서 지우고 생성 타입으로 바꾼다.
//
// #194: 계약 seasons #172 절에 있는 것은 생성 타입(lib/api/wire.ts)으로 옮겼다. SeasonDetail의 `visibility`·`question_set`·
// `contribute_closes_at`·`past_season_at`, `POST /seasons`의 `visibility`·`question_set`, 공개일 바꾸기
// `PUT /seasons/{season_id}/reveal-at`(RevealAtBodyWire), "누가" 바꾸기 `PUT /seasons/{season_id}/visibility`(VisibilityBodyWire).
// 이 파일에 남은 ★ 이름은 계약에 없다(seasons "다루지 않는 것"): 이름·전환일 고치기 `PATCH /seasons/{season_id}`,
// 질문 더하기·고치기·지우기 `/seasons/{season_id}/questions*`, 닫기·다시 열기 `close`·`reopen`, 시즌 지우기 `DELETE /seasons/{season_id}`,
// 질문 구역 `zone`, 시즌 `closed`·`others_answered`·`people`, 질문 `archived`·`has_answers`, 오류 코드(ManageErrorWire).
// 이름은 인수 테스트 가짜 API(tests/acceptance/flow-04/fake-api.ts)를 따른다.
import type { ApiPath, SeasonDetailWire, VisibilityBodyWire } from '#lib/api/index.js';

/** 질문 구역: 지난날 · 오늘 · 다가올 날 */
export type ZoneWire = 'past' | 'present' | 'future';
/** 누가: 혼자 시즌 / 링크 시즌 */
/** (계약 visibility 값에서 둘러보기 "public"은 이 API로 생기지 않아 뺐다) */
export type VisibilityWire = VisibilityBodyWire['visibility'];
/** 1단계 질문 세트(n일 챌린지는 12/25에 고를 수 없어 값이 없다) */
export type QuestionSetWire = 'year_end' | 'relationship' | 'custom';

/** POST /seasons 질문 항목. 공개일 질문(after_reveal)에는 zone을 보내지 않는다(PM 12-07) */
export type CreateQuestionWire =
	| { text: string; answer_phase: 'before_reveal'; zone: ZoneWire }
	| { text: string; answer_phase: 'after_reveal' };

/** POST /seasons 본문: 계약(title, theme, reveal_at, visibility, question_set, questions #172) + 질문 항목의 ★zone */
export interface CreateSeasonBodyWire {
	title: string;
	theme: string | null;
	reveal_at: string;
	visibility: VisibilityWire;
	question_set: QuestionSetWire;
	questions: CreateQuestionWire[];
}

/** SeasonDetail 질문 + ★ 키 */
export type OwnedQuestionWire = SeasonDetailWire['questions'][number] & {
	zone?: ZoneWire | null;
	archived?: boolean;
	has_answers?: boolean;
};

/** 함께한 사람(★): 나 먼저 → 가나다순 */
export interface SeasonPersonWire {
	nickname: string;
	icon: import('#lib/api/index.js').IconWire;
	is_me: boolean;
}

/** SeasonDetail(계약 #172: visibility·question_set·past_season_at 포함) + ★ 키. ★ 키는 없을 수 있다(지금 서버) */
export type OwnedSeasonWire = Omit<SeasonDetailWire, 'questions'> & {
	questions: OwnedQuestionWire[];
	closed?: boolean;
	others_answered?: boolean;
	people?: SeasonPersonWire[];
};

export interface OwnedSeasonResultWire {
	season: OwnedSeasonWire;
}

export type SeasonStageWire = 'before_reveal' | 'revealed' | 'past';

/** GET /seasons 주인 항목(계약 OwnedSeasonItem): 시즌 상세 + is_owner true + stage */
export type OwnedSeasonItemWire = OwnedSeasonWire & { is_owner: true; stage: SeasonStageWire };

/** GET /seasons 답한 시즌 항목(계약 JoinedSeasonItem): 키 6개, id·질문 없음 */
export interface JoinedSeasonItemWire {
	invite_code: string;
	is_owner: false;
	object_type: 'tree';
	reveal_at: string;
	stage: SeasonStageWire;
	title: string;
}

export interface OwnedSeasonPageWire {
	seasons: (OwnedSeasonItemWire | JoinedSeasonItemWire)[];
	next_cursor: string | null;
}

/** ★ PATCH /seasons/{id} 본문: 이름·전환일만. 공개일·누가는 계약 PUT(RevealAtBodyWire·VisibilityBodyWire)을 쓴다 */
export interface PatchSeasonBodyWire {
	title?: string;
	past_season_at?: string;
}

/** POST /seasons/{id}/questions 본문 */
export interface AddQuestionBodyWire {
	text: string;
	zone: ZoneWire;
}

/** PATCH /seasons/{id}/questions/{qid} 본문 */
export interface PatchQuestionBodyWire {
	text?: string;
	zone?: ZoneWire;
	position?: number;
	archived?: boolean;
}

/** ★ 오류 코드(season_revealed·invalid_reveal_at 등 계약 코드와 섞여 있다) */
export type ManageErrorWire =
	| 'invalid_title'
	| 'invalid_reveal_at'
	| 'invalid_past_season_at'
	| 'season_past'
	| 'season_revealed'
	| 'season_closed'
	| 'others_answered'
	| 'too_many_questions'
	| 'question_locked'
	| 'last_question';

/**
 * ★ 계약에 없는 경로. 생성 타입(paths)에 없어 ApiPath로 바꿔 쓴다. 서버 계약이 나오면 이 표를 지우고 생성 경로를 쓴다.
 * 계약 경로(reveal-at·visibility)는 표에 두지 않는다(생성 경로 그대로). `{season_id}`는 계약과 같은 자리 이름이다.
 */
export const MANAGE_PATHS = {
	season: '/seasons/{season_id}' as ApiPath,
	questions: '/seasons/{season_id}/questions' as ApiPath,
	question: '/seasons/{season_id}/questions/{question_id}' as ApiPath,
	close: '/seasons/{season_id}/close' as ApiPath,
	reopen: '/seasons/{season_id}/reopen' as ApiPath
} as const;
