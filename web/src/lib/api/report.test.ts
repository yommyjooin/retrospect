// lib/api/report.ts 단위 테스트(#193). 계약 contracts/client-reports.md "거르기"·"상한"의 예와 웹 쪽 묶기·보내기.
import { afterEach, describe as group, expect, it, vi } from 'vitest';
import {
	MAX_BODY_BYTES,
	MAX_ITEMS,
	byteLength,
	cut,
	flushReports,
	fromExtension,
	packBodies,
	reportApiFailure,
	reportError,
	reportPageView,
	reportVital,
	resetReportsForTest,
	routeTemplate,
	scrub,
	startReports,
	type ReportBody,
	type ReportItem
} from './report';

const ORIGIN = 'https://retro.dogu.im';

group('scrub (계약 "거르기")', () => {
	it('번호·인증번호·초대 코드·Bearer 값을 표식으로 바꾼다', () => {
		expect(scrub('01012345678 123456 K7MQ-XP2R k7mqxp2r Bearer abc.def', ORIGIN)).toBe(
			'<n> <n> <code> <code> Bearer <t>'
		);
	});

	it('21글자 넘는 영문·숫자 토큰은 <t>, 영문만이면 그대로', () => {
		expect(scrub('tok Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Ji1 end', ORIGIN)).toBe('tok <t> end');
		expect(scrub('abcdefghijklmnopqrstuvwxyz', ORIGIN)).toBe('abcdefghijklmnopqrstuvwxyz');
	});

	it('우리 빌드 파일 주소는 줄·열과 함께 남기고 쿼리·해시를 지운다', () => {
		expect(scrub('at https://retro.dogu.im/_app/immutable/chunks/A1b2C3d4.js:1:23456', ORIGIN)).toBe(
			'at https://retro.dogu.im/_app/immutable/chunks/A1b2C3d4.js:1:23456'
		);
		expect(scrub('https://retro.dogu.im/_app/x.js?v=K7MQXP2R#h:3:4', ORIGIN)).toBe(
			'https://retro.dogu.im/_app/x.js:3:4'
		);
	});

	it('우리 페이지 주소는 <self>, 남의 주소는 <other>(위치는 남긴다)', () => {
		expect(scrub('https://retro.dogu.im/i/K7MQ-XP2R:12:3', ORIGIN)).toBe('<self>:12:3');
		expect(scrub('(https://evil.example/x.js:3:4)', ORIGIN)).toBe('(<other>:3:4)');
		expect(scrub('see https://retro.dogu.im/i/K7MQ-XP2R?x=1 now', ORIGIN)).toBe('see <self> now');
	});

	it('주소 밖의 /i/·/invites/ 뒤 조각은 <code>', () => {
		expect(scrub('GET /invites/zz9 failed /i/abc/write', ORIGIN)).toBe('GET /invites/<code> failed /i/<code>/write');
	});

	it('유니코드 십진 숫자 4개 이상은 <n>, 3개는 그대로', () => {
		expect(scrub('010 ١٢٣٤ 123', ORIGIN)).toBe('010 <n> 123');
	});

	it('확장 프로그램 오류를 알아본다(대소문자 구분 없이)', () => {
		expect(fromExtension('', 'at Chrome-Extension://abc/x.js')).toBe(true);
		expect(fromExtension('boom', 'at https://retro.dogu.im/_app/x.js')).toBe(false);
	});
});

group('cut·routeTemplate', () => {
	it('코드 포인트로 자른다', () => {
		expect(cut('가나다', 2)).toBe('가나');
		expect(cut('😀😀😀', 2)).toBe('😀😀');
		expect(cut('abc', 3)).toBe('abc');
	});

	it('경로 틀: null은 unknown, 그룹 폴더는 뺀다', () => {
		expect(routeTemplate(null)).toBe('unknown');
		expect(routeTemplate('/i/[code]')).toBe('/i/[code]');
		expect(routeTemplate('/(app)/more/delete')).toBe('/more/delete');
		expect(routeTemplate('/(app)')).toBe('/');
	});
});

group('packBodies (계약 "상한")', () => {
	const head = { platform: 'web', build: 'a1b2c3d' } as const;

	it('항목 20개마다 요청을 나눈다', () => {
		const items: ReportItem[] = Array.from({ length: 45 }, () => ({
			type: 'page_view',
			route: '/'
		}));
		const bodies = packBodies(head, items);
		expect(bodies.map((b) => b.items.length)).toEqual([MAX_ITEMS, MAX_ITEMS, 5]);
	});

	it('요청마다 16384바이트 이하, 긴 오류도 버리지 않는다', () => {
		const big: ReportItem = {
			type: 'error',
			route: '/',
			source: 'onerror',
			message: '가'.repeat(500),
			stack: '라'.repeat(4096)
		};
		const bodies = packBodies(head, [big, big, big]);
		expect(bodies).toHaveLength(3);
		for (const b of bodies) expect(byteLength(b)).toBeLessThanOrEqual(MAX_BODY_BYTES);
	});

	it('혼자서도 넘치는 항목은 스택을 줄여 넣는다', () => {
		const huge: ReportItem = {
			type: 'error',
			route: '/',
			source: 'onerror',
			message: 'x',
			stack: '😀'.repeat(4096)
		};
		const [b] = packBodies(head, [huge]);
		expect(b).toBeDefined();
		expect(byteLength(b)).toBeLessThanOrEqual(MAX_BODY_BYTES);
	});
});

group('모으기와 보내기', () => {
	afterEach(() => resetReportsForTest());

	function setup(signed: boolean | null = false) {
		const sent: { url: string; init: RequestInit; body: ReportBody }[] = [];
		const fake = vi.fn((url: string, init?: RequestInit) => {
			const i = init ?? {};
			sent.push({ url, init: i, body: JSON.parse(i.body as string) as ReportBody });
			return Promise.resolve(new Response(null, { status: 204 }));
		});
		startReports({
			build: '1765000000000',
			baseUrl: 'https://api.example/',
			signedIn: () => signed,
			origin: ORIGIN,
			fetch: fake as unknown as typeof globalThis.fetch
		});
		return sent;
	}

	it('keepalive·credentials omit·text/plain로 /client-reports에 보낸다', () => {
		const sent = setup();
		reportPageView('/i/[code]', '/i/K7MQ-XP2R');
		flushReports();
		expect(sent).toHaveLength(1);
		const [s] = sent;
		expect(s?.url).toBe('https://api.example/client-reports');
		expect(s?.init).toMatchObject({
			method: 'POST',
			keepalive: true,
			credentials: 'omit'
		});
		expect(new Headers(s?.init.headers).get('Content-Type')).toMatch(/^text\/plain/);
		expect(new Headers(s?.init.headers).has('X-Client')).toBe(false);
		expect(s?.body).toEqual({
			platform: 'web',
			build: '1765000000000',
			signed_in: false,
			items: [{ type: 'page_view', route: '/i/[code]' }]
		});
		expect(JSON.stringify(s?.body)).not.toContain('K7MQ');
	});

	it('보낸 것은 다시 보내지 않고, 모은 것이 없으면 요청이 없다', () => {
		const sent = setup();
		reportPageView('/', '/');
		flushReports();
		flushReports();
		expect(sent).toHaveLength(1);
	});

	it('로그인 상태를 모르면 signed_in을 넣지 않는다. build 모양이 틀리면 unknown', () => {
		const sent: ReportBody[] = [];
		startReports({
			build: 'bad build!',
			baseUrl: 'https://api.example',
			signedIn: () => null,
			origin: ORIGIN,
			fetch: ((_u: string, i?: RequestInit) => {
				sent.push(JSON.parse(i?.body as string) as ReportBody);
				return Promise.resolve(new Response(null, { status: 204 }));
			}) as unknown as typeof globalThis.fetch
		});
		reportPageView('/', '/');
		flushReports();
		expect(sent[0]).toEqual({
			platform: 'web',
			build: 'unknown',
			items: [{ type: 'page_view', route: '/' }]
		});
	});

	it('같은 화면(같은 주소)은 한 번, 다른 화면은 차례대로', () => {
		const sent = setup();
		reportPageView('/', '/');
		reportPageView('/', '/');
		reportPageView('/i/[code]', '/i/A');
		reportPageView(null, '/zebra');
		flushReports();
		expect(sent[0]?.body.items).toEqual([
			{ type: 'page_view', route: '/' },
			{ type: 'page_view', route: '/i/[code]' },
			{ type: 'page_view', route: 'unknown' }
		]);
	});

	it('첫 화면 전에 생긴 지표·오류는 첫 화면의 경로 틀을 쓴다', () => {
		const sent = setup();
		reportVital('TTFB', 120);
		reportApiFailure('/invites/{code}', 503, '0123456789abcdef0123456789abcdef');
		reportPageView('/i/[code]', '/i/A');
		reportPageView('/', '/');
		reportVital('LCP', 900);
		reportVital('CLS', 0.01);
		flushReports();
		expect(sent[0]?.body.items).toEqual([
			{ type: 'web_vital', route: '/i/[code]', name: 'TTFB', value: 120 },
			{
				type: 'error',
				route: '/i/[code]',
				source: 'api',
				api_route: '/invites/{code}',
				status: 503,
				request_id: '0123456789abcdef0123456789abcdef'
			},
			{ type: 'page_view', route: '/i/[code]' },
			{ type: 'page_view', route: '/' },
			{ type: 'web_vital', route: '/i/[code]', name: 'LCP', value: 900 },
			{ type: 'web_vital', route: '/', name: 'CLS', value: 0.01 }
		]);
	});

	it('범위 밖 지표 값은 보내지 않는다', () => {
		const sent = setup();
		reportPageView('/', '/');
		reportVital('LCP', -1);
		reportVital('LCP', Number.NaN);
		reportVital('LCP', 3_600_001);
		flushReports();
		expect(sent[0]?.body.items).toEqual([{ type: 'page_view', route: '/' }]);
	});

	it('request_id 모양이 틀리면 뺀다', () => {
		const sent = setup();
		reportPageView('/', '/');
		reportApiFailure('/auth/me', 0, null);
		reportApiFailure('/seasons', 502, 'not-an-id');
		flushReports();
		const errs = sent[0]?.body.items.filter((i) => i.type === 'error') ?? [];
		expect(errs.every((e) => !('request_id' in e))).toBe(true);
	});

	it('오류는 걸러 보내고, 같은 오류는 한 번, 페이지마다 10개까지', () => {
		const sent = setup();
		reportPageView('/i/[code]', '/i/A');
		reportError('onerror', {
			message: 'boom 01012345678',
			stack: 'Error: boom\n at https://retro.dogu.im/i/K7MQ-XP2R:1:2'
		});
		reportError('onerror', {
			message: 'boom 01012345678',
			stack: 'Error: boom\n at https://retro.dogu.im/i/K7MQ-XP2R:1:2'
		});
		for (let i = 0; i < 15; i += 1)
			reportError('unhandledrejection', {
				message: `r${'x'.repeat(i)}`,
				stack: ''
			});
		flushReports();
		const errs = sent.flatMap((s) => s.body.items).filter((i) => i.type === 'error');
		expect(errs).toHaveLength(10);
		expect(errs[0]).toEqual({
			type: 'error',
			route: '/i/[code]',
			source: 'onerror',
			message: 'boom <n>',
			stack: 'Error: boom\n at <self>:1:2'
		});
	});

	it('확장 프로그램 오류는 보내지 않는다', () => {
		const sent = setup();
		reportPageView('/', '/');
		reportError('onerror', {
			message: 'x',
			stack: 'at chrome-extension://abc/x.js:1:1'
		});
		flushReports();
		expect(sent[0]?.body.items).toEqual([{ type: 'page_view', route: '/' }]);
	});

	it('handleError는 그 오류의 경로 틀을 쓴다. 메시지 500·스택 4096글자에서 자른다', () => {
		const sent = setup();
		reportPageView('/', '/');
		reportError('handle_error', { message: '가'.repeat(600), stack: '나'.repeat(5000) }, '/i/[code]');
		flushReports();
		const e = sent[0]?.body.items[1] as {
			route: string;
			message: string;
			stack: string;
		};
		expect(e.route).toBe('/i/[code]');
		expect([...e.message]).toHaveLength(500);
		expect([...e.stack]).toHaveLength(4096);
	});

	it('항목이 20개 모이면 떠나기 전에도 보낸다', () => {
		const sent = setup();
		for (let i = 0; i < MAX_ITEMS; i += 1) reportPageView('/', `/${i}`);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.body.items).toHaveLength(MAX_ITEMS);
	});

	it('설정 전에는 보내지 않고 모아 둔다', () => {
		reportPageView('/', '/');
		flushReports();
		const sent = setup();
		flushReports();
		expect(sent).toHaveLength(1);
	});
});
