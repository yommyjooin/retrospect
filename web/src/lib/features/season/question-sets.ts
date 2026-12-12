// 질문 세트 카드 문구(flows 10). 질문 문장과 구역은 GET /season-options에서 받는다.
import type { SeasonOptionsWire } from '#lib/api/index.js';
import type { QuestionSetWire, ZoneWire } from './manage-wire';

export type Zone = ZoneWire;
export type QuestionSetId = QuestionSetWire;
export type QuestionSetOption = SeasonOptionsWire['question_sets'][number];
export type AvailableQuestionSet = QuestionSetOption & {
	available: true;
	key: QuestionSetId;
	reveal_question: string;
};

export const ZONES: readonly Zone[] = ['past', 'present', 'future'];

export const questionSetCopy = {
	year_end: { name: '연말 회고', line: '크리스마스 트리', theme: '연말 회고' },
	n_day_challenge: { name: 'n일 챌린지', line: '하루 한 질문', theme: '' },
	relationship: { name: '관계 회고', line: '곁에 있는 사람', theme: '관계 회고' },
	custom: { name: '직접 짓기', line: '빈 질문지에서', theme: '' }
} satisfies Record<QuestionSetOption['key'], { name: string; line: string; theme: string }>;

export function isAvailable(option: QuestionSetOption): option is AvailableQuestionSet {
	return option.available && option.key !== 'n_day_challenge' && option.reveal_question !== null;
}
