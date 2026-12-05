// CI가 인수 테스트를 조용히 건너뛰지 않는다(#87, #88, frontend.md 5절).
// npm run test(Node)는 장면 인수 테스트(tests/acceptance/scene)를 돌리고, 부품 인수 테스트(tests/acceptance/ui, 브라우저)는 돌리지 않는다.
// 부품 인수 테스트는 npm run test:acceptance가, tests/acceptance의 *.e2e.ts는 web-e2e 작업이 돈다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ci = readFileSync(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');

/** ci.yml에서 작업 하나의 본문(다음 작업 머리 전까지). */
function job(name: string): string {
	const start = ci.indexOf(`\n  ${name}:\n`);
	expect(start, `${name} 작업이 없다`).toBeGreaterThan(-1);
	const rest = ci.slice(start + 1);
	const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
	return next === -1 ? rest : rest.slice(0, next + 1);
}

describe('CI가 인수 테스트를 돌린다', () => {
	it('npm run test(vite.config.ts)는 장면 인수 테스트만 넣고 부품(ui) 인수 테스트는 넣지 않는다', () => {
		const vite = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
		const include = /include: \[([^\]]*)\]/.exec(vite)?.[1] ?? '';
		expect(include).toContain('tests/rules');
		expect(include).toContain("'tests/acceptance/scene/**/*.test.ts'");
		// acceptance가 나오는 항목은 scene 하나뿐이다(tests/acceptance/** 같은 넓은 패턴이면 ui가 Node에서 돈다)
		const acceptance = [...include.matchAll(/'([^']*acceptance[^']*)'/g)].map((m) => m[1]);
		expect(acceptance).toEqual(['tests/acceptance/scene/**/*.test.ts']);
		const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
			scripts: Record<string, string>;
		};
		expect(pkg.scripts['test:acceptance']).toContain('tests/acceptance/ui/vitest.config.ts');
	});

	it('web 작업이 두 인수 테스트가 대상에 있는지 확인한다', () => {
		const web = job('web');
		expect(web).toMatch(/npx vitest list --filesOnly\)"/);
		expect(web).toContain("grep 'tests/acceptance/scene/'");
		expect(web).toMatch(/npx vitest list --filesOnly --config tests\/acceptance\/ui\/vitest.config.ts \| grep 'tests\/acceptance\/ui\/'/);
		expect(web).toMatch(/run: npm run test$/m);
	});

	it('web 작업이 브라우저를 설치하고 npm run test:acceptance를 돈다', () => {
		const web = job('web');
		expect(web).toMatch(/playwright install --with-deps chromium/);
		expect(web).toMatch(/run: npm run test:acceptance/);
	});

	it('web-e2e 작업의 playwright가 tests/acceptance의 *.e2e.ts를 줍는다', () => {
		const e2e = job('web-e2e');
		expect(e2e).toMatch(/npx playwright test --project=chromium-360 --project=chromium-390$/m);
		expect(e2e).toContain("grep 'acceptance/scene/scene.e2e.ts'");
		expect(e2e).toContain("grep 'acceptance/ui/sheet.e2e.ts'");
		// 흐름 01(#89) 여섯 파일
		const flow01 = /for f in ([\w -]+); do\n\s+echo "\$list" \| grep "acceptance\/flow-01\/\$f\.e2e\.ts" > \/dev\/null\n\s+done/.exec(e2e);
		expect(flow01?.[1]?.split(' ').sort()).toEqual(
			['entry', 'login-errors', 'login-hang', 'principles', 'privacy', 'write']
		);
		const pw = readFileSync(new URL('../../playwright.config.ts', import.meta.url), 'utf8');
		expect(pw).toContain("'acceptance/**/*.e2e.ts'");
		expect(pw).toMatch(/VITE_DEMO_ROUTES: '1'/);
	});
});
