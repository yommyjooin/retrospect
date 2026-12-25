// 만들기 화면의 필수 입력과 질문 요청의 키 묶음(seasons 계약 #295).
import type {
	CreateSeasonBodyApiWire,
	PatchQuestionBodyApiWire,
	SeasonQuestionWire,
	VisibilityBodyWire
} from '#lib/api/index.js';

export type ZoneWire = NonNullable<SeasonQuestionWire['zone']>;
export type VisibilityWire = VisibilityBodyWire['visibility'];
export type QuestionSetWire = NonNullable<CreateSeasonBodyApiWire['question_set']>;

type Question = Exclude<CreateSeasonBodyApiWire['questions'][number], string>;
type QuestionPhase = NonNullable<Question['answer_phase']>;
export type CreateQuestionWire =
	| (Pick<Question, 'text'> & { answer_phase: Extract<QuestionPhase, 'before_reveal'>; zone: ZoneWire })
	| (Pick<Question, 'text'> & { answer_phase: Extract<QuestionPhase, 'after_reveal'>; zone?: never });

export type CreateSeasonBodyWire = Omit<Required<CreateSeasonBodyApiWire>, 'questions' | 'visibility' | 'question_set' | 'contribute_closes_at'> & {
	/** 질문 추가 마감(#737). 정하지 않으면 키를 보내지 않는다 */
	contribute_closes_at?: string;
	questions: CreateQuestionWire[];
	visibility: VisibilityWire;
	question_set: QuestionSetWire;
};

type PatchQuestionKeys = keyof PatchQuestionBodyApiWire;
type QuestionPatch<K extends PatchQuestionKeys> =
	Required<Pick<PatchQuestionBodyApiWire, K>> & Partial<Record<Exclude<PatchQuestionKeys, K>, never>>;

export type PatchQuestionBodyWire =
	| QuestionPatch<'text'>
	| QuestionPatch<'zone'>
	| QuestionPatch<'text' | 'zone'>
	| QuestionPatch<'archived'>
	| QuestionPatch<'zone_index'>;
