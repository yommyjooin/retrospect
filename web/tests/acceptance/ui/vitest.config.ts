// 인수 테스트(화면 부품, 이슈 #87) 설정. 작성: test-designer. 구현이 이 폴더를 고치지 않는다.
// 실제 Chromium에서 돈다(Vitest browser mode + Playwright). 48px·13px·대비는 실제 렌더로만 잴 수 있다.
// 실행: npm run test:acceptance (브라우저를 받지 못하는 곳은 PW_CHROMIUM_PATH=<chrome 경로>).
import path from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import base from '../../../vite.config.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const chromiumPath = process.env.PW_CHROMIUM_PATH;

export default defineConfig((env) => {
	const b = base(env);
	return {
		root,
		plugins: b.plugins,
		test: {
			root,
			expect: { requireAssertions: true },
			include: ['tests/acceptance/ui/**/*.test.ts'],
			setupFiles: ['tests/acceptance/ui/setup.ts'],
			testTimeout: 20_000,
			browser: {
				enabled: true,
				headless: true,
				screenshotFailures: false,
				provider: playwright(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}),
				instances: [{ browser: 'chromium', viewport: { width: 390, height: 844 } }]
			}
		}
	};
});
