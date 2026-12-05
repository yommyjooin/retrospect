import type { ClientInit } from '@sveltejs/kit/hooks';

// 개발 서버에서만 모의 API를 켠다. 운영 빌드에는 MSW와 worker 파일이 들어가지 않는다(tests/rules/build-output.test.ts).
export const init: ClientInit = async () => {
	if (import.meta.env.DEV && import.meta.env.VITE_MOCK_API === '1') {
		const { network } = await import('virtual:msw');
		const { handlers } = await import('./mocks/handlers');
		const { mockNetworkOptions } = await import('./mocks/network');
		// quiet: 가로챈 요청·응답을 콘솔에 찍지 않는다(번호·인증번호·답 본문, web-client-auth.md 2-6 1)
		network.configure(mockNetworkOptions(handlers));
		await network.enable();
	}
};
