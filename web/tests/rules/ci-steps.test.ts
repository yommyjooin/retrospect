// CI가 인수 테스트를 조용히 건너뛰지 않는다(#87). npm run test는 Node 환경이라 tests/acceptance(브라우저)를 돌리지 않는다.
// 그래서 CI 웹 작업이 npm run test:acceptance를, web-e2e 작업이 tests/acceptance의 *.e2e.ts를 돌리는지 본다.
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
	it('npm run test(vite.config.ts)는 tests/acceptance를 포함하지 않는다: 따로 돌아야 한다', () => {
		const vite = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
		const include = /include: \[([^\]]*)\]/.exec(vite)?.[1] ?? '';
		expect(include).toContain('tests/rules');
		expect(include).not.toContain('acceptance');
		const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
			scripts: Record<string, string>;
		};
		expect(pkg.scripts['test:acceptance']).toContain('tests/acceptance/ui/vitest.config.ts');
	});

	it('web 작업이 브라우저를 설치하고 npm run test:acceptance를 돈다', () => {
		const web = job('web');
		expect(web).toMatch(/playwright install --with-deps chromium/);
		expect(web).toMatch(/run: npm run test:acceptance/);
	});

	it('web-e2e 작업의 playwright가 tests/acceptance의 *.e2e.ts를 줍는다', () => {
		expect(job('web-e2e')).toMatch(/npx playwright test --project=chromium-360 --project=chromium-390/);
		const pw = readFileSync(new URL('../../playwright.config.ts', import.meta.url), 'utf8');
		expect(pw).toContain("'acceptance/**/*.e2e.ts'");
		expect(pw).toMatch(/VITE_DEMO_ROUTES: '1'/);
	});
});
