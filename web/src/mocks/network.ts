// 개발 서버 모의 API의 네트워크 설정(hooks.client.ts가 쓴다).
// quiet: MSW가 가로챈 요청·응답(본문 포함)을 콘솔에 찍지 않는다. 번호·인증번호·답 본문이 개발 빌드 콘솔에도
// 남지 않게 한다(web-client-auth.md 2-6 1). MSW 3에서는 network 설정의 context.quiet이다(MSW 2의 quiet: true).
import type { RequestHandler } from 'msw';

export function mockNetworkOptions<H extends RequestHandler>(handlers: H[]) {
	return { handlers, context: { quiet: true } } as const;
}
