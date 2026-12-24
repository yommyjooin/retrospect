// 올린 뒤 확인(docs/ops/deploy.md 11-1, #713). 빌드 폴더의 모든 JS·CSS가 그 주소에서 바른 파일로 오는지 본다.
// 쓰는 법: node scripts/verify-deploy.mjs <기본 주소> [빌드 폴더(기본 build)] [--expect-404 /_app/immutable/없는-이름.js]
// 순서: 먼저 배포별 주소(https://<해시>.<프로젝트>.pages.dev)로, 통과하면 운영 주소로 한다.
// 파일을 요청하기 전에 그 주소의 /_app/version.json(커밋 해시)과 `/`가 가리키는 entry/start·entry/app 이름이 이 빌드와 같은지 본다.
// 다르면 파일을 요청하지 않고 멈춘다(옛 배포가 답하는 때 요청이 틀린 답을 캐시에 채우는 일을 막는다).
// 한계: 이 확인이 맞아도 다음 요청이 옛 배포를 답하는 가장자리에 닿을 수 있다. 같은 커밋을 다른 환경 변수로 다시 빌드하면 version이 같고 이름만 다르다(그래서 이름도 비교한다).
// --expect-404: 이 빌드에 없는 이름이 404인지 본다. 배포별 주소(<8자리 해시>.<프로젝트>.pages.dev)와 로컬에서만 한다. 운영 도메인에는 거절한다.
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

/**
 * html이 가리키는 entry/start·entry/app 파일 주소(정렬, 중복 없음)
 * @param {string} html
 * @returns {string[]}
 */
export function entryPaths(html) {
	const found = html.match(/\/_app\/immutable\/entry\/(?:start|app)\.[A-Za-z0-9_-]+\.js/g) ?? [];
	return [...new Set(found)].sort();
}

/**
 * 받은 주소가 이 빌드와 같은 배포인가. 다르면 이유 글, 같으면 null
 * @param {{ wantVersion: string, gotVersion: string | undefined, wantHtml: string, gotHtml: string | null }} x
 * @returns {string | null}
 */
export function buildMismatch(x) {
	if (x.gotVersion !== x.wantVersion)
		return `version ${x.gotVersion ?? '읽지 못함'}, 기대 ${x.wantVersion}`;
	const want = entryPaths(x.wantHtml).join(' ');
	const got = entryPaths(x.gotHtml ?? '').join(' ');
	if (!want || got !== want)
		return `시작 파일 이름이 다르다(받은 것 ${got || '없음'}, 기대 ${want || '없음'})`;
	return null;
}

/**
 * 없는 이름 404 확인을 해도 되는 주소인가: 배포별 pages.dev 주소나 로컬만
 * @param {string} base
 * @returns {boolean}
 */
export function missingCheckAllowed(base) {
	return (
		/^https:\/\/[0-9a-f]{8}\.[a-z0-9-]+\.pages\.dev$/.test(base) ||
		/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)
	);
}

/**
 * @param {string} base
 * @param {string} path
 * @returns {Promise<{ status: number, contentType: string | null, cache: string | null } | null>} 끊기면 null
 */
async function get(base, path) {
	try {
		const r = await fetch(base + path, { cache: 'no-store' });
		await r.arrayBuffer();
		return {
			status: r.status,
			contentType: r.headers.get('content-type'),
			cache: r.headers.get('cf-cache-status')
		};
	} catch {
		return null;
	}
}

async function main() {
	const args = process.argv.slice(2);
	const k = args.indexOf('--expect-404');
	const missing = k >= 0 ? (args[k + 1] ?? '') : '';
	if (k >= 0) args.splice(k, 2);
	const [base, dir = 'build'] = args;
	if (!base || !/^(https:\/\/[^/]+|http:\/\/(127\.0\.0\.1|localhost):\d+)$/.test(base)) {
		console.error(
			'쓰는 법: node scripts/verify-deploy.mjs https://<호스트> [빌드 폴더] [--expect-404 /_app/이름.js]'
		);
		process.exit(2);
	}
	if (k >= 0) {
		if (!missingCheckAllowed(base) || !missing.startsWith('/_app/')) {
			console.error(
				'--expect-404는 배포별 pages.dev 주소나 로컬에서 /_app/ 아래 이름으로만 한다. 운영 도메인에는 하지 않는다.'
			);
			process.exit(2);
		}
	}
	const buildDir = resolve(fileURLToPath(new URL('..', import.meta.url)), dir);
	const text = readFileSync(join(buildDir, '_app', 'version.json'), 'utf8');
	const wantVersion = /"version":\s*"([^"]+)"/.exec(text)?.[1] ?? '';
	if (!wantVersion) throw new Error('version.json에 version이 없다');
	const wantHtml = readFileSync(join(buildDir, 'index.html'), 'utf8');
	const paths = listAssets(buildDir);
	if (k >= 0 && paths.includes(missing)) {
		console.error('--expect-404 이름이 이 빌드에 있는 파일이다. 없는 이름을 준다.');
		process.exit(2);
	}
	/** @type {string | undefined} */
	let gotVersion;
	/** @type {string | null} */
	let gotHtml = null;
	try {
		const v = await fetch(`${base}/_app/version.json`, { cache: 'no-store' });
		gotVersion = /"version":\s*"([^"]+)"/.exec(await v.text())?.[1];
		gotHtml = await (await fetch(`${base}/`, { cache: 'no-store' })).text();
	} catch {
		/* 끊김: 아래에서 다르다고 본다 */
	}
	const why = buildMismatch({ wantVersion, gotVersion, wantHtml, gotHtml });
	if (why) {
		console.error(
			`${base}는 아직 이 빌드가 아니다(${why}). 파일은 요청하지 않았다. 잠시 뒤 다시 한다.`
		);
		process.exit(1);
	}
	let bad = 0;
	for (const path of paths) {
		const r = await get(base, path);
		const reason = r ? judge(path, r) : '연결이 끊겼다';
		if (reason) {
			bad += 1;
			console.error(`틀림 ${path}: ${reason} (cf-cache-status ${r?.cache ?? '-'})`);
		}
	}
	if (k >= 0) {
		const r = await get(base, missing);
		if (r?.status !== 404) {
			bad += 1;
			console.error(`틀림 ${missing}: 없는 이름이 404가 아니다(${r ? r.status : '연결이 끊겼다'})`);
		}
		const app = await get(base, '/i/ABCD-EFGH');
		if (app?.status !== 200 || !(app.contentType ?? '').includes('text/html')) {
			bad += 1;
			console.error(
				`틀림 /i/ABCD-EFGH: 앱 경로가 200 HTML이 아니다(${app ? app.status : '연결이 끊겼다'})`
			);
		}
	}
	console.log(`${base}: 파일 ${paths.length}개 중 틀린 것 ${bad}개`);
	process.exit(bad ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
