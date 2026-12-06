// 흐름 01 인수 테스트의 가짜 API(이슈 #89). 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/auth.md("웹 세션": X-Client: web, 쿠키, CSRF), seasons.md, answers.md.
// 웹 세션 설계: web-client-auth.md(W5 쿠키).
// 처음 닉네임 짓기는 POST /me/profile(닉네임 + 사람 아이콘 9개 키 한 요청), 아이콘 후보는 POST /me/icon-candidates(8개).
// 닉네임 없는 계정의 PUT /me/nickname은 409 profile_required다(answers 계약 #76 2a, 이슈 #118).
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

/** 사람 아이콘(answers 계약 "사람 아이콘"): 키는 정확히 이 9개, 값은 0 ≤ 값 < 개수인 정수. */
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

/** 키별 개수(answers 계약 "사람 아이콘" 표) */
export const ICON_COUNTS: Readonly<Record<keyof Icon, number>> = {
	skin: 5,
	hair_style: 4,
	hair_color: 8,
	headwear: 5,
	headwear_color: 8,
	accessory: 2,
	accessory_color: 8,
	outfit_color: 8,
	scarf_color: 8
};

export const ICON_KEYS = Object.keys(ICON_COUNTS) as (keyof Icon)[];

/** answers 계약 icon_key_of: 없음(0)인 모자·장신구의 색과 목도리 색은 들지 않는다. */
export function iconKey(i: Icon): string {
	const hc = i.headwear === 0 ? '-' : String(i.headwear_color);
	const ac = i.accessory === 0 ? '-' : String(i.accessory_color);
	return `${i.skin}.${i.hair_style}.${i.hair_color}.${i.headwear}.${hc}.${i.accessory}.${ac}.${i.outfit_color}`;
}

/**
 * 시험용 아이콘 n번. n < 128이면 화면 낭독 이름의 "머리색 머리 모양 머리"와 "옷 색 옷"의 짝이 n마다 다르다
 * (머리 모양은 0 짧은·1 긴만 쓴다. 모자·장신구는 없음). 그래서 이름으로 어느 후보가 보이는지 가린다.
 */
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

/** 후보 묶음 k번(8개): testIcon(8k) … testIcon(8k + 7). 비교 키가 서로 다르다. */
export function candidateBatch(k: number): Icon[] {
	return Array.from({ length: 8 }, (_v, j) => testIcon(k * 8 + j));
}

/** answers 계약의 Icon 검사. 맞으면 Icon, 아니면 null. */
export function parseIcon(raw: unknown): Icon | null {
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const o = raw as Record<string, unknown>;
	const keys = Object.keys(o);
	if (keys.length !== ICON_KEYS.length || !ICON_KEYS.every((k) => keys.includes(k))) return null;
	for (const k of ICON_KEYS) {
		const v = o[k];
		if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= ICON_COUNTS[k]) return null;
	}
	return o as unknown as Icon;
}

/** AnswerItem(answers 계약): 키는 정확히 이것뿐이다. */
export interface AnswerItem {
	id: string;
	question_id: string;
	author_nickname: string;
	author_icon: Icon;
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
	/** 로그인한 계정의 아이콘. 기본: 닉네임이 있으면 testIcon(300), 없으면 null(계약: 둘 다 있거나 둘 다 없다) */
	icon?: Icon | null;
	/** POST /me/icon-candidates가 차례로 줄 묶음. 다 쓰면 candidateBatch(받은 횟수)를 준다 */
	candidateBatches?: Icon[][];
	/** 다른 계정이 이미 쓰는 아이콘 비교 키(POST /me/profile → 409 icon_taken) */
	takenIconKeys?: string[];
	/** 다른 계정이 이미 쓰는 닉네임(POST /me/profile·PUT /me/nickname → 409 nickname_taken). 비교는 앞뒤 공백을 빼고 소문자로 */
	takenNicknames?: string[];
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
	icon: Icon | null;
	isNewUser: boolean;
	participant: boolean;
	userId = randomUUID();
	readonly token = `TOKEN-${randomUUID().replaceAll('-', '')}`;
	readonly otp: string;
	readonly revealAt: string;
	readonly questions: Question[];
	readonly mine: AnswerItem[] = [];
	readonly others: AnswerItem[];
	readonly otherNicknames: string[];
	candidateBatches: Icon[][];
	/** POST /me/icon-candidates가 200으로 준 묶음(준 차례대로) */
	readonly servedBatches: Icon[][] = [];
	readonly takenIconKeys: Set<string>;
	readonly takenNicknames: Set<string>;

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
		this.icon = o.icon === undefined ? (this.nickname === null ? null : testIcon(300)) : o.icon;
		this.candidateBatches = o.candidateBatches ?? [];
		this.takenIconKeys = new Set(o.takenIconKeys ?? []);
		this.takenNicknames = new Set((o.takenNicknames ?? []).map(nicknameKey));
	}

	/** 다음 후보 묶음(받은 횟수 n번째: candidateBatches[n] 또는 candidateBatch(n)) */
	nextBatch(): Icon[] {
		const n = this.servedBatches.length;
		const batch = this.candidateBatches[n] ?? candidateBatch(n);
		this.servedBatches.push(batch);
		return batch;
	}

	/**
	 * 같은 기기에서 다른 계정으로 바꾼다: 로그아웃 상태, 새 계정 id, 닉네임·아이콘 없음, 남긴 답 없음.
	 * 다음 인증번호 확인은 새 계정(is_new_user true)으로 로그인한다. 후보 묶음은 batches로 바꿀 수 있다.
	 */
	switchAccount(batches?: Icon[][]): void {
		this.loggedIn = false;
		this.userId = randomUUID();
		this.nickname = null;
		this.icon = null;
		this.isNewUser = true;
		this.participant = false;
		this.mine.splice(0, this.mine.length);
		if (batches) this.candidateBatches = batches.map((b) => [...b]);
		this.servedBatches.splice(0, this.servedBatches.length);
	}

	/** 마지막으로 준 후보 묶음 */
	lastBatch(): Icon[] {
		const b = this.servedBatches.at(-1);
		if (!b) throw new Error('후보를 준 적이 없다');
		return b;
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
		// CSRF(auth 계약 "웹 세션"): 쿠키로 인증하는 상태 바꾸는 요청은 Origin과 X-Client: web이 있어야 한다.
		// 이 가짜 API에서 로그인 상태는 곧 쿠키 세션이다(Authorization이 없을 때).
		if (
			this.loggedIn &&
			STATE_CHANGING.has(call.method) &&
			!PUBLIC_ROUTES.has(key) &&
			call.headers['authorization'] === undefined &&
			(!isWebRequest(call) || !call.headers['origin'] || call.headers['origin'] === 'null')
		) {
			return { status: 403, body: { error: 'forbidden' } };
		}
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
				return { status: 204, headers: { 'set-cookie': CLEAR_COOKIE } };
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
				const expires = new Date(Date.now() + 30 * 86_400_000).toISOString();
				const user = { id: this.userId, phone: '010-****-5678' };
				if (!isWebRequest(call)) {
					// 웹 요청이 아니면(auth 계약) 본문 token, 쿠키 없음. 쿠키가 없으니 브라우저 세션은 생기지 않는다.
					return {
						status: 200,
						body: { token: this.token, expires_at: expires, user, is_new_user: this.isNewUser }
					};
				}
				// 웹 요청(auth 계약 "웹 세션"): 본문에 token 키가 없고, 세션 쿠키 Set-Cookie 하나.
				this.loggedIn = true;
				return {
					status: 200,
					body: { expires_at: expires, user, is_new_user: this.isNewUser },
					headers: {
						'set-cookie': `__Host-session=${this.token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`
					}
				};
			}
			case 'GET /me/nickname':
				return this.loggedIn ? { status: 200, body: { nickname: this.nickname } } : this.unauthorized();
			case 'GET /me/profile':
				return this.loggedIn
					? { status: 200, body: { nickname: this.nickname, icon: this.icon } }
					: this.unauthorized();
			case 'POST /me/icon-candidates':
				if (!this.loggedIn) return this.unauthorized();
				return { status: 200, body: { candidates: this.nextBatch() } };
			case 'POST /me/profile': {
				if (!this.loggedIn) return this.unauthorized();
				// 검사 순서(answers 계약): invalid_body → invalid_nickname → invalid_icon → profile_exists/200 → nickname_taken → icon_taken
				const b = call.body;
				if (b === null || typeof b !== 'object' || Array.isArray(b)) {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				const nick = cleanNickname((b as { nickname?: unknown }).nickname);
				if (nick === null) return { status: 400, body: { error: 'invalid_nickname' } };
				const icon = parseIcon((b as { icon?: unknown }).icon);
				if (icon === null) return { status: 400, body: { error: 'invalid_icon' } };
				if (this.nickname !== null) {
					const same =
						nicknameKey(this.nickname) === nicknameKey(nick) &&
						this.icon !== null &&
						ICON_KEYS.every((k) => this.icon?.[k] === icon[k]);
					return same
						? { status: 200, body: { nickname: this.nickname, icon: this.icon } }
						: { status: 409, body: { error: 'profile_exists' } };
				}
				if (this.takenNicknames.has(nicknameKey(nick))) {
					return { status: 409, body: { error: 'nickname_taken' } };
				}
				if (this.takenIconKeys.has(iconKey(icon))) return { status: 409, body: { error: 'icon_taken' } };
				this.nickname = nick;
				this.icon = { ...icon };
				return { status: 201, body: { nickname: this.nickname, icon: this.icon } };
			}
			case 'PUT /me/nickname': {
				if (!this.loggedIn) return this.unauthorized();
				// 바꾸기 전용. 닉네임 없는 계정은 본문 검사보다 먼저 409 profile_required(처음 짓기는 POST /me/profile)
				if (this.nickname === null) return { status: 409, body: { error: 'profile_required' } };
				const b = call.body;
				if (b === null || typeof b !== 'object' || Array.isArray(b)) {
					return { status: 400, body: { error: 'invalid_body' } };
				}
				const n = cleanNickname((b as { nickname?: unknown }).nickname);
				if (n === null) return { status: 400, body: { error: 'invalid_nickname' } };
				if (nicknameKey(n) !== nicknameKey(this.nickname) && this.takenNicknames.has(nicknameKey(n))) {
					return { status: 409, body: { error: 'nickname_taken' } };
				}
				this.nickname = n;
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
					author_icon: this.icon ?? testIcon(300),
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

/** auth 계약 "웹 요청": X-Client 값이 정확히 web(대소문자 구분, 앞뒤 공백 없음) */
export function isWebRequest(call: Call): boolean {
	return call.headers['x-client'] === 'web';
}

const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** 로그인이 필요 없는 상태 바꾸는 경로(웹 요청인 /auth/otp/*의 CSRF는 이 가짜가 흉내 내지 않는다) */
const PUBLIC_ROUTES = new Set(['POST /auth/otp/request', 'POST /auth/otp/verify']);
/** auth 계약 "쿠키 지우기" */
const CLEAR_COOKIE = '__Host-session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';

/** 닉네임 정리(이 시험 범위): 문자열, 앞뒤 공백 제거, 연속 띄어쓰기 한 칸, 1–20자(코드 포인트). 아니면 null */
function cleanNickname(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const n = raw.trim().replace(/ +/g, ' ');
	const len = [...n].length;
	return len < 1 || len > 20 ? null : n;
}

/** 닉네임 비교 키(이 시험 범위): 소문자 */
function nicknameKey(n: string): string {
	return n.trim().toLowerCase();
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
