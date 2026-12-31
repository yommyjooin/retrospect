// 기기 표시 "로그인한 적 있음"(#120, flows landing-120.md "로그인 표시"). 기기 저장소의 키 하나, 값은 참뿐이다.
// 웹 저장소 어댑터는 키를 그대로 localStorage에 두고 값은 JSON이다(tour-seen.ts와 같은 규칙). 그래서 참은 글자 "true"다.
import { expect, type Page } from '@playwright/test';

export const LOGIN_MARK_KEY = 'hasLoggedIn';
export const LOGIN_MARK_VALUE = 'true';

const SEED_PATH = '/__login-mark-seed';

/**
 * 앱을 열기 전에 이 브라우저에 표시를 적는다. 같은 출처의 빈 문서를 한 번 열어 적으므로, 앱의 문서가 지운 표시를 다시 적지 않는다
 * (addInitScript로 적으면 새 문서마다 다시 적힌다). 기록에 빈 문서 한 칸이 앞에 생긴다. value를 주면 모르는 값을 적는다.
 */
export async function seedLoginMark(page: Page, value: string = LOGIN_MARK_VALUE): Promise<void> {
	const url = `**${SEED_PATH}`;
	await page.route(url, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>seed</title>' }));
	await page.goto(SEED_PATH);
	await page.evaluate(([k, v]) => localStorage.setItem(k, v), [LOGIN_MARK_KEY, value] as const);
	await page.unroute(url);
}

export const loginMark = (page: Page): Promise<string | null> =>
	page.evaluate((k) => localStorage.getItem(k), LOGIN_MARK_KEY);

export async function expectLoginMark(page: Page, there: boolean, why: string): Promise<void> {
	await expect.poll(() => loginMark(page), { message: `로그인 표시: ${why}` }).toBe(there ? LOGIN_MARK_VALUE : null);
}
