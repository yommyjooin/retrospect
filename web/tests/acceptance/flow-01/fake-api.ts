// 흐름 01 인수 테스트의 가짜 API(이슈 #89). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/auth.md, seasons.md, answers.md. 웹 세션: web-client-auth.md(W5 쿠키).
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import { randomUUID } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';

/** 웹이 부르는 API 주소. 구현은 빌드 환경변수 VITE_API_BASE_URL, 없으면 운영 주소를 쓴다(README "API 주소"). */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

/** 초대 코드: 보여주는 형과 정규형(seasons 계약 "초대 코드"). */
export const CODE = '7K3M-Q9TD';
export const CODE_NORMAL = '7K3MQ9TD';

export type Phase = 'before_reveal' | 'after_reveal';

export interface Question {
	id: string;
	position: number;
	text: string;
	answer_phase: Phase;
}

/** AnswerItem(answers 계약): 키는 정확히 이것뿐이다. */
export interface AnswerItem {
	id: string;
	question_id: string;
	author_nickname: string;
	created_at: string;
	body: string | null;
	is_mine: boolean;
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
	/** 응답 전에 기다릴 ms */
	delayMs?: number;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

/** 경로별 덮어쓰기. undefined를 돌려주면 기본 동작. */
export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

/** 다음 12월 25일 0시(서울) — 지금부터 2일 넘게 남은 것. 공개 전 시즌의 reveal_at. */
export function nextChristmas(now = new Date()): string {
	let year = now.getUTCFullYear();
	for (;;) {
		const at = new Date(`${year}-12-25T00:00:00+09:00`);
		if (at.getTime() - now.getTime() > 2 * 86_400_000) return `${year}-12-25T00:00:00+09:00`;
		year += 1;
	}
}

export const QUESTIONS: Question[] = [
	{
		id: randomUUID(),
		position: 1,
		text: '올해 가장 오래 머문 장소는 어디였나요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 2,
		text: '요즘 나를 웃게 하는 작은 습관은 무엇인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 3,
		text: '다가올 해에 가 보고 싶은 곳은 어디인가요?',
		answer_phase: 'before_reveal'
	},
	{
		id: randomUUID(),
		position: 4,
		text: '공개일에 처음 보는 질문: 오늘 받은 선물은 무엇인가요?',
		answer_phase: 'after_reveal'
	}
];

/** 시즌 응답의 개수 값. 화면 어디에도 나오면 안 되는 눈에 띄는 숫자(flows 2 "없는 것", 12-04 Q2-5). */
export const ANSWER_COUNT = 37;
export const PER_QUESTION_COUNTS = [13, 24, 0, 0] as const;

export interface FakeApiOptions {
	/** 시작할 때 세션이 있다(GET /auth/me 200) */
	loggedIn?: boolean;
	/** 로그인한 계정의 닉네임(null이면 닉네임 짓기 전) */
	nickname?: string | null;
	/** POST /auth/otp/verify의 is_new_user */
	isNewUser?: boolean;
	/** 이 시즌의 참여자인가(답이 있는가) */
	participant?: boolean;
	/** 다른 계정의 답(공개 전이면 body는 null이 계약이다) */
	othersAnswers?: AnswerItem[];
	/** 다른 참여자 닉네임(시즌 요약 participants) */
	otherNicknames?: string[];
	/** 맞는 인증번호 */
	otp?: string;
	revealAt?: string;
	questions?: Question[];
}

const json = (v: unknown) => JSON.stringify(v);

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	nickname: string | null;
	isNewUser: boolean;
	participant: boolean;
	readonly userId = randomUUID();
	readonly token = `TOKEN-${randomUUID().replaceAll('-', '')}`;
	readonly otp: string;
	readonly revealAt: string;
	readonly questions: Question[];
	readonly mine: AnswerItem[] = [];
	readonly others: AnswerItem[];
	readonly otherNicknames: string[];

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? false;
		this.nickname = o.nickname === undefined ? (this.loggedIn ? '털실' : null) : o.nickname;
		this.isNewUser = o.isNewUser ?? true;
		this.participant = o.participant ?? false;
		this.otp = o.otp ?? '123456';
		this.revealAt = o.revealAt ?? nextChristmas();
		this.questions = o.questions ?? QUESTIONS;
		this.others = o.othersAnswers ?? [];
		this.otherNicknames = o.otherNicknames ?? [];
	}

	/** "METHOD /path" 하나를 덮어쓴다. path는 계약의 경로 틀(예: 'POST /auth/otp/request', 'GET /invites/{code}'). */
	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	season() {
		return {
			invite_code: CODE,
			title: '우리들의 크리스마스',
			theme: null,
			object_type: 'tree',
			reveal_at: this.revealAt,
			questions: this.questions,
			answer_count: ANSWER_COUNT
		};
	}

	private isViewer(): boolean {
		return this.participant;
	}

	summary() {
		return {
			season: this.season(),
			viewer: { is_owner: false, is_participant: this.participant },
			summary: this.isViewer()
				? {
						questions: this.questions.map((q, i) => ({
							question_id: q.id,
							answer_count:
								(PER_QUESTION_COUNTS[i] ?? 0) + this.mine.filter((a) => a.question_id === q.id).length,
							has_mine: this.mine.some((a) => a.question_id === q.id)
						})),
						participants: [
							...(this.mine.length > 0 && this.nickname ? [{ nickname: this.nickname, is_me: true }] : []),
							...this.otherNicknames.map((nickname) => ({
								nickname,
								is_me: false
							}))
						]
					}
				: null
		};
	}

	private unauthorized(): Reply {
		return {
			status: 401,
			body: { error: 'unauthorized' },
			headers: { 'www-authenticate': 'Bearer' }
		};
	}

	/** 계약의 기본 동작 */
	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		const code = inviteCodeOf(call.path);
		switch (key) {
			case 'GET /auth/me':
				return this.loggedIn
					? {
							status: 200,
							body: { user: { id: this.userId, phone: '010-****-5678' } }
						}
					: this.unauthorized();
			case 'POST /auth/logout':
				if (!this.loggedIn) return this.unauthorized();
				this.loggedIn = false;
				return { status: 204 };
			case 'POST /auth/otp/request': {
				const phone = (call.body as { phone?: unknown } | null)?.phone;
				if (typeof phone !== 'string' || !isMobile(phone)) {
					return { status: 400, body: { error: 'invalid_phone' } };
				}
				return { status: 202, body: { expires_in: 180, resend_after: 60 } };
			}
			case 'POST /auth/otp/verify': {
				const b = call.body as { phone?: unknown; code?: unknown } | null;
				if (typeof b?.phone !== 'string' || !isMobile(b.phone)) {
					return { status: 400, body: { error: 'invalid_phone' } };
				}
				if (b.code !== this.otp) return { status: 400, body: { error: 'invalid_code' } };
				this.loggedIn = true;
				const expires = new Date(Date.now() + 30 * 86_400_000).toISOString();
				return {
					status: 200,
					// 지금 계약 auth는 본문에 token을 준다. 웹은 읽지도 저장하지도 않는다(web-client-auth.md 2-2).
					body: {
						token: this.token,
						expires_at: expires,
						user: { id: this.userId, phone: '010-****-5678' },
						is_new_user: this.isNewUser
					},
					// 서버 몫 1(web-client-auth.md 8절): 웹 요청에는 세션 쿠키를 준다.
					headers: {
						'set-cookie': `__Host-session=${this.token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000`
					}
				};
			}
			case 'GET /me/nickname':
				return this.loggedIn ? { status: 200, body: { nickname: this.nickname } } : this.unauthorized();
			case 'PUT /me/nickname': {
				if (!this.loggedIn) return this.unauthorized();
				const n = (call.body as { nickname?: unknown } | null)?.nickname;
				if (typeof n !== 'string' || n.trim() === '' || n.trim().length > 20) {
					return { status: 400, body: { error: 'invalid_nickname' } };
				}
				this.nickname = n.trim().replace(/ +/g, ' ');
				return { status: 200, body: { nickname: this.nickname } };
			}
			case 'GET /invites/{code}':
				return code === CODE_NORMAL
					? { status: 200, body: { season: this.season() } }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/summary':
				if (!this.loggedIn) return this.unauthorized();
				return code === CODE_NORMAL
					? { status: 200, body: this.summary() }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/answers': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				if (!this.isViewer()) return { status: 200, body: { answers: [], next_cursor: null } };
				const qid = new URL(call.url).searchParams.get('question_id');
				const all = [...this.mine, ...this.others]
					.filter((a) => qid === null || a.question_id === qid)
					.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
				return { status: 200, body: { answers: all, next_cursor: null } };
			}
			case 'POST /invites/{code}/answers': {
				if (!this.loggedIn) return this.unauthorized();
				if (code !== CODE_NORMAL) return { status: 404, body: { error: 'not_found' } };
				const b = call.body as { question_id?: unknown; body?: unknown } | null;
				if (b === null || typeof b !== 'object') return { status: 400, body: { error: 'invalid_body' } };
				if (this.nickname === null) return { status: 409, body: { error: 'nickname_required' } };
				const q = this.questions.find((x) => x.id === b.question_id);
				if (!q) return { status: 400, body: { error: 'invalid_question' } };
				const text = typeof b.body === 'string' ? b.body.trim() : '';
				if (text.length < 1 || [...text].length > 2000) {
					return { status: 400, body: { error: 'invalid_answer_body' } };
				}
				if (q.answer_phase === 'after_reveal') return { status: 409, body: { error: 'question_not_open' } };
				if (this.mine.some((a) => a.question_id === q.id)) {
					return { status: 409, body: { error: 'already_answered' } };
				}
				const answer: AnswerItem = {
					id: randomUUID(),
					question_id: q.id,
					author_nickname: this.nickname,
					created_at: new Date().toISOString(),
					body: text,
					is_mine: true
				};
				this.mine.push(answer);
				this.participant = true;
				return { status: 201, body: { answer } };
			}
			default:
				return { status: 404, body: { error: 'not_found' } };
		}
	}
}

/** 계약 경로 틀로 바꾼 "METHOD /path" */
export function routeKey(method: string, path: string): string {
	const tpl = path
		.replace(
			/^\/invites\/[^/]+(\/summary|\/answers)?$/,
			(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
		)
		.replace(/^\/answers\/[^/]+$/, '/answers/{answer_id}');
	return `${method} ${tpl}`;
}

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null. */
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
	let raw: string;
	try {
		raw = decodeURIComponent(m[1]);
	} catch {
		return null;
	}
	return normalizeInviteCode(raw);
}

/** 이 테스트의 서버가 받는 휴대폰 번호: 숫자만 남겨 01[016789] + 7–8자리(+82 앞자리는 0으로). */
export function phoneDigits(raw: string): string {
	let d = raw.replace(/\D/g, '');
	if (d.startsWith('82')) d = `0${d.slice(2).replace(/^0/, '')}`;
	return d;
}

function isMobile(raw: string): boolean {
	return /^01[016789]\d{7,8}$/.test(phoneDigits(raw));
}

function cors(req: Request): Record<string, string> {
	const origin = req.headers()['origin'];
	return {
		'access-control-allow-origin': origin ?? '*',
		...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
		'access-control-expose-headers': 'Retry-After',
		vary: 'Origin',
		'cache-control': 'no-store'
	};
}

/** 브라우저 쪽 기록: fetch credentials, 콘솔. addInitScript로 페이지보다 먼저 심는다. */
const INIT_SCRIPT = `(() => {
	const log = [];
	Object.defineProperty(window, '__flow01FetchLog', { value: log });
	const orig = window.fetch.bind(window);
	window.fetch = (input, init) => {
		const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
		const credentials = (init && init.credentials) || (input instanceof Request ? input.credentials : 'same-origin');
		const cache = (init && init.cache) || (input instanceof Request ? input.cache : 'default');
		log.push({ url, credentials, cache });
		return orig(input, init);
	};
})();`;

export interface FetchLogEntry {
	url: string;
	credentials: string;
	cache: string;
}

export async function fetchLog(page: Page): Promise<FetchLogEntry[]> {
	return page.evaluate(() =>
		(window as unknown as { __flow01FetchLog: FetchLogEntry[] }).__flow01FetchLog.slice()
	);
}

/** 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다. */
export async function installApi(page: Page, options: FakeApiOptions = {}): Promise<FakeApi> {
	const api = new FakeApi(options);
	await page.addInitScript(INIT_SCRIPT);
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
			headers: req.headers()
		};
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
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
