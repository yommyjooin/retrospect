// 아지트 말풍선 판(보통 판·숨김 판, flows 11 "아지트 말풍선" 공통 상태 "판")을 테스트가 정하는 도우미.
// 운영은 상수 AZIT_BUBBLE_ENABLED 하나로 정한다. 데모 빌드(VITE_DEMO_ROUTES=1, Playwright가 쓰는 빌드)에서는
// 기기 키 localStorage['dev:azit-bubble']가 두 방향으로 상수를 이긴다: 'off'면 숨김 판, 'on'이면 보통 판, 키가 없으면 상수(PM 판단 12-20, #592).
// 운영 빌드는 이 키를 읽지 않는다. 이 키는 기기 키 정리(seen:*)와 겹치지 않는다.
//
// 그래서 12-22에 상수만 false로 바꿔도 이 폴더 테스트는 그대로 돈다: 보통 판 테스트는 'on'을, 숨김 판 테스트는 'off'를 스스로 적는다.
//
// 쓰는 법:
// - 보통 판 테스트 파일: 맨 위에서 `test.beforeEach(({ context }) => useNormalBubbleEdition(context))`.
// - 숨김 판 테스트: 페이지를 열기 전에 `await useHiddenBubbleEdition(page)`(또는 context).
// - 한 테스트에 두 도우미를 함께 쓰지 않는다(뒤에 적은 키가 이긴다).
// - 다른 폴더(azit-tab·azit-visit·azit-layout)를 고치지 않고 숨김 판으로 돌리기: `./hidden.config.ts`(README "숨김 판으로 기존 테스트 돌리기").
import type { BrowserContext, Page } from '@playwright/test';

export const BUBBLE_EDITION_KEY = 'dev:azit-bubble';
export const HIDDEN_EDITION_VALUE = 'off';
export const NORMAL_EDITION_VALUE = 'on';

async function writeEditionKey(target: Page | BrowserContext, value: string): Promise<void> {
	await target.addInitScript(
		([k, v]) => {
			try {
				localStorage.setItem(k, v);
			} catch {
				// 막힌 저장소
			}
		},
		[BUBBLE_EDITION_KEY, value] as const
	);
}

/** 이 페이지(또는 컨텍스트)의 모든 문서에서, 앱 코드보다 먼저 숨김 판 키('off')를 적는다 */
export async function useHiddenBubbleEdition(target: Page | BrowserContext): Promise<void> {
	await writeEditionKey(target, HIDDEN_EDITION_VALUE);
}

/** 이 페이지(또는 컨텍스트)의 모든 문서에서, 앱 코드보다 먼저 보통 판 키('on')를 적는다. 상수 AZIT_BUBBLE_ENABLED가 false여도 보통 판이다 */
export async function useNormalBubbleEdition(target: Page | BrowserContext): Promise<void> {
	await writeEditionKey(target, NORMAL_EDITION_VALUE);
}
