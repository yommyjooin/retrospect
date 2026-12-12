// 시즌 탭의 주소는 `/seasons`다(이슈 #260 PM 정리 1). 클라이언트 보고의 경로 틀(WEB_ROUTES = web/src/routes의 라우트 id)에 `/seasons`가 든다.
// 명세: 이슈 #260 PM 정리 1, contracts/client-reports.md "경로 틀"(라우트 id 정의: `+page.svelte`가 있는 폴더, 그룹 `(…)` 폴더 이름을 뺀 것).
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROUTES_DIR = join(import.meta.dirname, '..', '..', '..', 'src', 'routes');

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

describe('season tab route (#260)', () => {
	it('season_tab_has_its_own_route_at_seasons', () => {
		expect(routeIds(ROUTES_DIR)).toContain('/seasons');
	});

	it('season_creation_route_is_still_seasons_new', () => {
		expect(routeIds(ROUTES_DIR)).toContain('/seasons/new');
	});
});
