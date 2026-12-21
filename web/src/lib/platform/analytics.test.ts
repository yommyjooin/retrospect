// 방문 분석 비콘(#671): 초대 경로에서는 싣지 않고, 화면 이동 보고(spa)를 끈다.
import { describe, expect, it } from 'vitest';
import { afterEach } from 'vitest';
import { beaconAttrs, setBeaconLoadedForTest, guardInviteNavigation, resolveToken, shouldLoadBeacon, type EnvInput } from './analytics';

const base = { token: 'tok', pathname: '/seasons', referrer: '', skip: false };

describe('shouldLoadBeacon', () => {
	it('일반 화면에서는 싣는다', () => {
		expect(shouldLoadBeacon(base)).toBe(true);
		expect(shouldLoadBeacon({ ...base, pathname: '/' })).toBe(true);
	});
	it.each(['/i/7K3M-Q9TD', '/i/7K3M-Q9TD/manage', '/i/', '/i'])('초대 경로 %s에서는 싣지 않는다', (pathname) => {
		expect(shouldLoadBeacon({ ...base, pathname })).toBe(false);
	});
	it('/i로 시작하는 다른 경로는 초대 경로가 아니다', () => {
		expect(shouldLoadBeacon({ ...base, pathname: '/info' })).toBe(true);
	});
	it('앞 화면이 초대 경로이면 싣지 않는다(referrer로 코드가 나가지 않게)', () => {
		expect(shouldLoadBeacon({ ...base, referrer: 'https://retrospect.dogu.im/i/7K3M-Q9TD' })).toBe(false);
		expect(shouldLoadBeacon({ ...base, referrer: 'https://kakao.example/x' })).toBe(true);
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

describe('초대 경로 대소문자', () => {
	it('/I/CODE도 초대 경로다', () => {
		expect(shouldLoadBeacon({ ...base, pathname: '/I/7K3M-Q9TD' })).toBe(false);
		expect(shouldLoadBeacon({ ...base, referrer: 'https://x.test/I/ABCD' })).toBe(false);
	});
});

describe('guardInviteNavigation', () => {
	const mk = (path: string, type = 'link') => {
		const calls = { cancel: 0, assigned: [] as string[] };
		return {
			calls,
			nav: { to: { url: new URL(path, 'https://x.test') }, type, cancel: () => void calls.cancel++ },
			assign: (u: string) => void calls.assigned.push(u)
		};
	};
	it('비콘을 싣지 않았으면 아무것도 하지 않는다', () => {
		const t = mk('/i/ABCD');
		guardInviteNavigation(t.nav, t.assign);
		expect(t.calls).toEqual({ cancel: 0, assigned: [] });
	});
	it('비콘을 실었으면 초대 경로 이동을 막고 문서를 새로 연다', () => {
		setBeaconLoadedForTest(true);
		const t = mk('/i/ABCD-EFGH');
		guardInviteNavigation(t.nav, t.assign);
		expect(t.calls).toEqual({ cancel: 1, assigned: ['https://x.test/i/ABCD-EFGH'] });
	});
	it('대소문자가 달라도 막는다', () => {
		setBeaconLoadedForTest(true);
		const t = mk('/I/ABCD-EFGH');
		guardInviteNavigation(t.nav, t.assign);
		expect(t.calls.cancel).toBe(1);
	});
	it('초대 경로가 아니거나 문서를 떠나는 이동이면 건드리지 않는다', () => {
		setBeaconLoadedForTest(true);
		const a = mk('/seasons');
		guardInviteNavigation(a.nav, a.assign);
		const b = mk('/i/ABCD', 'leave');
		guardInviteNavigation(b.nav, b.assign);
		const c = { to: null, type: 'link', cancel: () => expect.unreachable() };
		guardInviteNavigation(c, () => expect.unreachable());
		expect([a.calls, b.calls]).toEqual([
			{ cancel: 0, assigned: [] },
			{ cancel: 0, assigned: [] }
		]);
	});
	afterEach(() => setBeaconLoadedForTest(false));
});
