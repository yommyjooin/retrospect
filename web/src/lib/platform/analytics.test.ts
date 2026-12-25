// 방문 분석 비콘(#671, #787): 목록 경로(`/`, `/privacy`)에서만 싣고, 화면 이동 보고(spa)를 끈다.
import { afterEach, describe, expect, it } from 'vitest';
import {
	beaconAttrs,
	guardNavigation,
	isListedPath,
	leaveToNewDocument,
	resetAnalyticsForTest,
	resolveToken,
	shouldLoadBeacon,
	type EnvInput
} from './analytics';

const base = { token: 'tok', pathname: '/privacy', referrer: '', origin: 'https://retrospect.dogu.im', skip: false };
const own = 'https://retrospect.dogu.im';

describe('shouldLoadBeacon', () => {
	it('목록 경로에서는 싣는다', () => {
		expect(shouldLoadBeacon(base)).toBe(true);
		expect(shouldLoadBeacon({ ...base, pathname: '/' })).toBe(true);
	});
	it.each(['/seasons', '/info', '/diary', '/more', '/azit/가람', '/i/7K3M-Q9TD', '/i', '/privacy/x', '/privacy/', '/PRIVACY', '//privacy', ''])(
		'목록 밖 경로 %s에서는 싣지 않는다',
		(pathname) => {
			expect(shouldLoadBeacon({ ...base, pathname })).toBe(false);
			expect(isListedPath(pathname)).toBe(false);
		}
	);
	it('앞 문서가 우리 출처의 목록 밖 경로이면 싣지 않는다(referrer로 코드가 나가지 않게)', () => {
		expect(shouldLoadBeacon({ ...base, referrer: `${own}/i/7K3M-Q9TD` })).toBe(false);
		expect(shouldLoadBeacon({ ...base, referrer: `${own}/azit/가람` })).toBe(false);
		expect(shouldLoadBeacon({ ...base, referrer: `${own}/` })).toBe(true);
		expect(shouldLoadBeacon({ ...base, referrer: `${own}/privacy` })).toBe(true);
	});
	it('다른 사이트의 referrer는 막지 않는다', () => {
		expect(shouldLoadBeacon({ ...base, referrer: 'https://kakao.example/i/x' })).toBe(true);
		expect(shouldLoadBeacon({ ...base, referrer: 'not a url' })).toBe(true);
	});
	it('토큰이 없거나 건너뛰는 환경이면 싣지 않는다', () => {
		expect(shouldLoadBeacon({ ...base, token: undefined })).toBe(false);
		expect(shouldLoadBeacon({ ...base, token: '' })).toBe(false);
		expect(shouldLoadBeacon({ ...base, skip: true })).toBe(false);
	});
});

describe('beaconAttrs', () => {
	it('화면 이동 보고(spa)를 끈다', () => {
		const a = beaconAttrs('tok');
		expect(a.src).toBe('https://static.cloudflareinsights.com/beacon.min.js');
		expect(JSON.parse(a.config)).toEqual({ token: 'tok', spa: false });
	});
});

const env: EnvInput = { native: false, dev: false, mock: false, demo: false, envToken: 'tok', demoToken: undefined };

describe('resolveToken', () => {
	it('운영 빌드는 빌드 변수 토큰을 쓴다', () => {
		expect(resolveToken(env)).toBe('tok');
		expect(resolveToken({ ...env, envToken: undefined })).toBeUndefined();
		expect(resolveToken({ ...env, envToken: '' })).toBeUndefined();
	});
	it('앱 웹뷰(Capacitor)에서는 없다', () => {
		expect(resolveToken({ ...env, native: true })).toBeUndefined();
	});
	it('개발 서버(DEV)에서는 없다', () => {
		expect(resolveToken({ ...env, dev: true })).toBeUndefined();
	});
	it('모의 API에서는 없다', () => {
		expect(resolveToken({ ...env, mock: true })).toBeUndefined();
	});
	it('데모 빌드는 빌드 변수 토큰을 쓰지 않고 시험용 토큰만 쓴다', () => {
		expect(resolveToken({ ...env, demo: true })).toBeUndefined();
		expect(resolveToken({ ...env, demo: true, demoToken: 'e2e' })).toBe('e2e');
		expect(resolveToken({ ...env, demoToken: 'e2e' })).toBe('tok');
	});
	it('앱·개발·모의면 시험용 토큰도 무시한다', () => {
		expect(resolveToken({ ...env, demo: true, demoToken: 'e2e', native: true })).toBeUndefined();
		expect(resolveToken({ ...env, demo: true, demoToken: 'e2e', dev: true })).toBeUndefined();
		expect(resolveToken({ ...env, demo: true, demoToken: 'e2e', mock: true })).toBeUndefined();
	});
});

describe('guardNavigation', () => {
	const mk = (path: string, type = 'link') => {
		const calls = { cancel: 0, assigned: [] as string[] };
		return {
			calls,
			nav: { to: { url: new URL(path, 'https://x.test') }, type, cancel: () => void calls.cancel++ },
			assign: (u: string) => void calls.assigned.push(u)
		};
	};
	afterEach(() => resetAnalyticsForTest());
	it('비콘을 싣지 않았으면 막지 않는다', () => {
		const t = mk('/azit/가람');
		guardNavigation(t.nav, t.assign);
		expect(t.calls).toEqual({ cancel: 0, assigned: [] });
	});
	it.each(['/i/ABCD-EFGH', '/I/ABCD-EFGH', '/seasons', '/azit/가람', '/info', '/privacy/x'])(
		'비콘을 실었으면 목록 밖 %s로의 이동을 막고 문서를 새로 연다',
		(path) => {
			resetAnalyticsForTest({ loaded: true });
			const t = mk(path);
			guardNavigation(t.nav, t.assign);
			expect(t.calls).toEqual({ cancel: 1, assigned: [new URL(path, 'https://x.test').href] });
		}
	);
	it('목록 안(`/`, `/privacy`) 이동과 문서를 떠나는 이동, 뒤로·앞으로는 건드리지 않는다', () => {
		resetAnalyticsForTest({ loaded: true });
		const a = mk('/?step=1');
		guardNavigation(a.nav, a.assign);
		const b = mk('/privacy');
		guardNavigation(b.nav, b.assign);
		const c = mk('/seasons', 'leave');
		guardNavigation(c.nav, c.assign);
		const d = mk('/seasons', 'popstate');
		guardNavigation(d.nav, d.assign);
		const e = { to: null, type: 'link', cancel: () => expect.unreachable() };
		guardNavigation(e, () => expect.unreachable());
		expect([a.calls, b.calls, c.calls, d.calls]).toEqual(Array.from({ length: 4 }, () => ({ cancel: 0, assigned: [] })));
	});
});

describe('leaveToNewDocument', () => {
	afterEach(() => resetAnalyticsForTest());
	it('비콘을 싣지 않았으면 열지 않는다', () => {
		expect(leaveToNewDocument('/seasons', true)).toBe(false);
	});
});
