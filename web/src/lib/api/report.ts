// 클라이언트 보고(#193): 화면 보기, Web Vitals, 클라이언트 오류를 POST /client-reports로 보낸다.
// 계약: docs/architecture/contracts/client-reports.md(본문 키·상한·text/plain). 웹 규칙: web-client-auth.md 2-6·6·7절.
// - 거르기는 이 파일 한 곳이다(7-1 3). 서버도 같은 규칙으로 한 번 더 거른다.
// - 보내는 값: 경로 틀(route id)만. 실제 주소·코드·id·쿼리·해시·요청 본문·응답 본문·저장소·화면 글·쿠키는 보내지 않는다.
// - 보내는 길: 화면을 떠날 때(visibilitychange hidden·pagehide) fetch(keepalive, credentials 'omit').
//   sendBeacon은 credentials가 include로 고정이라 쓰지 않는다(6절). 세션 API 클라이언트(client.ts)를 쓰지 않는다:
//   X-Client·Authorization 없음, Content-Type text/plain이라 사전 요청이 없다.
// - 같은 오류는 페이지(문서)마다 한 번, 오류는 페이지마다 10개까지(7-1 5). 상태는 이 모듈 메모리라 새 문서에서 다시 센다.

export type ErrorSource = 'onerror' | 'unhandledrejection' | 'handle_error' | 'api';
export type VitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

/** 계약 "상한" */
export const MAX_BODY_BYTES = 16384;
export const MAX_ITEMS = 20;
export const MAX_MESSAGE = 500;
export const MAX_STACK = 4096;
/** 페이지마다 보내는 오류 수(7-1 5) */
export const MAX_ERRORS_PER_PAGE = 10;
/** 한 번 떠날 때 keepalive로 보내는 바이트 합. 브라우저의 keepalive 진행 중 합계 상한(64KiB) 아래로 둔다. 남은 것은 다음에 보낸다 */
export const FLUSH_BUDGET_BYTES = 60000;
/** 보내지 않고 모아 두는 항목 수 상한. 넘으면 새 항목을 버린다(화면을 오래 떠나지 않을 때 메모리를 지킨다) */
const MAX_PENDING = 200;

// 계약 "build 모양" 셋: 날짜+커밋, 커밋 해시(a-f 하나 이상), 13자리 밀리초 시각(#209)
const BUILD_RE = /^(?:[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9a-f]{6,12}|(?=[0-9]*[a-f])[0-9a-f]{7,40}|[0-9]{13})$/;
const REQUEST_ID_RE = /^[0-9a-f]{32}$/;

export interface PageViewItem {
	readonly type: 'page_view';
	readonly route: string;
}
export interface VitalItem {
	readonly type: 'web_vital';
	readonly route: string;
	readonly name: VitalName;
	readonly value: number;
}
export interface ErrorItem {
	readonly type: 'error';
	readonly route: string;
	readonly source: ErrorSource;
	readonly message?: string;
	readonly stack?: string;
	readonly api_route?: string;
	readonly status?: number;
	readonly request_id?: string;
}
export type ReportItem = PageViewItem | VitalItem | ErrorItem;

export interface ReportBody {
	readonly platform: 'web';
	readonly build: string;
	readonly signed_in?: boolean;
	readonly items: readonly ReportItem[];
}

// ---------------------------------------------------------------------------
// 거르기(계약 "거르기", 서버와 같은 순서). 거른 뒤 자른다.
// ---------------------------------------------------------------------------

const EXTENSION_RE = /(?:chrome-extension|moz-extension|safari-extension|safari-web-extension):\/\//i;
const URL_RE = /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s)("'<>]*/g;
const LOCATION_RE = /:\d+(?::\d+)?$/;
const CODE_PATH_RE = /\/(i|invites)\/[^/?#\s]+/g;
const BEARER_RE = /(bearer)(\s+)\S+/gi;
const LONG_TOKEN_RE = /[A-Za-z0-9_-]{21,}/g;
const CODE_DASH_RE = /(?<![A-Za-z0-9])[0-9A-Za-z]{4}-[0-9A-Za-z]{4}(?![A-Za-z0-9])/g;
const CODE_PLAIN_RE = /(?<![A-Za-z0-9])[0-9A-Za-z]{8}(?![A-Za-z0-9])/g;
const DIGITS_RE = /\p{Nd}{4,}/gu;

const hasDigitAndLetter = (s: string): boolean => /[0-9]/.test(s) && /[A-Za-z]/.test(s);

/** 확장 프로그램이 낸 오류인가(그 항목은 보내지 않는다) */
export function fromExtension(...texts: readonly string[]): boolean {
	return texts.some((t) => EXTENSION_RE.test(t));
}

/** 거르기 3–6: 주소 밖 조각 하나에 한다 */
function scrubPiece(s: string): string {
	return s
		.replace(CODE_PATH_RE, (_m, dir: string) => `/${dir}/<code>`)
		.replace(BEARER_RE, (_m, word: string, space: string) => `${word}${space}<t>`)
		.replace(LONG_TOKEN_RE, (m) => (hasDigitAndLetter(m) ? '<t>' : m))
		.replace(CODE_DASH_RE, '<code>')
		.replace(CODE_PLAIN_RE, (m) => (hasDigitAndLetter(m) ? '<code>' : m))
		.replace(DIGITS_RE, '<n>');
}

/** 거르기 2: 주소 하나를 바꾼다. 우리 빌드 파일(/_app/)만 쿼리·해시를 지우고 남긴다 */
function scrubUrl(raw: string, ownOrigin: string): string {
	const loc = LOCATION_RE.exec(raw);
	const url = loc ? raw.slice(0, loc.index) : raw;
	const location = loc ? loc[0] : '';
	let parsed: URL | null;
	try {
		parsed = new URL(url);
	} catch {
		parsed = null;
	}
	if (parsed !== null && parsed.origin === ownOrigin) {
		if (parsed.pathname.startsWith('/_app/')) return `${url.replace(/[?#].*$/s, '')}${location}`;
		return `<self>${location}`;
	}
	return `<other>${location}`;
}

/**
 * 메시지·스택 하나를 거른다(계약 "거르기" 2–6). ownOrigin은 이 웹의 출처(location.origin).
 * 확장 프로그램 판단(1)은 fromExtension이 따로 한다.
 */
export function scrub(text: string, ownOrigin: string): string {
	let out = '';
	let last = 0;
	for (const m of text.matchAll(URL_RE)) {
		const at = m.index;
		out += scrubPiece(text.slice(last, at)) + scrubUrl(m[0], ownOrigin);
		last = at + m[0].length;
	}
	return out + scrubPiece(text.slice(last));
}

/** 코드 포인트(계약의 "글자")로 자른다 */
export function cut(s: string, max: number): string {
	let n = 0;
	let i = 0;
	for (const ch of s) {
		if (n === max) return s.slice(0, i);
		n += 1;
		i += ch.length;
	}
	return s;
}

/** 경로 틀(SvelteKit route id)을 보낼 값으로. 그룹 폴더 (…)는 뺀다. 모르면 "unknown" */
export function routeTemplate(routeId: string | null | undefined): string {
	if (routeId === null || routeId === undefined || routeId === '') return 'unknown';
	const plain = routeId.replace(/\/\([^/]+\)/g, '');
	return plain === '' ? '/' : plain;
}

// ---------------------------------------------------------------------------
// 묶기: 요청 하나는 항목 20개, 16384바이트까지
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();
export function byteLength(body: unknown): number {
	return encoder.encode(JSON.stringify(body)).length;
}

/** 혼자서도 상한을 넘는 오류 항목은 스택(그다음 메시지)을 줄인다 */
function fitAlone(item: ReportItem, head: Omit<ReportBody, 'items'>): ReportItem | null {
	if (byteLength({ ...head, items: [item] }) <= MAX_BODY_BYTES) return item;
	if (item.type !== 'error') return null;
	let e: ErrorItem = item;
	while (e.stack !== undefined && e.stack !== '' && byteLength({ ...head, items: [e] }) > MAX_BODY_BYTES) {
		const len = [...e.stack].length;
		e = { ...e, stack: cut(e.stack, Math.floor(len / 2)) };
	}
	while (e.message !== undefined && e.message !== '' && byteLength({ ...head, items: [e] }) > MAX_BODY_BYTES) {
		const len = [...e.message].length;
		e = { ...e, message: cut(e.message, Math.floor(len / 2)) };
	}
	return byteLength({ ...head, items: [e] }) <= MAX_BODY_BYTES ? e : null;
}

/** 항목을 차례대로 요청 본문 여럿으로 나눈다(각 20개·16384바이트 이하) */
export function packBodies(head: Omit<ReportBody, 'items'>, items: readonly ReportItem[]): ReportBody[] {
	const bodies: ReportBody[] = [];
	let cur: ReportItem[] = [];
	for (const raw of items) {
		const item = fitAlone(raw, head);
		if (item === null) continue;
		const next = [...cur, item];
		if (next.length > MAX_ITEMS || byteLength({ ...head, items: next }) > MAX_BODY_BYTES) {
			if (cur.length > 0) bodies.push({ ...head, items: cur });
			cur = [item];
		} else cur = next;
	}
	if (cur.length > 0) bodies.push({ ...head, items: cur });
	return bodies;
}

// ---------------------------------------------------------------------------
// 모으기
// ---------------------------------------------------------------------------

/** 경로가 정해지기 전(첫 화면 보기 전)에 생긴 항목은 첫 화면의 경로 틀을 쓴다 */
type Pending =
	| { readonly kind: 'ready'; readonly item: ReportItem }
	| { readonly kind: 'landing'; readonly make: (route: string) => ReportItem };

export interface ReportConfig {
	/** 빌드 id. 계약 "build 모양" 셋 중 하나가 아니면 "unknown" */
	readonly build: string;
	/** API 주소(config.ts API_BASE_URL) */
	readonly baseUrl: string;
	/** 로그인 상태. 모르면 null(본문에 signed_in을 넣지 않는다) */
	readonly signedIn?: () => boolean | null;
	/** 이 웹의 출처(거르기의 "우리 출처"). 기본 location.origin */
	readonly origin?: string;
	/** 테스트가 가짜 fetch를 넣는다 */
	readonly fetch?: typeof globalThis.fetch;
}

class Reporter {
	config: ReportConfig | null = null;
	pending: Pending[] = [];
	/** 첫 화면의 경로 틀(처음 불러오기 지표·첫 화면 전 오류) */
	landing: string | null = null;
	/** 지금 화면의 경로 틀 */
	current: string | null = null;
	/** 마지막으로 센 화면(주소 경로). 같은 화면이면 다시 세지 않는다. 보내지 않는다 */
	lastPath: string | null = null;
	errorKeys = new Set<string>();
	errorCount = 0;

	origin(): string {
		if (this.config?.origin !== undefined) return this.config.origin;
		return typeof location === 'undefined' ? '' : location.origin;
	}

	push(p: Pending): void {
		if (this.pending.length >= MAX_PENDING) return;
		this.pending.push(p);
		if (this.pending.length >= MAX_ITEMS) this.flush();
	}

	/** 지금 화면의 경로 틀로 항목을 만든다. 화면이 아직 없으면 첫 화면이 정해질 때 채운다 */
	pushHere(make: (route: string) => ReportItem): void {
		if (this.current !== null) this.push({ kind: 'ready', item: make(this.current) });
		else this.push({ kind: 'landing', make });
	}

	/** 항목을 만든다. 화면을 떠나는데 아직 화면 보기가 없으면(첫 화면을 그리기 전) 첫 화면 몫은 "unknown"이다 */
	resolved(): ReportItem[] {
		const landing = this.landing ?? 'unknown';
		return this.pending.map((p) => (p.kind === 'ready' ? p.item : p.make(landing)));
	}

	flush(): void {
		const cfg = this.config;
		if (cfg === null || this.pending.length === 0) return;
		const ready = this.resolved();
		this.pending = [];
		const signed = cfg.signedIn?.() ?? null;
		const head: Omit<ReportBody, 'items'> = {
			platform: 'web',
			build: BUILD_RE.test(cfg.build) ? cfg.build : 'unknown',
			...(signed === null ? {} : { signed_in: signed })
		};
		const doFetch = cfg.fetch ?? ((input, init) => globalThis.fetch(input, init));
		const url = `${cfg.baseUrl.replace(/\/+$/, '')}/client-reports`;
		let spent = 0;
		const bodies = packBodies(head, ready);
		for (const [i, body] of bodies.entries()) {
			const text = JSON.stringify(body);
			const size = encoder.encode(text).length;
			if (spent + size > FLUSH_BUDGET_BYTES && spent > 0) {
				// 남은 것은 다음에 떠날 때 보낸다
				for (const rest of bodies.slice(i)) for (const item of rest.items) this.pending.push({ kind: 'ready', item });
				return;
			}
			spent += size;
			try {
				void doFetch(url, {
					method: 'POST',
					keepalive: true,
					credentials: 'omit',
					cache: 'no-store',
					referrerPolicy: 'no-referrer',
					headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
					body: text
				}).catch(() => {
					// 보고가 실패해도 화면은 그대로다. 다시 보내지 않는다(실패를 보고하지도 않는다)
				});
			} catch {
				// fetch가 바로 던져도(keepalive 상한 등) 화면에는 영향이 없다
			}
		}
	}
}

const reporter = new Reporter();

/** 앱이 시작할 때(hooks.client.ts init) 한 번. 그 전에 모인 항목은 다음에 떠날 때 보낸다 */
export function startReports(config: ReportConfig): void {
	reporter.config = config;
}

/**
 * 화면 하나를 봤다(루트 레이아웃 afterNavigate). 경로 틀만 보낸다.
 * pathname은 같은 화면을 두 번 세지 않으려고만 쓰고 보내지 않는다.
 */
export function reportPageView(routeId: string | null | undefined, pathname: string): void {
	const route = routeTemplate(routeId);
	const key = `${route} ${pathname}`;
	if (reporter.lastPath === key) return;
	reporter.lastPath = key;
	reporter.current = route;
	reporter.landing ??= route;
	reporter.push({ kind: 'ready', item: { type: 'page_view', route } });
}

/**
 * Web Vitals 값 하나. 처음 불러오기 지표(TTFB·FCP·LCP)는 첫 화면의 경로 틀, 나머지(CLS·INP)는 지금 화면의 경로 틀.
 * 계약 범위(0–3600000) 밖이거나 수가 아니면 보내지 않는다.
 */
export function reportVital(name: VitalName, value: number): void {
	if (!Number.isFinite(value) || value < 0 || value > 3_600_000) return;
	const make = (route: string): VitalItem => ({
		type: 'web_vital',
		route,
		name,
		value
	});
	const pageLoad = name === 'TTFB' || name === 'FCP' || name === 'LCP';
	if (pageLoad) {
		if (reporter.landing !== null) reporter.push({ kind: 'ready', item: make(reporter.landing) });
		else reporter.push({ kind: 'landing', make });
	} else reporter.pushHere(make);
}

/** 오류 값에서 메시지·스택(원문)을 꺼낸다. Error가 아니면 문자열만 메시지로 쓴다 */
export function describeError(error: unknown, fallbackMessage = ''): { message: string; stack: string } {
	if (error instanceof Error) {
		return {
			message: error.message,
			stack: typeof error.stack === 'string' ? error.stack : ''
		};
	}
	if (typeof error === 'string') return { message: error, stack: '' };
	return { message: fallbackMessage, stack: '' };
}

function acceptError(item: (route: string) => ErrorItem, key: string): void {
	if (reporter.errorCount >= MAX_ERRORS_PER_PAGE || reporter.errorKeys.has(key)) return;
	reporter.errorKeys.add(key);
	reporter.errorCount += 1;
	reporter.pushHere(item);
}

/**
 * 잡힌 오류(window error, unhandledrejection, handleError). 거르고 자른 뒤 모은다.
 * 확장 프로그램 오류는 버린다. 같은 오류(종류·메시지·스택)는 페이지마다 한 번.
 * routeId를 주면(handleError의 event.route.id) 그 경로 틀을 쓴다.
 */
export function reportError(
	source: Exclude<ErrorSource, 'api'>,
	raw: { message: string; stack: string },
	routeId?: string | null
): void {
	if (fromExtension(raw.message, raw.stack)) return;
	const origin = reporter.origin();
	const message = cut(scrub(raw.message, origin), MAX_MESSAGE);
	const stack = cut(scrub(raw.stack, origin), MAX_STACK);
	const fixed = routeId === undefined ? null : routeTemplate(routeId);
	const make = (route: string): ErrorItem => ({
		type: 'error',
		route: fixed ?? route,
		source,
		message,
		...(stack === '' ? {} : { stack })
	});
	acceptError(make, `${source}\n${message}\n${stack}`);
}

/**
 * lib/api가 받은 5xx·끊김(status 0). 서버 경로 틀과 상태, 응답의 X-Request-Id만 보낸다.
 * 요청 본문·쿼리·응답 본문은 보내지 않는다.
 */
export function reportApiFailure(apiRoute: string, status: number, requestId: string | null): void {
	const rid = requestId !== null && REQUEST_ID_RE.test(requestId) ? requestId : null;
	const make = (route: string): ErrorItem => ({
		type: 'error',
		route,
		source: 'api',
		api_route: apiRoute,
		status,
		...(rid === null ? {} : { request_id: rid })
	});
	acceptError(make, `api\n${apiRoute}\n${status}`);
}

/** 모은 것을 지금 보낸다(화면을 떠날 때) */
export function flushReports(): void {
	reporter.flush();
}

/** 테스트용: 모듈 상태를 처음으로 */
export function resetReportsForTest(): void {
	reporter.config = null;
	reporter.pending = [];
	reporter.landing = null;
	reporter.current = null;
	reporter.lastPath = null;
	reporter.errorKeys = new Set();
	reporter.errorCount = 0;
}
