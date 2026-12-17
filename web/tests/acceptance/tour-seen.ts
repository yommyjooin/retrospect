// #462: 둘러보기 말풍선을 미리 봄(web-client.md 5절). 둘러보기를 보지 않는 인수 테스트가 마당에 들어가기 전에
// 기기 저장소에 둘러보기 봄 키 두 개(seen:tour-before, seen:tour-after, 판마다 하나, 시즌 코드 없음)를 적는다.
// 값은 SeenFlag 모양 {v: 1, seenAt}(web-client.md 5절 "저장 키", ui/draft.test.ts). 웹 저장소 어댑터는 키를 그대로 localStorage에 둔다.
// 이미 있으면 그대로 둔다. 저장소를 쓸 수 없으면 아무것도 하지 않는다.
//
// #489: 같은 때에 기념품 도착 장면 봄 키(seen:keepsake-tree-{해}, flows 11 도착 장면 표 "장면 봄" 표시)도 미리 적는다.
// 아지트 탭이 켜지면(AZIT_TAB_ON) 공개 후 마당에서 넘겨보기를 끝내거나 마당을 나가거나 공개 후 처음 남길 때 도착 장면이 뜬다(flows 08 Q8-1).
// 도착 장면을 보지 않는 마당 테스트가 그 장면에 가리지 않게 한다. 도착 장면을 보는 테스트(azit-tab/arrival.e2e.ts)는 이 키를 지우고 시작한다.
import type { BrowserContext, Page } from '@playwright/test';

export const TOUR_SEEN_KEYS = ['seen:tour-before', 'seen:tour-after'] as const;

/** 테스트 시즌들의 공개일 해를 넉넉히 덮는다(2020–2030) */
export const KEEPSAKE_SEEN_KEYS: readonly string[] = Array.from(
	{ length: 11 },
	(_, i) => `seen:keepsake-tree-${2020 + i}`
);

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
	}, [...TOUR_SEEN_KEYS, ...KEEPSAKE_SEEN_KEYS]);
}
