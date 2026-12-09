// 모의 API(MSW)의 공용 메모리 상태와 도우미. 기능별 핸들러(auth·profile·seasons·answers)가 함께 쓴다.
// 응답 모양은 계약 문서(docs/architecture/contracts/*.md)를 따른다.
//
// 모의 상태(#89, docs/engineering/frontend.md 5절 "모의 API 상태"). 항목 하나에 한 줄로 쓴다:
// - 세션은 메모리 값이다(쿠키를 흉내 내지 않는다). 새로고침하면 로그인 전으로 돌아간다. (#89)
import { HttpResponse } from 'msw';

export type Question = { id: string; position: number; text: string; answer_phase: 'before_reveal' | 'after_reveal' };
export type Icon = {
	skin: number;
	hair_style: number;
	hair_color: number;
	headwear: number;
	headwear_color: number;
	accessory: number;
	accessory_color: number;
	outfit_color: number;
	scarf_color: number;
};
export type Answer = {
	id: string;
	question_id: string;
	author_nickname: string;
	author_icon: Icon;
	created_at: string;
	body: string | null;
	is_mine: boolean;
	/** 나만 보는 답(계약 AnswerItem.is_private, 내 답에서만 true) */
	is_private: boolean;
};

export const QUESTIONS: Question[] = [
	{ id: '6f0b1c4e-0000-4000-8000-000000000001', position: 1, text: '올해 가장 오래 머문 장소는 어디였나요?', answer_phase: 'before_reveal' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000002', position: 2, text: '요즘 나를 웃게 하는 작은 습관은 무엇인가요?', answer_phase: 'before_reveal' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000003', position: 3, text: '다가올 해에 가 보고 싶은 곳은 어디인가요?', answer_phase: 'before_reveal' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000004', position: 4, text: '오늘 받은 선물은 무엇인가요?', answer_phase: 'after_reveal' }
];

/** 사람 아이콘(계약 answers "사람 아이콘"). 모의 값은 고정이다(서버 후보 뽑기는 흉내 내지 않는다) */
export const icon = (skin: number, hair_style: number, outfit_color: number): Icon => ({
	skin,
	hair_style,
	hair_color: outfit_color,
	headwear: 1,
	headwear_color: (outfit_color + 3) % 8,
	accessory: 0,
	accessory_color: 0,
	outfit_color,
	scarf_color: (outfit_color + 5) % 8
});

/** 다른 참여자의 답. 공개 전이라 이 행은 내려주지 않고, 함께한 사람 수·참여자 목록에만 쓴다(계약 answers, #76) */
export const OTHERS: Answer[] = [
	{ id: 'a1', question_id: QUESTIONS[0]!.id, author_nickname: '눈오리', author_icon: icon(0, 0, 4), created_at: '2026-12-01T03:00:00Z', body: null, is_mine: false, is_private: false },
	{ id: 'a2', question_id: QUESTIONS[1]!.id, author_nickname: '몽글', author_icon: icon(2, 2, 6), created_at: '2026-12-02T03:00:00Z', body: null, is_mine: false, is_private: false },
	{ id: 'a3', question_id: QUESTIONS[1]!.id, author_nickname: '솔방울', author_icon: icon(3, 3, 1), created_at: '2026-12-03T03:00:00Z', body: null, is_mine: false, is_private: false }
];

export const state = {
	loggedIn: false,
	userId: '0b7d2c1e-0000-4000-8000-0000000000aa',
	nickname: null as string | null,
	icon: null as Icon | null,
	mine: [] as Answer[],
	failedOnce: false,
	batches: 0,
	candidatesLimited: false,
	/** 수락된(200) 후보 요청 시각(ms). 계약 answers "POST /me/icon-candidates" 요청 제한 */
	candidateAcceptedAt: [] as number[],
	iconTakenOnce: false,
	/** 참여자에게 마지막으로 시즌 요약을 준 시각(ms). null이면 아직 처음(새 답 반짝임 흉내, #190) */
	lastSummaryAt: null as number | null,
	/** 연출 본 기록: 정규화한 초대 코드 → reveal_seen_at(계약 answers POST /invites/{code}/reveal-seen, #190) */
	revealSeen: {} as Record<string, string>
};

export const err = (status: number, error: string, headers?: Record<string, string>) =>
	HttpResponse.json({ error }, { status, headers });
export const unauthorized = () => err(401, 'unauthorized');

export async function body(request: Request): Promise<Record<string, unknown>> {
	try {
		const v: unknown = await request.json();
		return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}
