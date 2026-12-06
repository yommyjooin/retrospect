// 닉네임 짓기 얼굴의 기기 임시 저장(web-client-scene.md 3-4, 12-05 D-7 · 12-06 맞춤).
// 값은 서버가 준 후보 하나(계약 Icon 9개 값)다. 웹이 만든 값이 아니다. 키는 platform.storage의 'iconDraft' 하나.
// - 화면을 떠났다 돌아오거나 새로고침해도 같은 얼굴을 먼저 보인다. "다른 얼굴"이면 그 후보로 덮어쓴다.
// - POST /me/profile 201·200이면 지운다. icon_taken이면 새로 보인 후보로 덮어쓴다. invalid_icon이면 지운다.
// - 로그아웃·계정 삭제 때 지우는 것은 쓰던 글 저장소(features/answer draft.ts clearAll)가 한다.
import type { IconWire } from '#lib/api/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { isPersonIcon } from '#lib/scene/index.js';

/** 기기에 둔 얼굴. 없거나 모양이 틀리면 null(틀린 값은 지운다) */
export async function loadIconDraft(): Promise<IconWire | null> {
	try {
		const storage = (await getPlatform()).storage;
		const v: unknown = await storage.get('iconDraft');
		if (v === null) return null;
		if (isPersonIcon(v)) return { ...v };
		await storage.remove('iconDraft');
	} catch {
		// 저장소를 못 쓰면 임시 저장 없이 간다
	}
	return null;
}

export async function saveIconDraft(icon: IconWire): Promise<void> {
	try {
		await (await getPlatform()).storage.set('iconDraft', { ...icon });
	} catch {
		// 저장소를 못 쓰면 임시 저장 없이 간다
	}
}

export async function clearIconDraft(): Promise<void> {
	try {
		await (await getPlatform()).storage.remove('iconDraft');
	} catch {
		// 위와 같다
	}
}
