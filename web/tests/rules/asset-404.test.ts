// #713: 없는 /_app/* 파일이 index.html(200)로 답해 긴 캐시에 들어가는 일을 막는 규칙.
// Cloudflare Pages는 `_app/404.html`이 있으면 /_app/ 아래 없는 경로에 404를 주고, 다른 경로는 계속 index.html(SPA)로 연다
// (https://developers.cloudflare.com/pages/configuration/serving-pages/ "Single-page application (SPA) rendering").
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	buildMismatch,
	entryPaths,
	judge,
	listAssets,
	missingCheckAllowed
} from '../../scripts/verify-deploy.mjs';

const web = new URL('../..', import.meta.url).pathname;

describe('static/_app/404.html', () => {
	it('있다(루트에는 없다: 루트 404.html은 SPA 폴백을 끈다)', () => {
		expect(existsSync(join(web, 'static', '_app', '404.html'))).toBe(true);
		expect(existsSync(join(web, 'static', '404.html'))).toBe(false);
	});
	it('_headers가 _app 404 쪽에 긴 캐시를 주는 규칙을 따로 두지 않는다', () => {
		const h = readFileSync(join(web, 'static', '_headers'), 'utf8');
		expect(h).not.toMatch(/\/_app\/404\.html/);
	});
});

describe('verify-deploy judge', () => {
	it('JS가 text/html로 오면 틀리다', () => {
		expect(
			judge('/_app/immutable/a.js', {
				status: 200,
				contentType: 'text/html; charset=utf-8'
			})
		).toMatch(/HTML/);
	});
	it('404는 틀리다', () => {
		expect(judge('/_app/immutable/a.js', { status: 404, contentType: 'text/html' })).toMatch(/404/);
	});
	it('바른 JS와 CSS는 통과한다', () => {
		expect(
			judge('/_app/immutable/a.js', {
				status: 200,
				contentType: 'application/javascript'
			})
		).toBeNull();
		expect(
			judge('/_app/immutable/a.css', {
				status: 200,
				contentType: 'text/css; charset=utf-8'
			})
		).toBeNull();
		expect(
			judge('/_app/immutable/a.css', {
				status: 200,
				contentType: 'text/javascript'
			})
		).not.toBeNull();
	});
});

describe('verify-deploy listAssets', () => {
	it('immutable 아래 JS·CSS만 /_app/ 주소로 센다', () => {
		const dir = mkdtempSync(join(tmpdir(), 'va-'));
		mkdirSync(join(dir, '_app', 'immutable', 'nodes'), { recursive: true });
		writeFileSync(join(dir, '_app', 'immutable', 'nodes', '1.x.js'), '');
		writeFileSync(join(dir, '_app', 'immutable', 'a.css'), '');
		writeFileSync(join(dir, '_app', 'immutable', 'b.txt'), '');
		writeFileSync(join(dir, '_app', 'version.json'), '{}');
		expect(listAssets(dir)).toEqual(['/_app/immutable/a.css', '/_app/immutable/nodes/1.x.js']);
	});
});

describe('verify-deploy 같은 빌드인가', () => {
	const html = (a: string, s: string) =>
		`<link href="/_app/immutable/entry/start.${s}.js"><script>import("/_app/immutable/entry/app.${a}.js")</script>`;
	it('entryPaths는 start·app 이름을 중복 없이 센다', () => {
		expect(entryPaths(html('A1', 'S1'))).toEqual([
			'/_app/immutable/entry/app.A1.js',
			'/_app/immutable/entry/start.S1.js'
		]);
	});
	it('version이 다르면 다르다', () => {
		const h = html('A1', 'S1');
		expect(buildMismatch({ wantVersion: 'v1', gotVersion: 'v0', wantHtml: h, gotHtml: h })).toMatch(
			/version/
		);
		expect(
			buildMismatch({ wantVersion: 'v1', gotVersion: undefined, wantHtml: h, gotHtml: h })
		).not.toBeNull();
	});
	it('version이 같아도 시작 파일 이름이 다르면 다르다(같은 커밋을 다른 환경 변수로 다시 빌드)', () => {
		expect(
			buildMismatch({
				wantVersion: 'v1',
				gotVersion: 'v1',
				wantHtml: html('A1', 'S1'),
				gotHtml: html('A2', 'S1')
			})
		).toMatch(/시작 파일 이름/);
		expect(
			buildMismatch({
				wantVersion: 'v1',
				gotVersion: 'v1',
				wantHtml: html('A1', 'S1'),
				gotHtml: null
			})
		).not.toBeNull();
	});
	it('같으면 null', () => {
		const h = html('A1', 'S1');
		expect(
			buildMismatch({ wantVersion: 'v1', gotVersion: 'v1', wantHtml: h, gotHtml: h })
		).toBeNull();
	});
});

describe('verify-deploy 없는 이름 404 확인은 운영 도메인에 거절', () => {
	it('배포별 주소와 로컬만 된다', () => {
		expect(missingCheckAllowed('https://1a2b3c4d.retrospect-web.pages.dev')).toBe(true);
		expect(missingCheckAllowed('http://127.0.0.1:8788')).toBe(true);
		expect(missingCheckAllowed('https://retrospect.dogu.im')).toBe(false);
		expect(missingCheckAllowed('https://retrospect-web.pages.dev')).toBe(false);
	});
});
