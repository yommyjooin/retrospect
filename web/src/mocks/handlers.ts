// 모의 API(MSW). npm run dev가 서버 없이 돈다(VITE_MOCK_API=1, .env.development). 개발 서버 전용이다:
// 운영 빌드는 hooks.client.ts의 import.meta.env.DEV 조건이 이 파일을 묶지 않는다(tests/rules/build-output.test.ts).
// 응답 모양은 계약 문서(docs/architecture/contracts/*.md)를 따른다. 주소는 API 주소와 상관없이 경로로 맞춘다(*/경로).
//
// 흐름 01을 손으로 돌기 위한 상태(#89, docs/engineering/frontend.md 5절 "모의 API 상태"):
// - 초대 코드: 7K3M-Q9TD 공개 전 시즌 · 0FF1-1NE0 연결 끊김 · S10W-S10W 2.5초 늦게 열림 · 그 밖은 404.
// - 인증번호: 123456이 맞다. 999999는 확인 429(잠금).
// - 번호 끝자리: 0000 쓰던 번호(닉네임 "털실") · 1111 쓰던 번호(닉네임 전) · 4201 받기 429 42초 · 4202 1800초 · 4203 86400초.
// - 처음 짓기(#118): POST /me/profile(닉네임 + 아이콘). 닉네임 눈오리·몽글·솔방울·크리스마스눈사람은 이미 있음(409 nickname_taken),
//   운영자는 막힘(400). 닉네임 "얼굴겹침"이면 한 번 409 icon_taken. 닉네임 없는 계정의 PUT /me/nickname은 409 profile_required.
// - 아이콘 후보: POST /me/icon-candidates가 8개씩 준다(고정 목록을 돌림, 서버 뽑기는 흉내 내지 않는다). 번호 끝자리 4204로 로그인하면
//   후보 요청이 늘 429(37초). 그 밖에는 계약의 요청 제한대로 수락된 요청이 60초 안 10번이면, 또는 3600초 안 100번이면 429
//   (Retry-After는 가장 늦게 풀리는 제한까지 올림 초).
// - 답 본문에 "실패"가 있으면 503(한 번만, 다시 남기면 남는다).
// - 시즌 주인 닉네임(owner_nickname): 솔방울.
// - 로그인(POST /auth/otp/verify): X-Client: web이면 본문에 token 없음(웹 세션), 없으면 token 있음(앱 모양).
// 세션은 메모리 값이다(쿠키를 흉내 내지 않는다). 새로고침하면 로그인 전으로 돌아간다.
import { delay, http, HttpResponse } from 'msw';

const SEASON_CODE = '7K3MQ9TD';
const OFFLINE_CODE = '0FF11NE0';
const SLOW_CODE = 'S10WS10W';

type Question = { id: string; position: number; text: string; answer_phase: 'before_reveal' | 'after_reveal' };
type Icon = {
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
type Answer = {
	id: string;
	question_id: string;
	author_nickname: string;
	author_icon: Icon;
	created_at: string;
	body: string | null;
	is_mine: boolean;
};

const QUESTIONS: Question[] = [
	{ id: '6f0b1c4e-0000-4000-8000-000000000001', position: 1, text: '올해 가장 오래 머문 장소는 어디였나요?', answer_phase: 'before_reveal' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000002', position: 2, text: '요즘 나를 웃게 하는 작은 습관은 무엇인가요?', answer_phase: 'before_reveal' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000003', position: 3, text: '다가올 해에 가 보고 싶은 곳은 어디인가요?', answer_phase: 'before_reveal' },
	{ id: '6f0b1c4e-0000-4000-8000-000000000004', position: 4, text: '오늘 받은 선물은 무엇인가요?', answer_phase: 'after_reveal' }
];

/** 사람 아이콘(계약 answers "사람 아이콘"). 모의 값은 고정이다(서버 후보 뽑기는 흉내 내지 않는다) */
const icon = (skin: number, hair_style: number, outfit_color: number): Icon => ({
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
/** 후보 묶음 n번: 64가지를 차례로 8개씩(모의 값, 서버 뽑기를 흉내 내지 않는다) */
const candidateBatch = (n: number): Icon[] =>
	Array.from({ length: 8 }, (_v, j) => {
		const k = (n * 8 + j) % 64;
		return {
			skin: k % 5,
			hair_style: Math.floor(k / 8) % 4,
			hair_color: k % 8,
			headwear: k % 5,
			headwear_color: (k * 3) % 8,
			accessory: k % 3 === 0 ? 1 : 0,
			accessory_color: (k * 5) % 8,
			outfit_color: Math.floor(k / 8) % 8,
			scarf_color: (k * 7) % 8
		};
	});

/** 다른 참여자의 답. 공개 전이라 이 행은 내려주지 않고, 함께한 사람 수·참여자 목록에만 쓴다(계약 answers, #76) */
const OTHERS: Answer[] = [
	{ id: 'a1', question_id: QUESTIONS[0]!.id, author_nickname: '눈오리', author_icon: icon(0, 0, 4), created_at: '2026-12-01T03:00:00Z', body: null, is_mine: false },
	{ id: 'a2', question_id: QUESTIONS[1]!.id, author_nickname: '몽글', author_icon: icon(2, 2, 6), created_at: '2026-12-02T03:00:00Z', body: null, is_mine: false },
	{ id: 'a3', question_id: QUESTIONS[1]!.id, author_nickname: '솔방울', author_icon: icon(3, 3, 1), created_at: '2026-12-03T03:00:00Z', body: null, is_mine: false }
];

const TAKEN = ['눈오리', '몽글', '솔방울', '크리스마스눈사람'];
const BLOCKED = ['운영자'];

const state = {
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
	iconTakenOnce: false
};

/** 후보 요청 제한(계약 answers): 수락된 요청이 (now - 창, now]에 이미 max번이면 막힌다. [창 ms, max] */
const CANDIDATE_LIMITS: [number, number][] = [
	[60_000, 10],
	[3_600_000, 100]
];

/** 막히면 Retry-After 초(가장 늦게 풀리는 제한까지 올림, 1 이상), 아니면 null. 거절된 요청은 세지 않는다 */
function candidateRetryAfter(now: number): number | null {
	const longest = Math.max(...CANDIDATE_LIMITS.map(([w]) => w));
	state.candidateAcceptedAt = state.candidateAcceptedAt.filter((t) => t > now - longest);
	let releaseAt: number | null = null;
	for (const [w, max] of CANDIDATE_LIMITS) {
		const inWindow = state.candidateAcceptedAt.filter((t) => t > now - w);
		if (inWindow.length < max) continue;
		// 창 안 max번째로 늦은 요청이 창을 벗어나는 시각에 풀린다
		const at = inWindow[inWindow.length - max]! + w;
		releaseAt = releaseAt === null ? at : Math.max(releaseAt, at);
	}
	return releaseAt === null ? null : Math.max(1, Math.ceil((releaseAt - now) / 1000));
}

const ICON_KEYS = ['skin', 'hair_style', 'hair_color', 'headwear', 'headwear_color', 'accessory', 'accessory_color', 'outfit_color', 'scarf_color'] as const;
const ICON_COUNTS = [5, 4, 8, 5, 8, 2, 8, 8, 8] as const;

function parseIcon(raw: unknown): Icon | null {
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const o = raw as Record<string, unknown>;
	if (Object.keys(o).length !== ICON_KEYS.length) return null;
	const ok = ICON_KEYS.every((k, i) => {
		const v = o[k];
		return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < ICON_COUNTS[i]!;
	});
	return ok ? (o as unknown as Icon) : null;
}

const cleanNickname = (n: unknown) => (typeof n === 'string' ? n.trim().replace(/\s+/g, ' ') : '');
const nickKey = (n: string) => n.replace(/\s+/g, '').toLowerCase();

function revealAt(): string {
	const now = new Date();
	for (let y = now.getUTCFullYear(); ; y += 1) {
		const at = new Date(`${y}-12-25T00:00:00+09:00`);
		if (at.getTime() > now.getTime()) return at.toISOString();
	}
}

function season() {
	return {
		invite_code: '7K3M-Q9TD',
		title: '우리들의 크리스마스',
		theme: null,
		object_type: 'tree' as const,
		reveal_at: revealAt(),
		questions: QUESTIONS,
		people_count: people().length,
		// 시즌 주인의 지금 닉네임, 없으면 null(계약 seasons InviteSeason, #99). 모의 주인은 솔방울이다.
		owner_nickname: '솔방울'
	};
}

/** 함께한 사람: 답이 있는 계정. 닉네임 코드 포인트 오름차순(계약 answers SeasonSummary.participants) */
function people(): { nickname: string; is_me: boolean; icon: Icon }[] {
	const byName = new Map<string, { is_me: boolean; icon: Icon }>();
	for (const a of [...OTHERS, ...state.mine])
		byName.set(a.author_nickname, { is_me: a.is_mine || (byName.get(a.author_nickname)?.is_me ?? false), icon: a.author_icon });
	return [...byName]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([nickname, p]) => ({ nickname, ...p }));
}

function normalize(raw: string): string | null {
	let s: string;
	try {
		s = decodeURIComponent(raw);
	} catch {
		return null;
	}
	s = s.replace(/[- \t]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

const err = (status: number, error: string, headers?: Record<string, string>) =>
	HttpResponse.json({ error }, { status, headers });
const unauthorized = () => err(401, 'unauthorized');
const digitsOf = (v: unknown) => (typeof v === 'string' ? v.replace(/\D/g, '') : '');
const isMobile = (d: string) => /^01[016789]\d{7,8}$/.test(d);

async function body(request: Request): Promise<Record<string, unknown>> {
	try {
		const v: unknown = await request.json();
		return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

/** 초대 코드 경로 공통: 끊김·늦음·404 */
async function seasonGate(code: string): Promise<Response | null> {
	const c = normalize(code);
	if (c === OFFLINE_CODE) return HttpResponse.error();
	if (c === SLOW_CODE) {
		await delay(2500);
		return null;
	}
	return c === SEASON_CODE ? null : err(404, 'not_found');
}

const participant = () => state.mine.length > 0;

export const handlers = [
	http.get('*/health', () => HttpResponse.json({ status: 'ok' })),

	// --- 인증(계약 auth) ---
	http.get('*/auth/me', () =>
		state.loggedIn ? HttpResponse.json({ user: { id: state.userId, phone: '010-****-0000' } }) : unauthorized()
	),
	http.post('*/auth/logout', () => {
		if (!state.loggedIn) return unauthorized();
		state.loggedIn = false;
		return new HttpResponse(null, { status: 204 });
	}),
	http.post('*/auth/otp/request', async ({ request }) => {
		const d = digitsOf((await body(request)).phone);
		if (!isMobile(d)) return err(400, 'invalid_phone');
		const limits: Record<string, string> = { '4201': '42', '4202': '1800', '4203': '86400' };
		const ra = limits[d.slice(-4)];
		if (ra) return err(429, 'too_many_requests', { 'Retry-After': ra });
		return HttpResponse.json({ expires_in: 180, resend_after: 60 }, { status: 202 });
	}),
	http.post('*/auth/otp/verify', async ({ request }) => {
		const b = await body(request);
		const d = digitsOf(b.phone);
		if (!isMobile(d)) return err(400, 'invalid_phone');
		if (b.code === '999999') return err(429, 'too_many_requests', { 'Retry-After': '3600' });
		if (b.code !== '123456') return err(400, 'invalid_code');
		const tail = d.slice(-4);
		state.loggedIn = true;
		state.nickname = tail === '0000' ? '털실' : null;
		state.icon = tail === '0000' ? icon(1, 1, 2) : null;
		state.mine = [];
		state.batches = 0;
		state.candidatesLimited = tail === '4204';
		state.iconTakenOnce = false;
		// 계약 auth "웹 세션": 웹 요청(X-Client: web)은 본문에 token이 없다(세션은 쿠키). 그 밖은 앱 모양(token 있음).
		const login = {
			expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
			user: { id: state.userId, phone: `010-****-${tail}` },
			is_new_user: tail !== '0000' && tail !== '1111'
		};
		const web = request.headers.get('X-Client') === 'web';
		return HttpResponse.json(web ? login : { token: 'mock-token-not-for-web', ...login });
	}),

	// --- 닉네임·사람 아이콘(계약 answers #76 2a) ---
	http.get('*/me/nickname', () => (state.loggedIn ? HttpResponse.json({ nickname: state.nickname }) : unauthorized())),
	http.get('*/me/profile', () =>
		state.loggedIn ? HttpResponse.json({ nickname: state.nickname, icon: state.icon }) : unauthorized()
	),
	http.post('*/me/icon-candidates', () => {
		if (!state.loggedIn) return unauthorized();
		if (state.candidatesLimited) return err(429, 'too_many_requests', { 'Retry-After': '37' });
		const now = Date.now();
		const retryAfter = candidateRetryAfter(now);
		if (retryAfter !== null) return err(429, 'too_many_requests', { 'Retry-After': String(retryAfter) });
		state.candidateAcceptedAt.push(now);
		const candidates = candidateBatch(state.batches);
		state.batches += 1;
		return HttpResponse.json({ candidates });
	}),
	http.post('*/me/profile', async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		let raw: unknown;
		try {
			raw = await request.json();
		} catch {
			raw = null;
		}
		if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return err(400, 'invalid_body');
		const b = raw as Record<string, unknown>;
		const v = cleanNickname(b.nickname);
		if (v === '' || [...v].length > 20 || BLOCKED.includes(v)) return err(400, 'invalid_nickname');
		const ic = parseIcon(b.icon);
		if (ic === null) return err(400, 'invalid_icon');
		if (state.nickname !== null) {
			const same = nickKey(state.nickname) === nickKey(v) && JSON.stringify(state.icon) === JSON.stringify(ic);
			return same ? HttpResponse.json({ nickname: state.nickname, icon: state.icon }) : err(409, 'profile_exists');
		}
		if (TAKEN.some((t) => nickKey(t) === nickKey(v))) return err(409, 'nickname_taken');
		if (v === '얼굴겹침' && !state.iconTakenOnce) {
			state.iconTakenOnce = true;
			return err(409, 'icon_taken');
		}
		state.nickname = v;
		state.icon = { ...ic };
		return HttpResponse.json({ nickname: v, icon: state.icon }, { status: 201 });
	}),
	http.put('*/me/nickname', async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		// 바꾸기 전용. 닉네임 없는 계정은 409 profile_required(처음 짓기는 POST /me/profile)
		if (state.nickname === null) return err(409, 'profile_required');
		const v = cleanNickname((await body(request)).nickname);
		if (v === '' || [...v].length > 20 || BLOCKED.includes(v)) return err(400, 'invalid_nickname');
		if (nickKey(v) !== nickKey(state.nickname) && TAKEN.some((t) => nickKey(t) === nickKey(v))) {
			return err(409, 'nickname_taken');
		}
		state.nickname = v;
		return HttpResponse.json({ nickname: v });
	}),

	// --- 시즌(계약 seasons, answers) ---
	http.get('*/invites/:code', async ({ params }) => {
		const gate = await seasonGate(String(params.code));
		return gate ?? HttpResponse.json({ season: season() });
	}),
	http.get('*/invites/:code/summary', async ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		const summary = participant()
			? {
					questions: QUESTIONS.map((q) => ({
						question_id: q.id,
						has_mine: state.mine.some((a) => a.question_id === q.id)
					})),
					participants: people()
				}
			: null;
		return HttpResponse.json({ season: season(), viewer: { is_owner: false, is_participant: participant() }, summary });
	}),
	http.get('*/invites/:code/answers', async ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		// 모의 시즌은 공개 전이다: 보는 계정의 답만 준다(남의 답 행은 주지 않는다, 계약 answers #76)
		const answers = participant() ? [...state.mine] : [];
		return HttpResponse.json({ answers, next_cursor: null });
	}),
	http.post('*/invites/:code/answers', async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		if (state.nickname === null) return err(409, 'nickname_required');
		const b = await body(request);
		const q = QUESTIONS.find((x) => x.id === b.question_id);
		if (!q) return err(400, 'invalid_question');
		const text = typeof b.body === 'string' ? b.body.trim() : '';
		if (text === '' || [...text].length > 2000) return err(400, 'invalid_answer_body');
		if (text.includes('실패') && !state.failedOnce) {
			state.failedOnce = true;
			return err(503, 'unavailable');
		}
		if (q.answer_phase === 'after_reveal') return err(409, 'question_not_open');
		if (state.mine.some((a) => a.question_id === q.id)) return err(409, 'already_answered');
		const answer: Answer = {
			id: crypto.randomUUID(),
			question_id: q.id,
			author_nickname: state.nickname,
			author_icon: state.icon ?? icon(1, 1, 2),
			created_at: new Date().toISOString(),
			body: text,
			is_mine: true
		};
		state.mine.push(answer);
		return HttpResponse.json({ answer }, { status: 201 });
	}),
	http.patch('*/answers/:id', async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const mine = state.mine.find((a) => a.id === params.id);
		if (!mine) return err(404, 'not_found');
		const raw = (await body(request)).body;
		const text = typeof raw === 'string' ? raw.trim() : '';
		if (text === '' || [...text].length > 2000) return err(400, 'invalid_answer_body');
		mine.body = text;
		return HttpResponse.json({ answer: mine });
	})
];
