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
	pastHeading,
	pathOf,
	phoneLogin,
	retryButton,
	visibleText
} from './helpers';
import { tailPixels, yardLandmarks } from './yard-geometry';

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

	// #293(acceptance-change): 앞 판 `only_past_seasons_empty_line_is_really_visible`. 지난 시즌만 있는 사람에게도 시즌이 있다
	test('only_past_seasons_heading_and_card_are_really_visible_instead_of_the_empty_line', async ({ page }) => {
		const now = Date.parse('2027-01-10T12:00:00+09:00');
		await page.clock.install({ time: new Date(now) });
		const old = seasonIn('지난 겨울', codeOf(1), -30 * DAY, false, now);
		await installApi(page, { pages: [[old]] });
		await page.goto('/seasons');
		await expect(card(page, old, now)).toBeVisible();
		await expectReallyVisible(pastHeading(page));
		await expectReallyVisible(page.getByText(old.title, { exact: true }));
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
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

// #421(#320 후속): 빈 상태 말풍선의 자리와 꼬리. 시안 design/current/flow-14-season-tab.md "구현 기준: 빈 상태 말풍선",
// 정함 5(트리 중간 높이, 꼬리가 트리를 가리킴, 별·버튼을 가리지 않음). QA가 손으로 본 네 크기를 그대로 쓴다.
// 트리·별 빛·선물은 canvas 픽셀로 잰다(yard-geometry.ts).
//
// 세로 중심 허용 오차: 트리 그림 높이(별 위쪽 끝 ~ 잎 아래쪽 끝)의 6%.
// 근거: 시안은 "트리 가운데 줄"을 트리 그림의 격자 줄로 정하고(구현 기준 표 "세로 중심"), 화면에는 그 줄이 그려지지 않는다.
// 화면에서 잴 수 있는 트리 위쪽 끝은 별 위쪽과 잎 위쪽 두 가지다(별이 트리 높이의 약 12%). 어느 끝을 쓰느냐에 따라
// 가운데가 그 절반(약 6%)만큼 달라진다. 6%보다 좁게 잡으면 명세가 아니라 측정 방법을 검사하게 된다.
// 12-15 화면: 네 크기 모두 2.7% 안(390x844에서 8px / 트리 304px). 6%는 390x844에서 18px, 360x640에서 15px이다.
// 마당 높이 50%에 두는 방식(구현 기준 표 "마당 기준 top: 50%는 쓰지 않는다")은 390x844에서 트리 가운데보다 38px 아래라 잡힌다.
const CENTER_TOLERANCE = 0.06;
/** 시안 "겹치지 않는 조건"의 여백(px) */
const GAP = 8;

for (const [width, height] of [
	[360, 640],
	[360, 740],
	[390, 844],
	[1280, 800]
] as const) {
	test.describe(`empty bubble place at ${width}x${height}`, () => {
		test.use({ viewport: { width, height } });

		test(`empty_bubble_vertical_center_is_on_the_tree_middle_line_${width}x${height}`, async ({ page }) => {
			await installApi(page, { pages: [[]] });
			await page.goto('/seasons');
			await expectReallyVisible(emptyLine(page));
			const yard = await yardLandmarks(page);
			const box = await emptyLine(page).boundingBox();
			if (!box) throw new Error('말풍선 상자가 없다');
			const treeMiddle = (yard.starTop + yard.treeBottom) / 2;
			const treeHeight = yard.treeBottom - yard.starTop;
			const center = box.y + box.height / 2;
			expect(
				Math.abs(center - treeMiddle),
				`말풍선 세로 중심 ${center.toFixed(1)} / 트리 가운데 ${treeMiddle.toFixed(1)} (트리 ${yard.starTop.toFixed(0)}~${yard.treeBottom.toFixed(0)})`
			).toBeLessThanOrEqual(treeHeight * CENTER_TOLERANCE);
		});

		test(`empty_bubble_does_not_cover_star_glow_gifts_or_buttons_${width}x${height}`, async ({ page }) => {
			await installApi(page, { pages: [[]] });
			await page.goto('/seasons');
			await expectReallyVisible(emptyLine(page));
			const yard = await yardLandmarks(page);
			const box = await emptyLine(page).boundingBox();
			if (!box) throw new Error('말풍선 상자가 없다');
			// 시안: 위쪽 끝 > 별 빛 아래쪽 끝 + 8, 아래쪽 끝 < 선물 위쪽 끝 − 8
			expect(box.y, '말풍선 위쪽 끝이 별 빛 아래쪽 끝 + 8px보다 아래').toBeGreaterThan(yard.glowBottom + GAP);
			expect(box.y + box.height, '말풍선 아래쪽 끝이 선물 위쪽 끝 − 8px보다 위').toBeLessThan(yard.giftTop - GAP);
			// 두 버튼(정함 5 "버튼을 가리지 않는다")과 겹치지 않고, 버튼도 정말 보인다
			for (const button of [newSeason(page), enterByCode(page)]) {
				const b = await button.boundingBox();
				if (!b) throw new Error('버튼 상자가 없다');
				expect(box.y, '말풍선이 버튼 아래에 있다').toBeGreaterThanOrEqual(b.y + b.height);
				await expectReallyVisible(button);
			}
		});

		test(`empty_bubble_tail_is_really_drawn_above_its_top_center_and_points_at_the_tree_${width}x${height}`, async ({ page }) => {
			await installApi(page, { pages: [[]] });
			await page.goto('/seasons');
			await expectReallyVisible(emptyLine(page));
			const yard = await yardLandmarks(page);
			const box = await emptyLine(page).boundingBox();
			if (!box) throw new Error('말풍선 상자가 없다');
			// 꼬리는 가로 가운데(시안 left: calc(50% − 7px)). 말풍선 가로 가운데가 트리 가운데(별)와 8px 안
			expect(Math.abs(box.x + box.width / 2 - yard.treeX), '꼬리(말풍선 가로 가운데)가 트리를 가리킨다').toBeLessThanOrEqual(8);
			// 14px 마름모를 45도 돌려 위로 9px 내밀면 말풍선 위 24x12 칸에 바탕(종이) 약 30–40px², 테두리 약 20px²가 그려진다.
			// 절반쯤을 하한으로 둔다. 옆 칸(±40px)에는 종이색이 거의 없어야 꼬리 모양이다.
			const tail = await tailPixels(page, emptyLine(page));
			expect(tail.paper, `꼬리 바탕(종이색) 픽셀: ${JSON.stringify(tail)}`).toBeGreaterThanOrEqual(15);
			expect(tail.line, `꼬리 테두리 픽셀: ${JSON.stringify(tail)}`).toBeGreaterThanOrEqual(8);
			expect(tail.paperBeside, `꼬리 옆 칸의 종이색 픽셀: ${JSON.stringify(tail)}`).toBeLessThan(tail.paper / 3);
		});
	});
}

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
	// #293(acceptance-change): 앞 판 `only_past_seasons_shows_the_empty_state`(PM 정리 14)를 flows 14 "지난 시즌 구역" 셋째 줄이 덮었다
	test('only_past_seasons_shows_the_past_section_and_not_the_empty_state', async ({ page }) => {
		const now = Date.parse('2027-01-10T12:00:00+09:00');
		await page.clock.install({ time: new Date(now) });
		const old = seasonIn('지난 가을 소풍', codeOf(0), -20 * DAY, false, now);
		const older = seasonIn('털모자 클럽', codeOf(1), -40 * DAY, true, now);
		await installApi(page, { pages: [[old], [older]] });
		await page.goto('/seasons');
		await expect(card(page, old, now)).toBeVisible();
		await expect(card(page, older, now)).toBeVisible();
		await expect(pastHeading(page)).toBeVisible();
		await expect(listHeading(page)).toHaveCount(0);
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		await expect(newSeason(page)).toBeVisible();
		await expect(enterByCode(page)).toBeVisible();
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
