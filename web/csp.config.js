// CSP 한 곳(web-client-auth.md 2-5, 6절). 두 군데에 쓴다.
// 1. vite.config.ts: SvelteKit이 index.html의 <meta http-equiv>에 넣는다(시작 스크립트 해시 포함). 앱(Capacitor)은 _headers가 없어 이것만 쓴다.
// 2. scripts/finalize-headers.mjs: 빌드 뒤 build/_headers의 CSP 줄을 만든다. meta는 frame-ancestors를 무시하므로 헤더가 필요하다.
// 제3자 출처를 더하지 않는다(D-6). connect-src는 'self'와 API 주소뿐이다.
// API 주소는 코드에 두지 않는다. 빌드 환경 변수 VITE_API_BASE_URL에서 온다(#658).

/**
 * 빌드에 줄 API 출처. 값이 없거나 https 출처가 아니면 무엇이 빠졌는지 알리며 던진다.
 * @param {string | undefined} raw VITE_API_BASE_URL
 * @returns {string} 예: https://api.example.com
 */
export function apiOrigin(raw) {
	if (!raw) throw new Error('VITE_API_BASE_URL이 없다: 빌드에 API 주소(https://...)를 줘야 한다');
	let url;
	try {
		url = new URL(raw);
	} catch {
		throw new Error(`VITE_API_BASE_URL이 주소가 아니다: ${raw}`);
	}
	if (url.protocol !== 'https:') {
		throw new Error(`VITE_API_BASE_URL은 https:// 로 시작해야 한다: ${raw}`);
	}
	return url.origin;
}

/**
 * 빌드 CSP 지시어. connect-src의 API 출처를 인자로 받아 만든다.
 * @param {string} origin apiOrigin()의 결과
 * @returns {Record<string, string[]>}
 */
export function buildDirectives(origin) {
	return { ...directives, 'connect-src': ['self', origin] };
}

/** @type {Record<string, string[]>} */
export const directives = {
	'default-src': ['self'],
	'script-src': ['self'],
	// Svelte·Vite가 넣는 <style>과 style 속성. 스크립트가 아니라 낮은 위험으로 둔다.
	'style-src': ['self', 'unsafe-inline'],
	'img-src': ['self', 'data:', 'blob:'],
	'font-src': ['self'],
	// API 출처는 buildDirectives()가 더한다.
	'connect-src': ['self'],
	'object-src': ['none'],
	'base-uri': ['none'],
	'form-action': ['self']
};

/** meta로는 동작하지 않아 헤더에만 넣는 지시어. */
export const headerOnly = {
	'frame-ancestors': ['none']
};

const KEYWORDS = new Set(['self', 'none', 'unsafe-inline', 'unsafe-eval', 'strict-dynamic']);

/** @param {string} v */
const quote = (v) => (KEYWORDS.has(v) || v.startsWith('sha256-') ? `'${v}'` : v);

/**
 * @param {Record<string, string[]>} d
 * @returns {string}
 */
export function serialize(d) {
	return Object.entries(d)
		.map(([k, vs]) => [k, ...vs.map(quote)].join(' '))
		.join('; ');
}
