// 숨김 판(localStorage['dev:azit-bubble'] = 'off')으로 Playwright 테스트를 돌리는 설정. web/playwright.config.ts를 그대로 쓰고
// 모든 프로젝트의 storageState에 숨김 판 키만 더한다(다른 폴더 테스트 파일을 고치지 않는다).
// 쓰는 법(web/에서): npx playwright test -c tests/acceptance/azit-bubble/hidden.config.ts tests/acceptance/azit-tab tests/acceptance/azit-visit tests/acceptance/azit-layout
// 한계: 테스트가 browser.newContext()로 만든 새 컨텍스트에는 키가 들지 않는다. localStorage.clear()를 부르는 테스트도 키를 지운다.
import { fileURLToPath } from 'node:url';
import { defineConfig, type PlaywrightTestConfig } from '@playwright/test';
import base from '../../../playwright.config';
import { BUBBLE_EDITION_KEY, HIDDEN_EDITION_VALUE } from './hidden-edition';

const webRoot = fileURLToPath(new URL('../../../', import.meta.url));
const port = Number(process.env.PW_PORT ?? 4173);

const storageState = {
	cookies: [],
	origins: [
		{
			origin: `http://localhost:${port}`,
			localStorage: [{ name: BUBBLE_EDITION_KEY, value: HIDDEN_EDITION_VALUE }]
		}
	]
};

const webServer = base.webServer;
const server: PlaywrightTestConfig['webServer'] = Array.isArray(webServer)
	? webServer.map((w) => ({ ...w, cwd: webRoot }))
	: webServer === undefined
		? undefined
		: { ...webServer, cwd: webRoot };

export default defineConfig({
	...base,
	testDir: `${webRoot}tests`,
	webServer: server,
	projects: (base.projects ?? []).map((p) => ({ ...p, use: { ...p.use, storageState } }))
});
