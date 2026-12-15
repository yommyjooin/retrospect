// 공개 후 읽기 시트의 로그인 링크: 누구에게·언제·어디에 보이는가(이슈 #262).
// 명세: docs/design/flows/01-entry.md 1-C "공개 후 읽기 시트의 로그인 링크" 첫 표(자리·누가 보나·언제·닫힌 시즌), "고르지 않은 안"(마당 머리 로그인 버튼 없음),
// 07-after-reveal.md "함께하지 않은 사람의 읽기 시트" 로그인 링크·닫힌 시즌 줄, 문구 docs/content/season-tab-copy.md 6절(6-B, 밑줄 글자 링크)·8절(8-A).
import { expect, test, type Page } from '@playwright/test';
import { seedsWithoutMe, standardSeeds, q, REVEAL_QUESTION } from '../flow-03/fake-api';
import { outsiderTree, readSheet, readTree, writeChip } from '../flow-03/helpers';
import {
	LINK_NAME,
	LINK_TEXT,
	OUTSIDER_LEAD,
	YARD_PATH,
	anyLoginLinkTrace,
	comesBefore,
	ensureReadSheet,
	exactly,
	installReadSheetApi,
	loginLink,
	openGuestReadSheet,
	outsiderLead
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 처음 온 사람(로그인 안 함). 로그인하면 될 계정은 이 시험에서 쓰지 않는다 */
const GUEST = { seeds: standardSeeds() } as const;

/** 공개 전 시즌: 공개 시각이 가짜 시계 NOW(12-26 낮)보다 뒤 */
const NOT_YET_REVEALED = '2026-12-31T19:00:00+09:00';

/** 링크 또는 그 안의 요소에 밑줄이 있는가(text-decoration underline, 또는 아래 테두리) */
async function hasUnderline(page: Page): Promise<boolean> {
	return loginLink(readSheet(page)).evaluate((el) => {
		const nodes = [el, ...Array.from(el.querySelectorAll('*'))];
		return nodes.some((n) => {
			const s = getComputedStyle(n);
			return s.textDecorationLine.includes('underline') || (s.borderBottomStyle !== 'none' && s.borderBottomWidth !== '0px');
		});
	});
}

test.describe('who sees the link (1-C 누가 보나, 언제)', () => {
	test('guest_after_reveal_sees_the_login_link_in_the_questions_only_read_sheet', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const link = loginLink(readSheet(page));
		await expect(link, `읽기 시트 안에 이름 "${LINK_NAME}"`).toBeVisible();
		await expect(link).toHaveCount(1);
		await expect(link).toHaveText(exactly(LINK_TEXT));
	});

	test('the_login_link_is_an_underlined_text_link', async ({ page }) => {
		// season-tab-copy.md 6절: "모양은 밑줄 글자 링크다. 버튼으로 만들지 않는다."
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await expect(loginLink(readSheet(page))).toBeVisible();
		expect(await hasUnderline(page), '밑줄').toBe(true);
	});

	test('the_login_link_fits_inside_the_screen_width', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const link = loginLink(readSheet(page));
		await expect(link).toBeVisible();
		const box = await link.boundingBox();
		const width = page.viewportSize()?.width ?? 0;
		expect(box, '링크 상자').not.toBeNull();
		expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
	});

	test('logged_in_outsider_read_sheet_has_no_login_link', async ({ page }) => {
		// 1-C "누가 보나": 처음 온 사람(로그인 안 함)만. 로그인한 사람에게는 없다
		await installReadSheetApi(page, { loggedIn: true, seeds: seedsWithoutMe() });
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await ensureReadSheet(page, outsiderTree);
		await expect(outsiderLead(page), '로그인한 함께하지 않은 사람의 질문만 시트').toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('logged_in_participant_read_sheet_has_no_login_link', async ({ page }) => {
		await installReadSheetApi(page, { loggedIn: true, seeds: standardSeeds() });
		await page.goto(YARD_PATH);
		await expect(readTree(page)).toBeVisible();
		await ensureReadSheet(page, readTree);
		await expect(readSheet(page).getByRole('button', { name: q(0).text, exact: true })).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('logged_in_owner_read_sheet_has_no_login_link', async ({ page }) => {
		await installReadSheetApi(page, { loggedIn: true, viewerIsOwner: true, seeds: seedsWithoutMe() });
		await page.goto(YARD_PATH);
		await expect(readTree(page)).toBeVisible();
		await ensureReadSheet(page, readTree);
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('guest_question_sheet_before_reveal_has_no_login_link', async ({ page }) => {
		// 1-C "언제": 공개 후만. 공개 전 질문 시트에는 없다. 공개 전 로그인 입구는 "남기기" 하나다
		await installReadSheetApi(page, { seeds: seedsWithoutMe(), revealAt: NOT_YET_REVEALED });
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await outsiderTree(page).click({ force: true });
		const sheet = page.getByRole('dialog', { name: '질문에 답하기' });
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('button', { name: `${q(0).text}, 쓰기`, exact: true })).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('guest_yard_after_reveal_has_no_login_button_outside_the_read_sheet', async ({ page }) => {
		// 1-C "고르지 않은 안": 로그인 전 마당 머리의 "로그인" 버튼(Q1-234e C)은 만들지 않는다. 링크는 읽기 시트 안에만
		await installReadSheetApi(page, GUEST);
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await page.waitForTimeout(500);
		await expect(page.getByRole('button', { name: /로그인/ })).toHaveCount(0);
		await expect(page.getByRole('link', { name: /로그인/ })).toHaveCount(0);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});
});

test.describe('where the link sits (1-C 자리, 닫힌 시즌)', () => {
	test('the_link_sits_right_below_the_top_line_and_above_the_questions', async ({ page }) => {
		// 1-C "자리": 맨 위 한 줄(Q7-18) 바로 아래
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const lead = outsiderLead(page);
		const link = loginLink(readSheet(page));
		await expect(lead).toBeVisible();
		await expect(link).toBeVisible();
		expect(await comesBefore(lead, link), '맨 위 한 줄 → 링크').toBe(true);
		const firstRow = writeChip(page, q(0));
		await expect(firstRow).toBeVisible();
		expect(await comesBefore(link, firstRow), '링크 → 첫 질문 줄').toBe(true);
		const leadBox = await lead.boundingBox();
		const linkBox = await link.boundingBox();
		expect(leadBox && linkBox, '상자').toBeTruthy();
		expect(linkBox?.y ?? 0, '링크가 한 줄 아래에 있다').toBeGreaterThanOrEqual((leadBox?.y ?? 0) + (leadBox?.height ?? 0) - 1);
		const rowBox = await firstRow.boundingBox();
		expect(rowBox?.y ?? 0, '첫 질문 줄은 링크 아래').toBeGreaterThanOrEqual((linkBox?.y ?? 0) + (linkBox?.height ?? 0) - 1);
	});

	test('nothing_else_stands_between_the_top_line_and_the_link', async ({ page }) => {
		// "바로 아래": 한 줄과 링크 사이에 다른 글·버튼이 없다
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await expect(loginLink(readSheet(page))).toBeVisible();
		const between = await readSheet(page).evaluate(
			(sheet, a) => {
				const { lead, name, text } = a;
				const all = Array.from(sheet.querySelectorAll('*'));
				const leadEl = all.find((e) => e.children.length === 0 && (e.textContent ?? '').trim() === lead);
				const linkEl = Array.from(sheet.querySelectorAll('a, button, [role="button"], [role="link"]')).find(
					(e) => e.getAttribute('aria-label') === name || (e.textContent ?? '').includes(text)
				);
				if (!leadEl || !linkEl) return ['<not found>'];
				const out: string[] = [];
				const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
				let on = false;
				for (let n = walker.nextNode(); n; n = walker.nextNode()) {
					if (leadEl.contains(n)) {
						on = true;
						continue;
					}
					if (linkEl.contains(n)) break;
					if (!on) continue;
					const t = (n.textContent ?? '').trim();
					const el = n.parentElement;
					if (t === '' || !el) continue;
					const s = getComputedStyle(el);
					if (s.display === 'none' || s.visibility === 'hidden' || el.getClientRects().length === 0) continue;
					out.push(t);
				}
				return out;
			},
			{ lead: OUTSIDER_LEAD, name: LINK_NAME, text: LINK_TEXT }
		);
		expect(between, '한 줄과 링크 사이에 보이는 글').toEqual([]);
	});

	test('closed_season_guest_read_sheet_has_the_link_at_the_top', async ({ page }) => {
		// 1-C "닫힌 시즌": 둔다. 맨 위 한 줄이 없으면 시트 맨 위. 07 "닫힌 시즌": "쓰기" 없음, 로그인 링크는 있다
		await installReadSheetApi(page, { ...GUEST, closed: true });
		await openGuestReadSheet(page);
		const link = loginLink(readSheet(page));
		await expect(link, '닫힌 시즌에도 링크').toBeVisible();
		await expect(link).toHaveText(exactly(LINK_TEXT));
		// 질문 글보다 앞(위)
		for (const x of [q(0), q(1), q(2), REVEAL_QUESTION]) {
			const text = readSheet(page).getByText(x.text, { exact: false }).first();
			await expect(text, x.text).toBeVisible();
			expect(await comesBefore(link, text), `링크 → ${x.text}`).toBe(true);
		}
		await expect(writeChip(page, q(0)), '닫힌 시즌은 쓰기 없음').toHaveCount(0);
	});

	test('closed_season_logged_in_outsider_read_sheet_has_no_link', async ({ page }) => {
		await installReadSheetApi(page, { loggedIn: true, seeds: seedsWithoutMe(), closed: true });
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await ensureReadSheet(page, outsiderTree);
		await expect(readSheet(page).getByText(q(0).text).first()).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});
});
