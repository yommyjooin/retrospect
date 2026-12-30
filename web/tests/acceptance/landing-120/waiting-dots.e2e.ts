// 표시가 있을 때 `/`의 점 셋과 바탕색(수용 기준 27). 기다리는 화면의 생김새는 이 파일에만 둔다.
// 명세: docs/design/flows/landing-120.md "/를 열 때" 표, 00-common-states.md 0-17. 점은 움직임 줄이기에서 잰다(자리가 움직이지 않는다).
import { expect, test, type Page } from '@playwright/test';
import { expectHeld, holdApi, loadingDotGroups, viewportCenter, type DotGroup } from '../feedback-714/helpers';
import { installApi } from '../flow-01c/fake-api';
import { expectSeasonTab, kakaoLogin, nicknameField, phoneLoginFromLanding } from '../flow-01c/helpers';
import { seedLoginMark } from '../login-mark';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', reducedMotion: 'reduce' });

/** 0-17 "각 차이 8px 이하" */
const CENTER_TOL = 8;
/** 0-17 "두 기다림의 점 묶음 가운데 차이 2px 이하" */
const NO_JUMP = 2;

async function centeredDots(page: Page, why: string): Promise<DotGroup> {
	let found: DotGroup[] = [];
	await expect
		.poll(async () => {
			found = await loadingDotGroups(page);
			return found.length;
		}, `${why}: 점 묶음 하나`)
		.toBe(1);
	const g = found[0] as DotGroup;
	const c = await viewportCenter(page);
	expect(Math.abs(g.cx - c.x), `${why}: 가로`).toBeLessThanOrEqual(CENTER_TOL);
	expect(Math.abs(g.cy - c.y), `${why}: 세로`).toBeLessThanOrEqual(CENTER_TOL);
	return g;
}

/** 글, 점, 시즌 탭의 빈 마당 그림(y 100보다 아래)이 없는 두 곳(왼쪽·오른쪽 가장자리)에 실제로 칠해진 색. 색 값은 적지 않고 두 화면을 견준다 */
async function paintedEdges(page: Page): Promise<string[]> {
	const { width } = page.viewportSize() ?? { width: 390, height: 844 };
	const out: string[] = [];
	for (const x of [2, width - 4]) {
		const png = await page.screenshot({ clip: { x, y: 100, width: 2, height: 2 } });
		out.push(png.toString('base64'));
	}
	return out;
}

test('marked_first_address_waits_on_the_same_background_as_the_season_tab', async ({ page }) => {
	await installApi(page, { loggedIn: true });
	await seedLoginMark(page);
	const me = await holdApi(page, (p, m) => m === 'GET' && p === '/auth/me');
	const list = await holdApi(page, (p, m) => m === 'GET' && p === '/seasons');
	await page.goto('/');
	await expectHeld(me, '세션 확인');
	await centeredDots(page, '첫 주소');
	const first = await paintedEdges(page);
	await me.release();
	await expectHeld(list, '시즌 목록');
	await centeredDots(page, '시즌 탭');
	expect(await paintedEdges(page), '시즌 탭의 기다림과 같은 바탕').toEqual(first);
	await list.release();
	await expectSeasonTab(page);
	expect(await paintedEdges(page), '시즌 탭과 같은 바탕').toEqual(first);
});

test('marked_first_address_shows_dots_at_the_center_and_they_stay_until_the_season_list', async ({ page }) => {
	await installApi(page, { loggedIn: true });
	await seedLoginMark(page);
	const me = await holdApi(page, (p, m) => m === 'GET' && p === '/auth/me');
	const list = await holdApi(page, (p, m) => m === 'GET' && p === '/seasons');
	await page.goto('/');
	await expectHeld(me, '세션 확인');
	const first = await centeredDots(page, '첫 주소');
	await me.release();
	await expectHeld(list, '시즌 목록');
	const next = await centeredDots(page, '시즌 탭');
	expect(Math.hypot(first.cx - next.cx, first.cy - next.cy), '점이 옮겨 가지 않는다').toBeLessThanOrEqual(NO_JUMP);
	await list.release();
	await expectSeasonTab(page);
});

// 점은 다음 화면이 그려질 때까지만 있다. 로그인 시트(닉네임 짓기) 뒤 바탕에는 없다
for (const way of ['phone', 'kakao'] as const) {
	for (const marked of [false, true]) {
		test(`no_dots_behind_the_nickname_step_after_${way}_login_${marked ? 'with' : 'without'}_the_mark`, async ({
			page
		}) => {
			const api = await installApi(page, { isNewUser: true });
			if (marked) await seedLoginMark(page);
			await page.goto('/');
			if (way === 'phone') await phoneLoginFromLanding(page, api);
			else await kakaoLogin(page).click();
			await expect(nicknameField(page)).toBeVisible();
			expect(await loadingDotGroups(page)).toEqual([]);
		});
	}
}

test('unmarked_first_address_shows_no_dots', async ({ page }) => {
	await installApi(page);
	const me = await holdApi(page, (p, m) => m === 'GET' && p === '/auth/me');
	await page.goto('/');
	await expectHeld(me, '세션 확인');
	await expect(page.getByRole('heading', { level: 1 }).or(page.getByRole('heading')).first()).toBeVisible();
	expect(await loadingDotGroups(page)).toEqual([]);
});
