// 화면 날짜 규칙 0-16(이슈 #459)을 읽기 화면 밖에서 본다: 다이어리 답 카드, 시즌 탭 카드 공개 칩, 공개 전 마당 공개 칩,
// 시즌 만들기 3단계·시즌 관리 날짜 줄(요일이 붙는 곳), 그리고 규칙 밖인 한 통씩 넘겨 읽기 소인 "12.25 도착"(연도 없음 그대로).
// 명세: docs/design/flows/00-common-states.md 0-16 두 표(이 규칙을 쓰는 곳, 규칙 밖), 02-yard-before.md 장면 왼쪽 위 칩,
// 14-season-list.md 참여 중 카드, 10-season-manage.md "날짜 줄·요약의 글자", 11-azit-diary.md·requirements/diary.md 5,
// 07-after-reveal.md 넘겨보기 소인. 대표 원문(12-16 #459) "1로 하는것 괜찮은데"(해가 다르면 연도), "모든 화면 같은 규칙".
// 기대값은 ./date-label.ts가 준다. 기기 시계는 page.clock으로 고정하고, 브라우저 시간대는 일부러 서울이 아닌 곳으로 둔다.
import { expect, test, type Page } from '@playwright/test';
import { dayLabel, hasDayLabel } from './date-label';
import { installApi as installDiaryApi, NOW as DIARY_NOW } from '../diary/fake-api';
import { DIARY_PATH, Q1, QB1, QB2, T_YEAR_END, diaryAnswer, diaryHeading, enterSeason, yearEnd } from '../diary/helpers';
import { installApi as installSeasonTabApi, codeOf, type SeasonSeed } from '../flow-14/fake-api';
import { installApi as installBeforeApi } from '../flow-02/fake-api';
import { openYard as openYardBefore } from '../flow-02/helpers';
import { installApi as installCreateApi, NOW as CREATE_NOW } from '../flow-04/fake-api';
import { manageRow, setDateTime, stepHeading, STEP3, toStep3 } from '../flow-04/helpers';
import { installApi as installAfterApi } from '../flow-03/fake-api';
import { flipScreen, openMixedFlip } from '../flow-03-flip/helpers';

/** 보이는 글(빈칸 하나로) */
async function textOf(page: Page): Promise<string> {
	return (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
}

// ----- 다이어리 -----

test.describe('diary answer dates (0-16, 기기 시간대 UTC)', () => {
	test.use({ timezoneId: 'UTC', locale: 'ko-KR' });

	test('diary_answers_on_both_sides_of_seoul_new_year_follow_the_rule', async ({ page }) => {
		// 기기 지금 = 서울 2026-12-11. 서울 새해 1초 전은 "2025년 12월 31일", 서울 새해 0시는 올해 "1월 1일"
		const before = '2025-12-31T14:59:59Z';
		const after = '2025-12-31T15:00:00Z';
		expect(dayLabel(before, DIARY_NOW)).toBe('2025년 12월 31일');
		expect(dayLabel(after, DIARY_NOW)).toBe('1월 1일');
		const api = await installDiaryApi(page, {
			loggedIn: true,
			seasons: [
				{
					title: '새해 경계 모임',
					revealAt: '2026-11-30T19:00:00+09:00',
					answers: [
						{ question: QB1, body: '섣달그믐 마지막 일초', createdAt: before },
						{ question: QB2, body: '새해 첫 순간', createdAt: after }
					]
				}
			]
		});
		await page.goto(DIARY_PATH);
		await expect(diaryHeading(page)).toBeVisible();
		// #480: 답은 시즌 안 화면에 있다
		await enterSeason(page, api, '새해 경계 모임');
		await expect(diaryAnswer(page, QB1)).toBeVisible();
		const a = await diaryAnswer(page, QB1).innerText();
		const b = await diaryAnswer(page, QB2).innerText();
		expect(hasDayLabel(a, '2025년 12월 31일'), a).toBe(true);
		expect(hasDayLabel(b, '1월 1일'), b).toBe(true);
		expect(b, '올해 답에 연도 없음').not.toMatch(/\d{4}\s*년/);
	});
});

test.describe('diary dates and the device clock (0-16 기준 해, 기기 시간대 뉴욕)', () => {
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	for (const [id, device, want] of [
		// 서울 2027-01-01 00:30(뉴욕은 아직 12월 31일): 2026년 답에 연도가 붙는다
		['after_seoul_new_year_on_the_device_a_diary_answer_from_december_gains_its_year', '2026-12-31T15:30:00Z', '2026년 12월 9일'],
		// 서울 2026-12-31 23:30: 같은 해
		['just_before_seoul_new_year_on_the_device_a_diary_answer_from_december_has_no_year', '2026-12-31T14:30:00Z', '12월 9일']
	] as const) {
		test(id, async ({ page }) => {
			// yearEnd()의 Q1 답은 서울 2026-12-09 01:30(UTC 12-08 16:30)
			expect(dayLabel('2026-12-08T16:30:00Z', device)).toBe(want);
			const api = await installDiaryApi(page, { loggedIn: true, seasons: [yearEnd()] });
			await page.clock.setSystemTime(new Date(device));
			await page.goto(DIARY_PATH);
			await expect(diaryHeading(page)).toBeVisible();
			await enterSeason(page, api, T_YEAR_END);
			await expect(diaryAnswer(page, Q1)).toBeVisible();
			const t = await diaryAnswer(page, Q1).innerText();
			expect(hasDayLabel(t, want), t).toBe(true);
		});
	}
});

// ----- 시즌 탭 카드 공개 칩 -----

/** 공개 전 시즌 하나(함께한 시즌) */
const upcoming = (title: string, i: number, revealAt: string): SeasonSeed => ({
	title,
	code: codeOf(i),
	revealAt,
	stage: 'before_reveal',
	owner: false
});

test.describe('season tab upcoming chip (14 참여 중 카드, 0-16, 기기 시간대 뉴욕)', () => {
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	for (const [id, device, revealAt, want] of [
		// 서울 2026-12-16 낮
		['this_years_reveal_chip_has_no_year', '2026-12-16T03:00:00Z', '2026-12-25T19:00:00+09:00', '12월 25일'],
		['next_years_reveal_chip_has_the_year', '2026-12-16T03:00:00Z', '2027-01-05T19:00:00+09:00', '2027년 1월 5일'],
		// 서울 2026-12-31 23:30, 공개는 서울 2027-01-01 00:30(UTC로는 같은 2026-12-31)
		['reveal_just_after_seoul_new_year_has_the_year_even_though_utc_is_the_same_day', '2026-12-31T14:30:00Z', '2027-01-01T00:30:00+09:00', '2027년 1월 1일'],
		// 서울 2027-01-01 00:10(UTC·뉴욕은 아직 2026), 공개는 서울 2027-01-01 19:00
		['after_seoul_new_year_on_the_device_a_new_year_reveal_has_no_year', '2026-12-31T15:10:00Z', '2027-01-01T19:00:00+09:00', '1월 1일']
	] as const) {
		test(id, async ({ page }) => {
			expect(dayLabel(revealAt, device)).toBe(want);
			await page.clock.install({ time: new Date(device) });
			const s = upcoming('겨울 산책', 0, revealAt);
			await installSeasonTabApi(page, { pages: [[s]] });
			await page.goto('/seasons');
			const card = page.getByRole('link', { name: `겨울 산책, ${want} 공개 예정`, exact: true });
			await expect(card, `카드 이름 "겨울 산책, ${want} 공개 예정"`).toBeVisible();
			expect(hasDayLabel(await card.innerText(), `${want} 공개 예정`)).toBe(true);
		});
	}
});

// ----- 공개 전 마당 공개 칩 -----

test.describe('yard reveal chip before reveal (02 장면 왼쪽 위 칩, 0-16, 기기 시간대 뉴욕)', () => {
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	for (const [id, device, revealAt, want] of [
		['this_years_reveal_chip_in_the_yard_has_no_year', '2026-12-16T03:00:00Z', '2026-12-25T19:00:00+09:00', '12월 25일'],
		['next_years_reveal_chip_in_the_yard_has_the_year', '2026-12-16T03:00:00Z', '2027-01-05T19:00:00+09:00', '2027년 1월 5일'],
		['yard_reveal_just_after_seoul_new_year_has_the_year', '2026-12-31T14:30:00Z', '2027-01-01T00:30:00+09:00', '2027년 1월 1일'],
		['after_seoul_new_year_on_the_device_the_yard_chip_has_no_year', '2026-12-31T15:10:00Z', '2027-01-01T19:00:00+09:00', '1월 1일']
	] as const) {
		test(id, async ({ page }) => {
			expect(dayLabel(revealAt, device)).toBe(want);
			await page.clock.install({ time: new Date(device) });
			const fixed = new Date(device);
			await installBeforeApi(page, {
				mine: [{ question: 0, body: '뜨개질하다 웃었다' }],
				others: ['하늘'],
				revealAt,
				clock: () => fixed
			});
			await openYardBefore(page);
			const chip = page.getByText(/공개 예정/).filter({ visible: true });
			await expect(chip.first()).toBeVisible();
			const t = (await chip.first().innerText()).replace(/\s+/g, ' ').trim();
			expect(t).toBe(`${want} 공개 예정`);
		});
	}
});

// ----- 시즌 만들기·관리(요일이 붙는 곳) -----

test.describe('create and manage date rows with weekday (10, 0-16 요일이 붙는 곳, 기기 시간대 뉴욕)', () => {
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	test('create_step3_default_reveal_this_year_shows_month_day_weekday_without_a_year', async ({ page }) => {
		// 기기 지금 = 서울 2026-12-08 10:00. 기본 공개 12월 25일 금요일 저녁 7시
		const want = dayLabel('2026-12-25T19:00:00+09:00', CREATE_NOW, { weekday: true });
		expect(want).toBe('12월 25일 금요일');
		await installCreateApi(page, { loggedIn: true });
		await toStep3(page);
		await expect(stepHeading(page, STEP3)).toBeVisible();
		const t = await textOf(page);
		expect(hasDayLabel(t, want), t).toBe(true);
		expect(t).not.toMatch(/2026\s*년\s*12월\s*25일/);
	});

	test('create_step3_next_year_reveal_shows_the_year_and_weekday', async ({ page }) => {
		const want = dayLabel('2027-01-01T19:00:00+09:00', CREATE_NOW, { weekday: true });
		expect(want).toBe('2027년 1월 1일 금요일');
		await installCreateApi(page, { loggedIn: true });
		await toStep3(page);
		await setDateTime(page, '2027-01-01', '19:00');
		await expect.poll(async () => hasDayLabel(await textOf(page), want), { message: want }).toBe(true);
	});

	test('manage_reveal_row_this_year_has_no_year_and_transition_row_next_year_has_the_year', async ({ page }) => {
		// 공개 2026-12-25 19:00 → 전환 2027-01-08 19:00(기본 + 14일)
		const reveal = dayLabel('2026-12-25T19:00:00+09:00', CREATE_NOW, { weekday: true });
		const transition = dayLabel('2027-01-08T19:00:00+09:00', CREATE_NOW); // 요일 없음(12-24 #737 PM 결정)
		expect([reveal, transition]).toEqual(['12월 25일 금요일', '2027년 1월 8일']);
		const api = await installCreateApi(page, { loggedIn: true, seasons: [{}] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		const revealRow = await manageRow(page, '공개일').innerText();
		expect(hasDayLabel(revealRow, reveal), revealRow).toBe(true);
		// 12-24 #737 flows 10 "화면 이름" 1: 줄 이름 "답 받는 기간"(앞 판 "지난 시즌으로")
		const transitionRow = await page.getByRole('button', { name: /^답 받는 기간/ }).innerText();
		expect(hasDayLabel(transitionRow, transition), transitionRow).toBe(true);
		expect(transitionRow, '"답 받는 기간" 값에 요일 없음').not.toMatch(/요일/);
	});

	test('manage_reveal_row_on_seoul_new_years_morning_uses_the_seoul_date_and_weekday', async ({ page }) => {
		// 공개 서울 2027-01-01 05:00 = UTC 2026-12-31 20:00(뉴욕 12-31 15:00). 서울 날짜·요일 "2027년 1월 1일 금요일"
		const at = '2027-01-01T05:00:00+09:00';
		const want = dayLabel(at, CREATE_NOW, { weekday: true });
		expect(want).toBe('2027년 1월 1일 금요일');
		const api = await installCreateApi(page, { loggedIn: true, seasons: [{ revealAt: at }] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		const revealRow = await manageRow(page, '공개일').innerText();
		expect(hasDayLabel(revealRow, want), revealRow).toBe(true);
		expect(revealRow).not.toMatch(/12월\s*31일|목요일/);
	});
});

// ----- 규칙 밖: 한 통씩 넘겨 읽기 소인 -----

test.describe('mixed flip stamp stays month.day (0-16 규칙 밖)', () => {
	test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

	test('stamp_has_no_year_even_when_the_device_is_in_the_next_seoul_year', async ({ page }) => {
		// 공개 2026-12-25, 기기 서울 2027-01-01 00:30. 카드 날짜는 연도가 붙지만 소인은 "12.25 도착" 그대로
		await installAfterApi(page, { revealSeenAt: null });
		await page.clock.setSystemTime(new Date('2026-12-31T15:30:00Z'));
		await openMixedFlip(page);
		await expect(flipScreen(page)).toContainText('도착');
		// "12.25"가 든 가장 작은 요소의 글: 앞에 연도가 붙지 않는다("2026.12.25"·"2026년 12.25" 아님)
		const stampDate = await flipScreen(page).evaluate((root) => {
			let best: string | null = null;
			for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
				const t = (el as HTMLElement).innerText ?? '';
				if (!t.includes('12.25')) continue;
				if (best === null || t.length < best.length) best = t;
			}
			return best;
		});
		expect(stampDate, '소인 날짜 "12.25"').not.toBeNull();
		expect((stampDate ?? '').replace(/\s+/g, ' ').trim()).toMatch(/^12\.25( ?도착)?$/);
	});
});
