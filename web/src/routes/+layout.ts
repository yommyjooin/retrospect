import { startSession } from '#lib/features/auth/index.js';
import type { LayoutLoad } from './$types';

// SPA: 서버 렌더링 없음, prerender 없음(docs/architecture/web-client.md 1-1).
export const ssr = false;
export const prerender = false;

// 세션 전달 방식(웹 쿠키 / 앱 Bearer)을 api 클라이언트에 넘긴다. routes는 platform을 모른다(web-client.md 2-2).
export const load: LayoutLoad = async () => {
	await startSession();
	return {};
};
