// 흐름 14 시즌 탭(이슈 #260) 인수 테스트의 가짜 API. 서버를 띄우지 않고 context.route로 계약 모양의 응답을 준다.
// 흐름 01-C fake-api.ts(#211)의 방식을 본떠 이 폴더에 새로 썼다(다른 폴더의 파일은 고치지 않고 import하지도 않는다).
// 계약: docs/architecture/contracts/seasons.md "`GET /seasons`"(#257: OwnedSeasonItem | JoinedSeasonItem, stage, is_owner,
// limit 1–50, cursor; #322 JoinedSeasonItem.closed, #280 SeasonDetail.closed·others_answered·질문 archived·has_answers, #295 질문 zone),
// auth.md("웹 세션"), GET /invites/{code}, GET /season-options.
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Request, Route } from '@playwright/test';
import { refuseOtherAccount } from '../x-account';

/** 웹이 부르는 API 주소(흐름 01 README "API 주소"와 같은 규칙) */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;

export const HOUR = 3_600_000;
export const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** 로그인한 계정의 닉네임 */
export const MY_NICKNAME = '털실';

/** 초대 코드 글자 집합(seasons 계약 "초대 코드") */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** i번째 시즌의 초대 코드(보여주는 형 "XXXX-XXXX"). 서로 다르다 */
export function codeOf(i: number): string {
	const a = ALPHABET[10 + (i % 22)] ?? 'A';
	const b = ALPHABET[10 + (Math.floor(i / 22) % 22)] ?? 'A';
	return `KQ${a}${b}-M7P3`;
}

/** seasons 계약 normalize_invite_code. 형식이 틀리면 null */
export function normalizeInviteCode(raw: string): string | null {
	const s = raw
		.replace(/[- \t]/g, '')
		.replace(/[a-z]/g, (c) => c.toUpperCase())
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

export type Stage = 'before_reveal' | 'revealed' | 'past';

/** JoinedSeasonItem(seasons 계약 #257, #322 closed). 키는 정확히 이것뿐이다(일곱 개) */
export interface JoinedSeasonItem {
	invite_code: string;
	title: string;
	object_type: 'tree';
	reveal_at: string;
	stage: Stage;
	closed: boolean;
	is_owner: false;
}

/** OwnedSeasonItem(seasons 계약 #257) = SeasonDetail 키 모두 + is_owner + stage */
export interface OwnedSeasonItem {
	id: string;
	title: string;
	theme: string | null;
	object_type: 'tree';
	visibility: 'link' | 'private';
	question_set: 'year_end' | 'relationship' | 'custom';
	reveal_at: string;
	contribute_closes_at: string;
	past_season_at: string;
	created_at: string;
	invite_code: string;
	questions: {
		id: string;
		position: number;
		text: string;
		answer_phase: 'before_reveal' | 'after_reveal';
		zone: 'past' | 'present' | 'future' | null;
		archived: boolean;
		has_answers: boolean;
	}[];
	closed: boolean;
	others_answered: boolean;
	stage: Stage;
	is_owner: true;
}

export type SeasonItem = OwnedSeasonItem | JoinedSeasonItem;

/** 테스트가 시즌을 적는 모양 */
export interface SeasonSeed {
	title: string;
	code: string;
	/** 공개 시각(ISO, 오프셋 있음) */
	revealAt: string;
	stage: Stage;
	owner: boolean;
	/** 닫힌 시즌(#322 JoinedSeasonItem.closed, #280 SeasonDetail.closed). 기본 false */
	closed?: boolean;
}

/** 공개 시각에서 계약의 시즌 단계를 정한다(지금 = 실제 시계) */
export function stageAt(revealAtMs: number, now = Date.now()): Stage {
	if (now < revealAtMs) return 'before_reveal';
	return now < revealAtMs + 14 * DAY ? 'revealed' : 'past';
}

/** 지금부터 offsetMs 뒤에 공개하는 시즌. 단계는 공개 시각에서 정한다. 기기 시계를 고정한 시험은 그 시각을 now로 준다 */
export function seasonIn(title: string, code: string, offsetMs: number, owner: boolean, now = Date.now()): SeasonSeed {
	const at = now + offsetMs;
	return { title, code, revealAt: iso(at), stage: stageAt(at, now), owner };
}

export function toItem(s: SeasonSeed): SeasonItem {
	if (!s.owner) {
		return {
			invite_code: s.code,
			title: s.title,
			object_type: 'tree',
			reveal_at: s.revealAt,
			stage: s.stage,
			closed: s.closed ?? false,
			is_owner: false
		};
	}
	const at = Date.parse(s.revealAt);
	return {
		id: randomUUID(),
		title: s.title,
		theme: null,
		object_type: 'tree',
		visibility: 'link',
		question_set: 'year_end',
		reveal_at: s.revealAt,
		contribute_closes_at: iso(at),
		past_season_at: iso(at + 14 * DAY),
		created_at: iso(Date.now() - 30 * DAY),
		invite_code: s.code,
		questions: [
			{
				id: randomUUID(),
				position: 1,
				text: '올해의 나에게 이름을 붙인다면?',
				answer_phase: 'before_reveal',
				zone: 'past',
				archived: false,
				has_answers: true
			},
			{
				id: randomUUID(),
				position: 2,
				text: '지금 이 답들을 읽는 기분은?',
				answer_phase: 'after_reveal',
				zone: null,
				archived: false,
				has_answers: false
			}
		],
		closed: s.closed ?? false,
		others_answered: true,
		stage: s.stage,
		is_owner: true
	};
}

export interface Call {
	method: string;
	path: string;
	url: string;
	query: URLSearchParams;
	body: unknown;
	headers: Record<string, string>;
}

export interface Reply {
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

export type Override = (call: Call, api: FakeApi) => Reply | undefined | Promise<Reply | undefined>;

/** 붙잡은 요청을 풀어 주는 손잡이 */
export interface Gate {
	/** 붙잡은 요청(과 뒤에 오는 같은 요청)에 이 응답을 준다. 인자가 없으면 기본 동작 */
	release(reply?: Reply): void;
	readonly held: number;
}

export interface FakeApiOptions {
	loggedIn?: boolean;
	/** GET /seasons가 줄 페이지들(받은 순서 = 서버 순서). 기본 빈 목록 한 페이지 */
	pages?: SeasonSeed[][];
}

const PUBLIC_ROUTES = new Set(['GET /invites/{code}', 'GET /season-options', 'POST /client-reports']);
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** GET /season-options(seasons 계약 #172 표, 연말 회고 12개는 #768, #295 세트 질문은 {text, zone}) — 시즌 만들기 1단계가 쓴다 */
const SEASON_OPTIONS = {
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
		{
			key: 'n_day_challenge',
			available: false,
			questions: [],
			reveal_question: null
		},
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
		{
			key: 'custom',
			available: true,
			questions: [],
			reveal_question: '지금 이 답들을 읽는 기분은?'
		}
	],
	default_reveal_time: '19:00',
	time_zone: 'Asia/Seoul'
} as const;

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

/** 페이지 i의 커서(불투명한 값). 첫 페이지는 커서 없음 */
export const cursorOf = (i: number) => `cur-${i}-${'x'.repeat(i)}`;

export class FakeApi {
	readonly calls: Call[] = [];
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;
	pages: SeasonSeed[][];
	readonly userId = randomUUID();
	private readonly gates: (() => void)[] = [];

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? true;
		this.pages = o.pages ?? [[]];
	}

	/** 모든 페이지의 시즌(받은 순서) */
	allSeasons(): SeasonSeed[] {
		return this.pages.flat();
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	off(key: string): this {
		this.overrides.delete(key);
		return this;
	}

	/** 이 경로의 요청을 붙잡는다(응답하지 않음). release로 풀기 전까지 브라우저는 응답을 기다린다 */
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

	releaseAll(): void {
		for (const g of this.gates) g();
	}

	callsTo(key: string): Call[] {
		return this.calls.filter((c) => routeKey(c.method, c.path) === key);
	}

	private unauthorized(): Reply {
		return {
			status: 401,
			body: { error: 'unauthorized' },
			headers: { 'www-authenticate': 'Bearer' }
		};
	}

	/** GET /seasons(seasons 계약 #257): limit 1–50(기본 20), cursor는 앞 응답의 next_cursor */
	private listSeasons(call: Call): Reply {
		const rawLimit = call.query.get('limit');
		if (rawLimit !== null && !/^(?:[1-9]|[1-4][0-9]|50)$/.test(rawLimit)) {
			return { status: 400, body: { error: 'invalid_limit' } };
		}
		const cursor = call.query.get('cursor');
		let index = 0;
		if (cursor !== null) {
			index = this.pages.findIndex((_p, i) => i > 0 && cursorOf(i) === cursor);
			if (index < 0) return { status: 400, body: { error: 'invalid_cursor' } };
		}
		const page = this.pages[index] ?? [];
		const next = index + 1 < this.pages.length ? cursorOf(index + 1) : null;
		return {
			status: 200,
			body: { seasons: page.map(toItem), next_cursor: next }
		};
	}

	private inviteSeason(code: string) {
		const s = this.allSeasons().find((x) => normalizeInviteCode(x.code) === code);
		if (!s) return null;
		return {
			invite_code: s.code,
			title: s.title,
			theme: null,
			object_type: 'tree',
			reveal_at: s.revealAt,
			questions: [
				{
					id: randomUUID(),
					position: 1,
					text: '올해의 나에게 이름을 붙인다면?',
					answer_phase: 'before_reveal'
				}
			],
			people_count: 2,
			owner_nickname: s.owner ? MY_NICKNAME : '솔방울'
		};
	}

	defaultReply(call: Call): Reply {
		const key = routeKey(call.method, call.path);
		// auth 계약 CSRF: 로그인 상태의 상태 바꾸는 요청에 X-Client: web + Origin
		if (
			this.loggedIn &&
			STATE_CHANGING.has(call.method) &&
			!PUBLIC_ROUTES.has(key) &&
			(call.headers['x-client'] !== 'web' || !call.headers['origin'])
		) {
			return { status: 403, body: { error: 'forbidden' } };
		}
		if (!PUBLIC_ROUTES.has(key) && !this.loggedIn) return this.unauthorized();
		const code = /^\/invites\/([^/]+)/.exec(call.path)?.[1];
		const normal = code ? normalizeInviteCode(decodeURIComponent(code)) : null;
		switch (key) {
			case 'GET /auth/me':
				return {
					status: 200,
					body: {
						user: {
							id: this.userId,
							phone: '+8210****5678',
							login_method: 'phone'
						}
					}
				};
			case 'GET /me/nickname':
				return { status: 200, body: { nickname: MY_NICKNAME } };
			case 'GET /me/profile':
				return {
					status: 200,
					body: {
						nickname: MY_NICKNAME,
						icon: {
							skin: 1,
							hair_style: 0,
							hair_color: 2,
							headwear: 0,
							headwear_color: 3,
							accessory: 0,
							accessory_color: 4,
							outfit_color: 5,
							scarf_color: 6
						},
						nickname_changeable: true,
						icon_changeable: true
					}
				};
			case 'GET /season-options':
				return { status: 200, body: SEASON_OPTIONS };
			case 'GET /seasons':
				return this.listSeasons(call);
			case 'GET /invites/{code}': {
				const season = normal ? this.inviteSeason(normal) : null;
				return season ? { status: 200, body: { season } } : { status: 404, body: { error: 'not_found' } };
			}
			case 'GET /invites/{code}/summary': {
				const season = normal ? this.inviteSeason(normal) : null;
				return season
					? {
							status: 200,
							body: {
								season,
								viewer: { is_owner: false, is_participant: true },
								summary: null
							}
						}
					: { status: 404, body: { error: 'not_found' } };
			}
			case 'GET /invites/{code}/answers':
				return { status: 200, body: { answers: [], next_cursor: null } };
			case 'POST /client-reports':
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

/** 이 브라우저 컨텍스트의 API 요청을 가짜 API로 보낸다. 페이지를 열기 전에 부른다 */
export async function installApi(target: Page | BrowserContext, options: FakeApiOptions = {}): Promise<FakeApi> {
	const context = 'context' in target ? target.context() : target;
	const api = new FakeApi(options);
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
		const call: Call = {
			method: req.method(),
			path: url.pathname,
			url: req.url(),
			query: url.searchParams,
			body,
			headers: req.headers()
		};
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply =
			refuseOtherAccount(call, api) ?? (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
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
