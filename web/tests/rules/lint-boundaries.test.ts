// 경계 lint가 금지 예시를 실제로 막는지 ESLint API로 검사한다(web-client.md 2-3).
// 파일은 디스크에 만들지 않는다. lintText의 filePath로 폴더 위치만 흉내 낸다.
import { ESLint } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({
	cwd: new URL('../..', import.meta.url).pathname,
	// 가상 파일은 TS 프로젝트에 없으므로 타입 정보 규칙만 끈다. 경계 규칙은 그대로다.
	overrideConfig: [
		{
			files: ['**/*.ts', '**/*.svelte'],
			languageOptions: { parserOptions: { projectService: false, project: null } }
		},
		ts.configs.disableTypeChecked
	]
});

async function ruleIds(filePath: string, code: string): Promise<string[]> {
	const [result] = await eslint.lintText(code, { filePath });
	const messages = result?.messages ?? [];
	const fatal = messages.filter((m) => m.fatal);
	expect(fatal, JSON.stringify(fatal)).toEqual([]);
	return messages.map((m) => m.ruleId ?? 'unknown');
}

const blocked: [string, string, string, string][] = [
	[
		'routes에서 @capacitor/*',
		'src/routes/+page.ts',
		"import { App } from '@capacitor/app';\nexport const a = App;\n",
		'no-restricted-imports'
	],
	['routes에서 fetch', 'src/routes/+page.ts', "export const r = fetch('/x');\n", 'no-restricted-globals'],
	[
		'routes에서 window.fetch',
		'src/routes/+page.ts',
		"export const r = window.fetch('/x');\n",
		'no-restricted-properties'
	],
	[
		'lib/ui에서 localStorage',
		'src/lib/ui/x.ts',
		"export const v = localStorage.getItem('k');\n",
		'no-restricted-globals'
	],
	[
		'lib/features에서 window.localStorage',
		'src/lib/features/answer/x.ts',
		"export const v = window.localStorage.getItem('k');\n",
		'no-restricted-properties'
	],
	[
		'lib/features에서 document.cookie',
		'src/lib/features/auth/x.ts',
		'export const v = document.cookie;\n',
		'no-restricted-properties'
	],
	[
		'{@html}',
		'src/routes/+page.svelte',
		'<script lang="ts">\n\tlet h = "<b>x</b>";\n</script>\n\n{@html h}\n',
		'svelte/no-at-html-tags'
	],
	[
		'placeholder 속성',
		'src/lib/ui/Field.svelte',
		'<input placeholder="이름" />\n',
		'no-restricted-syntax'
	],
	[
		'routes에서 platform',
		'src/routes/+layout.ts',
		"import * as p from '#lib/platform/index.js';\nexport const a = p;\n",
		'import-x/no-restricted-paths'
	],
	[
		'routes에서 api 값 import',
		'src/routes/+page.ts',
		"import { createApiClient } from '#lib/api/index.js';\nexport const a = createApiClient;\n",
		'no-restricted-imports'
	],
	[
		'ui에서 api(상대 경로)',
		'src/lib/ui/x.ts',
		"import * as a from '../api/index.js';\nexport const b = a;\n",
		'import-x/no-restricted-paths'
	],
	[
		'ui에서 features',
		'src/lib/ui/x.ts',
		"import * as a from '#lib/features/auth/index.js';\nexport const b = a;\n",
		'import-x/no-restricted-paths'
	],
	[
		'scene에서 api',
		'src/lib/scene/x.ts',
		"import * as a from '#lib/api/index.js';\nexport const b = a;\n",
		'import-x/no-restricted-paths'
	],
	[
		'api에서 platform',
		'src/lib/api/x.ts',
		"import * as a from '../platform/index.js';\nexport const b = a;\n",
		'import-x/no-restricted-paths'
	],
	[
		'다른 기능의 index.ts 밖 파일',
		'src/lib/features/auth/x.ts',
		"import * as a from '../season/messages.js';\nexport const b = a;\n",
		'import-x/no-restricted-paths'
	],
	[
		'routes에서 기능의 index.ts 밖 파일',
		'src/routes/+page.ts',
		"import { messages } from '#lib/features/auth/messages.js';\nexport const m = messages;\n",
		'no-restricted-imports'
	],
	[
		'생성 타입을 api 밖에서',
		'src/lib/features/answer/x.ts',
		"import type { components } from '#lib/api/schema.js';\nexport type A = components;\n",
		'no-restricted-imports'
	],
	[
		'lib/platform 밖에서 navigator.share',
		'src/lib/features/season/x.ts',
		"export const s = navigator.share({ url: 'x' });\n",
		'no-restricted-properties'
	]
];

describe('금지 예시는 lint가 실패한다', () => {
	it.each(blocked)('%s', async (_name, filePath, code, rule) => {
		expect(await ruleIds(filePath, code)).toContain(rule);
	});
});

const allowed: [string, string, string][] = [
	[
		'lib/platform에서 localStorage와 @capacitor/*',
		'src/lib/platform/x.ts',
		"import { App } from '@capacitor/app';\nexport const v = [App, localStorage.getItem('k'), document.cookie];\n"
	],
	['lib/api에서 fetch', 'src/lib/api/x.ts', "export const r = fetch('/x');\n"],
	[
		'routes에서 api 타입만',
		'src/routes/+page.ts',
		"import type { ApiClient } from '#lib/api/index.js';\nexport type A = ApiClient;\n"
	],
	[
		'routes에서 features index',
		'src/routes/+layout.ts',
		"import { startSession } from '#lib/features/auth/index.js';\nexport const a = startSession;\n"
	],
	[
		'features에서 다른 기능 index·api·platform·ui',
		'src/lib/features/answer/x.ts',
		"import * as s from '../season/index.js';\nimport * as a from '#lib/api/index.js';\nimport * as p from '#lib/platform/index.js';\nimport * as u from '#lib/ui/index.js';\nexport const b = [s, a, p, u];\n"
	],
	[
		'scene에서 ui/tokens.css',
		'src/lib/scene/x.ts',
		"import '#lib/ui/tokens.css';\nexport const b = 1;\n"
	]
];

describe('허용된 방향은 lint를 통과한다', () => {
	it.each(allowed)('%s', async (_name, filePath, code) => {
		expect(await ruleIds(filePath, code)).toEqual([]);
	});
});
