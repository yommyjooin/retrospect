// 모의 API(MSW)의 공용 메모리 상태와 도우미. 기능별 핸들러(auth·profile·seasons·answers)가 함께 쓴다.
// 응답 모양은 계약 문서(docs/architecture/contracts/*.md)를 따른다.
//
// 모의 상태(#89, docs/engineering/frontend.md 5절 "모의 API 상태"). 항목 하나에 한 줄로 쓴다:
// - 세션은 메모리 값이다(쿠키를 흉내 내지 않는다). 새로고침하면 로그인 전으로 돌아간다. (#89)
// - 카카오에 다녀오는 한 번만 세션·state를 이 탭의 sessionStorage(mock:kakao)로 넘긴다(전체 페이지 이동이라 메모리가 사라진다). /dev/kakao는 읽기만 하고, /auth/kakao 등 그 밖의 주소가 읽고 지운다. (#30, #548)
import { HttpResponse } from 'msw';

/** InviteSeason 질문(계약 seasons: 다섯 키, #295 zone. 공개일 질문의 zone은 null) */
export type Question = {
	id: string;
	position: number;
	text: string;
	answer_phase: 'before_reveal' | 'after_reveal';
	zone: 'past' | 'present' | 'future' | null;
};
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
	{ id: '6f0b1c4e-0000-4000-8000-000000000001', position: 1, text: '올해 가장 오래 머문 장소는 어디였나요?', answer_phase: 'before_reveal', zone: 'past' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000002', position: 2, text: '요즘 나를 웃게 하는 작은 습관은 무엇인가요?', answer_phase: 'before_reveal', zone: 'present' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000003', position: 3, text: '다가올 해에 가 보고 싶은 곳은 어디인가요?', answer_phase: 'before_reveal', zone: 'future' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000004', position: 4, text: '오늘 받은 선물은 무엇인가요?', answer_phase: 'after_reveal', zone: null }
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
	/** 얼굴 바꾸기 변경권 장수(계약 answers User.icon_change_tickets, 처음 1장, #487) */
	iconTickets: 1,
	/** 내 아지트 말풍선 목록(계약 azits `bubbles`, 정리한 값, 순서 있음. 닉네임이 있어야 바뀐다, #552) */
	bubbles: [] as string[],
	/** 내 잡아 둔 아이콘: 비교 키 → release_at(ms) (#487) */
	iconHolds: {} as Record<string, number>,
	/** 닉네임 바꾸기 변경권 장수(계약 answers User.nickname_change_tickets, 처음 1장, #487 12-17) */
	nicknameTickets: 1,
	/** 내 잡아 둔 이름: 비교 키 → release_at(ms) (#283) */
	nicknameHolds: {} as Record<string, number>,
	/** "실패"가 든 바꾸기의 503을 이미 한 번 줬는가 (#283) */
	nicknameFailedOnce: false,
	/** 수락된(200) 닉네임 제안 요청 시각(ms). 아이콘 후보와 따로 센다 (#283) */
	suggestionAcceptedAt: [] as number[],
	/** 참여자에게 마지막으로 시즌 요약을 준 시각(ms). null이면 아직 처음(새 답 반짝임 흉내, #190) */
	lastSummaryAt: null as number | null,
	/** 연출 본 기록: 정규화한 초대 코드 → reveal_seen_at(계약 answers POST /invites/{code}/reveal-seen, #190) */
	revealSeen: {} as Record<string, string>,
	/** 로그인 방법(#30). 카카오 계정이면 kakaoMember가 회원번호 자리(모의 이름) */
	loginMethod: 'phone' as 'phone' | 'kakao',
	maskedPhone: '+8210****0000' as string | null,
	kakaoMember: null as string | null,
	/** __Host-kakao_state 쿠키 흉내: 마지막 start의 state와 목적. 카카오 엔드포인트 응답마다 지운다 */
	kakaoState: null as { state: string; purpose: 'login' | 'account_delete' } | null
};

const CARRY_KEY = 'mock:kakao';
/** 가짜 카카오 화면 주소(routes/dev/kakao) */
const KAKAO_DEMO_PATH = '/dev/kakao';
const CARRIED = [
	'loggedIn',
	'userId',
	'nickname',
	'icon',
	'nicknameTickets',
	'nicknameHolds',
	'iconTickets',
	'iconHolds',
	'bubbles',
	'loginMethod',
	'maskedPhone',
	'kakaoMember',
	'kakaoState'
] as const;

/** 탭 저장소(모의 API 전용). Node 테스트에는 없다 */
function tabStore(): Storage | null {
	// eslint-disable-next-line no-restricted-globals -- 모의 API 전용: 전체 페이지 이동 너머로 모의 세션을 넘긴다(개발 서버만, 운영 빌드에 없음)
	return typeof sessionStorage === 'undefined' ? null : sessionStorage;
}

/** 카카오로 떠나기 직전(start): 세션과 state를 탭에 둔다 */
export function carryForKakao(): void {
	const snap = Object.fromEntries(CARRIED.map((k) => [k, state[k]]));
	tabStore()?.setItem(CARRY_KEY, JSON.stringify(snap));
}

/**
 * 모의 API가 켜질 때 한 번: 넘겨 둔 것이 있으면 되살린다.
 * 가짜 카카오 화면(/dev/kakao)은 거쳐 가는 페이지다: 되살리되 지우지 않고 /auth/kakao 로드까지 남긴다(#548).
 * 그 밖의 주소에서 열리면 지운다(한 번만 쓴다. 카카오 화면에서 그냥 나가도 세션이 남지 않는다).
 */
export function restoreCarried(): void {
	const store = tabStore();
	const raw = store?.getItem(CARRY_KEY) ?? null;
	if (raw === null) return;
	if (globalThis.location?.pathname !== KAKAO_DEMO_PATH) store?.removeItem(CARRY_KEY);
	try {
		Object.assign(state, JSON.parse(raw) as Partial<typeof state>);
	} catch {
		// 깨진 값은 버린다
	}
}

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
