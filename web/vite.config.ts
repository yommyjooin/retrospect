import { execFileSync } from 'node:child_process';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { msw } from 'msw/vite';
import { loadEnv } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { directives } from './csp.config.js';

/** csp.config.js는 JS라 값이 string[]이다. SvelteKit의 지시어 타입으로 본다. */
type KitConfig = NonNullable<Parameters<typeof sveltekit>[0]>;
type CspDirectives = NonNullable<NonNullable<KitConfig['csp']>['directives']>;

// 빌드 id는 client-reports 계약의 build 모양(커밋 해시 7글자)이어야 한다. git을 못 읽으면 "unknown"이다.
function commitHash(): string {
	try {
		return execFileSync('git', ['rev-parse', 'HEAD'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		})
			.trim()
			.slice(0, 7); // --short=7는 8글자 이상을 줄 수 있어 앞 7글자를 자른다
	} catch {
		return 'unknown';
	}
}

// 웹은 adapter-static SPA다(docs/architecture/web-client.md 1-1, ADR 0009).
// fallback 한 장(index.html)이 모든 경로를 연다. prerender는 쓰지 않는다.
export default defineConfig(({ command, mode }) => {
	// 개발 서버만: 로컬 API 주소와 Vite HMR 웹소켓을 connect-src에 더한다. 빌드 CSP는 csp.config.js 그대로다.
	const dev = command === 'serve';
	const env = loadEnv(mode, import.meta.dirname, 'VITE_');
	// 데모 경로(/demo/*, /dev/*)는 VITE_DEMO_ROUTES=1 빌드에만 들어간다(web-client-scene.md 4절). 그 빌드는 build-demo/에 낸다.
	// 그래서 운영 배포 폴더 build/에는 데모 빌드가 섞이지 않는다.
	const demo = env.VITE_DEMO_ROUTES === '1';
	const devConnect = dev
		? ['ws:', ...(env.VITE_API_BASE_URL ? [new URL(env.VITE_API_BASE_URL).origin] : [])]
		: [];
	return {
		plugins: [
			sveltekit({
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter({
					fallback: 'index.html',
					pages: demo ? 'build-demo' : 'build',
					assets: demo ? 'build-demo' : 'build'
				}),
				version: { name: commitHash() },
				// mode 'hash': fallback index.html의 시작 스크립트 해시를 meta CSP에 넣는다.
				csp: {
					mode: 'hash',
					directives: {
						...directives,
						'connect-src': [...(directives['connect-src'] ?? []), ...devConnect]
					} as CspDirectives
				}
			}),
			// 모의 API worker는 개발 서버에서만 준다. 운영 빌드는 virtual:msw를 import하지 않아 worker를 내보내지 않는다.
			msw()
		],
		build: {
			// 작은 글꼴 조각도 data: URL로 넣지 않고 파일로 둔다(CSP font-src 'self').
			assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined)
		},
		test: {
			expect: { requireAssertions: true },
			environment: 'node',
			// 모의 API 핸들러는 API 기본 주소(API_BASE_URL)로 맞춘다(#450). 테스트의 API 주소를 개발 기본값과 같게 고정한다.
			env: { VITE_API_BASE_URL: 'http://localhost:8080' },
			include: ['src/**/*.{test,spec}.ts', 'tests/rules/**/*.test.ts', 'tests/acceptance/**/*.test.ts'],
			// tests/acceptance/ui는 브라우저 인수 테스트(Vitest browser mode)라 Node에서 돌지 않는다. npm run test:acceptance가 돌린다.
			exclude: [...configDefaults.exclude, 'tests/acceptance/ui/**'],
			// Playwright(tests/e2e, tests/acceptance의 *.e2e.ts)는 npm run test:e2e가 돌린다.
			// ESLint를 여러 번 띄우는 테스트가 있다.
			testTimeout: 30_000
		}
	};
});
