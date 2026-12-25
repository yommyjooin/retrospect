import { version } from '$app/env';
import type { ClientInit, HandleClientError } from '@sveltejs/kit/hooks';
import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';
import { API_BASE_URL, describeError, flushReports, reportError, reportVital, startReports } from '#lib/api/index.js';
import { auth } from '#lib/features/auth/index.js';
import { startAnalytics } from '#lib/platform/analytics.js';

// 클라이언트 보고(#193, 계약 contracts/client-reports.md, web-client-auth.md 6·7절).
// 여기서는 잡기만 한다. 거르기·자르기·묶기·보내기는 lib/api/report.ts 한 곳이다.
// 화면 보기는 루트 레이아웃의 afterNavigate가 넘긴다.
function startClientReports(): void {
	startReports({
		// SvelteKit 빌드 버전(vite.config.ts가 kit.version.name을 커밋 해시 7글자로 정한다). 모양이 맞지 않으면 report.ts가 "unknown"으로 바꾼다
		build: version,
		baseUrl: API_BASE_URL,
		signedIn: () => (auth.status === 'in' ? true : auth.status === 'out' ? false : null)
	});

	// 잡히지 않은 오류. 확장 프로그램·리소스 오류는 report.ts가 거르거나 여기서 받지 않는다(ErrorEvent만)
	addEventListener('error', (event) => {
		if (!(event instanceof ErrorEvent)) return;
		const error: unknown = event.error;
		reportError('onerror', describeError(error, event.message));
	});
	addEventListener('unhandledrejection', (event) => {
		reportError('unhandledrejection', describeError(event.reason));
	});

	// Web Vitals(web-vitals 패키지). 값만 보낸다(요소 선택자·주소 같은 attribution은 쓰지 않는다)
	onTTFB((m) => reportVital('TTFB', m.value));
	onFCP((m) => reportVital('FCP', m.value));
	onLCP((m) => reportVital('LCP', m.value));
	onCLS((m) => reportVital('CLS', m.value));
	onINP((m) => reportVital('INP', m.value));

	// 화면을 떠날 때 모은 것을 보낸다. web-vitals는 window 캡처 단계에서 먼저 값을 내므로 그 값까지 함께 나간다
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') flushReports();
	});
	addEventListener('pagehide', () => flushReports());
}

/**
 * 열려 있던 시트·글쓰기는 새로고침·뒤로·앞으로에서만 되살린다(persistState, 03 "새로고침").
 * 주소를 다시 열어 들어온 것(navigate)은 새 방문이라 기록에 남은 상태를 버린다. SvelteKit이 기록을 읽기 전(init)에 한다.
 */
function forgetStateOnFreshVisit(): void {
	const nav: PerformanceEntry | undefined = performance.getEntriesByType('navigation')[0];
	// 새로고침·뒤로·앞으로라고 알려 준 때만 남긴다. 기록이 없거나 주소로 들어온 것(navigate)이면 새 방문이다
	if (nav instanceof PerformanceNavigationTiming && nav.type !== 'navigate') return;
	const entry = history.state as Record<string, { persistState?: boolean } | undefined> | null;
	const meta = entry?.['sveltekit:metadata'];
	if (!entry || !meta?.persistState) return;
	history.replaceState({ ...entry, 'sveltekit:metadata': { ...meta, persistState: false } }, '');
}

export const init: ClientInit = async () => {
	forgetStateOnFreshVisit();
	startClientReports();
	// 방문 분석 비콘(#671, #787). 목록 경로(`/privacy`)에서만 싣는다. `/`는 로그인 화면이 보인 뒤 그 화면이 싣는다.
	// 떠날 때 비콘의 보고를 막으면 모아 둔 클라이언트 보고를 먼저 보낸다.
	startAnalytics({ onLeave: flushReports });
	// 개발 서버에서만 모의 API를 켠다. 운영 빌드에는 MSW와 worker 파일이 들어가지 않는다(tests/rules/build-output.test.ts).
	if (import.meta.env.DEV && import.meta.env.VITE_MOCK_API === '1') {
		const { network } = await import('virtual:msw');
		const { handlers } = await import('./mocks/handlers');
		const { mockNetworkOptions } = await import('./mocks/network');
		// quiet: 가로챈 요청·응답을 콘솔에 찍지 않는다(번호·인증번호·답 본문, web-client-auth.md 2-6 1)
		network.configure(mockNetworkOptions(handlers));
		await network.enable();
	}
};

/**
 * SvelteKit이 잡은 오류(불러오기·화면 그리기). 우리 코드가 던진 예상 밖 오류(kind 'unknown')만 보낸다.
 * 'framework'(모르는 경로 404 등)와 'app'(error() 도우미로 낸 정해진 오류)은 정상 흐름이라 보내지 않는다.
 */
export const handleError: HandleClientError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	reportError('handle_error', describeError(error), event.route.id);
};
