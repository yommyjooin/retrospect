// 모의 API: 닉네임·사람 아이콘(계약 answers #76 2a).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 닉네임·아이콘). 항목 하나에 한 줄로 쓴다:
// - 번호 끝자리 4204로 로그인하면 아이콘 후보 요청이 늘 429(37초, 닉네임 짓기의 "다른 얼굴" 꺼짐과 남은 시간을 볼 때). (#118)
// - POST /me/icon-candidates는 후보 8개씩 준다(고정 목록을 돌림, 서버 뽑기는 흉내 내지 않는다). (#118)
// - 후보 요청은 수락된 요청이 60초 안 10번 또는 3600초 안 100번이면 429(Retry-After는 가장 늦게 풀리는 제한까지 올림 초). (#118)
// - POST /me/profile은 닉네임 + 아이콘 한 요청(201, 같은 값이면 200, 다른 값이면 409 profile_exists). (#118)
// - 닉네임 "얼굴겹침"이면 한 번 409 icon_taken. (#118)
// - GET /me/profile은 닉네임·아이콘. (#118)
// - 닉네임 없는 계정의 PUT /me/nickname은 409 profile_required. (#118)
// - 닉네임 눈오리·몽글·솔방울·크리스마스눈사람은 이미 있음(409 nickname_taken). (#89)
// - 닉네임 운영자는 막힘(400). (#89)
import { http, HttpResponse } from 'msw';
import { body, err, state, unauthorized, type Icon } from './state';

const TAKEN = ['눈오리', '몽글', '솔방울', '크리스마스눈사람'];
const BLOCKED = ['운영자'];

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

export const profileHandlers = [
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
	})
];
