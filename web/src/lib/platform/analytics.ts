// 방문 분석(Cloudflare Web Analytics, #671, #787). 쿠키·기기 저장이 없는 성능 신호 비콘이다.
// 비콘(beacon.min.js 2026.10.1)은 `spa: false`여도 불러오기가 끝날 때와 탭을 숨길 때(visibilitychange) 그 순간의
// `window.location.pathname`을 보낸다(docs/ops/analytics.md "방식"). 닉네임·초대 코드가 든 주소가 나가지 않게 허용 목록으로 막는다.
// 1. 비콘은 목록 경로(`/`, `/privacy`)에서만 싣는다. `/`는 로그인하지 않은 것이 확인되고 웹 첫 주소 화면이 보인 뒤(signalFirstAddressShown).
// 2. 이 탭이 목록 밖 경로에 있었던 적이 있으면(탭 표시, sessionStorage) 이 탭에서는 싣지 않는다. 앞 기록이 모두 목록 안이면 같은 문서 기록에
//    목록 밖 주소가 있을 수 없다(새로고침·같은 주소 열기·뒤로·앞으로·탭 복제·카카오 왕복을 한 규칙이 덮는다). 읽기·쓰기가 안 되면 싣지 않는다.
//    앞 문서가 우리 출처의 목록 밖이면(새 탭에서 열린 경우 탭 표시가 없다) 비콘이 referrer를 보내므로 싣지 않는다.
// 3. 비콘을 실은 문서는 목록 밖으로 클라이언트 이동하지 않고 문서를 새로 연다(링크·goto: beforeNavigate, 뒤로·앞으로: popstate).
// 4. 떠날 때(visibilitychange)의 보고가 목록 밖 주소를 보내지 않게, 비콘보다 먼저 건 window 캡처 리스너가 그 이벤트를 막는다.
// `spa: false`로 이동 보고는 끈다. 떠날 때의 보고를 끄거나 경로를 바꾸는 공식 설정은 없다(공식 FAQ: 탭이 hidden이 될 때 보낸다).

/** 비콘 스크립트 주소. csp.config.js의 script-src와 같아야 한다(tests/rules/csp-config.test.ts). */
export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/** 비콘을 실어도 되는 경로. 줄을 더하는 것은 "이 주소를 밖으로 보내도 된다"는 결정이다. 매개변수가 든 경로는 넣지 않는다. */
const LISTED_PATHS: readonly string[] = ['/', '/privacy'];

/** 목록에 있는 경로인가(정확히 같을 때만. 끝 `/`·대소문자·아래 경로는 목록 밖이다). */
export function isListedPath(pathname: string): boolean {
	return LISTED_PATHS.includes(pathname);
}

export interface BeaconInput {
	/** 사이트 토큰(빌드 변수 VITE_CWA_TOKEN). 없으면 싣지 않는다. */
	token: string | undefined;
	/** 지금 주소의 경로. */
	pathname: string;
	/** document.referrer. */
	referrer: string;
	/** 우리 출처(location.origin). 다른 사이트의 referrer는 유입 경로라 막지 않는다. */
	origin?: string;
	/** 앱 웹뷰(Capacitor)·개발 서버·모의 API·데모 빌드면 true. */
	skip: boolean;
}

/** referrer가 우리 출처의 목록 밖 경로인가. origin을 모르면 출처를 가리지 않고 경로만 본다. */
function referrerWasClosed(referrer: string, origin: string | undefined): boolean {
	if (!referrer) return false;
	try {
		const url = new URL(referrer);
		if (origin !== undefined && url.origin !== origin) return false;
		return !isListedPath(url.pathname);
	} catch {
		return false;
	}
}

/** 경로 규칙으로 비콘을 실을 수 있나. 토큰이 없거나 목록 밖이거나 우리 출처의 목록 밖에서 왔으면 싣지 않는다. `/`는 화면 조건이 따로 있다. */
export function shouldLoadBeacon(input: BeaconInput): boolean {
	if (input.skip || !input.token) return false;
	if (!isListedPath(input.pathname)) return false;
	return !referrerWasClosed(input.referrer, input.origin);
}

/** 비콘 태그 속성. 토큰은 값으로만 받고 코드에 두지 않는다. */
export function beaconAttrs(token: string): { src: string; config: string } {
	return { src: BEACON_SRC, config: JSON.stringify({ token, spa: false }) };
}

export interface EnvInput {
	native: boolean;
	dev: boolean;
	mock: boolean;
	demo: boolean;
	/** 빌드 변수 VITE_CWA_TOKEN. */
	envToken: string | undefined;
	/** 데모 빌드에서만 읽는 시험용 토큰(전역 __cwaToken). e2e가 비콘 길을 시험하려고 준다. */
	demoToken: string | undefined;
}

/** 쓸 토큰. 앱 웹뷰·개발 서버·모의 API면 없다. 데모 빌드는 시험용 토큰만 쓴다(데모 빌드는 올리지 않는다). */
export function resolveToken(e: EnvInput): string | undefined {
	if (e.native || e.dev || e.mock) return undefined;
	return (e.demo ? e.demoToken : e.envToken) || undefined;
}

function isNative(): boolean {
	const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
	return cap?.isNativePlatform?.() === true;
}

let loaded = false;
/** 탭 표시: 이 탭이 목록 밖 경로에 있었던 적이 있다. 값은 '1' 하나, 주소는 적지 않는다. 탭을 닫으면 사라진다. 토큰이 없는 빌드는 읽지도 쓰지도 않는다. */
const TAB_MARK_KEY = 'analytics:tab-left-list';
const TAB_PROBE_KEY = 'analytics:tab-probe';
/** 표시를 쓰지 못했다(저장소 차단·가득 참). 이 문서는 싣지 않는다. */
let markFailed = false;

function markTab(): void {
	try {
		sessionStorage.setItem(TAB_MARK_KEY, '1');
	} catch {
		markFailed = true;
	}
}

/**
 * 표시가 없다고 확실히 읽었고 쓸 수 있을 때만 true. 읽기나 쓰기가 실패하면 false.
 * 쓸 수 없으면 나중에 목록 밖으로 갈 때 표시를 남기지 못하므로 처음부터 싣지 않는다(쓰기 시험은 표시와 다른 키로 하고 바로 지운다).
 */
function tabNeverLeftList(): boolean {
	try {
		if (sessionStorage.getItem(TAB_MARK_KEY) !== null) return false;
		sessionStorage.setItem(TAB_PROBE_KEY, '1');
		sessionStorage.removeItem(TAB_PROBE_KEY);
		return true;
	} catch {
		return false;
	}
}
let token: string | undefined;
let onLeave: (() => void) | undefined;

/** 비콘을 실었는지(요청한 즉시 true, 파일이 오기 전에도). */
export function beaconLoaded(): boolean {
	return loaded;
}

/** 시험에서만: 상태를 처음으로 돌린다. */
export function resetAnalyticsForTest(state: { loaded?: boolean } = {}): void {
	loaded = state.loaded ?? false;
	markFailed = false;
	token = undefined;
	onLeave = undefined;
}

/** 이 탭이 `pathname`에 간다(간 적 있다). 목록 밖이면 탭 표시를 남긴다. 앱 안 이동마다(이동 전·후) 부른다. 토큰이 없으면 아무것도 하지 않는다. */
export function noteNavigation(pathname: string): void {
	if (token && !isListedPath(pathname)) markTab();
}

interface NavLike {
	to: { url: URL } | null;
	type: string;
	cancel: () => void;
}

/**
 * SvelteKit `beforeNavigate`에 건다. 비콘을 실은 문서가 목록 밖으로 클라이언트 이동하려 하면 막고 문서를 새로 연다.
 * 새 문서는 목록 밖이라 비콘이 없다. 앞 문서의 마지막 보고는 앞 주소로 나간다.
 * 뒤로·앞으로(popstate)는 여기서 열지 않는다: 주소가 앱 코드보다 먼저 바뀌고, 이동 중이면 SvelteKit이 훅을 부르지 않는다(kit 3.5.0). popstate 리스너가 맡는다.
 */
export function guardNavigation(nav: NavLike, assign: (url: string) => void = (u) => location.assign(u)): void {
	if (!nav.to) return;
	noteNavigation(nav.to.url.pathname);
	if (!loaded || nav.type === 'leave' || nav.type === 'popstate') return;
	if (isListedPath(nav.to.url.pathname)) return;
	nav.cancel();
	assign(nav.to.url.href);
}

/** 이 이동은 문서를 새로 여나(비콘을 실은 문서에서 목록 밖으로). 띄우는 쪽과 맡기는 쪽이 같은 판단을 쓰게 한다. */
export function willOpenNewDocument(path: string): boolean {
	return loaded && !isListedPath(new URL(path, location.href).pathname);
}

/** 앱 코드가 정한 이동도 비콘 문서에서는 문서를 새로 연다. replace면 기록을 바꿔 넣는다. 열었으면 true(그때는 goto를 부르지 않는다). */
export function leaveToNewDocument(path: string, replace: boolean, carryNotice: string | null = null): boolean {
	if (!willOpenNewDocument(path)) return false;
	carryNoticeToNewDocument(carryNotice, path);
	if (replace) location.replace(path);
	else location.assign(path);
	return true;
}

/**
 * 이 문서가 새로 연 문서(링크·주소 입력·`location.assign`/`replace`)인가. 새로고침(`reload`)·뒤로·앞으로(`back_forward`)·값 없음은 아니다.
 * 맡긴 토스트는 이렇게 새로 연 문서에서만 쓴다(새로고침·뒤로로 되돌아온 문서에는 뜨지 않는다, #787). 비콘을 싣는 조건은 탭 표시다.
 */
export function openedAsNewDocument(): boolean {
	const entry: PerformanceNavigationTiming | undefined = performance.getEntriesByType('navigation')[0];
	return entry?.type === 'navigate';
}

/** 문서를 새로 열 때 이어 보여 줄 토스트(이 탭, 바로 다음 문서 하나). 비콘 문서에서 로그인을 마치고 시즌 탭으로 갈 때 쓴다. */
const CARRY_KEY = 'analytics:carried-notice';

/** 맡긴다. 맡기는 곳은 문서를 열 주소(`path`)다. 앞에 맡긴 것이 남아 있으면 덮어쓴다. */
export function carryNoticeToNewDocument(text: string | null, path: string): void {
	try {
		sessionStorage.removeItem(CARRY_KEY);
		if (text) sessionStorage.setItem(CARRY_KEY, JSON.stringify({ text, path: new URL(path, location.href).pathname }));
	} catch {
		// 탭 저장소를 못 쓰면(차단) 토스트만 못 이어 간다
	}
}

/** 바로 다음 문서가 꺼낸다. 쓰든 안 쓰든 지운다. 맡길 때 정한 주소를 새로 연 문서일 때만 글을 돌려준다(열기가 실패해 남은 값이 나중 문서에 뜨지 않게). */
export function takeCarriedNotice(): string | null {
	try {
		const raw = sessionStorage.getItem(CARRY_KEY);
		if (raw === null) return null;
		sessionStorage.removeItem(CARRY_KEY);
		const v = JSON.parse(raw) as { text?: unknown; path?: unknown };
		if (typeof v.text === 'string' && v.path === location.pathname && openedAsNewDocument()) return v.text;
	} catch {
		// 저장소 차단·깨진 값은 버린다
	}
	return null;
}

function insertBeacon(t: string): void {
	loaded = true;
	// 비콘보다 먼저 건다(같은 대상·같은 단계는 건 순서대로 돈다).
	// 떠날 때의 보고: 뒤로·앞으로는 주소가 먼저 바뀌므로 그 순간의 경로가 목록 밖이면 비콘이 듣지 못하게 막는다. 막기 전에 다른 쪽이 모은 것은 보낸다.
	window.addEventListener(
		'visibilitychange',
		(event) => {
			if (document.visibilityState !== 'hidden' || isListedPath(location.pathname)) return;
			onLeave?.();
			event.stopImmediatePropagation();
		},
		true
	);
	// 뒤로·앞으로로 목록 밖 기록에 닿으면 그 주소로 문서를 새로 연다(기록은 그대로).
	window.addEventListener(
		'popstate',
		(event) => {
			if (isListedPath(location.pathname)) return;
			event.stopImmediatePropagation();
			// 아직 도착하지 않은 비콘 파일이 새 문서가 오기 전에 와서 목록 밖 주소를 보고하지 못하게 이 문서의 불러오기를 멈춘다(`window.stop()`).
			// 아직 돌지 않은 비콘 스크립트 요소도 떼 둔다(표준 DOM). 그리고 같은 주소의 문서를 새로 연다.
			window.stop();
			document.querySelector('script[data-cf-beacon]')?.remove();
			location.reload();
		},
		true
	);
	const { src, config } = beaconAttrs(t);
	const el = document.createElement('script');
	el.type = 'module';
	el.defer = true;
	el.src = src;
	el.setAttribute('data-cf-beacon', config);
	document.head.append(el);
}

function tryLoad(): void {
	if (loaded || markFailed || !token || !tabNeverLeftList()) return;
	if (!shouldLoadBeacon({ token, pathname: location.pathname, referrer: document.referrer, origin: location.origin, skip: false })) return;
	insertBeacon(token);
}

/**
 * 웹 첫 주소 화면(로그인 화면)이 로그인하지 않은 사람에게 보였다: 비콘을 싣는다. 부르는 쪽이 세션 확인이 401로 끝났는지(실패·확인 중 아님)와
 * 화면이 그려졌는지를 확인한 뒤에 부른다. 목록 밖에 있었던 문서·토큰 없음이면 아무것도 하지 않는다.
 */
export function signalFirstAddressShown(): void {
	if (location.pathname === '/') tryLoad();
}

/** 앱 시작 때 한 번. 이 문서가 처음 열린 경로와 앞 문서로 목록 밖에 있었는지 정하고, `/privacy`면 바로 싣는다. `/`는 signalFirstAddressShown이 싣는다. */
export function startAnalytics(options: { onLeave?: () => void } = {}): void {
	if (loaded) return;
	onLeave = options.onLeave;
	const env = import.meta.env;
	token = resolveToken({
		native: isNative(),
		dev: env.DEV,
		mock: env.VITE_MOCK_API === '1',
		demo: env.VITE_DEMO_ROUTES === '1',
		envToken: env.VITE_CWA_TOKEN,
		demoToken: (globalThis as { __cwaToken?: string }).__cwaToken
	});
	noteNavigation(location.pathname);
	if (location.pathname !== '/') tryLoad();
}
