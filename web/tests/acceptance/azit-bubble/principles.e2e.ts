// 아지트 말풍선(#552)의 원칙: 개수·"n개 중"·진행 점·본 사람 수 없음, 바뀔 때 읽지 않음(aria-live·role=status 없음), 성질(fast-check).
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선" "도는 규칙"(숫자, 바뀔 때 읽기, 순서), "로그·숫자", AGENTS.md 원칙(점수·랭킹 없음).
import { expect, test, type Page } from '@playwright/test';
import fc from 'fast-check';
import { COPY } from './copy';
import { useNormalBubbleEdition } from './hidden-edition';
import {
	editButton,
	expectRotation,
	expectShown,
	liveAround,
	O,
	openMine,
	openVisit,
	ownerRoom,
	prepareVisit,
	roomPath,
	sheet
} from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 보통 판(#592): 상수 AZIT_BUBBLE_ENABLED와 상관없이, 앱보다 먼저 기기 키 dev:azit-bubble='on'을 적는다(hidden-edition.ts)
test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

const THREE = ['첫 번째 말', '두 번째 말', '세 번째 말'];

/** 아래 탭과 시트 밖의 보이는 글 */
async function roomText(page: Page): Promise<string> {
	return page.evaluate(() => {
		let out = document.body.innerText;
		for (const n of Array.from(document.querySelectorAll<HTMLElement>('nav, [role="navigation"], [role="dialog"]'))) {
			const t = n.innerText;
			if (t) out = out.replace(t, ' ');
		}
		return out;
	});
}

const COUNT_WORDS = /\d+\s*\/\s*\d+|\d+\s*개\s*중|본 사람|\d+\s*명이 봤|남은\s*\d+|\d+\s*개 더/;

test.describe('bubble principles', () => {
	test('my_room_with_bubbles_shows_no_count_progress_or_seen_count', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		await expectShown(page, [...THREE, COPY.writeGuide], THREE[0] ?? '');
		expect(await roomText(page)).not.toMatch(COUNT_WORDS);
		await editButton(page).click();
		const sheetText = await sheet(page).innerText();
		const withoutCounters = sheetText.replace(/\b\d{1,2}\/20\b/g, ' ');
		expect(withoutCounters, '시트에도 12/20 말고 개수 표시가 없다').not.toMatch(COUNT_WORDS);
		expect(withoutCounters).not.toMatch(/[0-9]/);
	});

	test('visit_room_with_bubbles_shows_no_count_progress_or_seen_count', async ({ page }) => {
		await openVisit(page, THREE);
		await expectShown(page, THREE, THREE[0] ?? '');
		expect(await roomText(page)).not.toMatch(COUNT_WORDS);
	});

	test('my_bubble_spot_has_no_aria_live_or_status_role', async ({ page }) => {
		await openMine(page, { bubbles: THREE });
		await expectShown(page, THREE, THREE[0] ?? '');
		expect(await liveAround(page, THREE)).toEqual([]);
	});

	test('my_guide_spot_has_no_aria_live_or_status_role', async ({ page }) => {
		await openMine(page, { bubbles: [], keepsakes: [] });
		await expect(page.getByText(COPY.keepsakeGuide, { exact: true })).toBeVisible();
		expect(await liveAround(page, [COPY.writeGuide, COPY.keepsakeGuide])).toEqual([]);
	});

	test('visit_bubble_spot_has_no_aria_live_or_status_role', async ({ page }) => {
		await openVisit(page, THREE);
		await expectShown(page, THREE, THREE[0] ?? '');
		expect(await liveAround(page, THREE)).toEqual([]);
	});

	test('property_any_saved_list_rotates_in_list_order_on_the_visit_room', async ({ page }) => {
		const text = fc
			.string({ unit: fc.constantFrom('가', '나', '다', '라', '눈', '별', 'a', 'Z', '!', '🎄'), minLength: 1, maxLength: 12 })
			.filter((s) => s.trim().length > 0);
		const list = fc.uniqueArray(text, { minLength: 2, maxLength: 3 }).map((xs) => xs.map((x, i) => `${i}${x}말`));
		const { store } = await prepareVisit(page, []);
		await fc.assert(
			fc.asyncProperty(list, async (bubbles) => {
				store.bubbles = bubbles;
				await page.goto(roomPath(O));
				await expect(ownerRoom(page)).toBeVisible();
				await expectRotation(page, bubbles, [...bubbles, bubbles[0] ?? '']);
				await page.clock.resume();
			}),
			{ numRuns: 4 }
		);
	});
});
