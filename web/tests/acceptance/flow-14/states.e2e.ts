// 흐름 14 시즌 탭의 빈 상태·불러오는 중·불러오지 못함·401(이슈 #260 PM 정리 7·8·9).
// 명세: docs/design/flows/14-season-list.md "빈 상태", 시안 design/current/flow-14-season-tab.md 14-2·14-3·14-4 "상태와 규칙",
// 문구 #285 3-A·5-A, flows 1-C(웹 첫 주소 화면).
import { expect, test } from '@playwright/test';
import { expectReallyVisible } from '../visible';
import { DAY, codeOf, installApi, seasonIn } from './fake-api';
import {
	EMPTY_LINE,
	LOAD_FAILED,
	STEP1,
	busyStatus,
	card,
	cardCodesInOrder,
	emptyLine,
	enterByCode,
	failedAlert,
	listHeading,
	newSeason,
	pathOf,
	phoneLogin,
	retryButton,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const one = () => seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);

test.describe('empty season tab', () => {
	test('no_seasons_shows_the_gathering_line_and_both_buttons', async ({ page }) => {
		await installApi(page, { pages: [[]] });
		await page.goto('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await expect(newSeason(page)).toBeVisible();
		await expect(enterByCode(page)).toBeVisible();
		expect(await cardCodesInOrder(page)).toEqual([]);
		await expect(failedAlert(page)).toHaveCount(0);
		// "없어요"로 말하지 않는다(문구 #285 3절)
		expect(await visibleText(page)).not.toMatch(/없어요/);
	});

	// #309: 빈 상태 한 줄(장면 말풍선)이 정말 보인다. #260 반려 때 장면 칸 높이가 0이라 overflow에 잘렸는데
	// toBeVisible은 통과했다. 뷰포트 안, 조상에 잘리지 않음, 글 위 점에서 elementFromPoint가 그 글을 돌려줌을 본다.
	test('no_seasons_empty_line_is_really_visible_not_clipped_or_covered', async ({ page }) => {
		await installApi(page, { pages: [[]] });
		await page.goto('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await expectReallyVisible(emptyLine(page));
	});

	test('only_past_seasons_empty_line_is_really_visible', async ({ page }) => {
		await installApi(page, { pages: [[seasonIn('지난 겨울', codeOf(1), -30 * DAY, false)]] });
		await page.goto('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await expectReallyVisible(emptyLine(page));
	});

	test('empty_line_is_not_shown_when_there_are_cards', async ({ page }) => {
		const s = one();
		await installApi(page, { pages: [[s]] });
		await page.goto('/seasons');
		await expect(card(page, s)).toBeVisible();
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
	});

	test('empty_first_pages_then_a_season_on_the_last_page_is_not_empty', async ({ page }) => {
		// 첫 페이지가 비어도 next_cursor가 있으면 끝까지 받는다
		const s = one();
		await installApi(page, { pages: [[], [s]] });
		await page.goto('/seasons');
		await expect(card(page, s)).toBeVisible();
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
	});
});

test.describe('loading season tab', () => {
	test('while_loading_a_busy_status_shows_and_no_card_shape_or_empty_line', async ({ page }) => {
		const s = one();
		const api = await installApi(page, { pages: [[s]] });
		const gate = api.hold('GET /seasons');
		await page.goto('/seasons');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await expect(busyStatus(page)).toHaveCount(1);
		await expect(newSeason(page)).toBeVisible();
		await expect(enterByCode(page)).toBeVisible();
		await expect(newSeason(page)).toBeEnabled();
		await expect(enterByCode(page)).toBeEnabled();
		expect(await cardCodesInOrder(page)).toEqual([]);
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		await expect(failedAlert(page)).toHaveCount(0);
		// 카드 모양(빈 슬롯)·머리글 없이 기다린다: 목록 칸에 링크가 없다
		await expect(page.getByRole('link', { name: /공개 예정|공개 완료/ })).toHaveCount(0);
		api.off('GET /seasons');
		gate.release();
		await expect(card(page, s)).toBeVisible();
		await expect(busyStatus(page)).toHaveCount(0);
	});

	test('new_season_button_works_while_the_list_is_loading', async ({ page }) => {
		const api = await installApi(page, { pages: [[one()]] });
		const gate = api.hold('GET /seasons');
		await page.goto('/seasons');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await newSeason(page).click();
		await expect(page.getByRole('heading', { name: STEP1, exact: true })).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
	});
});

test.describe('season tab load failure', () => {
	for (const [id, reply] of [
		['server_500', { status: 500, body: { error: 'internal' } }],
		['server_503', { status: 503, body: { error: 'unavailable' } }],
		['network_cut', { status: 0, abort: true }]
	] as const) {
		test(`failure_${id}_shows_the_alert_line_and_retry_without_empty_line`, async ({ page }) => {
			const api = await installApi(page, { pages: [[one()]] });
			api.on('GET /seasons', () => reply);
			await page.goto('/seasons');
			await expect(failedAlert(page)).toBeVisible();
			await expect(page.getByText(LOAD_FAILED)).toHaveCount(1);
			await expect(retryButton(page)).toBeVisible();
			await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
			await expect(busyStatus(page)).toHaveCount(0);
			expect(await cardCodesInOrder(page)).toEqual([]);
			await expect(newSeason(page)).toBeEnabled();
			await expect(enterByCode(page)).toBeEnabled();
			expect(pathOf(page)).toBe('/seasons');
		});
	}

	test('retry_after_failure_loads_the_cards_and_removes_the_alert', async ({ page }) => {
		const s = one();
		const api = await installApi(page, { pages: [[s]] });
		api.on('GET /seasons', () => ({
			status: 500,
			body: { error: 'internal' }
		}));
		await page.goto('/seasons');
		await expect(failedAlert(page)).toBeVisible();
		const before = api.callsTo('GET /seasons').length;
		api.off('GET /seasons');
		await retryButton(page).click();
		await expect(card(page, s)).toBeVisible();
		await expect(failedAlert(page)).toHaveCount(0);
		await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
		await expect(listHeading(page)).toBeVisible();
		expect(api.callsTo('GET /seasons').length).toBeGreaterThan(before);
	});

	test('retry_that_fails_again_keeps_the_alert_and_can_retry', async ({ page }) => {
		const s = one();
		const api = await installApi(page, { pages: [[s]] });
		api.on('GET /seasons', () => ({
			status: 503,
			body: { error: 'unavailable' }
		}));
		await page.goto('/seasons');
		await expect(failedAlert(page)).toBeVisible();
		await retryButton(page).click();
		await expect(failedAlert(page)).toBeVisible();
		await expect(retryButton(page)).toBeVisible();
		api.off('GET /seasons');
		await retryButton(page).click();
		await expect(card(page, s)).toBeVisible();
		await expect(failedAlert(page)).toHaveCount(0);
	});

	test('new_season_button_works_after_a_failure', async ({ page }) => {
		const api = await installApi(page, { pages: [[one()]] });
		api.on('GET /seasons', () => ({
			status: 500,
			body: { error: 'internal' }
		}));
		await page.goto('/seasons');
		await expect(failedAlert(page)).toBeVisible();
		await newSeason(page).click();
		await expect(page.getByRole('heading', { name: STEP1, exact: true })).toBeVisible();
		expect(pathOf(page)).toBe('/seasons/new');
	});
});

test.describe('season tab partial page failure', () => {
	// PM 정리 13: 여러 페이지 중 하나라도 실패하면 받은 카드를 보이지 않고 실패 화면. 다시 시도는 첫 페이지부터
	test('failure_on_a_later_page_shows_the_failure_screen_without_received_cards', async ({ page }) => {
		const first = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		const second = seasonIn('우리들의 크리스마스', codeOf(1), -3 * DAY, true);
		const api = await installApi(page, { pages: [[first], [second]] });
		api.on('GET /seasons', (c) =>
			c.query.get('cursor') !== null ? { status: 500, body: { error: 'internal' } } : undefined
		);
		await page.goto('/seasons');
		await expect(failedAlert(page)).toBeVisible();
		await expect(retryButton(page)).toBeVisible();
		expect(await cardCodesInOrder(page)).toEqual([]);
		await expect(page.getByText(first.title)).toHaveCount(0);
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		expect(api.callsTo('GET /seasons').some((c) => c.query.get('cursor') !== null)).toBe(true);
	});

	test('retry_after_a_later_page_failure_starts_from_the_first_page', async ({ page }) => {
		const first = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		const second = seasonIn('우리들의 크리스마스', codeOf(1), -3 * DAY, true);
		const api = await installApi(page, { pages: [[first], [second]] });
		api.on('GET /seasons', (c) => (c.query.get('cursor') !== null ? { status: 0, abort: true } : undefined));
		await page.goto('/seasons');
		await expect(failedAlert(page)).toBeVisible();
		api.off('GET /seasons');
		const before = api.callsTo('GET /seasons').length;
		await retryButton(page).click();
		await expect(card(page, first)).toBeVisible();
		await expect(card(page, second)).toBeVisible();
		await expect(failedAlert(page)).toHaveCount(0);
		const after = api.callsTo('GET /seasons').slice(before);
		expect(after[0]?.query.get('cursor') ?? null).toBeNull();
		expect(after.some((c) => c.query.get('cursor') !== null)).toBe(true);
	});
});

test.describe('season tab with only past seasons', () => {
	// PM 정리 14: past 시즌만 있는 계정은 빈 상태
	test('only_past_seasons_shows_the_empty_state', async ({ page }) => {
		const old = seasonIn('지난 가을 소풍', codeOf(0), -20 * DAY, false);
		const older = seasonIn('털모자 클럽', codeOf(1), -40 * DAY, true);
		await installApi(page, { pages: [[old], [older]] });
		await page.goto('/seasons');
		await expect(emptyLine(page)).toBeVisible();
		await expect(newSeason(page)).toBeVisible();
		await expect(enterByCode(page)).toBeVisible();
		expect(await cardCodesInOrder(page)).toEqual([]);
		await expect(page.getByText(old.title)).toHaveCount(0);
		await expect(failedAlert(page)).toHaveCount(0);
	});
});

test.describe('season tab without a session', () => {
	test('logged_out_person_opening_seasons_lands_on_the_first_address_screen', async ({ page }) => {
		await installApi(page, { loggedIn: false, pages: [[one()]] });
		await page.goto('/seasons');
		await page.waitForURL((u) => u.pathname === '/');
		await expect(phoneLogin(page)).toBeVisible();
		await expect(failedAlert(page)).toHaveCount(0);
		await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
	});

	test('season_list_401_sends_to_the_first_address_screen_without_the_failure_line', async ({ page }) => {
		// 세션 확인 뒤 목록 요청에서 세션이 끝났다(만료)
		const api = await installApi(page, { pages: [[one()]] });
		api.on('GET /seasons', (_c, a) => {
			a.loggedIn = false;
			return {
				status: 401,
				body: { error: 'unauthorized' },
				headers: { 'www-authenticate': 'Bearer' }
			};
		});
		await page.goto('/seasons');
		await page.waitForURL((u) => u.pathname === '/');
		await expect(phoneLogin(page)).toBeVisible();
		await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
	});
});
