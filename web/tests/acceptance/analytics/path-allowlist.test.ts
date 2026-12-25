// 방문 분석 비콘은 실어도 되는 경로 목록에 있는 문서에서만 싣는다(이슈 #787, PM 확정 12-26 2차: `/`와 `/privacy`).
// 모든 라우트를 폴더에서 읽는다. 새 라우트를 더하면 저절로 이 시험에 들고, 목록에 없으면 실리지 않아야 한다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { shouldLoadBeacon } from '../../../src/lib/platform/analytics';
import { ALLOWED_PATHS, allRoutes } from './routes';

const loads = (pathname: string) => shouldLoadBeacon({ token: 'tok', pathname, referrer: '', skip: false });
const routes = allRoutes();
const withParam = routes.filter((r) => r.hasParam);
const isAllowed = (path: string) => (ALLOWED_PATHS as readonly string[]).includes(path);
/** 값 자리에 넣을 것: 초대 코드, 닉네임(그대로·인코딩), uuid, 목록에 있는 말과 같은 닉네임 */
const VALUES = [
	'7K3M-Q9TD',
	'가람',
	encodeURIComponent('포근한 털모자'),
	'0b0e2a56-6c0c-4a5e-9d6e-1f1f1f1f1f1f',
	'new',
	'azit',
	'profile'
];
/** 같은 화면이 열리거나 열릴 수 있는 다른 모양 */
const shapes = (p: string) => [p, `${p}/`, p.toUpperCase(), `${p.toUpperCase()}/`];

describe('beacon path allowlist', () => {
	it('the_route_reader_finds_the_routes_known_to_carry_a_value', () => {
		// 폴더 읽기가 비면 아래 시험이 아무것도 보지 않고 통과한다. 아는 라우트가 들었는지 먼저 본다
		expect(withParam.map((r) => r.id)).toEqual(
			expect.arrayContaining(['/i/[code]', '/i/[code]/manage', '/azit/[nickname]', '/azit/[nickname]/[code]', '/diary/[seasonId]'])
		);
		expect(routes.map((r) => r.id)).toEqual(expect.arrayContaining(['/', '/seasons', '/auth/kakao']));
	});

	it('no_route_with_a_parameter_ever_loads_the_beacon', () => {
		const leaked = withParam.flatMap((r) => VALUES.flatMap((v) => shapes(r.fill(v)))).filter(loads);
		expect(leaked).toEqual([]);
	});

	it('every_fixed_route_outside_the_list_does_not_load_the_beacon', () => {
		const outside = routes.filter((r) => !r.hasParam && !isAllowed(r.id)).map((r) => r.id);
		expect(outside).toEqual(expect.arrayContaining(['/auth/kakao', '/seasons', '/azit', '/diary', '/more']));
		expect(outside.flatMap(shapes).filter(loads)).toEqual([]);
	});

	// `/`는 화면을 보고 정하므로 allowlist.e2e.ts가 본다
	it('privacy_path_loads_the_beacon', () => {
		expect(loads('/privacy')).toBe(true);
	});

	it.each([
		['unknown', '/info'],
		['starts_like_a_listed_path', '/privacyx'],
		['unknown_below_a_listed_path', '/privacy/unknown'],
		['invite_without_code', '/i'],
		['encoded_invite_prefix', '/%69/7K3M-Q9TD'],
		['double_slash', '//azit/7K3M-Q9TD'],
		['empty', '']
	])('path_%s_does_not_load_the_beacon', (_id, path) => {
		expect(loads(path)).toBe(false);
	});

	it('any_extra_segment_below_a_listed_path_does_not_load_the_beacon', () => {
		const segment = fc.string({ minLength: 1, maxLength: 20 }).map(encodeSegment).filter((s) => s !== '');
		fc.assert(
			fc.property(fc.constantFrom(...ALLOWED_PATHS), segment, fc.boolean(), (base, s, slash) => {
				const path = `${base === '/' ? '' : base}/${s}`;
				fc.pre(!isAllowed(path.toLowerCase()));
				expect(loads(slash ? `${path}/` : path)).toBe(false);
			})
		);
	});
});

/** 브라우저 pathname에 나올 수 있는 한 조각으로 바꾼다. `.`·`..`는 URL이 지워 조각으로 남지 않는다 */
function encodeSegment(s: string): string {
	const e = encodeURIComponent(s.toWellFormed());
	return e === '.' || e === '..' ? '' : e;
}
