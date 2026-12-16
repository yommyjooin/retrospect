// #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절). 둘러보기를 보지 않는 인수 테스트가 마당에 들어가기 전에
// 기기 저장소에 둘러보기 봄 키 두 개(seen:tour-before, seen:tour-after, 판마다 하나, 시즌 코드 없음)를 적는다.
// 값은 SeenFlag 모양 {v: 1, seenAt}(web-client.md 5절 "저장 키", ui/draft.test.ts). 웹 저장소 어댑터는 키를 그대로 localStorage에 둔다.
// 이미 있으면 그대로 둔다. 저장소를 쓸 수 없으면 아무것도 하지 않는다.
import type { BrowserContext, Page } from '@playwright/test';

export const TOUR_SEEN_KEYS = ['seen:tour-before', 'seen:tour-after'] as const;

export async function markTourSeen(target: Page | BrowserContext): Promise<void> {
	await target.addInitScript((keys: readonly string[]) => {
		try {
			for (const k of keys) {
				if (localStorage.getItem(k) === null) {
					localStorage.setItem(k, JSON.stringify({ v: 1, seenAt: new Date().toISOString() }));
				}
			}
		} catch {
			// 저장소를 쓸 수 없는 테스트(막힌 저장소)는 그대로 둔다
		}
	}, TOUR_SEEN_KEYS);
}
