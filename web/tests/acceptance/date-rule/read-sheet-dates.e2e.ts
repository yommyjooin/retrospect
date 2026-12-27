// 화면 날짜 규칙 0-16(이슈 #459)을 공개 후 읽기 화면들에서 본다: 읽기 시트 답 카드, 질문별 넘겨보기 카드, [함께한 사람] 펼친 답 줄,
// 사람별 넘겨보기 카드. 한 답의 날짜가 이 네 곳에서 같은 글자인지(한 규칙), 서울 해 경계와 기기 시계의 해 경계에서 맞는지 본다.
// 명세: docs/design/flows/00-common-states.md 0-16(시간대 Asia/Seoul, 기준 해 = 기기 지금의 서울 해, 같은 해 "12월 22일",
// 다른 해 "2025년 12월 24일", 이 규칙을 쓰는 곳 표), 07-after-reveal.md 읽기 시트 "날짜", Q7-11, 대표 원문(12-16 #459) "1로 하는것 괜찮은데".
// 기대값은 ./date-label.ts(명세 표를 옮긴 계산기)가 준다. 브라우저 시간대는 일부러 서울이 아닌 곳으로 둔다(기기 시간대로 계산하면 걸린다).
import { expect, test, type Page } from '@playwright/test';
import fc from 'fast-check';
import { FIFTEEN, ME, NOW, installApi, q, type Seed } from '../flow-03/fake-api';
import {
	answerCard,
	answerCards,
	myCards,
	openReadSheet,
	openYard,
	peopleTab,
	unfold,
	unfoldPerson,
	personAnswerLine
} from '../flow-03/helpers';
import { expectAt, flipBack, flipLive, flipScreen, lineOf, nextAnswer, prevAnswer } from '../flow-03-flip/helpers';
import { accessibleName } from '../flow-01/helpers';
import { dayLabel, hasDayLabel } from './date-label';

/** 서울 2025-12-31 23:30 */
const NYE_2330 = '2025-12-31T14:30:00Z';
/** 서울 2025-12-31 23:59:59(서울 새해 1초 전) */
const NYE_LAST_SECOND = '2025-12-31T14:59:59Z';
/** 서울 2026-01-01 00:00:00(UTC로는 아직 2025-12-31) */
const SEOUL_NEW_YEAR = '2025-12-31T15:00:00Z';
/** 내 답: 서울 2026-12-02 */
const ME_AT = '2026-12-02T01:00:00Z';

/** 해 경계 시즌: 하늘 = 서울 12-31 23:30, 눈오리 = 서울 새해 1초 전, 가람 = 서울 새해 0시, 나 = 올해 12월 */
function boundarySeeds(): Seed[] {
	return [
		{ by: '하늘', q: 0, body: '하늘의 섣달그믐 이야기', at: NYE_2330 },
		{ by: '눈오리', q: 0, body: '눈오리의 마지막 일초', at: NYE_LAST_SECOND },
		{ by: '가람', q: 0, body: '가람의 새해 첫 순간', at: SEOUL_NEW_YEAR },
		{ by: ME, q: 0, body: '털실의 십이월 이야기', at: ME_AT }
	];
}
const AT: Record<string, string> = { 하늘: NYE_2330, 눈오리: NYE_LAST_SECOND, 가람: SEOUL_NEW_YEAR, [ME]: ME_AT };

/** 기기 시계를 그 순간으로 옮긴다(installApi가 시계를 깐 뒤, 페이지를 열기 전에 부른다) */
async function deviceAt(page: Page, iso: string): Promise<void> {
	await page.clock.setSystemTime(new Date(iso));
}

/** 질문별 넘겨보기에서 그 사람의 질문 0 장까지 이전 답으로, 맨 앞에 닿으면 다음 답으로 간다 */
async function walkTo(page: Page, nickname: string): Promise<void> {
	await expect(flipLive(page)).toHaveText(/님의 답\. /);
	const want = lineOf(nickname, q(0));
	for (const step of [prevAnswer, nextAnswer]) {
		for (let i = 0; i < 10; i += 1) {
			const at = (await flipLive(page).innerText()).trim();
			if (at === want) return;
			if (!(await step(page).isVisible()) || !(await step(page).isEnabled())) break;
			await step(page).click();
			await expect(flipLive(page)).not.toHaveText(at);
		}
	}
}

/** 그 사람의 질문 0 답 날짜를 네 곳에서 모은다: [질문] 카드 이름·글, 질문별 넘겨보기, [함께한 사람] 펼친 답 줄 이름·글, 사람별 넘겨보기 */
async function datesOnEveryScreen(page: Page, nickname: string, want: string): Promise<Record<string, boolean>> {
	const out: Record<string, boolean> = {};
	await openYard(page);
	await openReadSheet(page);
	await unfold(page, q(0));
	if (nickname === ME) {
		// #714(07 "펼침" 표 "내 답 있음 × 열린 시즌"): 내 답 카드는 맨 위 "(나)" 카드, 이름은 "내 답, 읽기"이고 누르면 내 답 읽기다(#870).
		// 날짜는 카드에 보이는 글로 본다(07 "답 카드 … + 날짜"). 질문별 넘겨보기의 내 장은 남의 카드로 열고 넘겨서 간다
		const mine = myCards(page);
		await expect(mine).toHaveCount(1);
		out['read sheet card text'] = hasDayLabel(await mine.innerText(), want);
		await answerCards(page).filter({ hasNotText: /\(나\)/ }).first().click();
		await walkTo(page, nickname);
	} else {
		const card = answerCard(page, nickname);
		await expect(card).toBeVisible();
		out['read sheet card name'] = hasDayLabel(await accessibleName(card), want);
		out['read sheet card text'] = hasDayLabel(await card.innerText(), want);
		await card.click();
	}
	await expectAt(page, nickname, q(0));
	out['question flip'] = hasDayLabel(await flipScreen(page).innerText(), want);
	await flipBack(page).click();
	await expect(flipBack(page)).toBeHidden();
	await peopleTab(page).click();
	const panel = await unfoldPerson(page, nickname);
	const line = personAnswerLine(panel, q(0));
	out['unfolded line name'] = hasDayLabel(await accessibleName(line), want);
	out['unfolded line text'] = hasDayLabel(await line.innerText(), want);
	await line.click();
	await expectAt(page, nickname, q(0));
	out['person flip'] = hasDayLabel(await flipScreen(page).innerText(), want);
	return out;
}

const allTrue = (r: Record<string, boolean>) => Object.fromEntries(Object.keys(r).map((k) => [k, true]));

test.describe('seoul year boundary of the answer (0-16 시간대, 기기 시간대 UTC)', () => {
	test.use({ timezoneId: 'UTC', locale: 'ko-KR' });

	for (const [id, nickname, want] of [
		['answer_at_seoul_dec_31_2330_last_year_gets_the_year', '하늘', '2025년 12월 31일'],
		['answer_one_second_before_seoul_new_year_gets_last_years_date', '눈오리', '2025년 12월 31일'],
		['answer_at_seoul_new_year_midnight_is_this_year_without_a_year', '가람', '1월 1일'],
		['answer_from_this_december_has_no_year', ME, '12월 2일']
	] as const) {
		test(`${id}_on_every_reading_screen`, async ({ page }) => {
			// 기기 지금 = NOW(서울 2026-12-26). 계산기와 명세 예시가 같은지 먼저 본다
			expect(dayLabel(AT[nickname] ?? '', NOW)).toBe(want);
			await installApi(page, { seeds: boundarySeeds() });
			const got = await datesOnEveryScreen(page, nickname, want);
			expect(got, `"${want}"`).toEqual(allTrue(got));
		});
	}

	test('no_answer_from_this_seoul_year_shows_a_year_anywhere_in_the_read_sheet', async ({ page }) => {
		// 가람(서울 2026-01-01)과 나(2026-12-02)는 올해다. "2026년"이 어디에도 없다(UTC 해·기기 시간대 해로 계산하면 가람에 붙는다)
		await installApi(page, { seeds: boundarySeeds() });
		await openYard(page);
		await openReadSheet(page);
		await unfold(page, q(0));
		await expect(answerCard(page, '가람')).toBeVisible();
		// 내 카드 이름은 "내 답, 읽기"(#870, 07 "펼침" 표)라 날짜를 보이는 글로 본다
		const names = [
			...(await Promise.all(['가람', '하늘', '눈오리'].map(async (n) => accessibleName(answerCard(page, n))))),
			await myCards(page).innerText()
		];
		expect(names.join('\n')).not.toMatch(/2026\s*년/);
		expect(names.filter((n) => /2025년 12월 31일/.test(n))).toHaveLength(2);
	});
});

test.describe('seoul year of the device clock decides the year (0-16 기준 해, 기기 시간대 뉴욕)', () => {
	// 뉴욕 시간대: 기기 시계가 서울로 새해여도 뉴욕은 아직 12월 31일이다. 기기 시간대의 해를 쓰면 걸린다
	test.use({ timezoneId: 'America/New_York', locale: 'ko-KR' });

	test('after_seoul_new_year_on_the_device_this_decembers_answer_gains_its_year', async ({ page }) => {
		const device = '2026-12-31T15:30:00Z'; // 서울 2027-01-01 00:30
		const want = dayLabel(ME_AT, device);
		expect(want).toBe('2026년 12월 2일');
		await installApi(page, { seeds: boundarySeeds() });
		await deviceAt(page, device);
		const got = await datesOnEveryScreen(page, ME, want);
		expect(got, `"${want}"`).toEqual(allTrue(got));
	});

	test('half_an_hour_before_seoul_new_year_on_the_device_the_answer_has_no_year', async ({ page }) => {
		const device = '2026-12-31T14:30:00Z'; // 서울 2026-12-31 23:30
		const want = dayLabel(ME_AT, device);
		expect(want).toBe('12월 2일');
		await installApi(page, { seeds: boundarySeeds() });
		await deviceAt(page, device);
		const got = await datesOnEveryScreen(page, ME, want);
		expect(got, `"${want}"`).toEqual(allTrue(got));
	});

	test('after_seoul_new_year_on_the_device_the_new_year_midnight_answer_gains_its_year', async ({ page }) => {
		const device = '2026-12-31T15:30:00Z';
		const want = dayLabel(SEOUL_NEW_YEAR, device);
		expect(want).toBe('2026년 1월 1일');
		await installApi(page, { seeds: boundarySeeds() });
		await deviceAt(page, device);
		const got = await datesOnEveryScreen(page, '가람', want);
		expect(got, `"${want}"`).toEqual(allTrue(got));
	});
});

test.describe('any created_at follows the rule (0-16, fast-check 표본)', () => {
	test.use({ timezoneId: 'America/Los_Angeles', locale: 'ko-KR' });

	test('read_sheet_card_dates_match_the_rule_for_sampled_instants', async ({ page }) => {
		// 2024-01-01부터 기기 지금(NOW)까지의 순간 열넷(FIFTEEN 수)을 고정 시드로 뽑는다. 사람마다 질문 0에 하나
		const from = Date.parse('2024-01-01T00:00:00Z');
		const to = Date.parse(NOW);
		const instants = fc.sample(fc.integer({ min: from, max: to }), { numRuns: FIFTEEN.length, seed: 459 });
		const seeds: Seed[] = FIFTEEN.map((by, i) => ({
			by,
			q: 0,
			body: `${by}의 표본 답`,
			at: new Date(instants[i] ?? from).toISOString()
		}));
		// 보는 계정(털실)도 답이 있어야 읽는다(함께한 사람)
		await installApi(page, { seeds: [...seeds, { by: ME, q: 1, body: '털실의 표본 답', at: ME_AT }] });
		await openYard(page);
		await openReadSheet(page);
		await unfold(page, q(0));
		const wrong: string[] = [];
		for (const s of seeds) {
			const want = dayLabel(s.at, NOW);
			const name = await accessibleName(answerCard(page, s.by));
			if (!hasDayLabel(name, want)) wrong.push(`${s.by} ${s.at}: 기대 "${want}", 이름 "${name}"`);
		}
		expect(wrong).toEqual([]);
	});
});
