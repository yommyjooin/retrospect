// #293 조각 1: 시즌 탭의 "지난 시즌" 구역 — 언제 보이나, 어디에 있나, 순서, 여러 쪽.
// 명세: docs/design/flows/14-season-list.md "지난 시즌 구역"(두 표)·"경계", 09-past-season.md "1/8 조각" 1줄·"전환 순간의 경계",
// 문구 docs/content/past-season-copy-293.md 1-1, 계약 contracts/seasons.md "`GET /seasons`"(stage, next_cursor).
import { expect, test } from '@playwright/test';
import { installClock } from '../clock';
import fc from 'fast-check';
import { DAY, codeOf, cursorOf, installApi, type SeasonSeed, type Stage } from '../flow-14/fake-api';
import {
	EMPTY_LINE,
	busyStatus,
	card,
	cardCodesInOrder,
	emptyLine,
	enterByCode,
	expectedActive,
	expectedPast,
	failedAlert,
	listHeading,
	newSeason,
	pastHeading,
	retryButton
} from '../flow-14/helpers';
import {
	expectHeld,
	fmtFrames,
	goMore,
	goTab,
	installWorld,
	onListScreen,
	readFrames,
	seasonCard,
	startFrames
} from '../feedback-714b/world';
import { expectReallyVisible } from '../visible';
import { NOW_MS, openTab, season, sections, sectionsOf } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const christmas = () => season('우리들의 크리스마스', codeOf(0), 'past', '2026-12-25T19:00:00+09:00');
const autumn = () => season('가을 소풍', codeOf(1), 'past', '2026-10-03T19:00:00+09:00', { owner: true });
const walk = () => season('겨울 산책', codeOf(2), 'before_reveal', '2027-01-20T19:00:00+09:00');
const snow = () => season('눈사람 모임', codeOf(3), 'revealed', '2027-01-05T19:00:00+09:00', { owner: true });

test.describe('which sections show', () => {
	test('active_and_past_seasons_show_two_sections_with_the_past_one_below', async ({ page }) => {
		const [c, a, w, s] = [christmas(), autumn(), walk(), snow()];
		await openTab(page, [[a, w, c, s]]);
		await expect(card(page, c, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([s, w], [c, a]));
		await expect(listHeading(page)).toBeVisible();
		await expect(pastHeading(page)).toBeVisible();
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		// 문서 순서만이 아니라 화면에서도 아래에 있다: 참여 중 카드 → 지난 시즌 머리글 → 지난 시즌 카드
		const box = async (l: ReturnType<typeof card>) => {
			const b = await l.boundingBox();
			if (!b) throw new Error('상자가 없다');
			return b;
		};
		const lastActive = await box(card(page, w, NOW_MS));
		const heading = await box(pastHeading(page));
		const firstPast = await box(card(page, c, NOW_MS));
		const secondPast = await box(card(page, a, NOW_MS));
		expect(heading.y).toBeGreaterThanOrEqual(lastActive.y + lastActive.height);
		expect(firstPast.y).toBeGreaterThanOrEqual(heading.y + heading.height);
		expect(secondPast.y).toBeGreaterThanOrEqual(firstPast.y + firstPast.height);
	});

	test('without_past_seasons_there_is_no_past_heading', async ({ page }) => {
		const [w, s] = [walk(), snow()];
		await openTab(page, [[w, s]]);
		await expect(card(page, w, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([s, w], []));
		await expect(page.getByText('지난 시즌')).toHaveCount(0);
	});

	test('only_past_seasons_show_the_past_section_without_active_heading_or_empty_line', async ({ page }) => {
		const [c, a] = [christmas(), autumn()];
		await openTab(page, [[c, a]]);
		await expect(card(page, c, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([], [c, a]));
		await expectReallyVisible(pastHeading(page));
		await expectReallyVisible(page.getByText(c.title, { exact: true }));
		await expect(listHeading(page)).toHaveCount(0);
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		// 위 두 버튼은 그대로
		await expectReallyVisible(newSeason(page));
		await expectReallyVisible(enterByCode(page));
	});

	test('no_seasons_at_all_keep_the_empty_state_without_a_past_heading', async ({ page }) => {
		await openTab(page, [[]]);
		await expect(emptyLine(page)).toBeVisible();
		await expect(page.getByText('지난 시즌')).toHaveCount(0);
		expect(await cardCodesInOrder(page)).toEqual([]);
	});

	test('section_follows_the_server_stage_and_not_fourteen_days_after_the_reveal', async ({ page }) => {
		// 전환 간격은 1일–90일이다(#330). 웹이 공개일 + 14일로 다시 셈하면 둘 다 틀린 구역에 간다
		const short = season('하루 만에 지난 모임', codeOf(0), 'past', '2027-01-08T19:00:00+09:00');
		const long = season('오래 받는 모임', codeOf(1), 'revealed', '2026-11-20T19:00:00+09:00');
		await openTab(page, [[short, long]]);
		await expect(card(page, short, NOW_MS)).toBeVisible();
		await expect(card(page, long, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([long], [short]));
	});
});

test.describe('order in the past section', () => {
	test('the_later_reveal_date_is_higher_whatever_order_the_server_sends', async ({ page }) => {
		const at = (title: string, i: number, day: string) => season(title, codeOf(i), 'past', `${day}T19:00:00+09:00`, { owner: i % 2 === 0 });
		const spring = at('봄 숲', 0, '2026-04-10');
		const lastYear = at('지지난 겨울 숲', 1, '2025-12-25');
		const winter = at('겨울 숲', 2, '2026-12-25');
		const summer = at('여름 숲', 3, '2026-08-01');
		await openTab(page, [[spring, lastYear, winter, summer]]);
		await expect(card(page, winter, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([], [winter, summer, spring, lastYear]));
	});

	test('order_uses_the_reveal_instant_and_not_the_day_text', async ({ page }) => {
		// 같은 날 공개한 두 시즌: 저녁이 아침보다 늦다. 오프셋이 달라도 순간으로 견준다
		const morning = season('아침 숲', codeOf(0), 'past', '2026-12-20T09:00:00+09:00');
		const evening = season('저녁 숲', codeOf(1), 'past', '2026-12-20T10:00:00Z'); // 서울 19:00
		await openTab(page, [[morning, evening]]);
		await expect(card(page, morning, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([], [evening, morning]));
	});

	test('past_seasons_with_the_same_reveal_at_keep_the_received_order_across_pages', async ({ page }) => {
		const same = (title: string, i: number) => season(title, codeOf(i), 'past', '2026-12-25T19:00:00+09:00');
		const received = [same('다 숲', 7), same('가 숲', 3), same('나 숲', 5)];
		await openTab(page, [received.slice(0, 2), received.slice(2)]);
		await expect(card(page, received[2]!, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([], received));
	});

	test('sections_and_order_follow_the_rule_for_any_list_and_page_size', async ({ page }) => {
		test.setTimeout(120_000);
		const api = await openTab(page, [[]]);
		await expect(emptyLine(page)).toBeVisible();
		const stages: Stage[] = ['before_reveal', 'revealed', 'past'];
		// 날 수가 서로 달라 화면을 그리는 순간이 조금 달라도 순서가 같다
		const arb = fc.record({
			items: fc.uniqueArray(
				fc.record({
					days: fc.integer({ min: 1, max: 80 }),
					stage: fc.constantFrom(...stages),
					owner: fc.boolean(),
					closed: fc.boolean()
				}),
				{ selector: (x) => x.days, minLength: 1, maxLength: 8 }
			),
			pageSize: fc.integer({ min: 1, max: 4 })
		});
		await fc.assert(
			fc.asyncProperty(arb, async ({ items, pageSize }) => {
				const seeds: SeasonSeed[] = items.map((x, i) =>
					season(
						`숲길 ${'가나다라마바사아'[i] ?? '자'}`,
						codeOf(i),
						x.stage,
						new Date(NOW_MS + (x.stage === 'before_reveal' ? 1 : -1) * x.days * DAY).toISOString(),
						{ owner: x.owner, closed: x.closed }
					)
				);
				const pages: SeasonSeed[][] = [];
				for (let i = 0; i < seeds.length; i += pageSize) pages.push(seeds.slice(i, i + pageSize));
				api.pages = pages;
				await page.goto('/seasons');
				for (const s of seeds) await expect(card(page, s, NOW_MS)).toBeVisible();
				expect(await sectionsOf(page)).toEqual(sections(expectedActive(seeds, NOW_MS), expectedPast(seeds)));
			}),
			{ numRuns: 8 }
		);
	});
});

test.describe('past seasons across pages', () => {
	test('a_past_season_only_on_the_last_page_is_shown_in_order', async ({ page }) => {
		const [w, a, c] = [walk(), autumn(), christmas()];
		const api = await openTab(page, [[w], [a], [c]]);
		await expect(card(page, c, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([w], [c, a]));
		const cursors = api.callsTo('GET /seasons').map((x) => x.query.get('cursor'));
		expect(cursors).toContain(cursorOf(1));
		expect(cursors).toContain(cursorOf(2));
	});

	test('while_a_later_page_is_loading_the_received_past_seasons_are_not_shown_yet', async ({ page }) => {
		const [c, w] = [christmas(), walk()];
		let release = () => {};
		const gate = new Promise<void>((r) => (release = r));
		await installClock(page, { time: new Date(NOW_MS) });
		const api = await installApi(page, { pages: [[c], [w]] });
		let held = 0;
		api.on('GET /seasons', async (call) => {
			if (call.query.get('cursor') !== null) {
				held += 1;
				await gate;
			}
			return undefined;
		});
		await page.goto('/seasons');
		await expect.poll(() => held).toBeGreaterThan(0);
		await expect(busyStatus(page)).toHaveCount(1);
		await expect(pastHeading(page)).toHaveCount(0);
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		expect(await cardCodesInOrder(page)).toEqual([]);
		release();
		await expect(card(page, w, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([w], [c]));
	});

	test('failure_on_a_later_page_drops_the_received_past_seasons_and_retry_brings_them_back', async ({ page }) => {
		const [c, a] = [christmas(), autumn()];
		await installClock(page, { time: new Date(NOW_MS) });
		const api = await installApi(page, { pages: [[c], [a]] });
		api.on('GET /seasons', (call) =>
			call.query.get('cursor') !== null ? { status: 500, body: { error: 'internal' } } : undefined
		);
		await page.goto('/seasons');
		await expect(failedAlert(page)).toBeVisible();
		await expect(pastHeading(page)).toHaveCount(0);
		await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
		expect(await cardCodesInOrder(page)).toEqual([]);
		api.off('GET /seasons');
		await retryButton(page).click();
		await expect(card(page, a, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([], [c, a]));
		await expect(failedAlert(page)).toHaveCount(0);
	});
});

test.describe('when a season becomes past', () => {
	test('the_card_moves_to_the_past_section_on_the_next_load', async ({ page }) => {
		const before = season('우리들의 크리스마스', codeOf(0), 'revealed', '2026-12-25T19:00:00+09:00');
		const w = walk();
		const api = await openTab(page, [[before, w]]);
		await expect(card(page, before, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([w, before], []));
		const after: SeasonSeed = { ...before, stage: 'past' };
		api.pages = [[after, w]];
		await page.reload();
		await expect(card(page, after, NOW_MS)).toBeVisible();
		await expect.poll(() => sectionsOf(page)).toEqual(sections([w], [after]));
	});
});

test.describe('coming back to the season tab', () => {
	// 목록 캐시(#714 R4)는 지난 시즌에도 같다: 다시 받기 전에 받아 둔 목록이 바로 보인다. 자료는 ../feedback-714b의 세계를 쓴다
	for (const [id, active] of [
		['only_past_seasons', []],
		['active_and_past_seasons', [walk()]]
	] as const) {
		test(`${id}_are_back_at_once_before_the_list_is_received_again`, async ({ page }) => {
			const past = season('지난 털실 모임', codeOf(6), 'past', '2026-11-01T19:00:00+09:00');
			const w = await installWorld(page);
			w.seasons.A = [past, ...active];
			await page.goto('/seasons');
			await expect(seasonCard(page, past.title)).toBeVisible();
			await goMore(page);
			const hold = w.hold('GET /seasons');
			await startFrames(page, [past.title, EMPTY_LINE, '로그아웃']);
			await goTab(page, '시즌', '/seasons');
			await expectHeld(hold, 'GET /seasons');
			// 응답은 아직 붙잡혀 있다
			await expect(seasonCard(page, past.title)).toBeVisible();
			await expect.poll(() => sectionsOf(page)).toEqual(sections([...active], [past]));
			const frames = onListScreen(await readFrames(page), '/seasons');
			expect(frames.length).toBeGreaterThan(0);
			// 떠나는 화면(더보기)이 사라진 첫 프레임부터 지난 시즌이 있고, 불러오기 점도 빈 상태 문장도 없다
			expect(
				frames.filter(
					(f) => f.dots > 0 || f.spoken || f.has.includes(EMPTY_LINE) || (!f.has.includes('로그아웃') && !f.has.includes(past.title))
				),
				fmtFrames(frames)
			).toEqual([]);
			hold.open();
			await expect(seasonCard(page, past.title)).toBeVisible();
		});
	}
});
