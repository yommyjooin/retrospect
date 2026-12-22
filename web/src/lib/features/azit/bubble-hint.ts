// 쓰기 안내 숨김의 기기 키(12-22 #691, flows 11 "쓰기 안내 숨김"). 기기 키 `seen:azit-bubble-hint` 하나, 값은 아무거나(있으면 숨김 있음).
// 계정을 키에 담지 않는다. 로그아웃·계정 삭제 때 장면 키와 함께 지운다(`scene-keys.ts` `clearSceneKeys`).
// 있는지는 키 목록(`keys('seen:')`)으로 본다: 값이 JSON이 아니어도 있는 것으로 센다(`get`은 깨진 값을 지우고 없다고 답한다).
import { getPlatform, type SeenKey } from '#lib/platform/index.js';

export const HINT_KEY: SeenKey = 'seen:azit-bubble-hint';

/** 이 기기에 쓰기 안내 숨김이 있는가. 읽지 못하면 없는 것으로 본다(안내를 한 번 더 보이는 쪽이 사람의 뜻을 놓치는 쪽보다 낫다) */
export async function readHintHidden(): Promise<boolean> {
	try {
		return (await (await getPlatform()).storage.keys('seen:')).includes(HINT_KEY);
	} catch {
		return false;
	}
}

/** 숨김을 적는다. 적지 못해도 부르는 쪽은 이 화면에서 숨긴다(다시 그리면 다시 보인다) */
export async function writeHintHidden(): Promise<void> {
	try {
		await (await getPlatform()).storage.set(HINT_KEY, { v: 1, seenAt: new Date().toISOString() });
	} catch {
		// 저장소가 막혔거나 가득 찼다: 이 화면에서만 숨긴다
	}
}
