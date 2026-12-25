import { drafts } from '#lib/features/answer/index.js';
import { checkSession, loadAuthMethods, startSession, watchSessionChanges } from '#lib/features/auth/index.js';
import { clearSceneKeysOnLogout } from '#lib/features/azit/index.js';
import type { LayoutLoad } from './$types';

// SPA: 서버 렌더링 없음, prerender 없음(docs/architecture/web-client.md 1-1).
export const ssr = false;
export const prerender = false;

// 앱 시작(한 번):
// - 세션 전달 방식(웹 쿠키 / 앱 Bearer)을 api 클라이언트에 넘긴다. routes는 platform을 모른다(web-client.md 2-2).
// - GET /auth/me로 로그인 상태를 확인한다(web-client-auth.md 2-2). 화면을 막지 않는다.
// - 같이 GET /auth/methods로 켜진 로그인 방법을 한 번 묻는다(2-7 1, #649). 화면을 막지 않는다.
// - 쓰던 글 저장소를 열고 30일 지난 글을 지운다(web-client.md 3-2).
// - 로그아웃·계정 삭제 때 아지트 장면 봄 표시(seen:keepsake-*, seen:furniture-bookshelf)를 지우게 한다(#489, 다른 seen:*는 남긴다).
export const load: LayoutLoad = async () => {
	await startSession();
	void checkSession();
	void loadAuthMethods();
	void watchSessionChanges();
	void drafts();
	clearSceneKeysOnLogout();
	return {};
};
