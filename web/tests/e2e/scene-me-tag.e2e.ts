// "나" 표는 누르기를 받지 않는다(web-client-scene.md 4-4). 표는 내 버튼 위 16px에 나와
// 뒤에 선 사람 버튼 아래끝과 겹친다. 내 버튼이 DOM에서 뒤(이름 가나다순)에 오면 표가 위에 그려진다.
// 그때 표 자리를 누르면 뒷줄 사람이 눌려야 한다. 데모 경로 /dev/scene의 검사용 쿼리를 쓴다.
// 앞줄 자리 수는 폭으로 정한다(proto-yard.md "좁은 화면 자리 배치" 1): 360 폭 7+3, 390 폭 8+2.
// 그래서 앞줄 오른쪽 끝 자리(360 폭 6, 390 폭 7)를 폭에서 계산한다. 그 위에 뒷줄 바깥 자리 9(B3)가 선다.
import { expect, type Page, test } from '@playwright/test';

// 앞줄 0–7은 "하…"(가나다순 뒤), 뒷줄 8·9는 "가…"(앞). 360 폭에서 뒷줄로 가는 자리 7도 "하…"다.
test.use({ hasTouch: true });

const NAMES = ['하0', '하1', '하2', '하3', '하4', '하5', '하6', '하7', '가8', '가9'];
const TREE = '트리: 질문 보기';

const frontCount = (width: number) => Math.min(8, Math.max(6, Math.floor(width / 48)));

function sceneWidth(page: Page): number {
	const v = page.viewportSize();
	if (!v) throw new Error('화면 크기를 모름');
	return v.width;
}

const open = (page: Page, me: number) =>
	page.goto(`/dev/scene?me=${me}&names=${encodeURIComponent(NAMES.join(','))}`);

for (const side of ['left', 'right'] as const) {
	test(`me_tag_over_the_outer_back_seat_passes_the_tap_to_it_when_me_is_the_${side}_end_of_the_front_row`, async ({
		page
	}) => {
		const nF = frontCount(sceneWidth(page));
		const [me, back] = side === 'left' ? [0, 8] : [nF - 1, 9];
		await open(page, me);
		// 내 버튼이 앞줄이고 DOM에서 뒷줄 버튼보다 뒤에 있어야 표가 위에 그려진다
		const mine = page.getByRole('button', { name: `${NAMES[me]}(나)`, exact: true });
		const backBtn = page.getByRole('button', { name: NAMES[back], exact: true });
		await expect(backBtn).toBeVisible();
		const tag = page.locator('.me');
		await expect(tag).toHaveCount(1);
		const m = await mine.boundingBox();
		const a = await backBtn.boundingBox();
		const t = await tag.boundingBox();
		if (!m || !a || !t) throw new Error('상자를 못 찾음');
		expect(m.y, '내 버튼은 앞줄(뒷줄 버튼 아래)').toBeGreaterThan(a.y);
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

// 트리 버튼은 내 "나" 표까지 피한다(proto-yard.md "좁은 화면 자리 배치" 5·7). 360 폭은 뒷줄 안쪽 자리 7(B2),
// 390 폭은 트리 아래 앞줄 자리 3. 표 자리에 트리 버튼이 있으면 표를 누를 때 트리가 눌린다.
test('tree_button_stops_above_my_me_tag_also_when_me_stands_in_the_inner_back_row', async ({
	page
}) => {
	const nF = frontCount(sceneWidth(page));
	const me = nF <= 7 ? 7 : 3;
	await open(page, me);
	const mine = page.getByRole('button', { name: `${NAMES[me]}(나)`, exact: true });
	const tree = page.getByRole('button', { name: TREE, exact: true });
	const tag = page.locator('.me');
	await expect(tag).toHaveCount(1);
	const m = await mine.boundingBox();
	const tr = await tree.boundingBox();
	const t = await tag.boundingBox();
	if (!m || !tr || !t) throw new Error('상자를 못 찾음');
	if (nF <= 7) {
		// 뒷줄 안쪽: 내 버튼이 앞줄 버튼 위에 있다(앞줄 자리 0보다 위)
		const front0 = await page.getByRole('button', { name: NAMES[0], exact: true }).boundingBox();
		if (!front0) throw new Error('자리 0 상자를 못 찾음');
		expect(m.y + m.height, '내 버튼은 뒷줄').toBeLessThanOrEqual(front0.y + 0.5);
	}
	// 표가 트리 버튼 가로 범위 안에 있다(그래서 트리 버튼이 깎이지 않으면 표를 덮는다)
	expect(t.x).toBeGreaterThan(tr.x);
	expect(t.x + t.width).toBeLessThan(tr.x + tr.width);
	expect(tr.y + tr.height, '트리 아래끝 ≤ 표 위끝').toBeLessThanOrEqual(t.y + 0.5);
	const hit = await page.evaluate(
		([x, y]) => document.elementFromPoint(x as number, y as number)?.getAttribute('aria-label') ?? '',
		[t.x + t.width / 2, t.y + t.height / 2]
	);
	expect(hit, '표 가운데를 누르면 트리가 아니다').not.toBe(TREE);
	// 표 바로 위는 트리다
	await page.touchscreen.tap(t.x + t.width / 2, t.y - 3);
	await expect(page.getByRole('status')).toHaveText('트리');
});
