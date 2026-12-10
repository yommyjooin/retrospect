// 클라이언트 보고 인수 테스트의 손잡이(이슈 #193). 셀렉터는 역할·접근 가능한 이름만 쓴다(flow-01 README "공개 이름").
import { expect, type Page } from '@playwright/test';
import { CODE, str, type FakeApi, type Item } from './fake-api';

export const YARD_PATH = `/i/${CODE}`;
export const tree = (p: Page) => p.getByRole('button', { name: '트리: 질문 보기' });
export const codeField = (p: Page) => p.getByLabel('초대 코드', { exact: true });
export const enterButton = (p: Page) => p.getByRole('button', { name: '들어가기', exact: true });
/** 로그인 전 `/`(웹 첫 주소 화면)의 주 버튼(flows 1-C, #211) */
export const phoneLogin = (p: Page) => p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
/** 웹 첫 주소 화면의 보조 링크 "코드로 들어가기"(링크나 버튼). 누르면 같은 `/`에 코드 칸(flows 1-C 화면 순서 6) */
export const codeEntryLink = (p: Page) =>
	p
		.getByRole('link', { name: '코드로 들어가기', exact: true })
		.or(p.getByRole('button', { name: '코드로 들어가기', exact: true }));

/** 마당을 열고 트리가 보일 때까지 기다린다 */
export async function openYard(page: Page, path = YARD_PATH): Promise<void> {
	await page.goto(path);
	await expect(tree(page)).toBeVisible();
}

/** 첫 주소를 열고 웹 첫 주소 화면(로그인 전, flows 1-C #211)이 보일 때까지 기다린다 */
export async function openFirst(page: Page): Promise<void> {
	await page.goto('/');
	await expect(phoneLogin(page)).toBeVisible();
}

/**
 * 화면을 떠나는 순간을 흉내 낸다: document.visibilityState를 hidden으로 바꾸고 visibilitychange(bubbles)와 pagehide를 보낸다.
 * 실제 탭 닫기·다른 주소로 가기는 Playwright가 그 순간의 keepalive 요청을 가로채지 못해서(12-09 확인) 쓰지 않는다.
 * 명세: web-client-auth.md 6절 "화면을 떠날 때 묶어 보낸다".
 */
export async function hide(page: Page): Promise<void> {
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			get: () => 'hidden'
		});
		Object.defineProperty(document, 'hidden', {
			configurable: true,
			get: () => true
		});
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
		window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
	});
}

/** hide 뒤 다시 보이게 한다 */
export async function show(page: Page): Promise<void> {
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			get: () => 'visible'
		});
		Object.defineProperty(document, 'hidden', {
			configurable: true,
			get: () => false
		});
		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
	});
}

/** window에 잡히지 않은 오류를 던진다(window.onerror·error 이벤트). 같은 함수로 던지므로 같은 메시지면 스택도 같다 */
export async function throwUncaught(page: Page, message: string, times = 1): Promise<void> {
	await page.evaluate(
		({ message, times }) => {
			const w = window as unknown as { __crThrow?: (m: string) => void };
			w.__crThrow ??= (m: string) => {
				throw new Error(m);
			};
			const f = w.__crThrow;
			for (let i = 0; i < times; i += 1) setTimeout(() => f(message), 0);
		},
		{ message, times }
	);
	// setTimeout이 돌 때까지
	await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
}

/** 처리하지 않은 Promise 거절(unhandledrejection)을 일으킨다 */
export async function rejectUnhandled(page: Page, message: string): Promise<void> {
	await page.evaluate((message) => {
		void Promise.reject(new Error(message));
	}, message);
	await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
}

/** 오류 항목 중 message나 stack에 글이 든 것 */
export function errorsWith(api: FakeApi, text: string): Item[] {
	return api.itemsOf('error').filter((i) => str(i['message']).includes(text) || str(i['stack']).includes(text));
}

/** 조건이 참이 될 때까지 기다린 뒤, 더 오는 것이 있는지 조금 더 기다린다(정확한 개수를 볼 때) */
export async function settle(page: Page, until: () => boolean, message: string): Promise<void> {
	await expect.poll(until, { message, timeout: 10_000 }).toBe(true);
	await page.waitForTimeout(1_500);
}
