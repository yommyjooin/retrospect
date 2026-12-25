// #293 조각 1: 지난 시즌 카드 하나 — 칩, 날짜의 해, 접근 이름, "내가 만듦", 닫힌 시즌, 여는 곳, 숫자 없음, 폭.
// 명세: docs/design/flows/14-season-list.md "지난 시즌 구역" 표, 00-common-states.md 0-16(날짜), 09-past-season.md "화면" 칩,
// 문구 docs/content/past-season-copy-293.md 1-2, 계약 contracts/seasons.md "`GET /seasons`"(title 1–40자, closed, is_owner).
import { expect, test } from '@playwright/test';
import { codeOf, normalizeInviteCode } from '../flow-14/fake-api';
import {
	CLOSED_CHIP,
	OWNER_CHIP,
	card,
	cardCodesInOrder,
	pastHeading,
	pathOf,
	visibleText
} from '../flow-14/helpers';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { expectReallyVisible } from '../visible';
import { NOW_MS, openTab, season } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const REVEAL = '2026-12-25T19:00:00+09:00';
const CHIP = '2026년 12월 25일 공개';

test.describe('past card chip date', () => {
	// 기기 시간대가 서울이 아니어도 서울 날짜와 서울 해로 정한다(0-16)
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	for (const [id, device, revealAt, want] of [
		['same_year_has_no_year', '2026-12-28T12:00:00+09:00', '2026-12-05T19:00:00+09:00', '12월 5일 공개'],
		['last_year_has_the_year', '2027-01-10T12:00:00+09:00', REVEAL, CHIP],
		// 뉴욕·UTC로는 앞날(12-31)인 공개
		['revealed_just_after_seoul_new_year', '2026-03-01T12:00:00+09:00', '2026-01-01T00:00:00+09:00', '1월 1일 공개'],
		['revealed_just_before_seoul_new_year', '2026-03-01T12:00:00+09:00', '2025-12-31T23:59:59+09:00', '2025년 12월 31일 공개'],
		// 기기의 서울 해가 바뀌는 순간 앞뒤(UTC와 뉴욕은 둘 다 2026-12-31)
		['device_just_before_seoul_new_year', '2026-12-31T23:50:00+09:00', '2026-12-10T19:00:00+09:00', '12월 10일 공개'],
		['device_just_after_seoul_new_year', '2027-01-01T00:10:00+09:00', '2026-12-10T19:00:00+09:00', '2026년 12월 10일 공개']
	] as const) {
		test(`past_chip_${id}`, async ({ page }) => {
			await openTab(page, [[season('겨울 산책', codeOf(0), 'past', revealAt)]], device);
			const link = page.getByRole('link', { name: `겨울 산책, ${want}`, exact: true });
			await expect(link).toBeVisible();
			await expect(link.getByText(want, { exact: true })).toBeVisible();
		});
	}
});

test.describe('past card name and marks', () => {
	test('screen_reader_name_is_title_then_chip_and_owner_mark_only_on_my_season', async ({ page }) => {
		const mine = season('털모자 클럽', codeOf(0), 'past', REVEAL, { owner: true });
		const joined = season('우리들의 크리스마스', codeOf(1), 'past', REVEAL);
		await openTab(page, [[mine, joined]]);
		const mineCard = page.getByRole('link', { name: `털모자 클럽, ${CHIP}, ${OWNER_CHIP}`, exact: true });
		const joinedCard = page.getByRole('link', { name: `우리들의 크리스마스, ${CHIP}`, exact: true });
		await expect(mineCard).toBeVisible();
		await expect(joinedCard).toBeVisible();
		await expect(mineCard).toContainText(OWNER_CHIP);
		await expect(joinedCard).not.toContainText(OWNER_CHIP);
		await expect(page.getByText(OWNER_CHIP, { exact: true })).toHaveCount(1);
	});

	test('past_card_has_no_upcoming_revealed_or_past_season_chip', async ({ page }) => {
		await openTab(page, [[season('겨울 산책', codeOf(0), 'past', REVEAL)]]);
		const link = page.getByRole('link', { name: `겨울 산책, ${CHIP}`, exact: true });
		await expect(link).toBeVisible();
		await expect(link).not.toContainText(/공개 예정|공개 완료/);
		// 머리글이 이미 말한다(past-season-copy-293.md 1-2)
		await expect(link).not.toContainText('지난 시즌');
		await expect(page.getByText('지난 시즌')).toHaveCount(1);
	});

	for (const owner of [false, true]) {
		test(`closed_past_season_has_no_closed_mark_${owner ? 'on_my_season' : 'on_a_joined_season'}`, async ({ page }) => {
			const past = season('닫고 지난 숲', codeOf(0), 'past', REVEAL, { owner, closed: true });
			// 공개 완료 × 닫힌 시즌에는 그대로 붙는다
			const active = season('닫은 숲', codeOf(1), 'revealed', '2027-01-05T19:00:00+09:00', { closed: true });
			await openTab(page, [[past, active]]);
			const name = `닫고 지난 숲, ${CHIP}${owner ? `, ${OWNER_CHIP}` : ''}`;
			const link = page.getByRole('link', { name, exact: true });
			await expect(link).toBeVisible();
			await expect(link).not.toContainText(CLOSED_CHIP);
			await expect(card(page, active, NOW_MS)).toContainText(CLOSED_CHIP);
			await expect(page.getByText(CLOSED_CHIP, { exact: true })).toHaveCount(1);
		});
	}
});

test.describe('past card opens the yard', () => {
	for (const [id, o] of [
		['joined', {}],
		['owned', { owner: true }],
		['closed', { closed: true }]
	] as const) {
		test(`${id}_past_card_is_one_link_to_the_yard_of_its_invite_code`, async ({ page }) => {
			const target = season('우리들의 크리스마스', codeOf(4), 'past', REVEAL, o);
			const other = season('가을 소풍', codeOf(5), 'past', '2026-10-03T19:00:00+09:00');
			await openTab(page, [[other, target]]);
			await expect(card(page, target, NOW_MS)).toBeVisible();
			const code = normalizeInviteCode(target.code);
			expect((await cardCodesInOrder(page)).filter((c) => c === code)).toHaveLength(1);
			await card(page, target, NOW_MS).click();
			await page.waitForURL((u) => /^\/i\/[^/]+$/.test(u.pathname));
			expect(normalizeInviteCode(decodeURIComponent(pathOf(page).slice('/i/'.length)))).toBe(code);
		});
	}
});

test.describe('past section counts nothing', () => {
	test('screen_has_no_count_unanswered_or_achievement_words', async ({ page }) => {
		// 지난 시즌 일곱: 시즌 수를 쓰면 숫자가 나온다
		const seeds = ['가', '나', '다', '라', '마', '바', '사'].map((n, i) =>
			season(`${n}숲 모임`, codeOf(i), 'past', `2026-0${i + 1}-15T19:00:00+09:00`, { owner: i % 2 === 0 })
		);
		const api = await openTab(page, [seeds.slice(0, 4), seeds.slice(4)]);
		for (const s of seeds) await expect(card(page, s, NOW_MS)).toBeVisible();
		const names = await page
			.locator('a[href*="/i/"]')
			.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''));
		expect(names).toHaveLength(seeds.length);
		// 칩 "{날짜} 공개"만 뺀다. "공개"의 "개"를 세는 말로 잘못 잡지 않으면서 "세 개" 같은 글은 그대로 잡는다
		const text = [await visibleText(page), ...names].join('\n').replace(/(\d{4}년 )?\d{1,2}월 \d{1,2}일 공개/g, '');
		expect(text).not.toMatch(/[0-9０-９]/);
		expect(text).not.toMatch(/개|아직|안 씀|안 쓴|빈칸|달성|연속|없어요/);
		// 시즌마다 요약·상세를 부르지 않는다(사람 수·답 수를 받을 일이 없다)
		expect(api.calls.filter((c) => /^\/invites\/|^\/seasons\/[^/]+/.test(c.path)).map((c) => c.path)).toEqual([]);
	});
});

test.describe('past section fits the phone width', () => {
	// 폭은 프로젝트가 정한다(360·390)
	const longest = [
		['forty_letters_without_spaces', '가'.repeat(40)],
		['forty_letters_with_spaces', '우리가 함께 걸은 겨울 숲길 이야기 모임 '.repeat(3).slice(0, 39) + '숲']
	] as const;
	for (const [id, title] of longest) {
		test(`longest_title_does_not_scroll_sideways_or_hide_the_chips_${id}`, async ({ page }) => {
			expect(title).toHaveLength(40);
			const long = season(title, codeOf(0), 'past', REVEAL, { owner: true, closed: true });
			await openTab(page, [[long]]);
			await expect(card(page, long, NOW_MS)).toBeVisible();
			const box = await card(page, long, NOW_MS).boundingBox();
			const width = page.viewportSize()?.width ?? 0;
			expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
			expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(width);
			await expectReallyVisible(card(page, long, NOW_MS).getByText(CHIP, { exact: true }));
			await expectReallyVisible(card(page, long, NOW_MS).getByText(OWNER_CHIP, { exact: true }));
			// 옆으로 밀리는 칸이 하나도 없다(문서와 안쪽 스크롤 칸)
			const sideways = await page.evaluate(() =>
				[document.documentElement, ...document.querySelectorAll<HTMLElement>('body, body *')]
					.filter((e) => e.scrollWidth > e.clientWidth + 1)
					.filter((e) => e === document.documentElement || /auto|scroll/.test(getComputedStyle(e).overflowX))
					.map((e) => `${e.tagName} ${e.scrollWidth}>${e.clientWidth}`)
			);
			expect(sideways).toEqual([]);
			expect(await findSmallTouchTargets(page)).toEqual([]);
			expect(await findSmallText(page)).toEqual([]);
		});
	}

	test('the_last_of_many_past_cards_can_be_reached_and_pressed', async ({ page }) => {
		const seeds = Array.from({ length: 12 }, (_, i) =>
			season(`${'가나다라마바사아자차카타'[i]}숲 모임`, codeOf(i), 'past', `2026-${String(12 - i).padStart(2, '0')}-10T19:00:00+09:00`)
		);
		await openTab(page, [seeds]);
		await expect(pastHeading(page)).toBeVisible();
		const last = seeds.at(-1);
		if (!last) throw new Error('시드가 없다');
		// click은 카드 가운데가 다른 것(아래 탭)에 덮이면 실패한다
		await card(page, last, NOW_MS).click();
		await page.waitForURL((u) => /^\/i\/[^/]+$/.test(u.pathname));
		expect(normalizeInviteCode(decodeURIComponent(pathOf(page).slice('/i/'.length)))).toBe(normalizeInviteCode(last.code));
	});
});
