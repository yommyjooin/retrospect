// "정말 보인다" 검사(visible.ts, 이슈 #309)가 무엇을 잡고 무엇을 놓아주는지 작은 페이지로 본다.
// 잡아야 하는 것마다 `toBeVisible`은 통과하는 것도 같이 보인다(그래서 이 검사가 따로 필요하다).
import { expect, test, type Page } from '@playwright/test';
import { expectReallyVisible, reallyVisibleProblem } from './visible';

const LINE = '답을 남기거나 만든 시즌이 여기에 모여요.';

async function page390(page: Page, body: string) {
	await page.setContent(
		`<!doctype html><html><body style="margin:0;font:16px sans-serif">${body}</body></html>`
	);
}

const target = (page: Page) => page.getByText(LINE, { exact: true });

test.describe('really visible check', () => {
	test('a_plain_line_in_view_is_really_visible', async ({ page }) => {
		await page390(page, `<p style="margin:100px 20px">${LINE}</p>`);
		expect(await reallyVisibleProblem(target(page))).toBeNull();
		await expectReallyVisible(target(page));
	});

	test('a_line_inside_a_zero_height_overflow_hidden_parent_is_not_visible_but_toBeVisible_passes', async ({ page }) => {
		// #260 반려 모양: 장면 칸 높이 0 + overflow hidden, 말풍선은 그 안에 absolute
		await page390(
			page,
			`<div id="scene" style="position:relative;height:0;overflow:hidden">
				<div style="position:absolute;top:120px;left:20px;width:300px">${LINE}</div>
			</div>`
		);
		await expect(target(page)).toBeVisible();
		const problem = await reallyVisibleProblem(target(page));
		expect(problem).toContain('잘라 낸 조상');
		expect(problem).toContain('#scene');
	});

	test('a_line_covered_by_another_element_is_not_visible_but_toBeVisible_passes', async ({ page }) => {
		await page390(
			page,
			`<p style="margin:100px 20px">${LINE}</p>
			<div id="cover" style="position:fixed;inset:0;background:#fff"></div>`
		);
		await expect(target(page)).toBeVisible();
		const problem = await reallyVisibleProblem(target(page));
		expect(problem).toContain('덮는다');
		expect(problem).toContain('#cover');
	});

	test('a_line_half_covered_on_its_right_side_is_not_visible', async ({ page }) => {
		await page390(
			page,
			`<p style="margin:100px 20px;width:max-content">${LINE}</p>
			<div id="cover" style="position:fixed;top:0;bottom:0;left:200px;right:0;background:#fff"></div>`
		);
		expect(await reallyVisibleProblem(target(page))).toContain('덮는다');
	});

	// #415: visible.ts 머리 주석 "clip-path로 잘린 점은 elementFromPoint가 그 요소를 돌려주지 않아 잡힌다"의 증거.
	// clip-path는 상자 크기와 overflow를 바꾸지 않아 toBeVisible도, 넓이 검사도 통과한다. 점 검사만 잡는다.
	test('a_line_fully_cut_by_its_own_clip_path_is_not_visible_but_toBeVisible_passes', async ({ page }) => {
		await page390(page, `<p id="cut" style="margin:100px 20px;clip-path:inset(0 0 0 100%)">${LINE}</p>`);
		await expect(target(page)).toBeVisible();
		const problem = await reallyVisibleProblem(target(page));
		expect(problem).not.toBeNull();
		expect(problem).toContain('덮는다');
	});

	test('a_line_cut_by_an_ancestor_clip_path_is_not_visible_but_toBeVisible_passes', async ({ page }) => {
		await page390(page, `<div id="scene" style="clip-path:inset(50%)"><p style="margin:100px 20px">${LINE}</p></div>`);
		await expect(target(page)).toBeVisible();
		expect(await reallyVisibleProblem(target(page))).toContain('덮는다');
	});

	test('a_line_whose_right_part_is_cut_by_clip_path_is_not_visible', async ({ page }) => {
		// 왼쪽 절반만 남긴다: 25% 점은 보이고 75% 점은 잘린다
		await page390(page, `<p style="margin:100px 20px;width:max-content;clip-path:inset(0 50% 0 0)">${LINE}</p>`);
		await expect(target(page)).toBeVisible();
		expect(await reallyVisibleProblem(target(page))).toContain('덮는다');
	});

	test('a_clip_path_that_cuts_nothing_keeps_the_line_visible', async ({ page }) => {
		// 반례: clip-path가 있어도 글을 자르지 않으면 통과한다(clip-path만 보고 실패하지 않는다)
		await page390(page, `<p style="margin:100px 20px;clip-path:inset(0)">${LINE}</p>`);
		expect(await reallyVisibleProblem(target(page))).toBeNull();
	});

	test('a_line_below_the_viewport_is_not_visible', async ({ page }) => {
		await page390(page, `<p style="position:absolute;top:5000px;left:20px">${LINE}</p>`);
		expect(await reallyVisibleProblem(target(page))).toContain('뷰포트 밖');
	});

	test('a_transparent_line_is_not_visible', async ({ page }) => {
		await page390(page, `<div style="opacity:0.05"><p style="margin:100px 20px">${LINE}</p></div>`);
		expect(await reallyVisibleProblem(target(page))).toContain('opacity');
	});

	test('a_bubble_with_pointer_events_none_is_still_visible_and_keeps_its_style', async ({ page }) => {
		// 누름이 아래로 지나가는 말풍선(flows 02 첫 진입 안내)도 잘못 실패하지 않는다
		await page390(page, `<p id="b" style="margin:100px 20px;pointer-events:none">${LINE}</p>`);
		expect(await reallyVisibleProblem(target(page))).toBeNull();
		expect(await page.locator('#b').evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
		expect(await page.locator('#b').evaluate((e) => (e as HTMLElement).style.pointerEvents)).toBe('none');
	});

	test('an_absolute_line_is_not_clipped_by_a_static_overflow_parent_it_escapes', async ({ page }) => {
		await page390(
			page,
			`<div style="position:relative">
				<div style="height:0;overflow:hidden">
					<p style="position:absolute;top:100px;left:20px;margin:0">${LINE}</p>
				</div>
			</div>`
		);
		expect(await reallyVisibleProblem(target(page))).toBeNull();
	});

	test('a_missing_element_reports_the_count', async ({ page }) => {
		await page390(page, `<p>다른 글</p>`);
		expect(await reallyVisibleProblem(target(page))).toContain('0개');
	});

	test('the_wait_retries_until_an_animation_reveals_the_line', async ({ page }) => {
		await page390(
			page,
			`<div id="scene" style="height:0;overflow:hidden"><p style="margin:100px 20px">${LINE}</p></div>
			<script>setTimeout(() => { document.getElementById('scene').style.height = '400px'; }, 400);</script>`
		);
		expect(await reallyVisibleProblem(target(page))).not.toBeNull();
		await expectReallyVisible(target(page), { timeout: 3_000 });
	});
});
