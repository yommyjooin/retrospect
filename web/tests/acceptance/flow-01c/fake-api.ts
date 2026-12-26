// 흐름 01-C(웹 첫 주소 화면) 인수 테스트의 가짜 API(이슈 #211). 서버를 띄우지 않고 context.route로 계약 모양의 응답을 준다.
// 흐름 04 fake-api.ts(#171)의 방식을 본떠 이 폴더에 새로 썼다(다른 폴더의 파일은 고치지 않고 import하지도 않는다).
// context.route를 쓴다: 한 브라우저의 두 탭(다른 탭 로그인·계정 삭제)이 같은 가짜 서버 상태를 본다.
// 계약: docs/architecture/contracts/auth.md("웹 세션", "카카오 로그인"), seasons.md(GET /invites/{code}, GET /season-options),
// accounts-delete.md, client-reports.md(POST /client-reports).
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Request, Route } from '@playwright/test';
import { markTourSeen } from '../tour-seen';
import { refuseOtherAccount } from '../x-account';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 맞는 초대 코드: 보여주는 형과 정규형(seasons 계약 "초대 코드") */
export const CODE = '7K3M-Q9TD';
export const CODE_NORMAL = '7K3MQ9TD';

/** 시즌 이름·주인 닉네임(로그인 전 `/`에 나오면 안 되는 남의 데이터) */
export const SEASON_TITLE = '우리들의 크리스마스';
export const OWNER_NICKNAME = '솔방울';
/** 로그인한 계정의 닉네임 */
export const MY_NICKNAME = '털실';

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
		hair_style: Math.floor(n / 8) % 2,
		hair_color: n % 8,
		headwear: 0,
		headwear_color: (n * 3) % 8,
		accessory: 0,
		accessory_color: (n * 5) % 8,
		outfit_color: Math.floor(n / 16) % 8,
		scarf_color: (n * 7) % 8
	};
}

export interface Call {
	method: string;
	path: string;
	url: string;
	body: unknown;
	headers: Record<string, string>;
}

export interface Reply {
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
	delayMs?: number;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

/** 붙잡은 요청을 풀어 주는 손잡이 */
export interface Gate {
	/** 붙잡은 요청(과 뒤에 오는 같은 요청)에 이 응답을 준다. 인자가 없으면 기본 동작 */
	release(reply?: Reply): void;
	/** 지금까지 붙잡힌 요청 수 */
	readonly held: number;
}

/** 카카오가 돌려보낼 때 붙이는 쿼리(code·state, 또는 error) */
export type KakaoBack = Record<string, string>;

export interface FakeApiOptions {
	loggedIn?: boolean;
	/** 로그인한 계정의 닉네임(null이면 닉네임 짓기 전). 기본: 로그인 상태면 MY_NICKNAME, 아니면 null */
	nickname?: string | null;
	/** 인증·카카오 로그인 뒤 새 계정인가. 기본 false */
	isNewUser?: boolean;
	/** 인증·카카오 로그인 뒤 계정의 닉네임(isNewUser면 null). 기본 MY_NICKNAME */
	nicknameAfterLogin?: string | null;
	loginMethod?: 'phone' | 'kakao';
}

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const PUBLIC_ROUTES = new Set([
	'POST /auth/otp/request',
	'POST /auth/otp/verify',
	'POST /auth/kakao/start',
	'POST /auth/kakao/login',
	'GET /invites/{code}',
	'GET /season-options',
	'POST /client-reports'
]);
const CLEAR_COOKIE = '__Host-session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';
const SESSION_COOKIE = (token: string) =>
	`__Host-session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`;

export const KAKAO_STATE = 'state-from-server-cookie';

/** GET /season-options(seasons 계약 #172 표, 연말 회고 12개는 #768, #295 세트 질문은 {text, zone}) */
export const SEASON_OPTIONS = {
	question_sets: [
		{
			key: 'year_end',
			available: true,
			questions: [
				{ text: '올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?', zone: 'past' },
				{ text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', zone: 'past' },
				{ text: '올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?', zone: 'past' },
				{ text: '함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?', zone: 'past' },
				{ text: '우리가 함께했던 시간 중 가장 좋았던 것은?', zone: 'past' },
				{ text: '요즘 하루 중 기다려지는 일이 있나요?', zone: 'present' },
				{ text: '1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?', zone: 'present' },
				{ text: '올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?', zone: 'present' },
				{ text: '내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?', zone: 'future' },
				{ text: '내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?', zone: 'future' },
				{ text: '내년에 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!', zone: 'future' },
				{ text: '내년 목표는?', zone: 'future' }
			],
			reveal_question: '지금 이 답들을 읽는 기분은?'
		},
		{ key: 'n_day_challenge', available: false, questions: [], reveal_question: null },
		{
			key: 'relationship',
			available: true,
			questions: [
				{ text: '누군가와 함께라서 더 맛있던 음식은?', zone: 'past' },
				{ text: '최근 누군가의 이야기에서 배운 것은?', zone: 'past' },
				{ text: '누군가에게 고마웠던 작은 일은?', zone: 'past' },
				{ text: '요즘 누군가와 자주 나누는 이야기는?', zone: 'present' },
				{ text: '사람들이 나를 떠올릴 때 같이 떠오를 물건은?', zone: 'present' },
				{ text: '곁에 있는 사람과 같이 가 보고 싶은 곳은?', zone: 'future' }
			],
			reveal_question: '이 답들을 읽고 새로 알게 된 것은?'
		},
		{ key: 'custom', available: true, questions: [], reveal_question: '지금 이 답들을 읽는 기분은?' }
	],
	default_reveal_time: '19:00',
	time_zone: 'Asia/Seoul'
} as const;

/** 다음 12월 25일 0시(서울) — 지금부터 2일 넘게 남은 것 */
export function nextChristmas(now = new Date()): string {
	let year = now.getUTCFullYear();
	for (;;) {
		const at = new Date(`${year}-12-25T00:00:00+09:00`);
		if (at.getTime() - now.getTime() > 2 * 86_400_000) return `${year}-12-25T00:00:00+09:00`;
		year += 1;
	}
}

const QUESTIONS = [
	{ id: randomUUID(), position: 1, text: '올해 가장 오래 머문 장소는 어디였나요?', answer_phase: 'before_reveal' },
	{ id: randomUUID(), position: 2, text: '요즘 나를 웃게 하는 작은 습관은 무엇인가요?', answer_phase: 'before_reveal' }
];

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null */
export function normalizeInviteCode(raw: string): string | null {
	const s = raw
		.replace(/[- \t]/g, '')
		.replace(/[a-z]/g, (c) => c.toUpperCase())
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

function inviteCodeOf(path: string): string | null {
	const m = /^\/invites\/([^/]+)/.exec(path);
	if (!m?.[1]) return null;
	try {
		return normalizeInviteCode(decodeURIComponent(m[1]));
	} catch {
		return null;
	}
}

/** 계약 경로 틀로 바꾼 "METHOD /path" */
export function routeKey(method: string, path: string): string {
	const tpl = path
		.replace(
			/^\/invites\/[^/]+(\/summary|\/answers)?$/,
			(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
		)
		.replace(/^\/seasons\/(?!new$)[^/]+$/, '/seasons/{id}');
	return `${method} ${tpl}`;
}

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	/** POST /client-reports 본문(JSON으로 읽은 것) */
	readonly reports: unknown[] = [];
	loggedIn: boolean;
	nickname: string | null;
	icon: Icon | null;
	isNewUser: boolean;
	nicknameAfterLogin: string | null;
	loginMethod: 'phone' | 'kakao';
	readonly otp = '123456';
	readonly userId = randomUUID();
	readonly token = `TOKEN-${randomUUID().replaceAll('-', '')}`;
	/** 카카오가 돌려보낼 때 붙일 쿼리. POST /auth/kakao/start의 authorize_url이 같은 출처 /auth/kakao?…가 된다 */
	kakaoBack: KakaoBack = { code: 'kakao-code-1', state: KAKAO_STATE };
	readonly revealAt = nextChristmas();
	private readonly gates: (() => void)[] = [];

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? false;
		this.nickname = o.nickname === undefined ? (this.loggedIn ? MY_NICKNAME : null) : o.nickname;
		this.icon = this.nickname === null ? null : testIcon(3);
		this.isNewUser = o.isNewUser ?? false;
		this.nicknameAfterLogin =
			o.nicknameAfterLogin === undefined ? (this.isNewUser ? null : MY_NICKNAME) : o.nicknameAfterLogin;
		this.loginMethod = o.loginMethod ?? 'phone';
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	off(key: string): this {
		this.overrides.delete(key);
		return this;
	}

	/**
	 * 이 경로의 요청을 붙잡는다(응답하지 않음). release로 풀기 전까지 브라우저는 응답을 기다린다.
	 * 세션 확인 중(`GET /auth/me`에 답이 없음)을 흉내 낸다.
	 */
	hold(key: string): Gate {
		let resolve: (r: Reply | undefined) => void = () => undefined;
		const answer = new Promise<Reply | undefined>((r) => {
			resolve = r;
		});
		let held = 0;
		this.gates.push(() => resolve({ status: 0, abort: true }));
		this.on(key, () => {
			held += 1;
			return answer;
		});
		return {
			release: (reply?: Reply) => resolve(reply),
			get held() {
				return held;
			}
		};
	}

	/** 테스트가 끝날 때 붙잡은 요청을 모두 끊는다 */
	releaseAll(): void {
		for (const g of this.gates) g();
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	/** 클라이언트 보고(POST /client-reports) 말고 웹이 부른 API(METHOD 경로 틀) */
	apiKeys(): string[] {
		return this.calls.map((c) => routeKey(c.method, c.path)).filter((k) => k !== 'POST /client-reports');
	}

	/** 클라이언트 보고에 실린 항목 중 이 종류 */
	reportItems(type: string): Record<string, unknown>[] {
		const out: Record<string, unknown>[] = [];
		for (const r of this.reports) {
			const items = (r as { items?: unknown }).items;
			if (!Array.isArray(items)) continue;
			for (const i of items) {
				if (typeof i === 'object' && i !== null && (i as { type?: unknown }).type === type) {
					out.push(i as Record<string, unknown>);
				}
			}
		}
		return out;
	}

	season() {
		return {
			invite_code: CODE,
			title: SEASON_TITLE,
			theme: null,
			object_type: 'tree',
			reveal_at: this.revealAt,
			questions: QUESTIONS,
			people_count: 3,
			owner_nickname: OWNER_NICKNAME
		};
	}

	user() {
		return {
			id: this.userId,
			phone: this.loginMethod === 'kakao' ? null : '+8210****5678',
			login_method: this.loginMethod
		};
	}

	private unauthorized(): Reply {
		return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
	}

	/** 로그인을 마친 계정으로 바꾼다(인증번호 확인·카카오 로그인 성공) */
	private becomeLoggedIn(method: 'phone' | 'kakao'): void {
		this.loggedIn = true;
		this.loginMethod = method;
		this.nickname = this.isNewUser ? null : this.nicknameAfterLogin;
		this.icon = this.nickname === null ? null : testIcon(3);
	}

	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		const body = (call.body ?? {}) as Record<string, unknown>;
		// auth 계약 CSRF: 세션 출처의 상태 바꾸는 요청과 모든 카카오 요청에 X-Client: web + Origin
		const csrfBad =
			STATE_CHANGING.has(call.method) &&
			key !== 'POST /client-reports' &&
			(call.headers['x-client'] !== 'web' || !call.headers['origin'] || call.headers['origin'] === 'null');
		if (csrfBad && (key.startsWith('POST /auth/kakao/') || (this.loggedIn && !PUBLIC_ROUTES.has(key)))) {
			return { status: 403, body: { error: 'forbidden' } };
		}
		if (!PUBLIC_ROUTES.has(key) && !this.loggedIn) return this.unauthorized();
		switch (key) {
			case 'GET /auth/me':
				return { status: 200, body: { user: this.user() } };
			case 'POST /auth/logout':
				this.loggedIn = false;
				return { status: 204, headers: { 'set-cookie': CLEAR_COOKIE } };
			case 'POST /auth/otp/request':
				return { status: 202, body: { expires_in: 180, resend_after: 60 } };
			case 'POST /auth/otp/verify': {
				if (body['code'] !== this.otp) return { status: 400, body: { error: 'invalid_code' } };
				this.becomeLoggedIn('phone');
				return {
					status: 200,
					body: {
						expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
						user: this.user(),
						is_new_user: this.isNewUser
					},
					headers: { 'set-cookie': SESSION_COOKIE(this.token) }
				};
			}
			case 'POST /auth/kakao/start': {
				if (body['purpose'] !== 'login' && body['purpose'] !== 'account_delete') {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				const u = new URL('/auth/kakao', call.headers['origin'] ?? 'http://localhost');
				for (const [k, v] of Object.entries(this.kakaoBack)) u.searchParams.set(k, v);
				return { status: 200, body: { authorize_url: u.toString() } };
			}
			case 'POST /auth/kakao/login': {
				if (body['state'] !== KAKAO_STATE) return { status: 400, body: { error: 'invalid_state' } };
				if (typeof body['code'] !== 'string' || body['code'] === '') {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				this.becomeLoggedIn('kakao');
				return {
					status: 200,
					body: {
						expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
						user: this.user(),
						is_new_user: this.isNewUser
					},
					headers: { 'set-cookie': SESSION_COOKIE(this.token) }
				};
			}
			case 'GET /me/nickname':
				return { status: 200, body: { nickname: this.nickname } };
			case 'GET /me/profile':
				return {
					status: 200,
					body: {
						nickname: this.nickname,
						icon: this.icon,
						nickname_changeable: this.nickname !== null,
						icon_changeable: this.nickname !== null
					}
				};
			case 'POST /me/icon-candidates':
				return { status: 200, body: { candidates: Array.from({ length: 8 }, (_v, j) => testIcon(j)) } };
			case 'POST /me/profile': {
				const nickname = typeof body['nickname'] === 'string' ? body['nickname'].trim() : '';
				if (nickname.length < 1 || [...nickname].length > 20) {
					return { status: 400, body: { error: 'invalid_nickname' } };
				}
				if (this.nickname !== null) return { status: 409, body: { error: 'profile_exists' } };
				this.nickname = nickname;
				this.icon = (body['icon'] as Icon | undefined) ?? testIcon(0);
				return { status: 201, body: { nickname: this.nickname, icon: this.icon } };
			}
			case 'GET /season-options':
				return { status: 200, body: SEASON_OPTIONS };
			case 'GET /seasons':
				return { status: 200, body: { seasons: [], next_cursor: null } };
			case 'GET /invites/{code}':
				return inviteCodeOf(call.path) === CODE_NORMAL
					? { status: 200, body: { season: this.season() } }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/summary':
				return inviteCodeOf(call.path) === CODE_NORMAL
					? {
							status: 200,
							body: {
								season: this.season(),
								viewer: { is_owner: false, is_participant: false },
								summary: null
							}
						}
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/answers':
				return { status: 200, body: { answers: [], next_cursor: null } };
			case 'GET /me/delete/preview':
				return { status: 200, body: { answer_count: 0, seasons_to_delete: [], seasons_to_keep: [] } };
			case 'POST /me/delete/otp':
				return { status: 202, body: { expires_in: 180, resend_after: 60 } };
			case 'POST /me/delete': {
				if (body['code'] !== this.otp) return { status: 400, body: { error: 'invalid_code' } };
				this.loggedIn = false;
				this.nickname = null;
				return { status: 204, headers: { 'set-cookie': CLEAR_COOKIE } };
			}
			case 'POST /client-reports':
				this.reports.push(call.body);
				return { status: 204 };
			default:
				return { status: 404, body: { error: 'not_found' } };
		}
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
 * 이 브라우저 컨텍스트(모든 탭)의 API 요청을 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 * page를 주면 그 페이지의 컨텍스트에 건다.
 */
export async function installApi(target: Page | BrowserContext, options: FakeApiOptions = {}): Promise<FakeApi> {
	const context = 'context' in target ? target.context() : target;
	const api = new FakeApi(options);
	await markTourSeen(context); // #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절)
	context.on('close', () => api.releaseAll());
	await context.route(`${API_ORIGIN}/**`, async (route: Route) => {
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
		const call: Call = { method: req.method(), path: url.pathname, url: req.url(), body, headers: req.headers() };
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply =
			refuseOtherAccount(call, api) ?? (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
		if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
		try {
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
				body: reply.body === undefined ? '' : JSON.stringify(reply.body)
			});
		} catch {
			// 페이지가 이미 떠났거나 컨텍스트가 닫혔다(붙잡은 요청)
		}
	});
	return api;
}
