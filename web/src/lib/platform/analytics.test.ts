// 방문 분석 비콘(#671): 초대 경로에서는 싣지 않고, 화면 이동 보고(spa)를 끈다.
import { describe, expect, it } from 'vitest';
import { beaconAttrs, shouldLoadBeacon } from './analytics';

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
