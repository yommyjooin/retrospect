import { defineConfig, devices } from '@playwright/test';

// web-client-rules.md 1절: Chromium·WebKit, 폭 360×740과 390×844.
// 로컬에서 Playwright 브라우저를 받을 수 없으면 PW_CHROMIUM_PATH로 설치된 Chrome을 쓴다.
const chromiumPath = process.env.PW_CHROMIUM_PATH;
// devices['Desktop Chrome']는 hasTouch: false라 아래 use의 hasTouch를 덮는다. 터치 흉내(touchscreen.tap)를 쓰는 테스트가 있어 다시 켠다(#89).
const chromium = {
	...devices['Desktop Chrome'],
	hasTouch: true,
	...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {})
};

// 이 설정이 띄운 서버만 쓴다(reuseExistingServer: false). 포트에 다른 서버(다른 작업 폴더의 preview 등)가 있으면
// 그 서버로 검사하지 않고 실패한다. 동시에 돌리려면 PW_PORT로 다른 포트를 준다.
const port = Number(process.env.PW_PORT ?? 4173);

export default defineConfig({
	testDir: 'tests',
	testMatch: ['e2e/**/*.e2e.ts', 'acceptance/**/*.e2e.ts'],
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? 'github' : 'list',
	// 데모 경로(/demo/* 부품, /dev/* 장면)가 있는 빌드(VITE_DEMO_ROUTES=1, build-demo/)로 띄운다(frontend.md 5절).
	// 운영 빌드 build/는 건드리지 않는다. 운영 빌드에는 데모가 없다.
	webServer: {
		command: `npm run build && npm run preview -- --port ${port} --strictPort`,
		// 빌드는 API 주소를 꼭 받는다(#658). 인수 테스트의 가짜 API는 VITE_API_BASE_URL이 없으면 이 주소를 가로챈다(tests/acceptance/*/fake-api.ts).
		env: { VITE_DEMO_ROUTES: '1', VITE_API_BASE_URL: process.env.VITE_API_BASE_URL ?? 'https://api.retro.dogu.im' },
		url: `http://localhost:${port}/`,
		reuseExistingServer: false
	},
	// 실패한 테스트의 화면을 test-results/에 남긴다(error-context.md는 기본으로 남는다). CI는 실패한 job에서 이 폴더를 올린다(#582).
	// trace('retain-on-failure')는 쓰지 않는다: 모든 테스트를 기록해 CI 샤드가 느려지고, 시간에 민감한 시험 4개가 실패했다(PR #603 run 50500801903).
	use: { baseURL: `http://localhost:${port}`, hasTouch: true, screenshot: 'only-on-failure' },
	projects: [
		{ name: 'chromium-360', use: { ...chromium, viewport: { width: 360, height: 740 } } },
		{ name: 'chromium-390', use: { ...chromium, viewport: { width: 390, height: 844 } } },
		{
			name: 'webkit-390',
			use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 }, hasTouch: true }
		}
	]
});
