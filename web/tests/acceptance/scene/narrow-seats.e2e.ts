// 좁은 화면 사람 자리(이슈 #95), proto-yard.md "좁은 화면 자리 배치" 4·6.
// - 288px 이상: 화면의 사람 버튼끼리 겹치지 않고, 버튼 가운데를 누르면 그 자리 사람이 눌린다.
// - 288px 미만: 앞줄 이웃이 (288 − W)/5 px 겹친다. 겹친 띠 안을 누르면 누른 점에서 버튼 가운데까지 가장 가까운
//   버튼이 눌린다(DOM 순서가 아님). 버튼은 48px 아래로 줄이지 않는다.
// 데모 경로 /dev/scene의 검사용 쿼리 names(쉼표로 10개)·me(나 자리)를 쓴다. 눌린 자리는 role=status "자리 N"이다.
// 280px는 겹침이 1.6px뿐이라 누르는 점을 띠 안에 확실히 둘 수 없다. 그래서 240·264px로 본다.
import { expect, type Page, test } from '@playwright/test';
import { findSmallTouchTargets } from '../../e2e/principles';

// 이름 가나다순이 자리 번호와 거꾸로다(DOM 순서 = 9, 8, …, 0). 띠 양쪽을 다 누르므로 순서가 어느 쪽이든 DOM 순서로 고르면 한쪽이 틀린다.
const NAMES = ['하0', '파1', '타2', '카3', '차4', '자5', '아6', '사7', '바8', '가9'];
const ME = 9;
const url = `/dev/scene?me=${ME}&names=${encodeURIComponent(NAMES.join(','))}`;

type Rect = { x: number; y: number; width: number; height: number };

async function seatBox(page: Page, seat: number): Promise<Rect> {
	const name = seat === ME ? `${NAMES[seat]}(나)` : (NAMES[seat] ?? '');
	const btn = page.getByRole('button', { name, exact: true });
	await expect(btn, `자리 ${seat} 버튼`).toBeVisible();
	const box = await btn.boundingBox();
	if (!box) throw new Error(`자리 ${seat} 상자를 못 찾음`);
	return box;
}

async function pressedAfter(page: Page, act: () => Promise<void>): Promise<string> {
	await expect(page.getByRole('status')).toHaveText('');
	await act();
	const status = page.getByRole('status');
	await expect(status).not.toHaveText('');
	return (await status.textContent()) ?? '';
}

for (const [width, height, dpr] of [
	[240, 600, 2],
	[264, 640, 3]
] as const) {
	test.describe(`narrow scene ${width}x${height} dpr ${dpr}`, () => {
		test.use({
			viewport: { width, height },
			deviceScaleFactor: dpr,
			hasTouch: true
		});

		for (const [a, b] of [
			[0, 1],
			[2, 3],
			[4, 5]
		] as const) {
			test(`tap_in_the_overlap_of_seats_${a}_and_${b}_picks_the_nearest_button_center_${width}`, async ({
				page
			}) => {
				await page.goto(url);
				const left = await seatBox(page, a);
				const right = await seatBox(page, b);
				const bandL = right.x;
				const bandR = left.x + left.width;
				expect(bandR - bandL, '앞줄 이웃 겹침(띠 폭)').toBeGreaterThan(2);
				expect(Math.abs(left.y - right.y), '같은 줄').toBeLessThan(1);
				const y = left.y + left.height / 2;
				// 띠 왼쪽 끝 근처: 왼쪽 버튼 가운데가 더 가깝다 / 오른쪽 끝 근처: 오른쪽 버튼 가운데가 더 가깝다
				const nearLeft = bandL + 0.75;
				const nearRight = bandR - 0.75;
				expect(Math.abs(nearLeft - (left.x + 24))).toBeLessThan(
					Math.abs(nearLeft - (right.x + 24))
				);
				expect(Math.abs(nearRight - (right.x + 24))).toBeLessThan(
					Math.abs(nearRight - (left.x + 24))
				);
				expect(await pressedAfter(page, () => page.touchscreen.tap(nearLeft, y))).toBe(`자리 ${a}`);
				await page.goto(url);
				expect(await pressedAfter(page, () => page.touchscreen.tap(nearRight, y))).toBe(
					`자리 ${b}`
				);
			});
		}

		test(`mouse_click_in_the_overlap_also_picks_the_nearest_button_center_${width}`, async ({
			page
		}) => {
			await page.goto(url);
			const left = await seatBox(page, 1);
			const right = await seatBox(page, 2);
			const y = left.y + left.height / 2;
			expect(left.x + left.width - right.x).toBeGreaterThan(2);
			expect(await pressedAfter(page, () => page.mouse.click(right.x + 0.75, y))).toBe('자리 1');
			await page.goto(url);
			expect(await pressedAfter(page, () => page.mouse.click(left.x + left.width - 0.75, y))).toBe(
				'자리 2'
			);
		});

		test(`person_buttons_stay_48px_or_more_${width}`, async ({ page }) => {
			await page.goto(url);
			for (let seat = 0; seat < 10; seat++) {
				const b = await seatBox(page, seat);
				expect(b.width, `자리 ${seat} 폭`).toBeGreaterThanOrEqual(47.5);
				expect(b.height, `자리 ${seat} 높이`).toBeGreaterThanOrEqual(47.5);
				expect(b.x).toBeGreaterThanOrEqual(-0.5);
				expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
			}
			expect(await findSmallTouchTargets(page)).toEqual([]);
		});
	});
}

for (const [width, height, dpr] of [
	[320, 568, 2],
	[360, 740, 2.625],
	[375, 812, 3]
] as const) {
	test.describe(`scene ${width}x${height} dpr ${dpr}`, () => {
		test.use({
			viewport: { width, height },
			deviceScaleFactor: dpr,
			hasTouch: true
		});

		test(`person_buttons_do_not_overlap_on_screen_${width}`, async ({ page }) => {
			await page.goto(url);
			const boxes: Rect[] = [];
			for (let seat = 0; seat < 10; seat++) boxes.push(await seatBox(page, seat));
			for (let i = 0; i < 10; i++) {
				for (let j = i + 1; j < 10; j++) {
					const a = boxes[i] as Rect;
					const b = boxes[j] as Rect;
					const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
					const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
					expect(w > 0.5 && h > 0.5, `자리 ${i}·${j} 겹침 ${w.toFixed(1)}×${h.toFixed(1)}`).toBe(
						false
					);
				}
			}
		});

		test(`tapping_the_center_of_each_back_row_button_presses_that_seat_${width}`, async ({
			page
		}) => {
			const nF = Math.min(8, Math.max(6, Math.floor(width / 48)));
			for (let seat = nF; seat < 10; seat++) {
				await page.goto(url);
				const b = await seatBox(page, seat);
				expect(
					await pressedAfter(page, () =>
						page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
					)
				).toBe(`자리 ${seat}`);
			}
		});
	});
}
