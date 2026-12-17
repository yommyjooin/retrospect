// 흐름 14 시즌 탭 위의 두 버튼(이슈 #260 PM 정리 7): 주 "새 시즌 만들기"(→ /seasons/new), 보조 "초대 코드로 들어가기"(#489 12-17 대표, 앞 판 "코드로 들어가기". → 기존 코드 화면,
// 거기서 ←는 시즌 탭). 명세: docs/design/flows/14-season-list.md "상단", 시안 design/current/flow-14-season-tab.md "상태와 규칙"
// ("코드로 들어가기: 코드 화면(7-1)이 열린다. 시즌 탭에서 열면 ←는 시즌 탭으로 간다"), flows 1-B.
import { expect, test } from '@playwright/test';
import { DAY, codeOf, installApi, normalizeInviteCode, seasonIn } from './fake-api';
import {
	STEP1,
	backButton,
	card,
	codeField,
	emptyLine,
	enterButton,
	enterByCode,
	listHeading,
	newSeason,
	pathOf,
	phoneLogin
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('season tab buttons', () => {
	test('new_season_opens_step_one_of_season_creation', async ({ page }) => {
		const s = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		await installApi(page, { pages: [[s]] });
		await page.goto('/seasons');
		await expect(card(page, s)).toBeVisible();
		await newSeason(page).click();
		await expect(page.getByRole('heading', { name: STEP1, exact: true })).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
	});

	test('new_season_from_the_empty_tab_opens_step_one', async ({ page }) => {
		await installApi(page, { pages: [[]] });
		await page.goto('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await newSeason(page).click();
		await expect(page.getByRole('heading', { name: STEP1, exact: true })).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
	});

	test('enter_by_code_opens_the_code_screen_and_its_back_returns_to_the_season_tab', async ({ page }) => {
		const s = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		await installApi(page, { pages: [[s]] });
		await page.goto('/seasons');
		await expect(card(page, s)).toBeVisible();
		await enterByCode(page).click();
		await expect(codeField(page)).toBeVisible();
		await expect(enterButton(page)).toBeVisible();
		await backButton(page).click();
		await expect(card(page, s)).toBeVisible();
		await expect(listHeading(page)).toBeVisible();
		expect(pathOf(page)).toBe('/seasons');
		await expect(codeField(page)).toHaveCount(0);
	});

	test('enter_by_code_from_the_empty_tab_back_returns_to_the_empty_season_tab', async ({ page }) => {
		await installApi(page, { pages: [[]] });
		await page.goto('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await enterByCode(page).click();
		await expect(codeField(page)).toBeVisible();
		await backButton(page).click();
		await expect(emptyLine(page)).toBeVisible();
		expect(pathOf(page)).toBe('/seasons');
	});

	test('code_screen_opened_from_the_season_tab_enters_a_yard_by_code', async ({ page }) => {
		// 기존 코드 화면이다: 코드를 넣고 "들어가기"면 그 마당
		const s = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		await installApi(page, { pages: [[s]] });
		await page.goto('/seasons');
		await expect(card(page, s)).toBeVisible();
		await enterByCode(page).click();
		await codeField(page).pressSequentially(normalizeInviteCode(s.code) ?? s.code);
		await enterButton(page).click();
		await page.waitForURL((u) => /^\/i\/[^/]+$/.test(u.pathname));
		const code = /^\/i\/([^/]+)$/.exec(pathOf(page))?.[1] ?? '';
		expect(normalizeInviteCode(decodeURIComponent(code))).toBe(normalizeInviteCode(s.code));
	});
});

// #261 PM 정리 1·3: 로그인한 사람의 웹 첫 주소 `/`는 시즌 탭(`/seasons`, replace). 웹 첫 주소 화면·코드 화면은 그리지 않는다.
// 명세: 이슈 #261 "PM 정리(12-11)", docs/design/flows/01-entry.md 1-C 분기표 "로그인한 사람", 14절 "들어오는 길".
test.describe('logged-in root is the season tab', () => {
	test('logged_in_root_opens_the_season_tab_with_its_cards', async ({ page }) => {
		const s = seasonIn('겨울 산책', codeOf(0), 2 * DAY, true);
		await installApi(page, { pages: [[s]] });
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect(card(page, s)).toBeVisible();
		await expect(listHeading(page)).toBeVisible();
		await expect(newSeason(page)).toBeVisible();
		await expect(enterByCode(page)).toBeVisible();
		await expect(codeField(page)).toHaveCount(0);
		await expect(phoneLogin(page)).toHaveCount(0);
	});

	test('logged_in_root_with_no_seasons_opens_the_empty_season_tab', async ({ page }) => {
		await installApi(page, { pages: [[]] });
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await expect(newSeason(page)).toBeVisible();
		await expect(enterByCode(page)).toBeVisible();
	});

	test('back_from_a_card_yard_returns_to_the_season_tab_not_root', async ({ page }) => {
		const s = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		await installApi(page, { pages: [[s]] });
		await page.goto('/');
		await expect(card(page, s)).toBeVisible();
		await card(page, s).click();
		await page.waitForURL((u) => /^\/i\/[^/]+$/.test(u.pathname));
		await page.goBack();
		await expect(card(page, s)).toBeVisible();
		expect(pathOf(page)).toBe('/seasons');
	});
});
