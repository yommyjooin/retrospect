import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { msw } from 'msw/vite';
import { defineConfig } from 'vitest/config';

// 웹은 adapter-static SPA다(docs/architecture/web-client.md 1-1, ADR 0009).
// fallback 한 장(index.html)이 모든 경로를 연다. prerender는 쓰지 않는다.
export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: 'index.html' })
		}),
		// 모의 API worker는 개발 서버에서만 준다. 운영 빌드는 virtual:msw를 import하지 않아 worker를 내보내지 않는다.
		msw()
	],
	test: {
		expect: { requireAssertions: true },
		environment: 'node',
		include: ['src/**/*.{test,spec}.ts', 'tests/rules/**/*.test.ts'],
		// Playwright(tests/e2e, tests/acceptance의 *.e2e.ts)는 npm run test:e2e가 돌린다.
		// ESLint를 여러 번 띄우는 테스트가 있다.
		testTimeout: 30_000
	}
});
