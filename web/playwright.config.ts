import { defineConfig, devices } from '@playwright/test';

// web-client-rules.md 1절: Chromium·WebKit, 폭 360×740과 390×844.
// 로컬에서 Playwright 브라우저를 받을 수 없으면 PW_CHROMIUM_PATH로 설치된 Chrome을 쓴다.
const chromiumPath = process.env.PW_CHROMIUM_PATH;
const chromium = {
	...devices['Desktop Chrome'],
	...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {})
};

export default defineConfig({
	testDir: 'tests',
	testMatch: ['e2e/**/*.e2e.ts', 'acceptance/**/*.e2e.ts'],
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? 'github' : 'list',
	// 데모 경로(/demo/*)를 켠 빌드로 돈다(VITE_DEMO_ROUTES=1, frontend.md 5절). 운영 빌드에는 데모가 없다.
	webServer: {
		command: 'npm run build && npm run preview -- --port 4173 --strictPort',
		env: { VITE_DEMO_ROUTES: '1' },
		port: 4173,
		reuseExistingServer: !process.env.CI
	},
	use: { baseURL: 'http://localhost:4173', hasTouch: true },
	projects: [
		{ name: 'chromium-360', use: { ...chromium, viewport: { width: 360, height: 740 } } },
		{ name: 'chromium-390', use: { ...chromium, viewport: { width: 390, height: 844 } } },
		{
			name: 'webkit-390',
			use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 }, hasTouch: true }
		}
	]
});
