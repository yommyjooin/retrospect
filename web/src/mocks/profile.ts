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
// - GET /me/profile에 icon_changeable(변경권 1장 이상이면 true). 새 계정은 변경권 1장, 번호 끝자리 4206은 0장. (#487)
// - PUT /me/icon은 계약 검사 순서 1–6: profile_required → invalid_body → invalid_icon → 지금 아이콘과 같은 비교 키는 200(바뀐 것 없음) → 변경권 0이면 409 icon_change_unavailable → 다른 사람이 쓰는 얼굴(모의 참여자 셋)·잡아 둔 아이콘은 409 icon_taken → 200 {icon, icon_changeable}. 바꾸면 변경권 1 줄고 떠난 얼굴을 30일 잡아 둔다. 내 답의 작성자 아이콘·함께한 사람은 같은 지금 아이콘이다. (#487)
// - 후보에서 지금 아이콘·잡아 둔 아이콘·모의 참여자의 얼굴을 뺀다. (#487)
// - 닉네임 눈오리·몽글·솔방울·크리스마스눈사람은 이미 있음(409 nickname_taken). (#89)
// - 닉네임 운영자는 막힘(400). (#89)
// - GET /me/profile에 nickname_changeable(닉네임 변경권 1장 이상이면 true). 새 계정은 변경권 1장, 번호 끝자리 4205는 0장. (#487 12-17)
// - PUT /me/nickname은 계약 검사 순서: profile_required → invalid_body → invalid_nickname → 지금 닉네임과 같은 글자는 200(바뀐 것 없음, 변경권 그대로) → 변경권 0이면 409 nickname_change_unavailable → 다른 사람이 쓰거나 잡아 둔 이름은 409 nickname_taken → 200 {nickname, nickname_changeable}. 대소문자·띄어쓰기만 바꿔도 변경권 1 줄고, 떠난 이름을 30일 잡아 둔다. (#487)
// - 막는 이름: 운영자·관리자·Retrospect·탈퇴한 사용자를 품은 이름, "나", 시발·rape(시발점·grape는 됨). (#283)
// - 닉네임 "잡아둔이름"은 다른 계정이 잡아 둔 이름(409 nickname_taken). (#283)
// - 바꾸기 닉네임에 "실패"가 있으면 한 번 503, "끊김"이 있으면 네트워크 끊김. (#283)
// - POST /me/nickname-suggestions는 "꾸밈말 + 띄어쓰기 + 이름" 3개. 이름 "제안없음"이면 0개, "제안제한"이면 429(37초). 60초 10번·3600초 100번 제한(아이콘 후보와 따로 셈). (#283)
import { http, HttpResponse } from 'msw';
import { err, OTHERS, state, unauthorized, type Icon } from './state';
import { apiUrl } from './apiUrl';

const TAKEN = ['눈오리', '몽글', '솔방울', '크리스마스눈사람', '제안없음', '제안제한'];
/** 다른 계정이 잡아 둔 이름(비교 키). 쓰는 이름과 같게 409 nickname_taken(계약 answers 검사 6) */
const OTHERS_HELD = ['잡아둔이름'];
/** 30일(계약 answers: 정확히 30 × 86400초) */
export const NICKNAME_LOCK_MS = 30 * 86_400_000;
/** 제안 꾸밈말(모의 값, 155개 목록을 흉내 내지 않는다) */
const MODIFIERS = ['포근한', '졸린', '엉뚱한', '배고픈', '반짝이는'];
const NOUNS = ['털실', '눈송이', '귤'];

/** 아이콘 비교 키(계약 answers `icon_key_of`): 없음인 부위의 색과 scarf_color는 들지 않는다 */
export const iconKeyOf = (i: Icon): string =>
	[i.skin, i.hair_style, i.hair_color, i.headwear, i.headwear === 0 ? '-' : i.headwear_color, i.accessory, i.accessory === 0 ? '-' : i.accessory_color, i.outfit_color].join('.');

/** 지금 살아 있는 내 잡아 둔 아이콘(풀린 것은 지운다) */
function myIconHolds(now: number): Record<string, number> {
	for (const [k, at] of Object.entries(state.iconHolds)) if (now >= at) delete state.iconHolds[k];
	return state.iconHolds;
}

/** 다른 계정이 쓰는 얼굴: 모의 참여자 셋 */
const othersIconKeys = (): string[] => OTHERS.map((a) => iconKeyOf(a.author_icon));

const grid = (k: number): Icon => ({
	skin: k % 5,
	hair_style: Math.floor(k / 8) % 4,
	hair_color: k % 8,
	headwear: k % 5,
	headwear_color: (k * 3) % 8,
	accessory: k % 3 === 0 ? 1 : 0,
	accessory_color: (k * 5) % 8,
	outfit_color: Math.floor(k / 8) % 8,
	scarf_color: (k * 7) % 8
});

/** 후보 묶음 n번: 64가지를 차례로 8개씩(모의 값, 서버 뽑기를 흉내 내지 않는다). 지금 아이콘·잡아 둔 아이콘·남이 쓰는 얼굴은 뺀다(#487) */
function candidateBatch(n: number): Icon[] {
	const banned = new Set([...othersIconKeys(), ...Object.keys(myIconHolds(Date.now()))]);
	if (state.icon !== null) banned.add(iconKeyOf(state.icon));
	const out: Icon[] = [];
	const seen = new Set<string>();
	for (let i = 0; i < 64 && out.length < 8; i += 1) {
		const c = grid((n * 8 + i) % 64);
		const key = iconKeyOf(c);
		if (banned.has(key) || seen.has(key)) continue;
		seen.add(key);
		out.push(c);
	}
	return out;
}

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

/** 계약 answers "닉네임 규칙" 정리: NFKC → 공백 문자를 U+0020으로 → 앞뒤 지움 → 연속 한 칸 */
export const cleanNickname = (n: unknown) =>
	typeof n === 'string'
		? n
				.normalize('NFKC')
				.replace(/\p{Zs}/gu, ' ')
				.trim()
				.replace(/ {2,}/g, ' ')
		: '';
/** 비교 키: 소문자, ZWJ·이모지 모양 선택자·띄어쓰기를 지운다 */
export const nickKey = (n: string) => n.toLowerCase().replace(/\u200D|\uFE0E|\uFE0F| /g, '');
export const FORBIDDEN = /[\p{Cc}\p{Co}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]|(?!\u200D)\p{Cf}/u;
export const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** 막는 이름(계약 answers "막는 이름"의 반드시 있는 낱말만 흉내 낸다) */
function isBlockedKey(k: string): boolean {
	if (k === '나') return true;
	if (['운영자', '관리자', 'retrospect', '탈퇴한사용자'].some((w) => k.includes(w))) return true;
	return isProfaneKey(k);
}

/** 욕설 낱말만 막는다(시발·rape. 시발점·grape는 통과). 아지트 말풍선 글도 이 규칙만 쓴다(계약 azits "말풍선 글 규칙" 3, 사칭 낱말은 안 씀) */
export function isProfaneKey(k: string): boolean {
	const bad = (word: string, allow: string, at: number) => {
		for (let i = k.indexOf(word); i >= 0; i = k.indexOf(word, i + 1)) {
			let covered = false;
			for (let j = k.indexOf(allow); j >= 0; j = k.indexOf(allow, j + 1)) {
				if (j + at === i) covered = true;
			}
			if (!covered) return true;
		}
		return false;
	};
	return bad('시발', '시발점', 0) || bad('rape', 'grape', 1);
}

/** 정리한 값이 닉네임 규칙(1–20자, 금지 글자 없음, 보이는 글자, 빈 키 아님, 막는 이름 아님)을 통과하면 그 값, 아니면 null */
function validNickname(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const v = cleanNickname(raw);
	const len = [...v].length;
	if (len < 1 || len > 20 || FORBIDDEN.test(v) || !VISIBLE.test(v)) return null;
	const k = nickKey(v);
	return k === '' || isBlockedKey(k) ? null : v;
}

/** 지금 살아 있는 내 잡아 둔 이름(풀린 것은 지운다) */
function myHolds(now: number): Record<string, number> {
	for (const [k, at] of Object.entries(state.nicknameHolds)) if (now >= at) delete state.nicknameHolds[k];
	return state.nicknameHolds;
}

/** 얼굴 바꾸기를 할 수 있나: 닉네임이 있고 변경권 1장 이상 */
const iconChangeable = (): boolean => state.nickname !== null && state.iconTickets >= 1;

/** 닉네임 바꾸기를 할 수 있나: 닉네임이 있고 변경권 1장 이상 */
const nicknameChangeable = (): boolean => state.nickname !== null && state.nicknameTickets >= 1;

/** 다른 계정이 쓰거나 잡아 둔 키인가 */
const takenByOthers = (k: string) => TAKEN.some((t) => nickKey(t) === k) || OTHERS_HELD.includes(k);

/** 요청 본문 JSON(깨졌거나 객체가 아니면 null) */
async function jsonObject(request: Request): Promise<Record<string, unknown> | null> {
	try {
		const v: unknown = await request.json();
		return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** 제안 요청 제한: 수락된 요청 기록(아이콘 후보와 따로 센다) */
function suggestionRetryAfter(now: number): number | null {
	state.suggestionAcceptedAt = state.suggestionAcceptedAt.filter((t) => t > now - 3_600_000);
	let releaseAt: number | null = null;
	for (const [w, max] of CANDIDATE_LIMITS) {
		const inWindow = state.suggestionAcceptedAt.filter((t) => t > now - w);
		if (inWindow.length < max) continue;
		const at = inWindow[inWindow.length - max]! + w;
		releaseAt = releaseAt === null ? at : Math.max(releaseAt, at);
	}
	return releaseAt === null ? null : Math.max(1, Math.ceil((releaseAt - now) / 1000));
}

/** 제안: M + " " + B 먼저, 20자를 넘거나 쓸 수 없으면 M + " " + N. 키가 서로 다르고 요청 키와 다르다 */
function suggestionsFor(v: string): string[] {
	const base = v.replace(/ /g, '');
	if (base === '제안없음') return [];
	const out: string[] = [];
	const keys = new Set([nickKey(v)]);
	const usable = (s: string) => {
		const k = nickKey(s);
		return [...s].length <= 20 && !keys.has(k) && !takenByOthers(k) && !(k in state.nicknameHolds) && validNickname(s) === s;
	};
	for (const m of MODIFIERS) {
		if (out.length === 3) break;
		const s = `${m} ${base}`;
		if (usable(s)) {
			out.push(s);
			keys.add(nickKey(s));
		}
	}
	for (const m of MODIFIERS) {
		for (const n of NOUNS) {
			if (out.length === 3) break;
			const s = `${m} ${n}`;
			if (usable(s)) {
				out.push(s);
				keys.add(nickKey(s));
			}
		}
	}
	return out;
}

export const profileHandlers = [
	http.get(apiUrl('/me/nickname'), () => (state.loggedIn ? HttpResponse.json({ nickname: state.nickname }) : unauthorized())),
	http.get(apiUrl('/me/profile'), () =>
		state.loggedIn
			? HttpResponse.json({
					nickname: state.nickname,
					icon: state.icon,
					nickname_changeable: nicknameChangeable(),
					icon_changeable: iconChangeable()
				})
			: unauthorized()
	),
	http.put(apiUrl('/me/icon'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		if (state.nickname === null || state.icon === null) return err(409, 'profile_required'); // 1
		const b = await jsonObject(request);
		if (b === null) return err(400, 'invalid_body'); // 2
		const ic = parseIcon(b.icon);
		if (ic === null) return err(400, 'invalid_icon'); // 3
		const key = iconKeyOf(ic);
		const leaving = iconKeyOf(state.icon);
		// 4 같은 얼굴: 바뀌는 것 없음(변경권 그대로, 응답을 못 받고 다시 보낸 요청)
		if (key === leaving) return HttpResponse.json({ icon: state.icon, icon_changeable: iconChangeable() });
		if (state.iconTickets < 1) return err(409, 'icon_change_unavailable'); // 5
		const holds = myIconHolds(Date.now());
		if (othersIconKeys().includes(key)) return err(409, 'icon_taken'); // 6 (내 잡아 둔 아이콘은 되돌아갈 수 있다)
		delete holds[key];
		holds[leaving] = Date.now() + NICKNAME_LOCK_MS;
		state.icon = { ...ic };
		state.iconTickets -= 1;
		// 답에 얼굴을 따로 저장하지 않는다: 내 답의 쓰는 사람 얼굴은 지금 아이콘이다(함께한 사람·얼굴 장식도 같은 값을 읽는다)
		for (const a of state.mine) a.author_icon = state.icon;
		return HttpResponse.json({ icon: state.icon, icon_changeable: iconChangeable() });
	}),
	http.post(apiUrl('/me/icon-candidates'), () => {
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
	http.post(apiUrl('/me/profile'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		let raw: unknown;
		try {
			raw = await request.json();
		} catch {
			raw = null;
		}
		if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return err(400, 'invalid_body');
		const b = raw as Record<string, unknown>;
		const v = validNickname(b.nickname);
		if (v === null) return err(400, 'invalid_nickname');
		const ic = parseIcon(b.icon);
		if (ic === null) return err(400, 'invalid_icon');
		if (state.nickname !== null) {
			const same = nickKey(state.nickname) === nickKey(v) && JSON.stringify(state.icon) === JSON.stringify(ic);
			return same ? HttpResponse.json({ nickname: state.nickname, icon: state.icon }) : err(409, 'profile_exists');
		}
		if (takenByOthers(nickKey(v))) return err(409, 'nickname_taken');
		if (v === '얼굴겹침' && !state.iconTakenOnce) {
			state.iconTakenOnce = true;
			return err(409, 'icon_taken');
		}
		state.nickname = v;
		state.icon = { ...ic };
		return HttpResponse.json({ nickname: v, icon: state.icon }, { status: 201 });
	}),
	http.put(apiUrl('/me/nickname'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		// 바꾸기 전용. 닉네임 없는 계정은 본문 검사보다 먼저 409 profile_required(처음 짓기는 POST /me/profile)
		if (state.nickname === null) return err(409, 'profile_required');
		const b = await jsonObject(request);
		if (b === null) return err(400, 'invalid_body'); // 1
		const v = validNickname(b.nickname);
		if (v === null) return err(400, 'invalid_nickname'); // 2
		if (v.includes('끊김')) return HttpResponse.error();
		if (v.includes('실패') && !state.nicknameFailedOnce) {
			state.nicknameFailedOnce = true;
			return err(503, 'unavailable');
		}
		const now = Date.now();
		const k = nickKey(v);
		const leaving = nickKey(state.nickname);
		// 3 지금 닉네임과 글자까지 같다(앞뒤 공백 정리 뒤): 바뀐 것 없음, 변경권 그대로
		if (v === state.nickname) return HttpResponse.json({ nickname: v, nickname_changeable: nicknameChangeable() });
		// 4 변경권 없음
		if (state.nicknameTickets < 1) return err(409, 'nickname_change_unavailable');
		// 5 겹침: 다른 계정이 쓰거나 잡아 둔 이름. 모양만 바꾸기(내 이름의 비교 키와 같음)는 겹침이 아니다
		if (k !== leaving && takenByOthers(k)) return err(409, 'nickname_taken');
		myHolds(now)[leaving] = now + NICKNAME_LOCK_MS;
		state.nicknameTickets -= 1;
		state.nickname = v;
		return HttpResponse.json({ nickname: v, nickname_changeable: nicknameChangeable() });
	}),
	http.post(apiUrl('/me/nickname-suggestions'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		const b = await jsonObject(request);
		if (b === null) return err(400, 'invalid_body');
		const v = validNickname(b.nickname);
		if (v === null) return err(400, 'invalid_nickname');
		if (v.replace(/ /g, '') === '제안제한') return err(429, 'too_many_requests', { 'Retry-After': '37' });
		const now = Date.now();
		const retryAfter = suggestionRetryAfter(now);
		if (retryAfter !== null) return err(429, 'too_many_requests', { 'Retry-After': String(retryAfter) });
		state.suggestionAcceptedAt.push(now);
		return HttpResponse.json({ suggestions: suggestionsFor(v) });
	})
];
