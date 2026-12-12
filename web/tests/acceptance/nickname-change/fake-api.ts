// 닉네임 바꾸기(이슈 #283) 인수 테스트의 가짜 API. 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 흐름 04 fake-api.ts(#171)의 방식을 본떠 새로 썼다(다른 폴더 파일은 고치지 않는다).
// 계약: docs/architecture/contracts/answers.md(GET /me/profile의 nickname_changeable_at, PUT /me/nickname 검사 순서 1–6,
// 잡아 둔 이름 30일, POST /me/nickname-suggestions), auth.md(GET /auth/me, "웹 세션": X-Client·Origin, 401).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 테스트의 "지금"(서울 2026-12-12 토요일 10:00). page.clock.install로 브라우저 시계를 여기에 둔다 */
export const NOW = new Date('2026-12-12T10:00:00+09:00');
export const DAY = 86_400_000;
/** 30일(계약 answers: 정확히 30 × 86400초) */
export const LOCK_MS = 30 * DAY;

/** 로그인한 사람의 지금 닉네임(시안 예시) */
export const ME = '털실';
/** 다른 계정이 쓰는 이름 */
export const OTHERS = ['눈오리', '몽글'];

export interface Icon {
	skin: number;
	hair_style: number;
	hair_color: number;
	headwear: number;
	headwear_color: number;
	accessory: number;
	accessory_color: number;
	outfit_color: number;
	scarf_color: number;
}

export function testIcon(n: number): Icon {
	return {
		skin: n % 5,
		hair_style: n % 4,
		hair_color: n % 8,
		headwear: n % 5,
		headwear_color: (n + 1) % 8,
		accessory: n % 2,
		accessory_color: (n + 2) % 8,
		outfit_color: (n + 3) % 8,
		scarf_color: (n + 4) % 8
	};
}

export interface Call {
	method: string;
	path: string;
	url: string;
	body: unknown;
	headers: Record<string, string>;
	/** 요청을 받은 차례(0부터, 모든 요청을 통틀어) */
	seq: number;
}

export interface Reply {
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
	delayMs?: number;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

/** undefined를 돌려주면 기본 응답(계약 동작)을 쓴다 */
export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

export interface FakeApiOptions {
	/** 기본 true */
	loggedIn?: boolean;
	/** 지금 닉네임. null이면 닉네임 짓기 전. 기본 ME */
	nickname?: string | null;
	/** 바꾸기 잠김이 끝나는 시각(ISO). 주면 nickname_changed_at = 이 시각 - 30일. 기본: 바꿀 수 있음 */
	lockedUntil?: string;
	/** 내 잡아 둔 이름(정리한 값) → release_at(ISO) */
	myHolds?: Record<string, string>;
	/** 다른 계정이 쓰는 이름. 기본 OTHERS */
	others?: string[];
	/** 다른 계정이 잡아 둔 이름 */
	othersHeld?: string[];
	/** 제안 응답(차례로 쓴다, 마지막 것을 되풀이). 기본: "포근한 {이름}"·"졸린 {이름}"·"엉뚱한 {이름}" */
	suggestions?: string[][];
}

const json = (v: unknown) => JSON.stringify(v);
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CLEAR_COOKIE = '__Host-session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';

/** 계약 answers "닉네임 규칙"의 정리(NFKC, 공백 문자 → U+0020, 앞뒤 지움, 연속 한 칸) */
export function cleanNickname(raw: string): string {
	return raw
		.normalize('NFKC')
		.replace(/\p{Zs}/gu, ' ')
		.trim()
		.replace(/ {2,}/g, ' ');
}

/** 비교 키: 소문자, ZWJ·이모지 모양 선택자·띄어쓰기를 지운다 */
export function nicknameKey(n: string): string {
	return cleanNickname(n)
		.toLowerCase()
		.replace(/‍|︎|️| /g, '');
}

/** 막는 이름(계약 answers "막는 이름"의 반드시 있는 낱말만) */
function blockedKey(k: string): boolean {
	if (k === '나') return true;
	if (['운영자', '관리자', 'retrospect', '탈퇴한사용자'].some((w) => k.includes(w))) return true;
	return k.replace(/시발점/g, '').includes('시발') || k.replace(/grape/g, '').includes('rape');
}

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	nickname: string | null;
	icon: Icon | null;
	/** 마지막 센 바꾸기 시각(ms, 가짜 시계) */
	changedAt: number | null;
	/** 내 잡아 둔 이름: 비교 키 → release_at(ms) */
	readonly holds = new Map<string, number>();
	readonly others: string[];
	readonly othersHeld: string[];
	suggestionReplies: string[][] | null;
	readonly userId = randomUUID();
	private seq = 0;
	/** 실제 시간으로 잰, 가짜 API를 만든 때(브라우저 시계는 NOW에서 같이 흐른다) */
	private readonly startedAt = Date.now();

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? true;
		this.nickname = o.nickname === undefined ? ME : o.nickname;
		this.icon = this.nickname === null ? null : testIcon(3);
		this.changedAt = o.lockedUntil ? Date.parse(o.lockedUntil) - LOCK_MS : null;
		for (const [name, at] of Object.entries(o.myHolds ?? {})) this.holds.set(nicknameKey(name), Date.parse(at));
		this.others = o.others ?? OTHERS;
		this.othersHeld = o.othersHeld ?? [];
		this.suggestionReplies = o.suggestions ?? null;
	}

	/** 브라우저 시계와 같은 "지금"(NOW + 흐른 실제 시간) */
	now(): number {
		return NOW.getTime() + (Date.now() - this.startedAt);
	}

	/** 다른 기기에서 방금 센 바꾸기를 한 것처럼 잠근다(이 기기의 화면은 모른다) */
	lockFromAnotherDevice(): void {
		this.changedAt = this.now();
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	off(key: string): this {
		this.overrides.delete(key);
		return this;
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => `${c.method} ${c.path}` === key);
	}

	/** PUT /me/nickname 요청 본문의 nickname들(보낸 차례) */
	sentNicknames(): unknown[] {
		return this.callsTo('PUT /me/nickname').map((c) => (c.body as Record<string, unknown> | null)?.['nickname']);
	}

	changeableAt(): string | null {
		if (this.nickname === null || this.changedAt === null) return null;
		const at = this.changedAt + LOCK_MS;
		return this.now() < at ? new Date(at).toISOString() : null;
	}

	private liveHold(k: string): boolean {
		const at = this.holds.get(k);
		return at !== undefined && this.now() < at;
	}

	private takenByOthers(k: string): boolean {
		return [...this.others, ...this.othersHeld].some((n) => nicknameKey(n) === k);
	}

	private unauthorized(): Reply {
		return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
	}

	/** PUT /me/nickname: 계약 answers 검사 순서 */
	private putNickname(raw: unknown): Reply {
		if (this.nickname === null) return { status: 409, body: { error: 'profile_required' } };
		if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
			return { status: 400, body: { error: 'invalid_body' } }; // 1
		}
		const given = (raw as Record<string, unknown>)['nickname'];
		if (typeof given !== 'string') return { status: 400, body: { error: 'invalid_nickname' } };
		const v = cleanNickname(given);
		const k = nicknameKey(v);
		if ([...v].length < 1 || [...v].length > 20 || k === '' || blockedKey(k)) {
			return { status: 400, body: { error: 'invalid_nickname' } }; // 2
		}
		const leaving = nicknameKey(this.nickname);
		if (k === leaving) {
			this.nickname = v; // 3 모양만 바꾸기
			return { status: 200, body: { nickname: v } };
		}
		const now = this.now();
		if (this.liveHold(k)) {
			this.holds.delete(k); // 4 되돌리기: 세지 않는다
			this.holds.set(leaving, now + LOCK_MS);
			this.nickname = v;
			return { status: 200, body: { nickname: v } };
		}
		if (this.changeableAt() !== null) return { status: 409, body: { error: 'nickname_change_too_soon' } }; // 5
		if (this.takenByOthers(k)) return { status: 409, body: { error: 'nickname_taken' } }; // 6
		this.holds.set(leaving, now + LOCK_MS);
		this.changedAt = now;
		this.nickname = v;
		return { status: 200, body: { nickname: v } };
	}

	private suggest(raw: unknown): Reply {
		const given = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>)['nickname'] : undefined;
		if (typeof given !== 'string') return { status: 400, body: { error: 'invalid_nickname' } };
		const base = cleanNickname(given).replace(/ /g, '');
		const n = this.callsTo('POST /me/nickname-suggestions').length - 1;
		const list = this.suggestionReplies
			? (this.suggestionReplies[Math.min(n, this.suggestionReplies.length - 1)] ?? [])
			: ['포근한', '졸린', '엉뚱한'].map((m) => `${m} ${base}`);
		return { status: 200, body: { suggestions: list } };
	}

	defaultReply(call: Call): Reply {
		const key = `${call.method} ${call.path}`;
		if (
			this.loggedIn &&
			STATE_CHANGING.has(call.method) &&
			call.headers['authorization'] === undefined &&
			(call.headers['x-client'] !== 'web' || !call.headers['origin'] || call.headers['origin'] === 'null')
		) {
			return { status: 403, body: { error: 'forbidden' } };
		}
		if (!this.loggedIn) return this.unauthorized();
		switch (key) {
			case 'GET /auth/me':
				return { status: 200, body: { user: { id: this.userId, phone: '010-****-5678', login_method: 'phone' } } };
			case 'POST /auth/logout':
				this.loggedIn = false;
				return { status: 204, headers: { 'set-cookie': CLEAR_COOKIE } };
			case 'GET /me/nickname':
				return { status: 200, body: { nickname: this.nickname } };
			case 'GET /me/profile':
				return {
					status: 200,
					body: { nickname: this.nickname, icon: this.icon, nickname_changeable_at: this.changeableAt() }
				};
			case 'POST /me/icon-candidates':
				return { status: 200, body: { candidates: Array.from({ length: 8 }, (_v, j) => testIcon(10 + j)) } };
			case 'POST /me/profile': {
				const b = (call.body ?? {}) as Record<string, unknown>;
				const v = typeof b['nickname'] === 'string' ? cleanNickname(b['nickname']) : '';
				if (v === '' || [...v].length > 20 || blockedKey(nicknameKey(v))) {
					return { status: 400, body: { error: 'invalid_nickname' } };
				}
				if (this.nickname !== null) return { status: 409, body: { error: 'profile_exists' } };
				if (this.takenByOthers(nicknameKey(v))) return { status: 409, body: { error: 'nickname_taken' } };
				this.nickname = v;
				this.icon = (b['icon'] as Icon | undefined) ?? testIcon(0);
				return { status: 201, body: { nickname: this.nickname, icon: this.icon } };
			}
			case 'PUT /me/nickname':
				return this.putNickname(call.body);
			case 'POST /me/nickname-suggestions':
				return this.suggest(call.body);
			case 'GET /seasons':
				return { status: 200, body: { seasons: [], next_cursor: null } };
			default:
				return { status: 404, body: { error: 'not_found' } };
		}
	}

	nextSeq(): number {
		return this.seq++;
	}
}

function cors(req: Request): Record<string, string> {
	const origin = req.headers()['origin'];
	return {
		'access-control-allow-origin': origin ?? '*',
		...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
		'access-control-expose-headers': 'Retry-After, X-Request-Id',
		vary: 'Origin',
		'cache-control': 'no-store'
	};
}

/**
 * 브라우저 시계를 NOW에 두고(시간은 흐른다) 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 */
export async function installApi(page: Page, options: FakeApiOptions = {}): Promise<FakeApi> {
	await page.clock.install({ time: NOW });
	const api = new FakeApi(options);
	await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const headers = cors(req);
		if (req.method() === 'OPTIONS') {
			await route.fulfill({
				status: 204,
				headers: {
					...headers,
					'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
					'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
					'access-control-max-age': '600'
				}
			});
			return;
		}
		const url = new URL(req.url());
		let body: unknown = null;
		const raw = req.postData();
		if (raw !== null && raw !== '') {
			try {
				body = JSON.parse(raw);
			} catch {
				body = raw;
			}
		}
		const call: Call = {
			method: req.method(),
			path: url.pathname,
			url: req.url(),
			body,
			headers: req.headers(),
			seq: api.nextSeq()
		};
		api.calls.push(call);
		const override = api.overrides.get(`${call.method} ${call.path}`);
		const reply = (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
		if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
		if (reply.abort) {
			await route.abort('internetdisconnected');
			return;
		}
		await route.fulfill({
			status: reply.status,
			headers: {
				...headers,
				...(reply.body === undefined ? {} : { 'content-type': 'application/json' }),
				...(reply.headers ?? {})
			},
			body: reply.body === undefined ? '' : json(reply.body)
		});
	});
	return api;
}
