// 아지트 말풍선 숨김 판(12-22 대비책, flows 11 "아지트 말풍선" 공통 상태 "판")을 켜는 도우미.
// 데모 빌드(VITE_DEMO_ROUTES=1, Playwright가 쓰는 빌드)에서만 localStorage['dev:azit-bubble'] = 'off'이면 숨김 판이다(PM 판단 12-19).
// 운영 빌드는 이 키를 읽지 않는다. 이 키는 기기 키 정리(seen:*)와 겹치지 않는다.
//
// 쓰는 법:
// - 한 테스트에서: 페이지를 열기 전에 `await useHiddenBubbleEdition(page)`(또는 context).
// - 다른 폴더(azit-tab·azit-visit·azit-layout)를 고치지 않고 숨김 판으로 돌리기: `./hidden.config.ts`(README "숨김 판으로 기존 테스트 돌리기").
import type { BrowserContext, Page } from '@playwright/test';

export const BUBBLE_EDITION_KEY = 'dev:azit-bubble';
export const HIDDEN_EDITION_VALUE = 'off';

/** 이 페이지(또는 컨텍스트)의 모든 문서에서, 앱 코드보다 먼저 숨김 판 키를 적는다 */
export async function useHiddenBubbleEdition(target: Page | BrowserContext): Promise<void> {
	await target.addInitScript(
		([k, v]) => {
			try {
				localStorage.setItem(k, v);
			} catch {
				// 막힌 저장소
			}
		},
		[BUBBLE_EDITION_KEY, HIDDEN_EDITION_VALUE] as const
	);
}
