// 경계 규칙: docs/architecture/web-client.md 2-2(의존 표), 2-3(lint).
// 규칙을 끄는 주석은 이유를 같은 줄에 쓴다(workflow.md "린팅과 타입").
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { importX } from 'eslint-plugin-import-x';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

const root = import.meta.dirname;
const gitignorePath = path.resolve(root, '.gitignore');

const SRC = ['**/*.ts', '**/*.js', '**/*.svelte'];
const inDir = (dir) => SRC.map((g) => `src/${dir}/${g}`);

// ---------------------------------------------------------------------------
// 1. import 경계 (web-client.md 2-2 표). 표에 없는 방향은 금지다.
// ---------------------------------------------------------------------------
const L = './src/lib';
// except는 glob만 받는다. 파일 하나는 @(이름)으로 쓴다(import-x no-restricted-paths).
const zones = [
	{ target: `${L}/**`, from: './src/routes/**', message: 'lib는 routes를 import하지 않는다.' },
	{
		target: `${L}/ui/**`,
		from: `${L}/**`,
		except: [`${L}/ui/**`],
		message: 'ui는 ui 안만 import한다(web-client.md 2-2).'
	},
	{
		target: `${L}/api/**`,
		from: `${L}/**`,
		except: [`${L}/api/**`],
		message: 'api는 api 안만 import한다(web-client.md 2-2).'
	},
	{
		target: `${L}/platform/**`,
		from: `${L}/**`,
		except: [`${L}/platform/**`],
		message: 'platform은 platform 안만 import한다(web-client.md 2-2).'
	},
	{
		target: `${L}/scene/**`,
		from: `${L}/**`,
		except: [`${L}/scene/**`, `${L}/ui/@(tokens.css)`],
		message: 'scene은 scene 안과 ui/tokens만 import한다(web-client.md 2-2).'
	},
	{
		target: './src/routes/**',
		from: `${L}/**`,
		except: [
			`${L}/features/*/index.ts`,
			`${L}/ui/**`,
			`${L}/scene/@(index.ts)`,
			`${L}/api/**`,
			`${L}/@(index.ts)`
		],
		message:
			'routes는 features/*/index.ts, ui, scene/index.ts, api(타입만)만 import한다. platform은 모른다(web-client.md 2-2).'
	}
];
const FEATURES = ['auth', 'season', 'answer', 'account', 'yard', 'azit'];
for (const f of FEATURES) {
	zones.push({
		target: `${L}/features/${f}/**`,
		from: `${L}/features/**`,
		except: [`${L}/features/${f}/**`, `${L}/features/*/index.ts`],
		message: '다른 기능은 그 기능의 index.ts만 import한다(web-client.md 2-3 5).'
	});
}

// ---------------------------------------------------------------------------
// 2. 이름으로 막는 import (gitignore 문법이라 '#'은 '\\#'로 쓴다) (no-restricted-imports). 같은 규칙은 뒤 설정이 덮으므로
//    폴더마다 전체 목록을 만든다.
// ---------------------------------------------------------------------------
const capacitor = {
	group: ['@capacitor/*', '@capacitor-community/*', '@aparajita/*'],
	message: 'Capacitor 플러그인은 lib/platform에서만 쓴다(web-client.md 2-3 2).'
};
const generatedSchema = {
	group: ['\\#lib/api/schema*', '**/api/schema*'],
	message: '생성 타입(schema.d.ts)은 lib/api 밖에서 import하지 않는다(web-client-rules.md 1-1).'
};
const oldLib = {
	group: ['$lib', '$lib/*'],
	message: 'SvelteKit 3는 $lib 대신 #lib을 쓴다.'
};
const otherFeatureFiles = {
	regex: '^#lib/features/[^/]+/(?!index\\.js$).+',
	message: '다른 기능은 그 기능의 index.ts만 import한다(web-client.md 2-3 5).'
};
const apiValues = {
	group: ['\\#lib/api', '\\#lib/api/*'],
	allowTypeImports: true,
	message: 'routes는 api에서 타입만 import한다(web-client.md 2-2). 데이터는 features를 거친다.'
};
const restrictedImports = (...patterns) => ['error', { patterns: [oldLib, ...patterns] }];

// ---------------------------------------------------------------------------
// 3. 정해진 폴더 밖에서 막는 전역·속성 (web-client.md 2-3 3).
// ---------------------------------------------------------------------------
const platformGlobals = ['localStorage', 'sessionStorage', 'indexedDB', 'BroadcastChannel'].map(
	(name) => ({ name, message: `${name}은 lib/platform에서만 쓴다(web-client.md 2-3 3).` })
);
const fetchGlobal = { name: 'fetch', message: 'fetch는 lib/api에서만 쓴다(web-client.md 2-3 3).' };
const owners = ['window', 'globalThis', 'self'];
const platformProps = [
	...owners.flatMap((object) =>
		['localStorage', 'sessionStorage', 'indexedDB', 'BroadcastChannel'].map((property) => ({
			object,
			property,
			message: `${property}은 lib/platform에서만 쓴다(web-client.md 2-3 3).`
		}))
	),
	{ object: 'document', property: 'cookie', message: 'document.cookie는 lib/platform에서만 쓴다.' },
	{ object: 'navigator', property: 'vibrate', message: 'navigator.vibrate는 lib/platform에서만 쓴다.' },
	{ object: 'navigator', property: 'share', message: 'navigator.share는 lib/platform에서만 쓴다.' }
];
const fetchProps = owners.map((object) => ({
	object,
	property: 'fetch',
	message: 'fetch는 lib/api에서만 쓴다(web-client.md 2-3 3).'
}));

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{ ignores: ['src/lib/api/schema.d.ts', 'tests/fixtures/**'] },
	js.configs.recommended,
	ts.configs.recommendedTypeChecked,
	svelte.configs.recommended,
	{
		languageOptions: {
			parserOptions: { projectService: true, tsconfigRootDir: root },
			globals: { ...globals.browser, ...globals.node }
		},
		rules: {
			// typescript-eslint 권고: TS 프로젝트에서는 no-undef를 끈다(타입 검사가 맡는다).
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		files: ['*.config.js', '*.config.ts'],
		...ts.configs.disableTypeChecked
	},

	// --- 경계 규칙 (src 전체) ---
	{
		files: SRC.map((g) => `src/${g}`),
		plugins: { 'import-x': importX },
		settings: {
			// #lib/x.js → src/lib/x.ts (package.json imports + TS 확장자)
			'import-x/resolver-next': [
				importX.createNodeResolver({
					extensions: ['.ts', '.js', '.svelte', '.json'],
					extensionAlias: { '.js': ['.ts', '.js'] }
				})
			]
		},
		rules: {
			'import-x/no-restricted-paths': ['error', { basePath: root, zones }],
			'svelte/no-at-html-tags': 'error',
			// 화면에 자리표시자를 두지 않는다(web-client-ui.md 3-1, system.md 9-3).
			'no-restricted-syntax': [
				'error',
				{
					selector: "SvelteAttribute[key.name='placeholder']",
					message: 'placeholder를 쓰지 않는다(web-client-ui.md 3-1).'
				}
			],
			'no-restricted-imports': restrictedImports(capacitor, generatedSchema, otherFeatureFiles),
			'no-restricted-globals': ['error', ...platformGlobals, fetchGlobal],
			'no-restricted-properties': ['error', ...platformProps, ...fetchProps]
		}
	},
	{
		files: inDir('routes'),
		rules: {
			'no-restricted-imports': restrictedImports(
				capacitor,
				generatedSchema,
				otherFeatureFiles,
				apiValues
			)
		}
	},
	{
		files: inDir('lib/api'),
		rules: {
			'no-restricted-imports': restrictedImports(capacitor, otherFeatureFiles),
			'no-restricted-globals': ['error', ...platformGlobals],
			'no-restricted-properties': ['error', ...platformProps]
		}
	},
	{
		files: inDir('lib/platform'),
		rules: {
			'no-restricted-imports': restrictedImports(generatedSchema, otherFeatureFiles),
			'no-restricted-globals': ['error', fetchGlobal],
			'no-restricted-properties': ['error', ...fetchProps]
		}
	}
);
