// "나" 표는 누르기를 받지 않는다(web-client-scene.md 4-4). 표는 내 버튼 위 16px에 나와
// 뒷줄 버튼 아래끝과 겹친다. 내 버튼이 DOM에서 뒤(이름 가나다순)에 오면 표가 위에 그려진다.
// 그때 표 자리를 누르면 뒷줄 사람이 눌려야 한다. 데모 경로 /dev/scene의 검사용 쿼리를 쓴다.
import { expect, test } from '@playwright/test';

// 앞줄 0–7은 "하…"(가나다순 뒤), 뒷줄 8·9는 "가…"(앞)
test.use({ hasTouch: true });

const NAMES = ['하0', '하1', '하2', '하3', '하4', '하5', '하6', '하7', '가8', '가9'];

for (const [me, back] of [
	[0, 8],
	[7, 9]
] as const) {
	test(`me_tag_over_back_row_seat_${back}_passes_the_tap_to_it_when_me_is_seat_${me}`, async ({ page }) => {
		await page.goto(`/dev/scene?me=${me}&names=${encodeURIComponent(NAMES.join(','))}`);
		const backBtn = page.getByRole('button', { name: NAMES[back], exact: true });
		await expect(backBtn).toBeVisible();
		const tag = page.locator('.me');
		await expect(tag).toHaveCount(1);
		const a = await backBtn.boundingBox();
		const t = await tag.boundingBox();
		if (!a || !t) throw new Error('상자를 못 찾음');
		// 표와 뒷줄 버튼이 겹치는 곳 가운데(겹치지 않으면 이 검사는 뜻이 없다)
		const l = Math.max(a.x, t.x);
		const r = Math.min(a.x + a.width, t.x + t.width);
		const top = Math.max(a.y, t.y);
		const bottom = Math.min(a.y + a.height, t.y + t.height);
		expect(r - l, '표와 뒷줄 버튼의 가로 겹침').toBeGreaterThan(2);
		expect(bottom - top, '표와 뒷줄 버튼의 세로 겹침').toBeGreaterThan(2);
		await page.touchscreen.tap((l + r) / 2, (top + bottom) / 2);
		await expect(page.getByRole('status')).toHaveText(`자리 ${back}`);
	});
}
