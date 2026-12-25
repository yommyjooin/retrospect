// 흐름 14 시즌 탭의 닫힌 시즌 카드(이슈 #360): 참여 중에 남고 "답 받기 멈춤" 표시(12-24 #737 flows 10 "화면 이름" 23·24, 앞 판 "닫힘"), 카드 이름에 ", 답 받기 멈춤", 순서는 닫힘과 상관없음.
// 명세: docs/design/flows/14-season-list.md "닫힌 시즌 카드: 참여 중에 남는다", 시안 design/current/flow-14-season-tab.md
// "문구"(닫힌 시즌 표시)·접근 가능한 이름 "{시즌 이름}, {공개 칩}[, 답 받기 멈춤][, 내가 만듦]"·"상태와 규칙"(닫힌 시즌도 같은 목록)·정함 3,
// 계약 contracts/seasons.md "`GET /seasons`"(#322 JoinedSeasonItem.closed, OwnedSeasonItem의 closed는 SeasonDetail #280, 닫힌 시즌은 stage를 바꾸지 않는다).
import { expect, test } from '@playwright/test';
import fc from 'fast-check';
import { DAY, HOUR, codeOf, installApi, normalizeInviteCode, seasonIn, type SeasonSeed } from './fake-api';
import {
	CLOSED_CHIP,
	OWNER_CHIP,
	REVEALED_CHIP,
	card,
	cardCodesInOrder,
	cardName,
	codesOf,
	expectedOrder,
	openSeasonTab,
	pathOf,
	showsClosed,
	upcomingChip,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const withClosed = (s: SeasonSeed, closed: boolean): SeasonSeed => ({ ...s, closed });

test.describe('closed season cards', () => {
	test('closed_joined_season_card_stays_in_the_list_with_the_closed_mark', async ({ page }) => {
		const closed = withClosed(seasonIn('겨울 뜨개 모임', codeOf(0), 3 * DAY, false), true);
		const open = withClosed(seasonIn('겨울 산책', codeOf(1), 5 * DAY, false), false);
		await installApi(page, { pages: [[closed, open]] });
		await openSeasonTab(page, open);
		await expect(card(page, closed)).toBeVisible();
		expect(cardName(closed)).toBe(`겨울 뜨개 모임, ${upcomingChip(closed.revealAt)}, ${CLOSED_CHIP}`);
		await expect(card(page, closed)).toContainText(CLOSED_CHIP);
		expect(await cardCodesInOrder(page)).toContain(normalizeInviteCode(closed.code));
	});

	test('open_card_has_no_closed_mark_in_text_or_name', async ({ page }) => {
		const closed = withClosed(seasonIn('겨울 뜨개 모임', codeOf(0), 3 * DAY, false), true);
		const open = withClosed(seasonIn('겨울 산책', codeOf(1), 5 * DAY, false), false);
		await installApi(page, { pages: [[closed, open]] });
		await openSeasonTab(page, closed);
		await expect(card(page, open)).toBeVisible();
		expect(cardName(open)).toBe(`겨울 산책, ${upcomingChip(open.revealAt)}`);
		await expect(card(page, open)).not.toContainText(CLOSED_CHIP);
		await expect(page.getByRole('link', { name: new RegExp(CLOSED_CHIP) })).toHaveCount(1);
	});

	test('no_closed_seasons_means_no_closed_mark_anywhere', async ({ page }) => {
		const a = withClosed(seasonIn('겨울 산책', codeOf(0), 2 * DAY, false), false);
		const b = withClosed(seasonIn('눈사람 비밀 모임', codeOf(1), 4 * DAY, true), false);
		await installApi(page, { pages: [[a, b]] });
		await openSeasonTab(page, a);
		await expect(card(page, b)).toBeVisible();
		expect(await visibleText(page)).not.toContain(CLOSED_CHIP);
		await expect(page.getByRole('link', { name: new RegExp(CLOSED_CHIP) })).toHaveCount(0);
	});

	test('closed_revealed_card_is_named_title_revealed_chip_closed', async ({ page }) => {
		const closed = withClosed(seasonIn('우리들의 크리스마스', codeOf(0), -3 * DAY, false), true);
		await installApi(page, { pages: [[closed]] });
		await openSeasonTab(page, closed);
		expect(cardName(closed)).toBe(`우리들의 크리스마스, ${REVEALED_CHIP}, ${CLOSED_CHIP}`);
		await expect(card(page, closed)).toContainText(REVEALED_CHIP);
		await expect(card(page, closed)).toContainText(CLOSED_CHIP);
	});

	test('closed_owned_card_name_puts_closed_before_the_owner_mark', async ({ page }) => {
		// 시안 접근 이름 차례: "{시즌 이름}, {공개 칩}[, 답 받기 멈춤][, 내가 만듦]"
		const mine = withClosed(seasonIn('털모자 클럽', codeOf(0), 6 * DAY, true), true);
		await installApi(page, { pages: [[mine]] });
		await openSeasonTab(page, mine);
		expect(cardName(mine)).toBe(`털모자 클럽, ${upcomingChip(mine.revealAt)}, ${CLOSED_CHIP}, ${OWNER_CHIP}`);
		await expect(card(page, mine)).toContainText(CLOSED_CHIP);
		await expect(card(page, mine)).toContainText(OWNER_CHIP);
	});

	test('closed_card_still_opens_its_yard', async ({ page }) => {
		const closed = withClosed(seasonIn('겨울 뜨개 모임', codeOf(0), 3 * DAY, false), true);
		await installApi(page, { pages: [[closed]] });
		await openSeasonTab(page, closed);
		await card(page, closed).click();
		await page.waitForURL((u) => /^\/i\/[^/]+$/.test(u.pathname));
		const code = /^\/i\/([^/]+)$/.exec(pathOf(page))?.[1] ?? '';
		expect(normalizeInviteCode(decodeURIComponent(code))).toBe(normalizeInviteCode(closed.code));
	});

	// #293(acceptance-change): 앞 판 `closed_past_season_is_not_shown_like_any_past_season`
	test('closed_past_season_is_shown_like_any_past_season_without_the_closed_mark', async ({ page }) => {
		// 닫힌 시즌은 stage를 바꾸지 않는다(계약). 지난 시즌은 모두 답을 받지 않아 "답 받기 멈춤"을 붙이지 않는다(flows 14 "지난 시즌 구역")
		const device = Date.parse('2027-01-10T12:00:00+09:00');
		await page.clock.install({ time: new Date(device) });
		const past = withClosed(seasonIn('지난 가을 소풍', codeOf(0), -20 * DAY, false, device), true);
		const active = withClosed(seasonIn('겨울 산책', codeOf(1), 2 * DAY, false, device), false);
		await installApi(page, { pages: [[past, active]] });
		await page.goto('/seasons');
		await expect(page.getByRole('link', { name: '지난 가을 소풍, 2026년 12월 21일 공개', exact: true })).toBeVisible();
		await expect(card(page, active, device)).toBeVisible();
		expect(await visibleText(page)).not.toContain(CLOSED_CHIP);
		expect(await cardCodesInOrder(page)).toEqual(codesOf([active, past]));
	});

	test('closed_and_open_cards_share_one_order_by_distance_to_reveal_at', async ({ page }) => {
		// 2일 뒤(닫힘), 3일 전(열림), 10일 뒤(닫힘, 주인), 12일 전(열림, 주인)
		const A = withClosed(seasonIn('겨울 산책', codeOf(0), 2 * DAY, false), true);
		const B = withClosed(seasonIn('우리들의 크리스마스', codeOf(1), -3 * DAY, false), false);
		const C = withClosed(seasonIn('눈사람 비밀 모임', codeOf(2), 10 * DAY, true), true);
		const D = withClosed(seasonIn('귤 까먹기 모임', codeOf(3), -12 * DAY, true), false);
		await installApi(page, { pages: [[C, D, A, B]] });
		await openSeasonTab(page, A);
		for (const x of [A, B, C, D]) await expect(card(page, x)).toBeVisible();
		expect(await cardCodesInOrder(page)).toEqual(codesOf([A, B, C, D]));
	});

	test('closed_flags_never_change_card_order_or_membership_for_any_list', async ({ page }) => {
		test.setTimeout(180_000);
		const api = await installApi(page);
		const arb = fc
			.uniqueArray(fc.integer({ min: 1, max: 24 * 60 }), { minLength: 1, maxLength: 7 })
			.chain((hours) =>
				fc.record({
					hours: fc.constant(hours),
					signs: fc.array(fc.boolean(), { minLength: hours.length, maxLength: hours.length }),
					owners: fc.array(fc.boolean(), { minLength: hours.length, maxLength: hours.length }),
					closed: fc.array(fc.boolean(), { minLength: hours.length, maxLength: hours.length })
				})
			);
		await fc.assert(
			fc.asyncProperty(arb, async ({ hours, signs, owners, closed }) => {
				const seeds = hours.map((h, i) =>
					withClosed(
						seasonIn(`숲길 ${'가나다라마바사'[i] ?? '아'}`, codeOf(i), (signs[i] ? 1 : -1) * h * HOUR, !!owners[i]),
						!!closed[i]
					)
				);
				api.pages = [seeds];
				await page.goto('/seasons');
				// 순서·포함은 닫힘을 모르는 규칙 그대로(cards.e2e.ts의 expectedOrder)
				const want = expectedOrder(seeds);
				if (want[0]) await expect(card(page, want[0])).toBeVisible();
				else await expect(page.getByText('답을 남기거나 만든 시즌이 여기에 모여요.', { exact: true })).toBeVisible();
				for (const x of want) await expect(card(page, x)).toBeVisible();
				expect(await cardCodesInOrder(page)).toEqual(codesOf(want));
				await expect(page.getByRole('link', { name: new RegExp(CLOSED_CHIP) })).toHaveCount(want.filter(showsClosed).length);
			}),
			{ numRuns: 6 }
		);
	});
});
