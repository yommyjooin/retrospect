// 쓰던 글 저장소 하나를 앱 전체가 함께 쓴다(web-client.md 3-2, web-client-parts.md 2-7 "화면 연결").
// - 시작 때 30일 지난 글을 지운다(purgeExpired).
// - 로그인 성공 때 남의 글을 지운다(onLogin). 로그아웃 때 모두 지운다(clearAll).
import { onLogin, onLogout } from '#lib/features/auth/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { createDraftStore, type DraftStore } from './draft';

let store: Promise<DraftStore> | null = null;

/** 앱 시작 때 한 번 부른다(routes/+layout.ts). 두 번 불러도 같은 저장소다 */
export function drafts(): Promise<DraftStore> {
	store ??= getPlatform().then((platform) => {
		const s = createDraftStore({ storage: platform.storage, lifecycle: platform.lifecycle });
		void s.purgeExpired();
		onLogin((userId) => void s.onLogin(userId));
		onLogout(() => void s.clearAll());
		return s;
	});
	return store;
}
