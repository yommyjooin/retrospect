// 1단계 질문 세트(flows 10 "질문 세트 카드", 12-06 12차·13차·14차). 문장은 docs/content/questions/(content-writer)를 옮긴 것이다.
// 연말 회고: christmas-2026.md 기본 1–6번 + 공개일 질문(7번). 관계 회고: relationship.md 기본 1–6번 + 공개일 질문.
// 직접 짓기: 빈 질문지. 공개일 질문은 연말 회고 문장(flows 7 "공개일 질문 기본 문장").
// n일 챌린지는 12/25에 고를 수 없다("준비 중", 로드맵 22). 고를 수 없어 질문이 없다.
import type { QuestionSetWire, ZoneWire } from './manage-wire';

export type Zone = ZoneWire;
export type QuestionSetId = QuestionSetWire;

export const ZONES: readonly Zone[] = ['past', 'present', 'future'];

export interface SetQuestion {
	readonly text: string;
	readonly zone: Zone;
}

export interface QuestionSet {
	/** 카드 이름 */
	readonly name: string;
	/** 카드 작은 줄 */
	readonly line: string;
	/** null이면 고를 수 없는 카드("준비 중") */
	readonly id: QuestionSetId | null;
	/** 1단계 테마 칸(계약 theme, 주제 글)의 처음 값 */
	readonly theme: string;
	readonly questions: readonly SetQuestion[];
	/** 공개일 질문 기본 문장 */
	readonly revealQuestion: string;
}

const YEAR_END_REVEAL = '지금 이 답들을 읽는 기분은?';

/** 카드 넷. 순서는 결정 문장의 순서(12-06 12차) */
export const QUESTION_SETS: readonly QuestionSet[] = [
	{
		name: '연말 회고',
		line: '크리스마스 트리',
		id: 'year_end',
		theme: '연말 회고',
		questions: [
			{ text: '올해 나를 신나게 한 작은 물건이나 장소는?', zone: 'past' },
			{ text: '올해의 나에게 이름을 붙인다면?', zone: 'past' },
			{ text: '올해 나에게 주는 상은?', zone: 'past' },
			{ text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', zone: 'past' },
			{ text: '요즘 하루 중 기다려지는 작은 낙은?', zone: 'present' },
			{ text: '내년 크리스마스, 어디서 무엇을 먹고 있을까?', zone: 'future' }
		],
		revealQuestion: YEAR_END_REVEAL
	},
	{
		name: 'n일 챌린지',
		line: '하루 한 질문',
		id: null,
		theme: '',
		questions: [],
		revealQuestion: YEAR_END_REVEAL
	},
	{
		name: '관계 회고',
		line: '곁에 있는 사람',
		id: 'relationship',
		theme: '관계 회고',
		questions: [
			{ text: '누군가와 함께라서 더 맛있던 음식은?', zone: 'past' },
			{ text: '최근 누군가의 이야기에서 배운 것은?', zone: 'past' },
			{ text: '누군가에게 고마웠던 작은 일은?', zone: 'past' },
			{ text: '요즘 누군가와 자주 나누는 이야기는?', zone: 'present' },
			{ text: '사람들이 나를 떠올릴 때 같이 떠오를 물건은?', zone: 'present' },
			{ text: '곁에 있는 사람과 같이 가 보고 싶은 곳은?', zone: 'future' }
		],
		revealQuestion: '이 답들을 읽고 새로 알게 된 것은?'
	},
	{
		name: '직접 짓기',
		line: '빈 질문지에서',
		id: 'custom',
		theme: '',
		questions: [],
		revealQuestion: YEAR_END_REVEAL
	}
];

export function questionSet(id: QuestionSetId): QuestionSet {
	const s = QUESTION_SETS.find((x) => x.id === id);
	if (!s) throw new Error(`unknown question set ${id}`);
	return s;
}
