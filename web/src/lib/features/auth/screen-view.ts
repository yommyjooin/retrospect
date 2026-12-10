// 화면 보기(#193)를 루트 레이아웃에서 lib/api/report.ts로 넘기는 자리.
// routes는 api에서 타입만 import한다(web-client.md 2-2). 세션을 api에 넘기는 startSession처럼
// 보고의 로그인 상태(signed_in)를 아는 features/auth가 다리를 맡는다. 보내는 값은 경로 틀뿐이다.
import { reportPageView } from '#lib/api/index.js';

/**
 * 화면 하나를 봤다. routeId는 SvelteKit 라우트 id(모르는 경로는 null → "unknown"),
 * pathname은 같은 화면을 두 번 세지 않으려고만 쓰고 보내지 않는다.
 */
export function screenViewed(routeId: string | null, pathname: string): void {
	reportPageView(routeId, pathname);
}
