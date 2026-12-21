// 빌드 뒤에 build/_headers(데모 빌드는 build-demo/_headers)의 CSP 줄을 채운다(web-client-auth.md 2-5 2).
// SvelteKit이 index.html meta CSP에 넣은 시작 스크립트 해시를 읽어 같은 해시를 헤더에도 넣는다.
// 해시나 자리표시자를 찾지 못하면 실패한다(빌드가 실패해야 CSP 없는 배포를 막는다).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { apiOrigin, buildDirectives, headerOnly, serialize } from '../csp.config.js';

// 데모 빌드(VITE_DEMO_ROUTES=1)는 build-demo/에 나온다(vite.config.ts).
const outDir = process.env.VITE_DEMO_ROUTES === '1' ? 'build-demo' : 'build';
const build = fileURLToPath(new URL(`../${outDir}/`, import.meta.url));
const html = readFileSync(`${build}index.html`, 'utf8');
const meta = /<meta http-equiv="content-security-policy" content="([^"]+)">/.exec(html);
if (!meta?.[1]) throw new Error('index.html에 CSP meta가 없다');
const hashes = [...meta[1].matchAll(/'(sha256-[^']+)'/g)].map((m) => m[1] ?? '');
if (hashes.length === 0) throw new Error('CSP meta에 시작 스크립트 해시가 없다');

// vite build와 같은 값: 셸 환경 변수가 .env 파일보다 앞선다.
const env = loadEnv('production', fileURLToPath(new URL('..', import.meta.url)), 'VITE_');
const directives = buildDirectives(apiOrigin(env.VITE_API_BASE_URL));
const csp = serialize({
	...directives,
	'script-src': [...(directives['script-src'] ?? []), ...hashes],
	...headerOnly
});
const path = `${build}_headers`;
const src = readFileSync(path, 'utf8');
if (!src.includes('__CSP__')) throw new Error('build/_headers에 __CSP__ 자리가 없다');
writeFileSync(path, src.replace('__CSP__', csp));
console.log(`_headers CSP: ${csp}`);
