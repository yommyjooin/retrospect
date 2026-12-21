// 방문 분석(Cloudflare Web Analytics, #671). 쿠키·기기 저장이 없는 성능 신호 비콘이다.
// 초대 코드가 주소로 밖에 나가지 않게 한다. 비콘(beacon.min.js 2026.10.1)은 `spa: false`여도 탭을 숨길 때(visibilitychange)와
// 불러오기가 끝날 때 그 순간의 `window.location.pathname`을 보낸다. 그래서 세 가지를 함께 한다.
// 1. 비콘을 `/i/` 화면(앞 화면 포함)에서 싣지 않는다. 2. `spa: false`로 이동 보고를 끈다.
// 3. 비콘을 실은 문서에서는 `/i/`로 클라이언트 이동하지 않고 문서를 새로 연다(guardInviteNavigation). 새 문서에는 비콘이 없다.

/** 비콘 스크립트 주소. csp.config.js의 script-src와 같아야 한다(tests/rules/csp-config.test.ts). */
export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

export interface BeaconInput {
	/** 사이트 토큰(빌드 변수 VITE_CWA_TOKEN). 없으면 싣지 않는다. */
	token: string | undefined;
	/** 지금 주소의 경로. */
	pathname: string;
	/** document.referrer. */
	referrer: string;
	/** 앱 웹뷰(Capacitor)·개발 서버·모의 API·데모 빌드면 true. */
	skip: boolean;
}

/** `/i`와 `/i/…`(대소문자 무시). 초대 코드가 들어가는 경로다. */
const INVITE_PATH = /^\/i(\/|$)/i;

function refererPath(referrer: string): string | null {
	try {
		return new URL(referrer).pathname;
	} catch {
		return null;
	}
}

/** 비콘을 실을지. 토큰이 없거나 초대 경로에서 왔거나 초대 경로면 싣지 않는다. */
export function shouldLoadBeacon(input: BeaconInput): boolean {
	if (input.skip || !input.token) return false;
	if (INVITE_PATH.test(input.pathname)) return false;
	const from = input.referrer ? refererPath(input.referrer) : null;
	return !(from !== null && INVITE_PATH.test(from));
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

/** 비콘을 실었는지(실은 즉시 true, 스크립트 실행 전에도). */
export function beaconLoaded(): boolean {
	return loaded;
}

/** 시험에서만: 실었는지 값을 정한다. */
export function setBeaconLoadedForTest(value: boolean): void {
	loaded = value;
}

interface NavLike {
	to: { url: URL } | null;
	type: string;
	cancel: () => void;
}

/**
 * SvelteKit `beforeNavigate`에 건다. 비콘을 실은 문서가 `/i/`로 클라이언트 이동하려 하면 막고 문서를 새로 연다.
 * 새 문서는 `/i/`라 비콘이 없다. 앞 문서의 마지막 보고는 앞 주소로 나간다.
 */
export function guardInviteNavigation(nav: NavLike, assign: (url: string) => void = (u) => location.assign(u)): void {
	if (!loaded || nav.type === 'leave' || !nav.to) return;
	if (!INVITE_PATH.test(nav.to.url.pathname)) return;
	nav.cancel();
	assign(nav.to.url.href);
}

/** 앱 시작 때 한 번. 실을 조건이 아니면 아무것도 하지 않는다. */
export function startAnalytics(): void {
	if (loaded) return;
	const env = import.meta.env;
	const token = resolveToken({
		native: isNative(),
		dev: env.DEV,
		mock: env.VITE_MOCK_API === '1',
		demo: env.VITE_DEMO_ROUTES === '1',
		envToken: env.VITE_CWA_TOKEN,
		demoToken: (globalThis as { __cwaToken?: string }).__cwaToken
	});
	const ok = shouldLoadBeacon({ token, pathname: location.pathname, referrer: document.referrer, skip: false });
	if (!ok || !token) return;
	loaded = true;
	const { src, config } = beaconAttrs(token);
	const el = document.createElement('script');
	el.type = 'module';
	el.defer = true;
	el.src = src;
	el.setAttribute('data-cf-beacon', config);
	document.head.append(el);
}
