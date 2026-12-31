// 카카오를 눌렀지만 떠나지 않은 뒤(#906 QA): 그만둔 start의 돌아갈 곳, 키보드 누름 뒤의 포커스.
// 명세: docs/design/flows/landing-120.md "정한 제안" 1, "기다림 표", 수용 기준 5·9–12·15, docs/architecture/web-client.md 탭 저장 키 `kakaoReturn`.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { BOTH_ON, METHODS, expectParts, ok, type Methods } from '../auth-methods/helpers';
import { clickAppLink } from '../analytics/helpers';
import { installApi, type FakeApi, type Gate } from '../flow-01c/fake-api';
import {
	YARD_PATH,
	codeLink,
	dialog,
	expectSeasonTab,
	phoneLoginFromLanding,
	sheetClose,
	tree
} from '../flow-01c/helpers';
import {
	PLACES,
	START,
	STARTED,
	UNAVAILABLE,
	expectFailedWith,
	expectOnlyKakao,
	freezeClock,
	releaseAndDrain,
	watchKakaoExit,
	type Place
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LANDING = PLACES[0] as Place;
const SHEET = PLACES[1] as Place;
const PHONE_ONLY: Methods = { phone: true, kakao: false };
const BOTH_OFF: Methods = { phone: false, kakao: false };

/** 카카오를 눌러 start가 붙잡힌 때. press가 없으면 마우스로 누른다 */
async function leaving(
	page: Page,
	place: Place,
	api: FakeApi,
	press?: string
): Promise<{ start: Gate; exits: () => number }> {
	const start = api.hold(START);
	const exits = await watchKakaoExit(page);
	await page.goto(place.path);
	const kakao = place.parts(page).kakao;
	await expect(kakao).toBeEnabled();
	if (press === undefined) await kakao.click();
	else {
		await kakao.focus();
		await page.keyboard.press(press);
	}
	await expect.poll(() => start.held).toBe(1);
	return { start, exits };
}

// 돌아갈 곳(탭 저장 kakaoReturn)은 카카오로 떠나는 사람의 것이다. 그만두면 남지 않는다
test.describe('an abandoned start leaves no way back in the tab storage', () => {
	const kakaoReturn = (p: Page) => p.evaluate(() => sessionStorage.getItem('kakaoReturn'));

	/** 떠나는 동안 있던 것이 end 뒤에 없다. 늦은 성공이 와도 없다 */
	async function expectForgotten(page: Page, start: Gate, exits: () => number): Promise<void> {
		await expect.poll(() => kakaoReturn(page), '그만둔 뒤').toBeNull();
		await releaseAndDrain(page, '/auth/kakao/start', () => start.release(STARTED));
		expect(await kakaoReturn(page), '늦은 start 뒤').toBeNull();
		expect(exits()).toBe(0);
	}

	test('closing_the_sheet', async ({ page }) => {
		const { start, exits } = await leaving(page, SHEET, await installApi(page));
		expect(await kakaoReturn(page), '떠나는 중').not.toBeNull();
		await sheetClose(dialog(page)).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectForgotten(page, start, exits);
	});

	test('moving_to_another_screen', async ({ page }) => {
		const { start, exits } = await leaving(page, LANDING, await installApi(page));
		expect(await kakaoReturn(page), '떠나는 중').not.toBeNull();
		await clickAppLink(page, YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expectForgotten(page, start, exits);
	});

	test('login_in_another_tab', async ({ context }) => {
		const api = await installApi(context, { isNewUser: false });
		const a = await context.newPage();
		const { start, exits } = await leaving(a, LANDING, api);
		expect(await kakaoReturn(a), '떠나는 중').not.toBeNull();
		const b = await context.newPage();
		await b.goto('/');
		await phoneLoginFromLanding(b, api);
		await expectSeasonTab(b);
		await a.bringToFront();
		await expectSeasonTab(a);
		await expectForgotten(a, start, exits);
	});

	test('no_answer_in_20s', async ({ page }) => {
		await freezeClock(page);
		const { start, exits } = await leaving(page, LANDING, await installApi(page));
		expect(await kakaoReturn(page), '떠나는 중').not.toBeNull();
		await page.clock.runFor(21_000);
		await expect(LANDING.failed(page)).toBeVisible();
		await expectForgotten(page, start, exits);
	});
});

// 키보드로 누른 사람의 포커스는 떠나는 중에도 카카오 버튼의 것이다. 그 버튼이 없어지면 같은 자리에 온 것으로 간다
test.describe('focus after pressing kakao with the keyboard', () => {
	for (const place of PLACES) {
		for (const [id, m] of [['phone_only', PHONE_ONLY], ['both_off', BOTH_OFF]] as const) {
			for (const key of ['Enter', 'Space'] as const) {
				for (const order of ['start_fails_then_result', 'result_then_start_fails'] as const) {
					test(`${place.id}_${key}_${order}_${id}_moves_focus_to_what_came`, async ({ page }) => {
						const api = await installApi(page);
						const methods = api.hold(METHODS);
						const { start } = await leaving(page, place, api, key);
						const fail = () => releaseAndDrain(page, '/auth/kakao/start', () => start.release(UNAVAILABLE));
						const result = () => releaseAndDrain(page, '/auth/methods', () => methods.release(ok(m)));
						if (order === 'start_fails_then_result') {
							await fail();
							await expect(place.failed(page)).toBeVisible();
							await expectOnlyKakao(page, place, '실패 뒤');
							await result();
						} else {
							await result();
							await fail();
						}
						await expectFailedWith(page, place, m, '끝');
						const parts = place.parts(page);
						await expect(m.phone ? parts.phone : parts.none).toBeFocused();
					});
				}
			}
		}
	}

	test('landing_both_on_result_with_the_keyboard_keeps_kakao_usable', async ({ page }) => {
		const api = await installApi(page);
		const methods = api.hold(METHODS);
		const { start } = await leaving(page, LANDING, api, 'Enter');
		await releaseAndDrain(page, '/auth/kakao/start', () => start.release(UNAVAILABLE));
		await releaseAndDrain(page, '/auth/methods', () => methods.release(ok(BOTH_ON)));
		await expectParts(LANDING.parts(page), BOTH_ON, '결과 뒤');
		await expect(LANDING.parts(page).phone, '카카오가 남으면 번호로 옮기지 않는다').not.toBeFocused();
	});
});

// 떠나는 중에 사람이 옮긴 포커스는 사람의 것이다. 카카오가 없어져도 데려가지 않는다("정한 제안" 1)
test.describe('focus moved elsewhere while leaving stays there', () => {
	const elsewhere = (page: Page, place: Place): Locator =>
		place.id === 'landing' ? codeLink(page) : sheetClose(dialog(page));

	for (const place of PLACES) {
		for (const [id, m] of [['phone_only', PHONE_ONLY], ['both_off', BOTH_OFF], ['both_on', BOTH_ON]] as const) {
			for (const order of ['start_fails_then_result', 'result_then_start_fails'] as const) {
				test(`${place.id}_${order}_${id}_keeps_the_moved_focus`, async ({ page }) => {
					const api = await installApi(page);
					const methods = api.hold(METHODS);
					const { start } = await leaving(page, place, api, 'Enter');
					const other = elsewhere(page, place);
					await other.focus();
					await expect(other, '떠나는 중에 옮김').toBeFocused();
					const fail = () => releaseAndDrain(page, '/auth/kakao/start', () => start.release(UNAVAILABLE));
					const result = () => releaseAndDrain(page, '/auth/methods', () => methods.release(ok(m)));
					if (order === 'start_fails_then_result') {
						await fail();
						await expect(place.failed(page)).toBeVisible();
						await expect(other, '실패 뒤').toBeFocused();
						await result();
					} else {
						await result();
						await expect(other, '결과 뒤').toBeFocused();
						await fail();
					}
					await expectFailedWith(page, place, m, '끝');
					await expect(other, '끝').toBeFocused();
				});
			}
		}
	}
});
