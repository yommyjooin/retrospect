// 계약 전 모의 이름, #171·#76, 서버 계약이 나오면 생성 타입으로 바꾼다.
//
// 시즌 만들기의 더한 칸(visibility·question_set·질문 구역)과 시즌 관리(누가·공개일·전환일·이름 고치기, 질문 더하기·고치기·보관·지우기,
// 닫기·다시 열기·지우기)는 서버 계약이 아직 없다(로드맵 15·21, #76). 이 파일 하나에 손으로 쓴 요청·응답 이름을 모은다.
// 이름은 이슈 #171 "모의 API 이름" 표와 인수 테스트 가짜 API(tests/acceptance/flow-04/fake-api.ts)를 따른다.
// 계약이 있는 응답(SeasonDetail 기본 키, SeasonPage, DeletePreview 등)은 lib/api/wire.ts 별칭을 쓴다.
import type { ApiPath, SeasonDetailWire } from '#lib/api/index.js';

/** 질문 구역: 지난날 · 오늘 · 다가올 날 */
export type ZoneWire = 'past' | 'present' | 'future';
/** 누가: 혼자 시즌 / 링크 시즌 */
export type VisibilityWire = 'private' | 'link';
/** 1단계 질문 세트(n일 챌린지는 12/25에 고를 수 없어 값이 없다) */
export type QuestionSetWire = 'year_end' | 'relationship' | 'custom';

/** POST /seasons 질문 항목. 공개일 질문(after_reveal)에는 zone을 보내지 않는다(PM 12-07) */
export type CreateQuestionWire =
	| { text: string; answer_phase: 'before_reveal'; zone: ZoneWire }
	| { text: string; answer_phase: 'after_reveal' };

/** POST /seasons 본문: 계약(title, theme, reveal_at, questions) + 모의 visibility·question_set */
export interface CreateSeasonBodyWire {
	title: string;
	theme: string | null;
	reveal_at: string;
	visibility: VisibilityWire;
	question_set: QuestionSetWire;
	questions: CreateQuestionWire[];
}

/** SeasonDetail 질문 + 모의 키 */
export type OwnedQuestionWire = SeasonDetailWire['questions'][number] & {
	zone?: ZoneWire | null;
	archived?: boolean;
	has_answers?: boolean;
};

/** 함께한 사람(모의): 나 먼저 → 가나다순 */
export interface SeasonPersonWire {
	nickname: string;
	icon: import('#lib/api/index.js').IconWire;
	is_me: boolean;
}

/** SeasonDetail(계약) + 모의 키. 모의 키는 없을 수 있다(지금 서버) */
export type OwnedSeasonWire = Omit<SeasonDetailWire, 'questions'> & {
	questions: OwnedQuestionWire[];
	question_set?: QuestionSetWire;
	closed?: boolean;
	transition_at?: string;
	others_answered?: boolean;
	people?: SeasonPersonWire[];
};

export interface OwnedSeasonResultWire {
	season: OwnedSeasonWire;
}

export interface OwnedSeasonPageWire {
	seasons: OwnedSeasonWire[];
	next_cursor: string | null;
}

/** PATCH /seasons/{id} 본문 */
export interface PatchSeasonBodyWire {
	title?: string;
	reveal_at?: string;
	transition_at?: string;
	visibility?: VisibilityWire;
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

/** 모의 오류 코드 */
export type ManageErrorWire =
	| 'invalid_title'
	| 'invalid_reveal_at'
	| 'season_revealed'
	| 'season_closed'
	| 'others_answered'
	| 'too_many_questions'
	| 'question_locked'
	| 'last_question';

/**
 * 계약 전 경로. 생성 타입(paths)에 아직 없어 ApiPath로 바꿔 쓴다. 서버 계약이 나오면 이 표를 지우고 생성 경로를 쓴다.
 * `{season_id}`는 계약 GET /seasons/{season_id}와 같은 자리 이름이다.
 */
export const MANAGE_PATHS = {
	season: '/seasons/{season_id}' as ApiPath,
	questions: '/seasons/{season_id}/questions' as ApiPath,
	question: '/seasons/{season_id}/questions/{question_id}' as ApiPath,
	close: '/seasons/{season_id}/close' as ApiPath,
	reopen: '/seasons/{season_id}/reopen' as ApiPath
} as const;
