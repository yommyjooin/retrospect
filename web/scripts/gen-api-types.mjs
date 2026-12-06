// 서버 OpenAPI에서 API 타입을 만든다(frontend.md 2절). 서버 코드는 고치지 않고 실행만 한다.
// 1. ../server에서 app.main:app.openapi()를 JSON으로 뽑아 src/lib/api/openapi.json(스냅샷)에 쓴다.
// 2. openapi-typescript로 src/lib/api/schema.d.ts를 만든다.
// 두 파일 모두 커밋한다. 손으로 고치지 않는다. CI는 이 스크립트를 돌린 뒤 git diff로 최신인지 본다.
// 쓰는 법: npm run api:types            (서버에서 다시 뽑기, uv 필요)
//          npm run api:types -- --no-server  (스냅샷만으로 schema.d.ts 다시 만들기)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const server = fileURLToPath(new URL('../../server', import.meta.url));
const snapshot = `${web}src/lib/api/openapi.json`;
const schema = `${web}src/lib/api/schema.d.ts`;

if (!process.argv.includes('--no-server')) {
	const py =
		'import json; from app.main import app; ' +
		'print(json.dumps(app.openapi(), ensure_ascii=False, indent=2, sort_keys=True))';
	const json = execFileSync('uv', ['run', '--locked', '--quiet', 'python', '-c', py], {
		cwd: server,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit']
	});
	JSON.parse(json); // 깨진 출력이면 여기서 멈춘다.
	writeFileSync(snapshot, json);
	console.log(`wrote ${snapshot}`);
}

execFileSync(
	process.execPath,
	[`${web}node_modules/openapi-typescript/bin/cli.js`, snapshot, '-o', schema],
	{ stdio: 'inherit' }
);
