// 흐름 14 시즌 탭 "참여 중" 카드(이슈 #260 PM 정리 2·3·4·5·10·11).
// 명세: docs/design/flows/14-season-list.md, 시안 design/current/flow-14-season-tab.md(#288) "문구"·접근 이름, 문구 #285 4-3,
// 계약 contracts/seasons.md "`GET /seasons`"(#257 OwnedSeasonItem | JoinedSeasonItem, stage, is_owner, next_cursor).
import { expect, test } from '@playwright/test';
import fc from 'fast-check';
import { expectReallyVisible } from '../visible';
import { AZIT_TAB_ON } from '../../../src/lib/features/azit/tab-switch';
import { DAY, HOUR, codeOf, cursorOf, installApi, normalizeInviteCode, seasonIn, type SeasonSeed } from './fake-api';
import {
	LIST_HEADING,
	OWNER_CHIP,
	REVEALED_CHIP,
	TAB_TITLE,
	card,
	cardCodesInOrder,
	cardName,
	codesOf,
	expectedOrder,
	listHeading,
	openSeasonTab,
	pastHeading,
	pathOf,
	tabBar,
	upcomingChip,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 서버가 준 순서(created_at 내림차순이라 공개일과 상관없다) */
function mixedSeasons(now = Date.now()) {
	const A = seasonIn('눈사람 비밀 모임', codeOf(0), 10 * DAY, true, now); // 내가 주인, 공개 전
	const E = seasonIn('지난 가을 소풍', codeOf(1), -20 * DAY, false, now); // 답한 시즌, 지난 시즌
	const B = seasonIn('우리들의 크리스마스', codeOf(2), -3 * DAY, false, now); // 답한 시즌, 공개 완료
	const F = seasonIn('털모자 클럽', codeOf(3), -40 * DAY, true, now); // 내가 주인, 지난 시즌
	const C = seasonIn('겨울 산책', codeOf(4), 2 * DAY, false, now); // 답한 시즌, 공개 전
	const D = seasonIn('귤 까먹기 모임', codeOf(5), -12 * DAY, true, now); // 내가 주인, 공개 완료(14일 안)
	return { A, B, C, D, E, F, received: [A, E, B, F, C, D] };
}

test.describe('season tab cards', () => {
	test('owned_and_answered_seasons_both_show_as_cards_named_title_chip_and_owner_mark', async ({ page }) => {
		const s = mixedSeasons();
		await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		for (const x of [s.A, s.B, s.C, s.D]) await expect(card(page, x)).toBeVisible();
		// 이름 형식(문구 #285 4-3): "{시즌 이름}, {공개 칩}[, 내가 만듦]"
		expect(cardName(s.A)).toBe(`눈사람 비밀 모임, ${upcomingChip(s.A.revealAt)}, ${OWNER_CHIP}`);
		expect(cardName(s.B)).toBe(`우리들의 크리스마스, ${REVEALED_CHIP}`);
	});

	test('only_answered_seasons_still_show_as_cards', async ({ page }) => {
		// 주인이 아닌 함께한 사람도 로그인하면 자기 시즌에 닿는다(flows 14 Q14-234f A)
		const one = seasonIn('겨울 산책', codeOf(0), 2 * DAY, false);
		const two = seasonIn('우리들의 크리스마스', codeOf(1), -3 * DAY, false);
		await installApi(page, { pages: [[one, two]] });
		await openSeasonTab(page);
		await expect(card(page, one)).toBeVisible();
		await expect(card(page, two)).toBeVisible();
		await expect(page.getByText(OWNER_CHIP, { exact: true })).toHaveCount(0);
	});

	test('chip_text_is_visible_on_each_card_and_owner_mark_only_on_owned_cards', async ({ page }) => {
		const s = mixedSeasons();
		await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		await expect(card(page, s.A)).toContainText(upcomingChip(s.A.revealAt));
		await expect(card(page, s.A)).toContainText(OWNER_CHIP);
		await expect(card(page, s.C)).toContainText(upcomingChip(s.C.revealAt));
		await expect(card(page, s.C)).not.toContainText(OWNER_CHIP);
		await expect(card(page, s.B)).toContainText(REVEALED_CHIP);
		await expect(card(page, s.B)).not.toContainText('공개 예정');
		await expect(card(page, s.D)).toContainText(REVEALED_CHIP);
		await expect(card(page, s.D)).toContainText(OWNER_CHIP);
		// 주인 표시는 주인 시즌 셋(A, D, 지난 시즌 F #293)에만
		await expect(page.getByText(OWNER_CHIP, { exact: true })).toHaveCount(3);
	});

	// #293(acceptance-change): 앞 판 `past_seasons_are_not_shown_on_the_season_tab`. 지난 시즌은 "지난 시즌" 구역에 보인다.
	// 구역·순서·칩의 자세한 시험은 ../past-season-tab-293
	test('past_seasons_are_shown_on_the_season_tab_with_the_past_chip', async ({ page }) => {
		const now = Date.parse('2027-01-10T12:00:00+09:00');
		await page.clock.install({ time: new Date(now) });
		const s = mixedSeasons(now);
		await installApi(page, { pages: [s.received] });
		await page.goto('/seasons');
		await expect(card(page, s.C, now)).toBeVisible();
		await expect(pastHeading(page)).toBeVisible();
		await expect(page.getByRole('link', { name: '지난 가을 소풍, 2026년 12월 21일 공개', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: '털모자 클럽, 2026년 12월 1일 공개, 내가 만듦', exact: true })).toBeVisible();
	});

	test('cards_are_ordered_by_distance_between_reveal_at_and_now', async ({ page }) => {
		const s = mixedSeasons();
		await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		// 참여 중: 2일 뒤, 3일 전, 10일 뒤, 12일 전. 그 아래 지난 시즌(#293): 20일 전, 40일 전
		expect(await cardCodesInOrder(page)).toEqual(codesOf([s.C, s.B, s.A, s.D, s.E, s.F]));
	});

	test('seasons_with_the_same_reveal_at_keep_the_received_order', async ({ page }) => {
		const at = new Date(Date.now() + 5 * DAY).toISOString();
		const mk = (title: string, i: number, owner: boolean): SeasonSeed => ({
			title,
			code: codeOf(i),
			revealAt: at,
			stage: 'before_reveal',
			owner
		});
		const received = [mk('세 번째 숲', 7, false), mk('첫 번째 숲', 3, true), mk('두 번째 숲', 5, false)];
		const nearer = seasonIn('가까운 숲', codeOf(9), 1 * DAY, false);
		await installApi(page, { pages: [[...received, nearer]] });
		await openSeasonTab(page, nearer);
		expect(await cardCodesInOrder(page)).toEqual(codesOf([nearer, ...received]));
	});

	test('card_is_one_link_to_the_yard_of_its_invite_code', async ({ page }) => {
		const s = mixedSeasons();
		await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		// 카드 하나 = 링크 하나(같은 코드로 가는 링크가 둘이 아니다)
		const codes = await cardCodesInOrder(page);
		expect(new Set(codes).size).toBe(codes.length);
		await card(page, s.B).click();
		await page.waitForURL((u) => /^\/i\/[^/]+$/.test(u.pathname));
		const code = /^\/i\/([^/]+)$/.exec(pathOf(page))?.[1] ?? '';
		expect(normalizeInviteCode(decodeURIComponent(code))).toBe(normalizeInviteCode(s.B.code));
	});

	test('card_order_and_membership_follow_the_rule_for_any_list', async ({ page }) => {
		test.setTimeout(180_000);
		const api = await installApi(page);
		// 공개일까지 남은(또는 지난) 시간: 서로 다른 절댓값(시간 단위, 1시간 이상 차이)이라 렌더 시각이 조금 달라도 순서가 같다
		const arb = fc
			.uniqueArray(fc.integer({ min: 1, max: 24 * 60 }), {
				minLength: 0,
				maxLength: 9
			})
			.chain((hours) =>
				fc.record({
					hours: fc.constant(hours),
					signs: fc.array(fc.boolean(), {
						minLength: hours.length,
						maxLength: hours.length
					}),
					owners: fc.array(fc.boolean(), {
						minLength: hours.length,
						maxLength: hours.length
					}),
					pageSize: fc.integer({ min: 1, max: 4 })
				})
			);
		await fc.assert(
			fc.asyncProperty(arb, async ({ hours, signs, owners, pageSize }) => {
				const seeds = hours.map((h, i) =>
					seasonIn(`숲길 ${'가나다라마바사아자'[i] ?? '차'}`, codeOf(i), (signs[i] ? 1 : -1) * h * HOUR, !!owners[i])
				);
				const pages: SeasonSeed[][] = [];
				for (let i = 0; i < seeds.length; i += pageSize) pages.push(seeds.slice(i, i + pageSize));
				api.pages = pages.length ? pages : [[]];
				await page.goto('/seasons');
				const want = expectedOrder(seeds);
				if (want[0]) await expect(card(page, want[0])).toBeVisible();
				else
					await expect(
						page.getByText('답을 남기거나 만든 시즌이 여기에 모여요.', {
							exact: true
						})
					).toBeVisible();
				for (const x of want) await expect(card(page, x)).toBeVisible();
				expect(await cardCodesInOrder(page)).toEqual(codesOf(want));
			}),
			{ numRuns: 8 }
		);
	});
});

test.describe('season tab fetches every page', () => {
	test('all_pages_are_fetched_with_limit_50_until_next_cursor_is_null', async ({ page }) => {
		const p1 = [
			seasonIn('눈사람 비밀 모임', codeOf(0), 9 * DAY, true),
			seasonIn('털모자 클럽', codeOf(1), 8 * DAY, false)
		];
		const p2 = [seasonIn('우리들의 크리스마스', codeOf(2), -1 * DAY, false)];
		const p3 = [seasonIn('겨울 산책', codeOf(3), 4 * DAY, true)];
		const api = await installApi(page, { pages: [p1, p2, p3] });
		await openSeasonTab(page);
		for (const x of [...p1, ...p2, ...p3]) await expect(card(page, x)).toBeVisible();
		const calls = api.callsTo('GET /seasons');
		for (const c of calls) expect(c.query.get('limit'), c.url).toBe('50');
		const cursors = calls.map((c) => c.query.get('cursor'));
		expect(cursors).toContain(null);
		expect(cursors).toContain(cursorOf(1));
		expect(cursors).toContain(cursorOf(2));
		// 마지막 페이지(next_cursor null) 뒤에는 더 받지 않는다
		expect(cursors.filter((c) => c !== null && c !== cursorOf(1) && c !== cursorOf(2))).toEqual([]);
	});

	test('a_season_only_on_the_last_page_is_ordered_with_the_others', async ({ page }) => {
		const far = seasonIn('눈사람 비밀 모임', codeOf(0), 9 * DAY, true);
		const mid = seasonIn('털모자 클럽', codeOf(1), -5 * DAY, false);
		const near = seasonIn('겨울 산책', codeOf(2), 1 * DAY, false);
		await installApi(page, { pages: [[far, mid], [near]] });
		await openSeasonTab(page, near);
		await expect(card(page, far)).toBeVisible();
		expect(await cardCodesInOrder(page)).toEqual(codesOf([near, mid, far]));
	});
});

test.describe('season tab cards use the Korea date', () => {
	// 브라우저 시간대가 한국이 아니어도 공개 칩은 한국 시간 날짜다(PM 정리 5).
	// #717: 실제 시계 대신 page.clock으로 기기 지금을 고정한다. 앞 판은 공개 해를 실제 UTC 해 + 1로 정해 서울 1월 1일 00:00–09:00에 깨졌다.
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	/** 한국 2027-01-01 0시 30분 공개 = 뉴욕 2026-12-31 10:30 */
	const NEW_YEAR_REVEAL = '2027-01-01T00:30:00+09:00';

	for (const [id, device, want] of [
		// 기기 서울 2026-12-20 12:00(뉴욕 12-19): 공개일이 다음 서울 해라 연도가 붙는다(0-16)
		['device_in_the_year_before', '2026-12-20T12:00:00+09:00', '2027년 1월 1일 공개 예정'],
		// 기기 서울 2027-01-01 00:10(UTC·뉴욕은 아직 2026-12-31): 서울 해가 같아 연도가 없다. 기기·UTC 해로 고르면 연도가 붙는다
		['device_at_seoul_new_year_while_utc_is_still_dec_31', '2027-01-01T00:10:00+09:00', '1월 1일 공개 예정']
	] as const) {
		test(`upcoming_chip_uses_the_korea_date_in_another_browser_time_zone_${id}`, async ({ page }) => {
			await page.clock.install({ time: new Date(device) });
			const s: SeasonSeed = {
				title: '새해 첫 숲',
				code: codeOf(0),
				revealAt: NEW_YEAR_REVEAL,
				stage: 'before_reveal',
				owner: false
			};
			expect(upcomingChip(s.revealAt, Date.parse(device))).toBe(want);
			await installApi(page, { pages: [[s]] });
			await openSeasonTab(page);
			await expect(page.getByRole('link', { name: `새해 첫 숲, ${want}`, exact: true })).toBeVisible();
			await expect(page.getByText('12월 31일')).toHaveCount(0);
		});
	}
});

test.describe('season tab has no numbers', () => {
	test('screen_text_has_no_digits_except_the_reveal_chip_date', async ({ page }) => {
		// 시즌 12개(공개 전 6, 공개 완료 6): 시즌 수·남은 날·사람 수를 쓰면 숫자가 나온다
		const names = ['가', '나', '다', '라', '마', '바', '사', '아', '자', '차', '카', '타'];
		const seeds = names.map((n, i) =>
			seasonIn(`${n}숲 모임`, codeOf(i), (i % 2 === 0 ? 1 : -1) * (i + 1) * DAY, i % 3 === 0)
		);
		await installApi(page, { pages: [seeds.slice(0, 7), seeds.slice(7)] });
		await openSeasonTab(page);
		for (const x of seeds) await expect(card(page, x)).toBeVisible();
		const text = (await visibleText(page)).replace(/(\d{4}년 )?\d{1,2}월 \d{1,2}일 공개 예정/g, '');
		expect(text).not.toMatch(/[0-9０-９]/);
	});

	test('card_accessible_names_have_no_digits_besides_the_chip_date', async ({ page }) => {
		const seeds = [
			seasonIn('겨울 산책', codeOf(0), 3 * DAY, true),
			seasonIn('우리들의 크리스마스', codeOf(1), -2 * DAY, false)
		];
		await installApi(page, { pages: [seeds] });
		await openSeasonTab(page, seeds[0]);
		const labels = await page
			.locator('a[href*="/i/"]')
			.evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim()));
		expect(labels.length).toBe(2);
		for (const l of labels) expect(l.replace(/(\d{4}년 )?\d{1,2}월 \d{1,2}일 공개 예정/g, '')).not.toMatch(/[0-9０-９]/);
	});

	test('season_tab_asks_only_for_the_season_list_not_per_season_details', async ({ page }) => {
		// 카드에 필요한 것은 GET /seasons에 다 있다. 시즌마다 요약·답·상세를 부르지 않는다(사람 수·답 수를 받지 않는다, flows 14 "서버")
		const s = mixedSeasons();
		const api = await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		await page.waitForTimeout(500);
		const perSeason = api.calls.filter((c) => /^\/invites\/|^\/seasons\/[^/]+/.test(c.path));
		expect(perSeason.map((c) => `${c.method} ${c.path}`)).toEqual([]);
	});
});

test.describe('season tab frame', () => {
	test('tab_title_is_season_and_list_heading_is_participating', async ({ page }) => {
		const s = mixedSeasons();
		await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		await expect(page).toHaveTitle(TAB_TITLE);
		await expect(listHeading(page)).toBeVisible();
		// #408: 머리글이 정말 보인다(잘리거나 덮이지 않음)
		await expectReallyVisible(listHeading(page));
		expect(LIST_HEADING).toBe('참여 중');
	});

	test('bottom_tab_marks_season_as_the_current_tab', async ({ page }) => {
		const s = mixedSeasons();
		await installApi(page, { pages: [s.received] });
		await openSeasonTab(page, s.C);
		const nav = tabBar(page);
		await expect(nav).toHaveCount(1);
		const seasonTab = nav.getByRole('link', { name: '시즌', exact: true });
		await expect(seasonTab).toHaveAttribute('aria-current', 'page');
		const href = (await seasonTab.getAttribute('href')) ?? '';
		expect(new URL(href, page.url()).pathname).toBe('/seasons');
		// 탭은 아지트·다이어리·시즌·더보기(#489, 12-16 대표 "응 그렇게 하자."). 대비책(AZIT_TAB_ON 꺼짐)이면 다이어리·시즌·더보기
		// (PM 정리 11, acceptance-change #489). 다른 탭은 현재 탭이 아니다
		const labels = (await nav.getByRole('link').allInnerTexts()).map((t) => t.trim());
		const order = AZIT_TAB_ON ? ['아지트', '다이어리', '시즌', '더보기'] : ['다이어리', '시즌', '더보기'];
		expect(labels, labels.join(',')).toEqual(order);
		await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
	});
});
