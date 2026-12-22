// 내 아지트 방의 원칙(#489): 숫자·개수·"n개"가 없다(기념품 이름의 해와 공개일 줄의 날짜만), 곧 올 기념품은 방 그림에 없다,
// 항목은 서버 순서 그대로(화면은 셈하지 않는다), 누르는 것 48×48px 이상·글자 13px 이상, 넓은 화면은 가운데 한 칸.
// 명세: AGENTS.md 원칙("달성하지 못해도 괜찮다"), flows 11 "12/25 아지트 탭 화면" 자리 표 "개수·빈 자리 칸·n개 없다", 원칙 점검,
// flows 08 "개수 비교·빈 슬롯·등급 없음", contracts/azits.md 순서, web-client-rules.md 1-3(48px·13px), system.md 10-1(가운데 한 칸).
import fc from 'fast-check';
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { expectAllContentInColumn, expectInsideColumn } from '../center-column/helpers';
import { dayLabel } from '../date-rule/date-label';
import { NOW, contractOrder, installApi, received, upcoming, type MyKeepsake } from './fake-api';
import {
	AZIT_PATH,
	AZIT_TAB_ON,
	COPY,
	SHELF_KEY,
	bubble,
	escapeRe,
	failedLine,
	itemTexts,
	keepsakeImg,
	keepsakeItems,
	keepsakeName,
	openAzit,
	retryButton,
	roomArt,
	seedDeviceKeys,
	textOutsideTabs,
	waitRoom
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.beforeEach(() => {
	test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');
});

async function check(page: Page, screen: string): Promise<void> {
	await page.waitForTimeout(400);
	expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
	expect(await findSmallText(page), `${screen}: 13px 미만 글자`).toEqual([]);
}

const XMAS = '2026-12-25T19:00:00+09:00';

test.describe('touch and text rules', () => {
	test('empty_room_meets_touch_and_text_rules', async ({ page }) => {
		await openAzit(page, { keepsakes: [] });
		await expect(bubble(page)).toBeVisible();
		await check(page, '목록 없음');
	});

	test('room_with_upcoming_and_received_keepsakes_meets_touch_and_text_rules', async ({ page }) => {
		await openAzit(page, { keepsakes: [upcoming(XMAS), received(2025), received(2024)] });
		await expect(keepsakeItems(page)).toHaveCount(3);
		await check(page, '받은 것 + 곧 올 것');
	});

	test('failure_state_meets_touch_and_text_rules', async ({ page }) => {
		const api = await installApi(page);
		api.on('GET /me/azit', () => ({ status: 503, body: { error: 'unavailable' } }));
		await seedDeviceKeys(page, [SHELF_KEY]);
		await page.goto(AZIT_PATH);
		await expect(retryButton(page)).toBeVisible();
		await expect(failedLine(page)).toBeVisible();
		await check(page, '불러오기 실패');
	});
});

test.describe('no counts', () => {
	test('room_shows_no_count_progress_or_n_items', async ({ page }) => {
		await openAzit(page, { keepsakes: [upcoming(XMAS), received(2025), received(2024), received(2023)] });
		await expect(keepsakeItems(page)).toHaveCount(4);
		const text = await textOutsideTabs(page);
		expect(text).not.toMatch(/\d+\s*(개|명|곳|번째|점)/);
		expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
		expect(text).not.toMatch(/연속|랭킹|점수|달성|레벨|모아 보세요|모으/);
		await expect(page.getByRole('progressbar')).toHaveCount(0);
		await expect(page.locator('progress')).toHaveCount(0);
	});

	test('any_keepsake_list_shows_numbers_only_in_names_and_reveal_days_and_keeps_the_server_order', async ({ page }) => {
		test.setTimeout(150_000);
		// 받은 기념품: 2019–2026 중 몇 해(트리 또는 모르는 오브제). 곧 올 기념품: 공개 전 시각(지금 뒤 2년 안), 받은 해와 겹치지 않는 해
		const receivedArb = fc.uniqueArray(
			fc.record({ year: fc.integer({ min: 2019, max: 2026 }), object: fc.constantFrom('tree', 'cake') }),
			{ maxLength: 4, selector: (k) => `${k.object}-${k.year}` }
		);
		const upcomingArb = fc.uniqueArray(
			fc.integer({ min: NOW.getTime() + 3_600_000, max: Date.parse('2028-12-31T00:00:00+09:00') }),
			{ maxLength: 3 }
		);
		const api = await installApi(page);
		await seedDeviceKeys(page, [SHELF_KEY]);
		await fc.assert(
			fc.asyncProperty(receivedArb, upcomingArb, fc.boolean(), async (got, soonMs, sole) => {
				const rec = got.map((k, i) => received(k.year, sole && i === 0 ? 'answer-1' : null, k.object));
				const soon: MyKeepsake[] = [];
				for (const ms of soonMs) {
					const k = upcoming(new Date(ms).toISOString());
					if (rec.some((r) => r.year === k.year && r.object_type === 'tree')) continue;
					if (soon.some((s) => s.year === k.year)) continue;
					soon.push(k);
				}
				const list = contractOrder([...soon, ...rec]);
				api.keepsakes = list;
				await page.goto(AZIT_PATH);
				await waitRoom(page);
				if (list.length === 0) {
					await expect(bubble(page)).toBeVisible();
					await expect(keepsakeItems(page)).toHaveCount(0);
					return;
				}
				await expect(keepsakeItems(page)).toHaveCount(list.length);
				// 서버 순서 그대로: 항목 글이 차례대로 그 기념품 이름으로 시작한다
				const texts = await itemTexts(page);
				texts.forEach((t, i) => {
					const k = list[i];
					if (!k) throw new Error('항목 수가 다르다');
					expect(t.startsWith(keepsakeName(k.year, k.object_type)), `${i}번째: ${t}`).toBe(true);
				});
				// 곧 올 기념품은 방 그림에 없고, 받은 기념품은 있다
				for (const k of list) {
					if (k.state === 'upcoming') await expect(keepsakeImg(page, k.year, k.object_type)).toHaveCount(0);
					else await expect(keepsakeImg(page, k.year, k.object_type).first()).toBeVisible();
				}
				// 숫자는 기념품 이름의 해와 공개일 줄의 날짜에서만
				let text = (await textOutsideTabs(page)).replace(/\s+/g, ' ');
				for (const k of soon) text = text.replace(new RegExp(escapeRe(COPY.upcomingLine(dayLabel(k.reveal_at ?? '', NOW))).replace(/ /g, '\\s*'), 'g'), ' ');
				for (const k of list) text = text.replaceAll(keepsakeName(k.year, k.object_type), ' ');
				// 12-22 #691: 엽서 카드의 소인에는 그 해 네 자리만 있다(찍은 날·차례 없음)
				for (const k of list) text = text.replace(new RegExp(`(?<!\\d)${k.year}(?!\\d)`, 'g'), ' ');
				expect(text, '이름·날짜·소인의 해 말고 숫자 없음').not.toMatch(/\d/);
			}),
			{ numRuns: 8 }
		);
	});
});

test.describe('wide window', () => {
	test.use({ viewport: { width: 1280, height: 800 } });

	test('wide_room_stays_inside_the_center_column', async ({ page }) => {
		test.skip(test.info().project.name === 'chromium-360', '창 크기를 테스트가 정한다');
		await openAzit(page, { keepsakes: [upcoming(XMAS), received(2025)] });
		await expect(keepsakeItems(page)).toHaveCount(2);
		await expectInsideColumn(roomArt(page), '방 그림');
		await expectInsideColumn(keepsakeItems(page).first(), '기념품 항목');
		await expectAllContentInColumn(page);
	});

	test('wide_empty_room_stays_inside_the_center_column', async ({ page }) => {
		test.skip(test.info().project.name === 'chromium-360', '창 크기를 테스트가 정한다');
		await openAzit(page, { keepsakes: [] });
		await expect(bubble(page)).toBeVisible();
		await expectAllContentInColumn(page);
	});
});
