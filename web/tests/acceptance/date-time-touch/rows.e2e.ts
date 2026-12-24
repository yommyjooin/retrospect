// 터치 기기의 날짜·시각 줄은 진짜 기기 칸이다(#746). 아이폰 사파리는 날짜·시각 칸의 showPicker()를 지원하지 않는다(webkit.org/b/261703).
// 명세: 이슈 #746 완료 기준, PM 확정 계약 1–5(README), flows 10 "날짜·시각 고르기", system.md 8-3(줄 모양, 48px).
// 틀렸다면 보일 증거: 줄을 눌러도 닿는 것이 칸이 아니다. 고른 값이 저장 요청에 없다. 재설정 뒤 줄의 글과 칸의 값이 다르다.
import { expect, test } from '@playwright/test';
import { alertWith } from '../flow-04/helpers';
import { calendar, matchesFinePointer, timeList } from '../date-time-desktop/helpers';
import {
	KINDS,
	NAME,
	PICKER_SUPPORT,
	PLACES,
	breakShowPicker,
	expectRowIsTheField,
	expectRowText,
	expectVisibleFocusOnRow,
	fieldOf,
	linkedText,
	pickOnRow,
	place,
	settledRow,
	tabStopsOnRow
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const FIRST_TIME = '저녁 7시';
const PICK_TIME = { value: '19:30', text: '저녁 7시 30분' };
const seoul = (date: string, time: string) => Date.parse(`${date}T${time}:00+09:00`);

for (const p of PLACES) {
	test.describe(p.id, () => {
		test(`${p.id}_every_point_of_both_rows_is_the_real_device_field`, async ({ page }) => {
			const { scope } = await p.open(page);
			expect(await matchesFinePointer(page), '터치 기기 설정').toBe(false);
			for (const kind of KINDS) await expectRowIsTheField(page, scope, kind);
		});

		for (const support of PICKER_SUPPORT) {
			test(`${p.id}_value_picked_where_the_row_is_pressed_is_saved_when_show_picker_is_${support}`, async ({ page }) => {
				await breakShowPicker(page, support);
				const { api, scope } = await p.open(page);
				await expectRowText(scope, 'date', p.first.text);
				await expectRowText(scope, 'time', FIRST_TIME);
				for (const kind of KINDS) await expectRowIsTheField(page, scope, kind);
				await pickOnRow(page, scope, 'date', p.pick.date);
				await expectRowText(scope, 'date', p.pick.text);
				await pickOnRow(page, scope, 'time', PICK_TIME.value);
				await expectRowText(scope, 'time', PICK_TIME.text);
				await p.save(page, scope);
				await expect.poll(() => p.sent(api).length).toBe(1);
				expect(p.sent(api).map((x) => Date.parse(x))).toEqual([seoul(p.pick.date, PICK_TIME.value)]);
			});
		}

		test(`${p.id}_clearing_a_field_keeps_the_last_value_in_the_row_the_field_and_the_request`, async ({ page }) => {
			const { api, scope } = await p.open(page);
			await pickOnRow(page, scope, 'date', p.pick.date);
			await pickOnRow(page, scope, 'time', PICK_TIME.value);
			// 두 번 비운다: 값이 바뀌지 않아 화면을 다시 그리지 않는 구현은 칸이 빈 채로 남는다
			for (const round of ['첫 번째', '두 번째']) {
				await pickOnRow(page, scope, 'date', '');
				await expect(fieldOf(scope, 'date'), `${round} 재설정 뒤 날짜 칸`).toHaveValue(p.pick.date);
				await expectRowText(scope, 'date', p.pick.text);
				await pickOnRow(page, scope, 'time', '');
				await expect(fieldOf(scope, 'time'), `${round} 재설정 뒤 시각 칸`).toHaveValue(PICK_TIME.value);
				await expectRowText(scope, 'time', PICK_TIME.text);
			}
			await p.save(page, scope);
			await expect.poll(() => p.sent(api).length).toBe(1);
			expect(p.sent(api).map((x) => Date.parse(x))).toEqual([seoul(p.pick.date, PICK_TIME.value)]);
		});

		test(`${p.id}_fields_are_named_and_each_row_has_one_focus_stop_with_a_visible_mark`, async ({ page }) => {
			const { scope } = await p.open(page);
			for (const kind of KINDS) {
				const field = fieldOf(scope, kind);
				await expect(field).toHaveAccessibleName(NAME[kind]);
				expect(
					await field.evaluate((el) => el.closest('[aria-hidden="true"], [inert]') === null),
					`${NAME[kind]} 칸은 스크린 리더에 숨지 않는다`
				).toBe(true);
				expect(await tabStopsOnRow(scope, kind), `${NAME[kind]} 줄에서 초점이 가는 곳`).toEqual([`input[type=${kind}]`]);
				await expectVisibleFocusOnRow(page, scope, kind);
			}
		});
	});
}

test('tapping_a_row_focuses_its_field_and_the_page_does_not_cancel_the_press', async ({ page }) => {
	// 누름을 취소하면(preventDefault) 아이폰은 칸을 눌러도 선택기를 열지 않는다
	await page.addInitScript(() => {
		const w = window as unknown as { __td746Cancelled: string[] };
		w.__td746Cancelled = [];
		for (const type of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
			window.addEventListener(type, (e) => {
				if (e.defaultPrevented) w.__td746Cancelled.push(type);
			});
	});
	const { scope } = await place('manage_reveal').open(page);
	await page.evaluate(() => ((window as unknown as { __td746Cancelled: string[] }).__td746Cancelled = []));
	for (const kind of KINDS) {
		const r = await settledRow(scope, kind);
		await page.touchscreen.tap(r.x + 24, r.y + r.height / 2);
		await expect(fieldOf(scope, kind), `${NAME[kind]} 줄을 누르면 그 칸에 초점`).toBeFocused();
		await expect(calendar(page)).toHaveCount(0);
		await expect(timeList(page)).toHaveCount(0);
	}
	expect(await page.evaluate(() => (window as unknown as { __td746Cancelled: string[] }).__td746Cancelled)).toEqual([]);
});

test.describe('narrow screen', () => {
	test.use({ viewport: { width: 320, height: 640 } });
	for (const id of ['create_reveal', 'manage_transition']) {
		test(`${id}_every_point_of_both_rows_is_the_real_device_field_at_320px`, async ({ page }) => {
			const { scope } = await place(id).open(page);
			for (const kind of KINDS) await expectRowIsTheField(page, scope, kind);
		});
	}
});

// 범위 밖 시각을 골라 저장(다음)하면 나오는 오류 한 줄(flows 10 분기표, 10-B, "질문 보태기 마감 정하기" 경계). 지금은 서울 2026-12-08 10:00
const OUT_OF_RANGE = [
	{ id: 'create_reveal', date: '2026-12-08', time: '09:00' },
	{ id: 'create_deadline', date: '2026-12-08', time: '09:59' },
	{ id: 'manage_reveal', date: '2026-12-08', time: '10:30' },
	{ id: 'manage_deadline', date: '2026-12-25', time: '19:01' }
] as const;

for (const { id, date, time } of OUT_OF_RANGE) {
	test(`${id}_error_sentence_is_linked_to_a_field_and_the_rows_stay_pressable`, async ({ page }) => {
		const p = place(id);
		const { api, scope } = await p.open(page);
		await pickOnRow(page, scope, 'date', date);
		await pickOnRow(page, scope, 'time', time);
		await (id === 'create_reveal' ? page.getByRole('button', { name: '다음', exact: true }) : scope.getByRole('button', { name: '저장', exact: true })).click();
		const alert = (id === 'create_reveal' ? alertWith(page) : scope.getByRole('alert').filter({ hasText: /\S/ })).first();
		await expect(alert).toBeVisible();
		const sentence = (await alert.innerText()).trim();
		await expect
			.poll(async () => (await Promise.all(KINDS.map((k) => linkedText(fieldOf(scope, k))))).join(' | '), {
				message: `칸에 연결된 글에 오류 문장이 있다: ${sentence}`
			})
			.toContain(sentence);
		expect(p.sent(api)).toEqual([]);
		// 오류 문장이 줄을 덮거나 칸을 막지 않는다
		for (const kind of KINDS) {
			await pickOnRow(page, scope, kind, kind === 'date' ? p.pick.date : PICK_TIME.value);
			await expectRowText(scope, kind, kind === 'date' ? p.pick.text : PICK_TIME.text);
		}
	});
}
