// 방법 결과(GET /auth/methods)와 카카오 누름의 차례. 수용 기준 1, 3–10을 웹 첫 주소와 로그인 시트의 처음 단계(15)에서 똑같이 본다.
// 명세: docs/design/flows/landing-120.md "상태표: 로그인 버튼 자리", "분기표: 누름과 돌아옴", "기다림 표".
import { expect, test, type Page } from '@playwright/test';
import { COMBOS, METHODS, expectParts, ok, seenAt, watchMethods, type Methods } from '../auth-methods/helpers';
import { installApi, type FakeApi, type Gate, type Reply } from '../flow-01c/fake-api';
import { codeLink, dialog, pathOf, sheetClose } from '../flow-01c/helpers';
import { whenStill } from '../when-still';
import {
	CUT,
	PLACES,
	START,
	STARTED,
	UNAVAILABLE,
	drain,
	expectFailedWith,
	expectNothingButKakao,
	expectOnlyKakao,
	freezeClock,
	pressAnyway,
	releaseAndDrain,
	startCalls,
	watchKakaoExit,
	type Place
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BOTH: Methods = { phone: true, kakao: true };
const PHONE_ONLY: Methods = { phone: true, kakao: false };
const KAKAO_ONLY: Methods = { phone: false, kakao: true };

/** 결과를 받지 못함(둘 다 켜짐과 같다) */
const NOT_RECEIVED: readonly { id: string; reply: Reply }[] = [
	{ id: 'cut', reply: CUT },
	{ id: 'status_503', reply: UNAVAILABLE },
	{ id: 'other_shape', reply: { status: 200, body: { phone: 'false', kakao: 0 } } }
];
const START_FAILS: readonly { id: string; reply: Reply }[] = [
	{ id: 'status_403', reply: { status: 403, body: { error: 'forbidden' } } },
	{ id: 'status_503', reply: UNAVAILABLE },
	{ id: 'cut', reply: CUT },
	{ id: 'other_shape', reply: { status: 200, body: {} } }
];

interface Pending {
	api: FakeApi;
	methods: Gate;
	start: Gate;
	exits: () => number;
}

/** 방법 결과와 start를 붙잡은 채 그곳을 연다 */
async function openPending(page: Page, place: Place): Promise<Pending> {
	const api = await installApi(page);
	const methods = api.hold(METHODS);
	const start = api.hold(START);
	const exits = await watchKakaoExit(page);
	await page.goto(place.path);
	await expect.poll(() => methods.held).toBe(1);
	await expectOnlyKakao(page, place, '기다리는 중');
	return { api, methods, start, exits };
}

/** 카카오를 누르고 start가 붙잡힐 때까지 */
async function pressKakao(page: Page, place: Place, p: Pending): Promise<void> {
	await place.parts(page).kakao.click();
	await expect.poll(() => p.start.held).toBe(1);
}

const giveMethods = (page: Page, p: Pending, r: Methods | Reply) =>
	releaseAndDrain(page, '/auth/methods', () => p.methods.release('status' in r ? r : ok(r)));
const endStart = (page: Page, p: Pending, r: Reply) =>
	releaseAndDrain(page, '/auth/kakao/start', () => p.start.release(r));

for (const place of PLACES) {
	const kakaoBox = (page: Page) =>
		whenStill(place.parts(page).kakao, (el) => {
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom };
		});

	test.describe(`${place.id}: waiting for the methods result`, () => {
		test(`${place.id}_shows_only_a_working_kakao_button_while_methods_are_pending`, async ({ page }) => {
			await watchMethods(page);
			await openPending(page, place);
			await drain(page);
			await expectOnlyKakao(page, place, '계속 기다리는 중');
			expect(await seenAt(page, place.id === 'landing' ? 'page' : 'dialog')).toEqual(['kakao']);
			// 기다리는 중임을 알리는 글이 없다
			await expect(page.getByRole('status').filter({ hasText: /\S/ })).toHaveCount(0);
		});

		test(`${place.id}_kakao_only_result_changes_nothing_and_keeps_the_kakao_box`, async ({ page }) => {
			const p = await openPending(page, place);
			const before = await kakaoBox(page);
			await giveMethods(page, p, KAKAO_ONLY);
			await expectOnlyKakao(page, place, '카카오만 켜짐');
			expect(await kakaoBox(page)).toEqual(before);
		});

		test(`${place.id}_both_on_result_adds_phone_and_notice_above_without_moving_kakao`, async ({ page }) => {
			test.skip(test.info().project.name === 'chromium-360', '수용 기준 4는 390x844다');
			const p = await openPending(page, place);
			const before = await kakaoBox(page);
			await giveMethods(page, p, BOTH);
			const parts = place.parts(page);
			await expectParts(parts, BOTH, place.id);
			const after = await kakaoBox(page);
			// 시트는 아래 끝, 첫 화면은 위치(수용 기준 15)
			expect(Math.abs(after.bottom - before.bottom), '카카오 버튼의 아래 끝').toBeLessThanOrEqual(1);
			expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
			if (place.id === 'landing') expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
			for (const [name, l] of [['번호 버튼', parts.phone], ['두 계정 안내', parts.notice]] as const) {
				const b = await l.boundingBox();
				expect(b, name).not.toBeNull();
				expect((b?.y ?? 0) + (b?.height ?? 0), `${name}는 카카오 위`).toBeLessThanOrEqual(after.y + 1);
			}
		});

		for (const { id, m } of COMBOS.filter((c) => !c.m.kakao)) {
			test(`${place.id}_${id}_result_removes_kakao_and_moves_its_focus_to_what_came`, async ({ page }) => {
				const p = await openPending(page, place);
				const parts = place.parts(page);
				await parts.kakao.focus();
				await giveMethods(page, p, m);
				await expectParts(parts, m, place.id);
				await expect(m.phone ? parts.phone : parts.none).toBeFocused();
				await place.expectRest(page);
			});

			test(`${place.id}_${id}_result_leaves_focus_alone_when_it_is_elsewhere`, async ({ page }) => {
				const p = await openPending(page, place);
				const other = place.id === 'landing' ? codeLink(page) : sheetClose(dialog(page));
				await other.focus();
				await giveMethods(page, p, m);
				await expectParts(place.parts(page), m, place.id);
				await expect(other).toBeFocused();
			});

			test(`${place.id}_${id}_result_during_a_held_press_makes_the_press_do_nothing`, async ({ page }) => {
				const p = await openPending(page, place);
				await place.parts(page).kakao.hover();
				await page.mouse.down();
				await giveMethods(page, p, m);
				await expectParts(place.parts(page), m, place.id);
				await page.mouse.up();
				await drain(page);
				expect(startCalls(p.api)).toBe(0);
				expect(p.api.calls.filter((c) => c.method === 'POST' && c.path.startsWith('/auth/'))).toEqual([]);
				await expectParts(place.parts(page), m, `${place.id} 뗀 뒤`);
				await expect(dialog(page)).toHaveCount(place.id === 'sheet' ? 1 : 0);
			});
		}

		test(`${place.id}_both_on_result_during_a_held_press_still_starts_kakao`, async ({ page }) => {
			const p = await openPending(page, place);
			await place.parts(page).kakao.hover();
			await page.mouse.down();
			await giveMethods(page, p, BOTH);
			await expect(place.parts(page).phone).toBeVisible();
			await page.mouse.up();
			await expect.poll(() => p.start.held).toBe(1);
		});

		for (const { id, reply } of NOT_RECEIVED) {
			test(`${place.id}_methods_not_received_${id}_after_waiting_shows_both`, async ({ page }) => {
				const p = await openPending(page, place);
				await giveMethods(page, p, reply);
				await expectParts(place.parts(page), BOTH, place.id);
			});
		}

		test(`${place.id}_methods_wait_ends_at_20s_with_both_and_ignores_the_late_result`, async ({ page }) => {
			await freezeClock(page);
			const p = await openPending(page, place);
			await page.clock.runFor(19_000);
			await expectOnlyKakao(page, place, '19초');
			await page.clock.runFor(1_100);
			await expectParts(place.parts(page), BOTH, '20초');
			p.methods.release(ok({ phone: false, kakao: false }));
			await drain(page);
			await page.clock.runFor(1_000);
			await expectParts(place.parts(page), BOTH, '늦은 결과 뒤');
		});
	});

	test.describe(`${place.id}: pressing kakao before the methods result`, () => {
		test(`${place.id}_kakao_leaves_with_one_start_without_waiting_for_methods`, async ({ page }) => {
			const p = await openPending(page, place);
			await place.parts(page).kakao.evaluate((el) => {
				(el as HTMLElement).click();
				(el as HTMLElement).click();
			});
			await expect.poll(() => p.start.held).toBe(1);
			await pressAnyway(place.parts(page).kakao);
			await drain(page);
			expect(startCalls(p.api)).toBe(1);
			expect(p.exits()).toBe(0);
			p.start.release(STARTED);
			await expect.poll(p.exits).toBe(1);
			expect(startCalls(p.api)).toBe(1);
			expect(p.methods.held).toBe(1);
		});

		for (const { id, m } of COMBOS) {
			test(`${place.id}_${id}_result_while_leaving_changes_nothing_and_it_still_leaves`, async ({ page }) => {
				const p = await openPending(page, place);
				await pressKakao(page, place, p);
				await giveMethods(page, p, m);
				await expectNothingButKakao(page, place, '떠나는 중');
				p.start.release(STARTED);
				await expect.poll(p.exits).toBe(1);
			});

			test(`${place.id}_${id}_result_while_leaving_is_drawn_when_start_fails`, async ({ page }) => {
				const p = await openPending(page, place);
				await pressKakao(page, place, p);
				await giveMethods(page, p, m);
				await expectNothingButKakao(page, place, '떠나는 중');
				await endStart(page, p, UNAVAILABLE);
				await expectFailedWith(page, place, m, 'start 실패 뒤');
				expect(p.exits()).toBe(0);
			});

			test(`${place.id}_start_failure_then_${id}_result_follows_the_result`, async ({ page }) => {
				const p = await openPending(page, place);
				await pressKakao(page, place, p);
				await endStart(page, p, UNAVAILABLE);
				await expectFailedWith(page, place, KAKAO_ONLY, '결과 전 실패');
				await giveMethods(page, p, m);
				await expectFailedWith(page, place, m, '결과 뒤');
			});
		}

		for (const { id, reply } of START_FAILS) {
			test(`${place.id}_start_failure_${id}_shows_the_line_and_kakao_can_be_pressed_again`, async ({ page }) => {
				const p = await openPending(page, place);
				await pressKakao(page, place, p);
				await endStart(page, p, reply);
				await expectFailedWith(page, place, KAKAO_ONLY, id);
				p.api.on(START, () => STARTED);
				await place.parts(page).kakao.click();
				await expect.poll(p.exits).toBe(1);
				expect(startCalls(p.api)).toBe(2);
			});
		}

		test(`${place.id}_methods_20s_while_leaving_waits_for_the_end_of_start`, async ({ page }) => {
			await freezeClock(page);
			const p = await openPending(page, place);
			await page.clock.runFor(10_000);
			await pressKakao(page, place, p);
			// 방법 결과의 20초는 지났고 start의 20초는 아직이다
			await page.clock.runFor(11_000);
			await expectNothingButKakao(page, place, '떠나는 중 방법 20초');
			await expect(place.failed(page)).toHaveCount(0);
			await endStart(page, p, UNAVAILABLE);
			await expectFailedWith(page, place, BOTH, 'start 실패 뒤');
		});

		test(`${place.id}_start_not_ended_in_20s_fails_and_its_late_answer_does_not_leave`, async ({ page }) => {
			await freezeClock(page);
			const p = await openPending(page, place);
			await giveMethods(page, p, KAKAO_ONLY);
			await pressKakao(page, place, p);
			await page.clock.runFor(19_000);
			await expect(place.failed(page), '19초').toHaveCount(0);
			await page.clock.runFor(1_100);
			await expectFailedWith(page, place, KAKAO_ONLY, '20초');
			const path = pathOf(page);
			p.start.release(STARTED);
			await drain(page);
			await page.clock.runFor(1_000);
			await drain(page);
			expect(p.exits(), '늦은 start').toBe(0);
			expect(pathOf(page)).toBe(path);
			await expectFailedWith(page, place, KAKAO_ONLY, '늦은 start 뒤');
			p.api.on(START, () => STARTED);
			await place.parts(page).kakao.click();
			await expect.poll(p.exits).toBe(1);
		});
	});
}

test('closing_the_sheet_while_leaving_makes_the_late_start_answer_do_nothing', async ({ page }) => {
	const place = PLACES[1] as Place;
	const p = await openPending(page, place);
	await pressKakao(page, place, p);
	await sheetClose(dialog(page)).click();
	await expect(dialog(page)).toHaveCount(0);
	await endStart(page, p, STARTED);
	expect(p.exits()).toBe(0);
	expect(pathOf(page)).toBe('/');
});

test('phone_only_result_after_a_failed_start_keeps_phone_login_working', async ({ page }) => {
	const place = PLACES[0] as Place;
	const p = await openPending(page, place);
	await pressKakao(page, place, p);
	await endStart(page, p, UNAVAILABLE);
	await giveMethods(page, p, PHONE_ONLY);
	await place.parts(page).phone.click();
	await expect(dialog(page)).toBeVisible();
});
