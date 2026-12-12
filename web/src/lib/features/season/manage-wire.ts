// 시즌 관리 화면의 요청·응답 이름(#171·#194, #294).
//
// #294: 서버 계약(seasons "시즌 관리 (#280)", answers "닫힌 시즌·보관한 질문 (#280)")이 생겨, 계약에 있는 이름은 모두 생성 타입
// (lib/api/wire.ts)·생성 경로(ApiPath)로 옮겼다. SeasonDetail `closed`·`others_answered`, 질문 `archived`·`has_answers`,
// 경로 일곱(PATCH·DELETE /seasons/{season_id}, 질문 POST·PATCH·DELETE, close, reopen), 요청 본문 키(title / text / text 또는 archived)다.
// 이 파일에 남은 ★ 이름은 계약에 없다(서버가 무시하거나 주지 않는다): 질문 구역 `zone`(요청의 zone·position은 서버가 무시),
// 시즌 `people`(계약에 없음, 답 `participants`가 있다), 전환일 고치기 `PATCH`의 `past_season_at`(계약 밖),
// 오류 코드 `invalid_past_season_at`. 화면은 이 ★을 그대로 두었다(PR #294 본문 "계약에 없는 동작").
// ★ 이름은 인수 테스트 가짜 API(tests/acceptance/flow-04/fake-api.ts)를 따른다.
import type {
	AddQuestionBodyApiWire,
	PatchQuestionBodyApiWire,
	RenameSeasonBodyWire,
	SeasonDetailWire,
	SeasonQuestionWire,
	VisibilityBodyWire
} from '#lib/api/index.js';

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

/** SeasonDetail 질문(계약: archived·has_answers 포함) + ★ zone(계약에 없음, 서버는 주지 않는다) */
export type OwnedQuestionWire = SeasonQuestionWire & {
	zone?: ZoneWire | null;
};

/** 함께한 사람(★): 나 먼저 → 가나다순 */
export interface SeasonPersonWire {
	nickname: string;
	icon: import('#lib/api/index.js').IconWire;
	is_me: boolean;
}

/** SeasonDetail(계약 #172·#280: closed·others_answered 포함) + ★ people(계약에 없음, 서버는 주지 않는다) */
export type OwnedSeasonWire = Omit<SeasonDetailWire, 'questions'> & {
	questions: OwnedQuestionWire[];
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

/**
 * PATCH /seasons/{season_id} 본문. 계약은 `{title}` 하나다(RenameSeasonBodyWire).
 * ★ past_season_at은 계약 밖이라 서버가 무시하고, title이 없으면 400 invalid_title이다.
 */
export type PatchSeasonBodyWire = Partial<RenameSeasonBodyWire> & { past_season_at?: string };

/** POST /seasons/{season_id}/questions 본문. 계약은 `{text}`. ★ zone은 서버가 무시한다 */
export type AddQuestionBodyWire = AddQuestionBodyApiWire & { zone: ZoneWire };

/**
 * PATCH /seasons/{season_id}/questions/{question_id} 본문. 계약은 `{text}` 또는 `{archived}` 중 정확히 하나.
 * ★ zone·position은 서버가 무시한다(둘 다 없으면 400 invalid_body)
 */
export type PatchQuestionBodyWire = PatchQuestionBodyApiWire & { zone?: ZoneWire; position?: number };

/** 계약 오류 코드(seasons "시즌 관리 (#280)", PUT reveal-at·visibility #172). 응답 `{"error": 코드}` */
export type ManageErrorWire =
	| 'invalid_body'
	| 'invalid_title'
	| 'invalid_question_text'
	| 'duplicate_question'
	| 'too_many_questions'
	| 'question_locked'
	| 'last_question'
	| 'reveal_question'
	| 'question_holds_last_visible_answer'
	| 'season_closed'
	| 'season_past'
	| 'season_revealed'
	| 'others_answered'
	| 'invalid_reveal_at'
	| 'invalid_visibility';

/** ★ 계약 밖 오류 코드: 전환일 고치기(계약 밖 PATCH 키) */
export type PendingManageErrorWire = 'invalid_past_season_at';
