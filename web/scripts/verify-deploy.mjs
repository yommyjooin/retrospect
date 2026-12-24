// 올린 뒤 확인(docs/ops/deploy.md 11-1, #713). 빌드 폴더의 모든 JS·CSS가 그 주소에서 바른 파일로 오는지 본다.
// 쓰는 법: node scripts/verify-deploy.mjs <기본 주소> [빌드 폴더(기본 build)]
// 순서: 먼저 배포별 주소(https://<해시>.<프로젝트>.pages.dev)로, 통과하면 운영 주소로 한다.
// 운영 주소는 /_app/version.json이 이 빌드 것일 때만 파일을 요청한다(옛 배포가 아직 답하는 때 요청이 틀린 답을 캐시에 채우는 일을 막는다).
// 이 빌드에 없는 이름은 요청하지 않는다.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 빌드 폴더 안 `_app/immutable`의 .js·.css 상대 주소(`/_app/...`) 목록
 * @param {string} buildDir
 * @returns {string[]}
 */
export function listAssets(buildDir) {
	const root = join(buildDir, '_app', 'immutable');
	/** @type {string[]} */
	const out = [];
	/** @param {string} dir */
	const walk = (dir) => {
		for (const name of readdirSync(dir)) {
			const p = join(dir, name);
			if (statSync(p).isDirectory()) walk(p);
			else if (/\.(js|css)$/.test(name))
				out.push('/' + relative(buildDir, p).split('\\').join('/'));
		}
	};
	walk(root);
	return out.sort();
}

/**
 * 응답 하나가 바른 파일인가. 틀리면 이유 글, 맞으면 null
 * @param {string} path
 * @param {{ status: number, contentType: string | null }} res
 * @returns {string | null}
 */
export function judge(path, res) {
	if (res.status !== 200) return `상태 ${res.status}`;
	const type = (res.contentType ?? '').toLowerCase();
	if (type.includes('text/html')) return `HTML(${type})이 왔다`;
	const want = path.endsWith('.css') ? 'text/css' : 'javascript';
	if (!type.includes(want)) return `내용 종류가 ${want}이 아니다(${type || '없음'})`;
	return null;
}

async function main() {
	const [base, dir = 'build'] = process.argv.slice(2);
	if (!base || !/^(https:\/\/[^/]+|http:\/\/(127\.0\.0\.1|localhost):\d+)$/.test(base)) {
		console.error('쓰는 법: node scripts/verify-deploy.mjs https://<호스트> [빌드 폴더]');
		process.exit(2);
	}
	const buildDir = resolve(fileURLToPath(new URL('..', import.meta.url)), dir);
	const text = readFileSync(join(buildDir, '_app', 'version.json'), 'utf8');
	const want = /"version":\s*"([^"]+)"/.exec(text)?.[1] ?? '';
	if (!want) throw new Error('version.json에 version이 없다');
	/** @type {{ version?: string } | null} */
	const got = await fetch(`${base}/_app/version.json`, { cache: 'no-store' })
		.then((r) => /** @type {Promise<{ version?: string }>} */ (r.json()))
		.catch(() => null);
	if (got?.version !== want) {
		console.error(
			`${base}는 아직 이 빌드가 아니다(version ${got?.version ?? '읽지 못함'}, 기대 ${want}). 파일은 요청하지 않았다. 잠시 뒤 다시 한다.`
		);
		process.exit(1);
	}
	const paths = listAssets(buildDir);
	let bad = 0;
	for (const path of paths) {
		const r = await fetch(base + path, { cache: 'no-store' });
		const reason = judge(path, {
			status: r.status,
			contentType: r.headers.get('content-type')
		});
		if (reason) {
			bad += 1;
			console.error(
				`틀림 ${path}: ${reason} (cf-cache-status ${r.headers.get('cf-cache-status') ?? '-'})`
			);
		}
		await r.arrayBuffer();
	}
	console.log(`${base}: 파일 ${paths.length}개 중 틀린 것 ${bad}개`);
	process.exit(bad ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
