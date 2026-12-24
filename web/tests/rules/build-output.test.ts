// 빌드 결과 검사(web-client-rules.md 1-2 "XSS 줄이기", "측정 요청"; web-client.md 1-1·1-3).
// 이 테스트는 npm run build를 직접 돌린다(약 수 초).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const web = new URL('../..', import.meta.url).pathname;
const build = join(web, 'build');
const TEST_API = 'https://api.example.test';
let headers = '';
let html = '';

beforeAll(() => {
	// 운영 빌드: 데모 플래그를 지운 환경으로 돈다(바깥 셸에 VITE_DEMO_ROUTES가 있어도). 데모 경로 /demo/*, /dev/*가 빠진 build/를 본다(frontend.md 5절).
	const env = { ...process.env };
	delete env.VITE_DEMO_ROUTES;
	env.VITE_API_BASE_URL = TEST_API; // 빌드는 https 주소를 꼭 받는다(#658). 단위 테스트가 넣은 localhost 값은 쓰지 않는다
	execFileSync('npm', ['run', '--silent', 'build'], { cwd: web, stdio: 'pipe', env });
	headers = readFileSync(join(build, '_headers'), 'utf8');
	html = readFileSync(join(build, 'index.html'), 'utf8');
}, 180_000);

function allFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((n) => {
		const p = join(dir, n);
		return statSync(p).isDirectory() ? allFiles(p) : [p];
	});
}

function cspDirectives(policy: string): Map<string, string[]> {
	return new Map(
		policy
			.split(';')
			.map((d) => d.trim().split(/\s+/))
			.filter((parts) => parts[0])
			.map(([name, ...values]) => [name ?? '', values])
	);
}

describe('빌드 결과', () => {
	it('fallback index.html이 있고 404.html은 없다(web-client.md 1-3)', () => {
		expect(existsSync(join(build, 'index.html'))).toBe(true);
		expect(existsSync(join(build, '404.html'))).toBe(false);
	});

	it('_app/404.html이 있다: 없는 /_app/* 파일은 404로 답한다(#713, web-client.md 1-3)', () => {
		expect(existsSync(join(build, '_app', '404.html'))).toBe(true);
	});

	it('_headers에 nosniff, Referrer-Policy same-origin이 있다', () => {
		expect(headers).toMatch(/^\s+X-Content-Type-Options: nosniff$/m);
		expect(headers).toMatch(/^\s+Referrer-Policy: same-origin$/m);
		expect(headers).not.toContain('__CSP__');
	});

	it('_headers CSP: connect-src는 self와 API뿐, 외부 스크립트는 비콘 하나, frame-ancestors none', () => {
		const line = /^\s+Content-Security-Policy: (.+)$/m.exec(headers)?.[1] ?? '';
		const csp = cspDirectives(line);
		expect(csp.get('connect-src')).toEqual(["'self'", TEST_API, 'https://cloudflareinsights.com']);
		const script = csp.get('script-src') ?? [];
		expect(script[0]).toBe("'self'");
		// 외부 스크립트는 방문 분석 비콘 파일 하나뿐이다(#671)
		for (const v of script.slice(1)) {
			expect(v).toMatch(/^('sha256-[A-Za-z0-9+/=]+'|https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js)$/);
		}
		expect(script.filter((v) => v.startsWith('https:'))).toEqual(['https://static.cloudflareinsights.com/beacon.min.js']);
		expect(csp.get('font-src')).toEqual(["'self'"]);
		expect(csp.get('object-src')).toEqual(["'none'"]);
		expect(csp.get('base-uri')).toEqual(["'none'"]);
		expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
		expect(line).not.toMatch(/https?:\/\/(?!api\.example\.test|cloudflareinsights\.com|static\.cloudflareinsights\.com\/beacon\.min\.js)/);
	});

	it('_headers의 스크립트 해시가 index.html meta CSP의 해시와 같다', () => {
		const hashes = (s: string) => [...s.matchAll(/'sha256-[^']+'/g)].map((m) => m[0]).sort();
		const meta = /http-equiv="content-security-policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
		expect(hashes(meta).length).toBeGreaterThan(0);
		expect(hashes(headers)).toEqual(hashes(meta));
	});

	it('모의 API(MSW)와 worker 파일이 운영 빌드에 없다', () => {
		const files = allFiles(build);
		expect(files.some((f) => f.endsWith('mockServiceWorker.js'))).toBe(false);
		const js = files.filter((f) => f.endsWith('.js'));
		for (const f of js) expect(readFileSync(f, 'utf8'), f).not.toMatch(/mockServiceWorker|virtual:msw/);
	});

	it('데모 경로(/demo/*)의 데모 코드가 운영 빌드에 없다(VITE_DEMO_ROUTES 없음)', () => {
		const js = allFiles(build).filter((f) => f.endsWith('.js'));
		expect(js.length).toBeGreaterThan(0);
		// SheetDemo.svelte에만 있는 글. 데모 부품이 묶이면 이 글이 JS에 들어간다. 운영 문구 "…로그인, 로그인 시트 열기"(#262)는 "로그인 " 뒤라 걸리지 않는다.
		for (const f of js) expect(readFileSync(f, 'utf8'), f).not.toMatch(/demo-question|(?<!로그인 )시트 열기/);
	});

	it('보고는 sendBeacon을 쓰지 않는다(credentials include 고정, web-client-auth.md 6절, #193)', () => {
		const js = allFiles(build).filter((f) => f.endsWith('.js'));
		expect(js.length).toBeGreaterThan(0);
		for (const f of js) expect(readFileSync(f, 'utf8'), f).not.toMatch(/sendBeacon/);
		// 보고 코드가 빌드에 들어 있다(위 검사가 빈 검사가 아니다)
		expect(js.some((f) => readFileSync(f, 'utf8').includes('client-reports'))).toBe(true);
	});

	it('외부 출처 스크립트·글꼴·스타일을 부르지 않는다', () => {
		expect(html).not.toMatch(/<(script|link)[^>]+(src|href)="(https?:)?\/\//);
		const css = allFiles(build).filter((f) => f.endsWith('.css'));
		for (const f of css) {
			const text = readFileSync(f, 'utf8');
			expect(text, f).not.toMatch(/url\((["']?)(https?:)?\/\//);
			// font-src 'self'라 data: 글꼴은 막힌다. 빌드가 글꼴을 파일로 두어야 한다.
			expect(text, f).not.toMatch(/url\((["']?)data:font/);
		}
	});

	it('데모 경로(/dev/*)의 화면 조각이 운영 빌드에 없다(web-client-scene.md 4절)', () => {
		// routes/dev/scene/SceneDemo.svelte의 표식. 데모 빌드(VITE_DEMO_ROUTES=1)에만 들어간다.
		const mark = 'retrospect-demo-route';
		const src = readFileSync(join(web, 'src/routes/dev/scene/SceneDemo.svelte'), 'utf8');
		expect(src, '표식이 데모 화면에 있어야 이 검사가 뜻을 가진다').toContain(mark);
		// 가짜 카카오 화면(#30, routes/dev/kakao/KakaoDemo.svelte)도 같은 표식을 쓴다
		expect(readFileSync(join(web, 'src/routes/dev/kakao/KakaoDemo.svelte'), 'utf8')).toContain(mark);
		for (const f of allFiles(build).filter((n) => /\.(js|html)$/.test(n))) {
			expect(readFileSync(f, 'utf8'), f).not.toContain(mark);
		}
	});
});
