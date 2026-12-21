// 방문 분석(Cloudflare Web Analytics, #671). 쿠키·기기 저장이 없는 성능 신호 비콘이다.
// 초대 코드가 주소로 밖에 나가지 않게 한다: 비콘을 `/i/` 화면에서 싣지 않고, `spa: false`로 화면 이동 보고를 끈다.
// 비콘은 이동마다 그때의 주소(location)와 앞 주소(referrer)를 보낸다. `spa: false`면 처음 불러온 주소만 남는다.
// 그래서 /i/ 밖에서 싣고 /i/로 클라이언트 이동해도 /i/ 주소는 나가지 않는다.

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

/** `/i`와 `/i/…`. 초대 코드가 들어가는 경로다. */
const INVITE_PATH = /^\/i(\/|$)/;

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

function isNative(): boolean {
	const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
	return cap?.isNativePlatform?.() === true;
}

let loaded = false;

/** 앱 시작 때 한 번. 실을 조건이 아니면 아무것도 하지 않는다. */
export function startAnalytics(): void {
	if (loaded) return;
	const env = import.meta.env;
	const token = env.VITE_CWA_TOKEN;
	const ok = shouldLoadBeacon({
		token,
		pathname: location.pathname,
		referrer: document.referrer,
		skip: isNative() || env.DEV || env.VITE_MOCK_API === '1' || env.VITE_DEMO_ROUTES === '1'
	});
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
