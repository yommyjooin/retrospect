// 남의 아지트의 원칙(#501): 개수·점수·진행이 없다(어떤 함께한 시즌 목록이 와도 숫자는 시즌 이름·공개일·기념품 이름에서만 나온다),
// 누르는 것 48×48px 이상, 글자 13px 이상(방, 시즌 안, 방문 불가, 실패, 시즌 안 빈 상태).
// 명세: AGENTS.md 원칙("달성하지 못해도 괜찮다": 점수·연속·랭킹 없음), flows 11 "남의 아지트" 함께한 시즌 목록 "개수 없음",
// "12/25 아지트 탭 화면" 자리 표 "개수·빈 자리 칸·n개 없다", contracts/azits.md("답 수·시즌 수는 주지 않는다"),
// web-client-rules.md 1-3(48px·13px), 다이어리 principles.e2e.ts 방식.
import fc from 'fast-check';
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { dayLabel } from '../date-rule/date-label';
import { NOW, installApi, type SeedSeason } from './fake-api';
import {
	CODE_XMAS,
	O,
	QA,
	SEASON_EMPTY,
	SEASON_OWNER,
	T_XMAS,
	TRY_AGAIN,
	NOT_VISITABLE,
	VERY_LONG_BODY,
	answerOf,
	garam,
	keepsakeName,
	openRoom,
	openSeason,
	roomPath,
	seasonRow,
	visibleText,
	waitRoomReady,
	world,
	xmas
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function check(page: Page, screen: string): Promise<void> {
	await page.waitForTimeout(400);
	expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
	expect(await findSmallText(page), `${screen}: 13px 미만 글자·16px 미만 입력칸`).toEqual([]);
}

/** 답 수·사람 수·시즌 수·진행·연속·점수가 없다 */
async function expectNoCounts(page: Page, screen: string): Promise<void> {
	const text = await visibleText(page);
	expect(text, screen).not.toMatch(/\d+[ \t\u00a0]*(개|명|곳|번째)/);
	expect(text, screen).not.toMatch(/(답|시즌|기념품)[ \t\u00a0]*\d+/);
	expect(text, screen).not.toMatch(/\d+[ \t\u00a0]*\/[ \t\u00a0]*\d+/);
	expect(text, screen).not.toMatch(/연속|랭킹|점수|달성|레벨/);
	await expect(page.getByRole('progressbar')).toHaveCount(0);
	await expect(page.locator('progress')).toHaveCount(0);
}

test.describe('touch and text rules', () => {
	test('room_meets_touch_and_text_rules', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await check(page, '방 화면');
	});

	test('season_page_with_a_long_answer_meets_touch_and_text_rules', async ({ page }) => {
		const o = world();
		o.seasons = [xmas([{ by: O, q: 0, body: VERY_LONG_BODY }, { by: O, q: 2, body: '바느질로 앞치마 만들기' }])];
		await openSeason(page, O, CODE_XMAS, o);
		await expect(answerOf(page, QA)).toBeVisible();
		await check(page, '시즌 안 화면');
	});

	test('empty_season_page_meets_touch_and_text_rules', async ({ page }) => {
		await openSeason(page, SEASON_OWNER, CODE_XMAS);
		await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
		await check(page, '시즌 안 빈 상태');
	});

	test('not_visitable_screen_meets_touch_and_text_rules', async ({ page }) => {
		await installApi(page, world());
		await page.goto(roomPath('없는이름'));
		await expect(page.getByText(NOT_VISITABLE).first()).toBeVisible();
		await check(page, '방문 불가');
	});

	test('room_failure_state_meets_touch_and_text_rules', async ({ page }) => {
		const api = await installApi(page, world());
		api.on('GET /azits/{nickname}', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto(roomPath(O));
		await expect(page.getByRole('button', { name: TRY_AGAIN, exact: true })).toBeVisible();
		await check(page, '방 불러오기 실패');
	});
});

test.describe('no counts', () => {
	test('room_and_season_page_show_no_counts_or_progress', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await expectNoCounts(page, '방 화면');
		await seasonRow(page, T_XMAS).click();
		await expect(answerOf(page, QA)).toBeVisible();
		await expectNoCounts(page, '시즌 안 화면');
	});

	test('any_joint_season_list_shows_numbers_only_inside_titles_dates_and_keepsake_names', async ({ page }) => {
		test.setTimeout(120_000);
		const titles = ['눈 오는 밤 모임', '뜨개 친구들', '책 읽는 겨울', '바닷가 회고', '우리 동네 산책', '새벽 달리기 모임'];
		const codes = ['7K3M-Q9TD', 'H4NP-2WQX', 'R8VT-6KZM', 'C5JD-9XRE', 'W2FB-7NPA', 'M6QS-3HYC'];
		// 공개가 지난 날(2023-01-01 – 2026-12-25 서울), 서로 다른 시각
		const revealMs = fc.integer({
			min: Date.parse('2023-01-01T00:00:00+09:00'),
			max: Date.parse('2026-12-25T19:00:00+09:00')
		});
		const api = await installApi(page, world());
		await fc.assert(
			fc.asyncProperty(
				fc.uniqueArray(fc.integer({ min: 0, max: titles.length - 1 }), { minLength: 1, maxLength: 6 }),
				fc.array(revealMs, { minLength: 6, maxLength: 6 }),
				fc.subarray([2023, 2024, 2025, 2026]),
				async (picks, reveals, years) => {
					const seasons: SeedSeason[] = picks.map((i, n) => ({
						code: codes[i] ?? '7K3M-Q9TD',
						title: titles[i] ?? '',
						revealAt: new Date((reveals[n] ?? 0) - n).toISOString(),
						answers: [{ by: O, q: 0, body: '눈사람 만들기' }]
					}));
					api.setWorld(seasons, [
						{
							...garam(seasons.map((s) => s.code)),
							keepsakes: years.map((y) => ({ object_type: 'tree', year: y }))
						}
					]);
					await page.goto(roomPath(O));
					const first = [...seasons].sort((x, y) => Date.parse(y.revealAt) - Date.parse(x.revealAt))[0];
					await waitRoomReady(page, first?.title ?? '');
					let text = (await visibleText(page)).replace(/\s+/g, ' ');
					for (const s of seasons) text = text.replaceAll(s.title, ' ');
					// 긴 날짜("2025년 12월 25일")를 먼저 지운다. 짧은 같은 해 날짜가 그 일부만 지우지 않게
					const labels = seasons.map((s) => dayLabel(s.revealAt, NOW)).sort((a, b) => b.length - a.length);
					for (const l of labels) text = text.replace(new RegExp(l.replace(/ /g, '\\s*'), 'g'), ' ');
					for (const y of years) text = text.replace(new RegExp(keepsakeName(y).source, 'g'), ' ');
					expect(text, '이름·날짜·기념품 이름 말고 숫자 없음').not.toMatch(/\d/);
				}
			),
			{ numRuns: 5 }
		);
	});
});
