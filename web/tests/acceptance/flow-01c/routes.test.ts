// 웹 첫 주소 화면은 새 경로를 만들지 않는다: 처음 온 사람의 첫 화면·코드로 들어가기 화면은 모두 `/`다.
// 그래서 클라이언트 보고의 경로 틀 목록(WEB_ROUTES = web/src/routes의 라우트 id)이 바뀌지 않는다.
// 명세: docs/design/flows/01-entry.md 1-C 화면 순서 6("새 경로를 만들지 않는다"), "클라이언트 보고"("새 경로가 없다. WEB_ROUTES의 "/" 그대로"),
// docs/product/requirements/landing.md 수용 기준 "오류" 마지막 줄, contracts/client-reports.md "경로 틀"(라우트 id 정의).
// 다른 기능이 경로를 더하면 이 목록을 그 기능의 인수 테스트 작업에서 고친다(acceptance-change).
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROUTES_DIR = join(import.meta.dirname, '..', '..', '..', 'src', 'routes');

/** #211 시작 때(2026-12-10, main 56d9ffa)의 라우트 id */
const ROUTE_IDS_BEFORE_211 = [
	'/',
	'/auth/kakao',
	'/azit', // #489 내 아지트 탭
	'/azit/[nickname]', // #501 남의 아지트 방 화면
	'/azit/[nickname]/[code]', // #501 남의 아지트 시즌 안 화면
	'/demo/sheet',
	'/dev/kakao',
	'/dev/scene',
	'/diary', // #281 다이어리
	'/diary/[seasonId]', // #480 다이어리 시즌 안 화면
	'/i/[code]',
	'/i/[code]/manage',
	'/more', // #283 더보기
	'/more/delete',
	'/more/profile', // #487 프로필 수정(12-17: #283 /more/nickname과 얼굴 바꾸기를 합침, 옛 주소는 두지 않는다)
	'/privacy', // #120 개인정보 처리방침
	// #260 시즌 탭(이슈 #260 PM 정리 17)
	'/seasons',
	'/seasons/new'
];

/** contracts/client-reports.md: `+page.svelte`가 있는 폴더, 그룹 `(…)` 폴더 이름을 뺀 것 */
function routeIds(dir: string): string[] {
	const out: string[] = [];
	const walk = (d: string) => {
		for (const name of readdirSync(d)) {
			const p = join(d, name);
			if (statSync(p).isDirectory()) walk(p);
			else if (name === '+page.svelte') {
				const parts = relative(dir, d)
					.split(sep)
					.filter((s) => s !== '' && !/^\(.*\)$/.test(s));
				out.push(`/${parts.join('/')}`);
			}
		}
	};
	walk(dir);
	return [...new Set(out)].sort();
}

describe('web first address adds no route (#211)', () => {
	it('web_routes_are_unchanged_by_the_first_address_screen', () => {
		expect(routeIds(ROUTES_DIR)).toEqual([...ROUTE_IDS_BEFORE_211].sort());
	});

	it('no_login_landing_or_code_route_exists_besides_root', () => {
		// 경로 매개변수 이름([code])은 빼고 본다
		const ids = routeIds(ROUTES_DIR).map((id) => id.replace(/\[[^\]]+\]/g, '[]'));
		expect(ids.filter((id) => /login|landing|welcome|start|signin|sign-in|code|enter|join/i.test(id))).toEqual([]);
	});
});
