// 쓰던 글 저장소 하나를 앱 전체가 함께 쓴다(web-client.md 3-2, web-client-parts.md 2-7 "화면 연결").
// - 시작 때 30일 지난 글을 지운다(purgeExpired).
// - 로그인 성공 때 남의 글을 지운다(onLogin). 로그아웃 때 모두 지운다(clearAll).
import { onLogin, onLogout, type LoginFrom } from '#lib/features/auth/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { createDraftStore, type DraftStore } from './draft';

let store: Promise<DraftStore> | null = null;

/** 로그인을 알게 됐고, 저장소가 메모리로 아는 다른 계정의 글을 이미 정리했다(#754) */
export type DraftsLogin = { readonly userId: string; readonly from: LoginFrom; readonly replaced?: boolean };
const afterLogin = new Set<(e: DraftsLogin) => void>();

/**
 * 로그인을 알게 된 뒤 저장소 정리의 결과(`droppedByLogin`)를 믿고 정하는 쪽이 듣는다. 순서가 등록 순서에 기대지 않는다:
 * 저장소의 `onLogin`을 먼저 부르고(동기 부분이 `droppedByLogin`을 채운다) 그다음에 이 듣개들을 부른다
 */
export function onDraftsLogin(listener: (e: DraftsLogin) => void): () => void {
	afterLogin.add(listener);
	return () => void afterLogin.delete(listener);
}

/** 앱 시작 때 한 번 부른다(routes/+layout.ts). 두 번 불러도 같은 저장소다 */
export function drafts(): Promise<DraftStore> {
	store ??= getPlatform().then((platform) => {
		const s = createDraftStore({ storage: platform.storage, lifecycle: platform.lifecycle });
		void s.purgeExpired();
		onLogin((userId, from, extra) => {
			void s.onLogin(userId).catch(() => undefined);
			for (const l of [...afterLogin]) l({ userId, from, replaced: extra?.replaced });
		});
		onLogout(() => void s.clearAll());
		return s;
	});
	return store;
}

/** 남긴 글의 기기 저장분을 지운다(#454): 지우는 순간 기기의 글이 보낸 글과 같을 때만(`DraftStore.discardSent`) */
export async function discardSent(at: Parameters<DraftStore['discard']>[0], sent: string | string[], answerId?: string): Promise<void> {
	await (await drafts()).discardSent(at, [sent].flat(), answerId);
}
