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

/**
 * 예시 시즌의 질문(#737: 대표가 넣은 질문 11개 + 공개일 질문 하나, flows 2 "모의 API 예시 시즌의 질문").
 * id `…0001`–`…0004`는 옛 시험이 쓰던 뜻(지난날·오늘·다가올 날 첫 질문, 공개일 질문)을 그대로 둔다. 앞 두 개는 늘 공개 전 질문이다(모의 핸들러 시험이 기댄다)
 */
export const QUESTIONS: Question[] = [
	{ id: '6f0b1c4e-0000-4000-8000-000000000001', position: 1, text: '올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?', answer_phase: 'before_reveal', zone: 'past' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000005', position: 2, text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', answer_phase: 'before_reveal', zone: 'past' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000006', position: 3, text: '올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?', answer_phase: 'before_reveal', zone: 'past' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000007', position: 4, text: '함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?', answer_phase: 'before_reveal', zone: 'past' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000008', position: 5, text: '우리가 함께했던 시간 중 가장 좋았던 것은?', answer_phase: 'before_reveal', zone: 'past' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000002', position: 6, text: '요즘 하루 중 기다려지는 일이 있나요?', answer_phase: 'before_reveal', zone: 'present' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000009', position: 7, text: '1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?', answer_phase: 'before_reveal', zone: 'present' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000010', position: 8, text: '2026년 올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?', answer_phase: 'before_reveal', zone: 'present' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000003', position: 9, text: '내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?', answer_phase: 'before_reveal', zone: 'future' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000011', position: 10, text: '내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?', answer_phase: 'before_reveal', zone: 'future' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000012', position: 11, text: '2027년 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!', answer_phase: 'before_reveal', zone: 'future' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000004', position: 12, text: '오늘 받은 선물은 무엇인가요?', answer_phase: 'after_reveal', zone: null }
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
	/**
	 * 보탠 질문(#737): 질문 id → 보탠 사람. 처음 하나는 다른 참여자(몽글)가 보탠 질문이다(보탠 사람 줄을 손으로 볼 때).
	 * mine이면 내가 보탠 질문이다. 질문 목록은 QUESTIONS 하나이므로 보태면 그 배열에 더한다(새로 읽으면 처음으로)
	 */
	contributed: {} as Record<string, { nickname: string; mine: boolean }>,
	/** 시즌 주인이 정한 보태기 마감(ISO). null이면 공개 때까지. 모의 예시 시즌의 값(참여자 보기 맨 위 줄, #737) */
	contributeDeadline: null as string | null,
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

// 예시 시즌의 보탠 질문 하나(다가올 날 끝): 다른 참여자가 보탠 줄을 손으로 볼 때
state.contributed[QUESTIONS[10]!.id] = { nickname: '몽글', mine: false };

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
