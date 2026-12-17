// 클라이언트 보고 인수 테스트의 가짜 API(이슈 #193). 서버를 띄우지 않고 context.route로 API 주소의 요청을 받는다.
// 계약: docs/architecture/contracts/client-reports.md(요청 본문·상한·경로 틀), auth.md(CORS, X-Request-Id 노출), seasons.md(InviteSeason).
// 웹 쪽 규칙: web-client-auth.md 2-6·4·6·7절, web-client-rules.md 1-2 "측정 요청"·"오류 보고".
// flow-01/fake-api.ts를 본떠 새로 썼다(이 폴더는 다른 인수 테스트 폴더를 import하지 않는다).
// MSW에 기대지 않는다: 운영과 같은 빌드에서 브라우저의 실제 fetch를 가로챈다.
//
// page.route가 아니라 context.route인 이유: 보고는 keepalive 요청이고, 화면을 떠나는 순간(visibilitychange·pagehide)에 나간다.
// 같은 페이지 안에서 숨김을 흉내 내므로(helpers.ts hide) 어느 쪽이든 잡히지만, 새 탭·팝업이 보낸 요청까지 한곳에 모으려고 context에 건다.
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, type BrowserContext, type Page, type Request, type Route } from '@playwright/test';
import { markTourSeen } from '../tour-seen';

/** 웹이 부르는 API 주소(flow-01 README "API 주소"와 같은 규칙): VITE_API_BASE_URL, 없으면 운영 주소 */
export const API_ORIGIN = new URL(process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im').origin;
export const REPORTS_URL = `${API_ORIGIN}/client-reports`;

/** 초대 코드(보여주는 형, 정규형, 소문자형). 보고 본문 어디에도 나오면 안 된다 */
export const CODE = '7K3M-Q9TD';
export const CODE_NORMAL = '7K3MQ9TD';
export const CODE_MARKERS = [CODE, CODE_NORMAL, CODE.toLowerCase(), CODE_NORMAL.toLowerCase()];

/** 계약 "요청 본문" 표 */
export const ITEM_TYPES = ['page_view', 'web_vital', 'error'] as const;
export const VITAL_NAMES = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const;
export const ERROR_SOURCES = ['onerror', 'unhandledrejection', 'handle_error', 'api'] as const;
export const MAX_BODY_BYTES = 16384;
export const MAX_ITEMS = 20;
export const MAX_MESSAGE = 500;
export const MAX_STACK = 4096;

export type Item = Record<string, unknown> & { type: string };

/** 받은 보고 요청 하나 */
export interface Report {
	method: string;
	url: string;
	headers: Record<string, string>;
	/** 본문 원문(문자열) */
	raw: string;
	/** 본문 바이트 수(UTF-8) */
	bytes: number;
	/** JSON으로 읽은 본문. 읽지 못하면 null */
	body: Record<string, unknown> | null;
}

export interface ApiCall {
	method: string;
	path: string;
	url: string;
	headers: Record<string, string>;
}

export interface Reply {
	status: number;
	body?: unknown;
	headers?: Record<string, string>;
	/** 응답 대신 연결을 끊는다(네트워크 끊김) */
	abort?: boolean;
}

export type Override = (call: ApiCall) => Reply | undefined;

export interface FakeApiOptions {
	/** 시작할 때 세션이 있다(GET /auth/me 200) */
	loggedIn?: boolean;
}

export const QUESTIONS = [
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
	}
];

/** 다음 12월 25일 0시(서울) — 지금부터 2일 넘게 남은 것 */
export function nextChristmas(now = new Date()): string {
	let year = now.getUTCFullYear();
	for (;;) {
		const at = new Date(`${year}-12-25T00:00:00+09:00`);
		if (at.getTime() - now.getTime() > 2 * 86_400_000) return `${year}-12-25T00:00:00+09:00`;
		year += 1;
	}
}

const SAVED_ICON = {
	skin: 1,
	hair_style: 0,
	hair_color: 1,
	headwear: 3,
	headwear_color: 2,
	accessory: 0,
	accessory_color: 0,
	outfit_color: 1,
	scarf_color: 4
};

/** "METHOD /경로 틀" (예: 'GET /invites/{code}') */
export function routeKey(method: string, path: string): string {
	const tpl = path.replace(
		/^\/invites\/[^/]+(\/summary|\/answers)?$/,
		(_m, tail: string | undefined) => `/invites/{code}${tail ?? ''}`
	);
	return `${method} ${tpl}`;
}

function normalizeInviteCode(raw: string): string | null {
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

/** 응답마다 새 X-Request-Id(events-and-logs.md "요청 id": 소문자 16진수 32자) */
export function newRequestId(): string {
	return randomBytes(16).toString('hex');
}

export class FakeApi {
	readonly reports: Report[] = [];
	readonly calls: ApiCall[] = [];
	/** /client-reports로 온 사전 요청(OPTIONS) 수. text/plain·사용자 정의 헤더 없음이면 0이다 */
	reportPreflights = 0;
	/** 응답마다 준 X-Request-Id: "METHOD /path" → 값 목록 */
	readonly requestIds = new Map<string, string[]>();
	readonly overrides = new Map<string, Override>();
	loggedIn: boolean;

	constructor(o: FakeApiOptions = {}) {
		this.loggedIn = o.loggedIn ?? false;
	}

	on(key: string, fn: Override): this {
		this.overrides.set(key, fn);
		return this;
	}

	/** 받은 보고의 모든 항목(받은 차례대로) */
	items(): Item[] {
		const out: Item[] = [];
		for (const r of this.reports) {
			const items = r.body?.['items'];
			if (Array.isArray(items)) for (const it of items) out.push(it as Item);
		}
		return out;
	}

	itemsOf(type: string): Item[] {
		return this.items().filter((i) => i.type === type);
	}

	season() {
		return {
			invite_code: CODE,
			title: '우리들의 크리스마스',
			theme: null,
			object_type: 'tree',
			reveal_at: nextChristmas(),
			questions: QUESTIONS,
			people_count: 0
		};
	}

	defaultReply(call: ApiCall): Reply {
		const key = routeKey(call.method, call.path);
		const code = inviteCodeOf(call.path);
		const unauthorized: Reply = {
			status: 401,
			body: { error: 'unauthorized' },
			headers: { 'www-authenticate': 'Bearer' }
		};
		switch (key) {
			case 'GET /auth/me':
				return this.loggedIn
					? {
							status: 200,
							body: { user: { id: randomUUID(), phone: '+8210****5678' } }
						}
					: unauthorized;
			case 'GET /me/profile':
				return this.loggedIn ? { status: 200, body: { nickname: '털실', icon: SAVED_ICON, nickname_changeable: true, icon_changeable: true } } : unauthorized;
			case 'GET /me/nickname':
				return this.loggedIn ? { status: 200, body: { nickname: '털실' } } : unauthorized;
			case 'GET /seasons':
				return this.loggedIn ? { status: 200, body: { seasons: [] } } : unauthorized;
			case 'GET /invites/{code}':
				return code === CODE_NORMAL
					? { status: 200, body: { season: this.season() } }
					: { status: 404, body: { error: 'not_found' } };
			case 'GET /invites/{code}/summary':
				if (!this.loggedIn) return unauthorized;
				return code === CODE_NORMAL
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
				if (!this.loggedIn) return unauthorized;
				return code === CODE_NORMAL
					? { status: 200, body: { answers: [], next_cursor: null } }
					: { status: 404, body: { error: 'not_found' } };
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

/** 브라우저 쪽 기록: /client-reports로 가는 fetch의 옵션, navigator.sendBeacon 호출. 페이지보다 먼저 심는다. */
const INIT_SCRIPT = `(() => {
	const fetches = [];
	const beacons = [];
	Object.defineProperty(window, '__crFetches', { value: fetches });
	Object.defineProperty(window, '__crBeacons', { value: beacons });
	const orig = window.fetch.bind(window);
	window.fetch = (input, init) => {
		try {
			const isReq = typeof Request !== 'undefined' && input instanceof Request;
			const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
			if (String(url).indexOf('/client-reports') !== -1) {
				fetches.push({
					url: String(url),
					method: String((init && init.method) || (isReq ? input.method : 'GET')).toUpperCase(),
					credentials: (init && init.credentials) || (isReq ? input.credentials : 'same-origin'),
					keepalive: Boolean((init && init.keepalive !== undefined) ? init.keepalive : (isReq ? input.keepalive : false))
				});
			}
		} catch (e) { /* 기록 실패는 무시한다 */ }
		return orig(input, init);
	};
	if (navigator.sendBeacon) {
		const origBeacon = navigator.sendBeacon.bind(navigator);
		navigator.sendBeacon = (url, data) => {
			beacons.push(String(url));
			return origBeacon(url, data);
		};
	}
})();`;

export interface FetchEntry {
	url: string;
	method: string;
	credentials: string;
	keepalive: boolean;
}

/** 이 페이지(문서)에서 /client-reports로 보낸 fetch의 옵션 */
export async function reportFetches(page: Page): Promise<FetchEntry[]> {
	return page.evaluate(() => (window as unknown as { __crFetches: FetchEntry[] }).__crFetches.slice());
}

/** 이 페이지(문서)에서 부른 navigator.sendBeacon의 주소 */
export async function beaconCalls(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as unknown as { __crBeacons: string[] }).__crBeacons.slice());
}

/** 이 context의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다. */
export async function installApi(page: Page, options: FakeApiOptions = {}): Promise<FakeApi> {
	const api = new FakeApi(options);
	const context: BrowserContext = page.context();
	await markTourSeen(context); // #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절)
	await context.addInitScript(INIT_SCRIPT);
	await context.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const url = new URL(req.url());
		const headers = cors(req);
		const rid = newRequestId();
		if (req.method() === 'OPTIONS') {
			if (url.pathname === '/client-reports') api.reportPreflights += 1;
			await route.fulfill({
				status: 204,
				headers: {
					...headers,
					'x-request-id': rid,
					'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
					'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
					'access-control-max-age': '600'
				}
			});
			return;
		}
		if (url.pathname === '/client-reports') {
			const buf = req.postDataBuffer();
			const raw = buf ? buf.toString('utf8') : '';
			let body: Record<string, unknown> | null;
			try {
				const v: unknown = JSON.parse(raw);
				body = v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
			} catch {
				body = null;
			}
			api.reports.push({
				method: req.method(),
				url: req.url(),
				headers: await req.allHeaders(),
				raw,
				bytes: buf ? buf.length : 0,
				body
			});
			// 계약: 언제나 204, 본문 없음
			await route.fulfill({
				status: 204,
				headers: { ...headers, 'x-request-id': rid }
			});
			return;
		}
		const call: ApiCall = {
			method: req.method(),
			path: url.pathname,
			url: req.url(),
			headers: await req.allHeaders()
		};
		api.calls.push(call);
		const key = routeKey(call.method, call.path);
		const reply = api.overrides.get(key)?.(call) ?? api.defaultReply(call);
		if (reply.abort) {
			await route.abort('internetdisconnected');
			return;
		}
		const ids = api.requestIds.get(key) ?? [];
		ids.push(rid);
		api.requestIds.set(key, ids);
		await route.fulfill({
			status: reply.status,
			headers: {
				...headers,
				'x-request-id': rid,
				...(reply.body === undefined ? {} : { 'content-type': 'application/json' }),
				...(reply.headers ?? {})
			},
			body: reply.body === undefined ? '' : JSON.stringify(reply.body)
		});
	});
	return api;
}

// --- 본문 모양 검사(계약 "요청 본문") ---

const TOP_KEYS = new Set(['platform', 'build', 'signed_in', 'items']);
/** 계약 "build 모양"(#209): a-f가 하나 이상인 7글자 커밋 해시 */
// 해시가 숫자만이거나(커밋의 약 3.5%) git을 못 읽으면 웹은 "unknown"을 보낸다(계약 감수).
const BUILD_SHAPES = [/^(?=[0-9]*[a-f])[0-9a-f]{7}$/, /^unknown$/];
const ITEM_KEYS: Record<string, Set<string>> = {
	page_view: new Set(['type', 'route']),
	web_vital: new Set(['type', 'route', 'name', 'value']),
	error: new Set(['type', 'route', 'source', 'message', 'stack']),
	error_api: new Set(['type', 'route', 'source', 'message', 'stack', 'api_route', 'status', 'request_id'])
};

/** 경로 틀 모양: 조각마다 글자 그대로이거나 [이름]. 쿼리·해시 없음 */
export const ROUTE_TEMPLATE = /^\/(?:(?:[A-Za-z0-9._~-]+|\[[A-Za-z_]+\])(?:\/(?:[A-Za-z0-9._~-]+|\[[A-Za-z_]+\]))*)?$/;
/** 서버 경로 틀 모양: 조각마다 글자 그대로이거나 {이름} */
export const API_ROUTE_TEMPLATE =
	/^\/(?:(?:[A-Za-z0-9._~-]+|\{[A-Za-z_]+\})(?:\/(?:[A-Za-z0-9._~-]+|\{[A-Za-z_]+\}))*)?$/;

/** 문자열이면 그 값, 아니면 빈 문자열 */
export function str(v: unknown): string {
	return typeof v === 'string' ? v : '';
}

/** 코드 포인트 수(계약의 "글자") */
export function codePoints(s: string): number {
	return [...s].length;
}

/** 보고 요청 하나가 계약 모양인지 본다. 어긋나면 그 자리에서 실패한다. */
export function expectContractShape(r: Report): void {
	const where = `보고 본문: ${r.raw.slice(0, 300)}`;
	expect(r.method, where).toBe('POST');
	expect(r.url, '주소는 /client-reports 그대로(쿼리·해시 없음)').toBe(REPORTS_URL);
	expect(r.bytes, `본문 ${MAX_BODY_BYTES}바이트 이하`).toBeLessThanOrEqual(MAX_BODY_BYTES);
	expect(r.body, `JSON 객체: ${where}`).not.toBeNull();
	const b = r.body as Record<string, unknown>;
	for (const k of Object.keys(b)) expect(TOP_KEYS.has(k), `계약 밖의 최상위 키 ${k}`).toBe(true);
	expect(b['platform'], where).toBe('web');
	const build = String(b['build']);
	expect(BUILD_SHAPES.some((re) => re.test(build)), `build는 7글자 커밋 해시 또는 "unknown": ${where}`).toBe(true);
	expect(typeof b['build'], where).toBe('string');
	if ('signed_in' in b) expect(typeof b['signed_in'], `signed_in은 bool: ${where}`).toBe('boolean');
	const items = b['items'];
	expect(Array.isArray(items), where).toBe(true);
	const list = items as unknown[];
	expect(list.length, `items 1–${MAX_ITEMS}개`).toBeGreaterThanOrEqual(1);
	expect(list.length, `items 1–${MAX_ITEMS}개`).toBeLessThanOrEqual(MAX_ITEMS);
	for (const raw of list) {
		expect(raw !== null && typeof raw === 'object' && !Array.isArray(raw), where).toBe(true);
		const it = raw as Record<string, unknown>;
		const type = it['type'];
		expect(ITEM_TYPES as readonly unknown[], `항목 type: ${JSON.stringify(it)}`).toContain(type);
		const allowed = ITEM_KEYS[type === 'error' && it['source'] === 'api' ? 'error_api' : String(type)];
		for (const k of Object.keys(it)) {
			expect(allowed?.has(k), `${String(type)} 항목에 계약 밖의 키 ${k}: ${JSON.stringify(it)}`).toBe(true);
		}
		expect(typeof it['route'], `route는 문자열: ${JSON.stringify(it)}`).toBe('string');
		// 모르는 경로는 "unknown"이어도 된다(서버도 목록 밖은 "unknown"으로 바꾼다)
		if (it['route'] !== 'unknown') {
			expect(String(it['route']), `route는 경로 틀: ${JSON.stringify(it)}`).toMatch(ROUTE_TEMPLATE);
		}
		if (type === 'web_vital') {
			expect(VITAL_NAMES as readonly unknown[], JSON.stringify(it)).toContain(it['name']);
			const v = it['value'];
			expect(typeof v, JSON.stringify(it)).toBe('number');
			expect(Number.isFinite(v), JSON.stringify(it)).toBe(true);
			expect(v as number, JSON.stringify(it)).toBeGreaterThanOrEqual(0);
			expect(v as number, JSON.stringify(it)).toBeLessThanOrEqual(3_600_000);
		}
		if (type === 'error') {
			expect(ERROR_SOURCES as readonly unknown[], JSON.stringify(it)).toContain(it['source']);
			if ('message' in it) {
				expect(typeof it['message'], `message는 문자열(null 아님): ${JSON.stringify(it)}`).toBe('string');
				expect(codePoints(it['message'] as string), '메시지 500글자 이하').toBeLessThanOrEqual(MAX_MESSAGE);
			}
			if ('stack' in it) {
				expect(typeof it['stack'], `stack은 문자열(null 아님): ${JSON.stringify(it).slice(0, 300)}`).toBe('string');
				expect(codePoints(it['stack'] as string), '스택 4096글자 이하').toBeLessThanOrEqual(MAX_STACK);
			}
			if (it['source'] === 'api') {
				expect(typeof it['api_route'], JSON.stringify(it)).toBe('string');
				expect(String(it['api_route']), `api_route는 서버 경로 틀: ${JSON.stringify(it)}`).toMatch(API_ROUTE_TEMPLATE);
				const s = it['status'];
				expect(Number.isInteger(s), JSON.stringify(it)).toBe(true);
				expect(s as number).toBeGreaterThanOrEqual(0);
				expect(s as number).toBeLessThanOrEqual(599);
				if ('request_id' in it) expect(String(it['request_id']), JSON.stringify(it)).toMatch(/^[0-9a-f]{32}$/);
			}
		}
	}
}

/** 보고 본문 어디에도 표식이 없다(대소문자 구분 없이) */
export function expectNoMarkers(api: FakeApi, markers: readonly string[]): void {
	for (const r of api.reports) {
		const low = r.raw.toLowerCase();
		for (const m of markers)
			expect(low.includes(m.toLowerCase()), `보고 본문에 표식 "${m}": ${r.raw.slice(0, 400)}`).toBe(false);
	}
}
