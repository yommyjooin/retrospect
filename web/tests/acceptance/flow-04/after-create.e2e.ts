// 만든 뒤: 링크 시즌은 마당 + 초대 시트(링크 복사·코드 복사, 코드 보임), 혼자 시즌은 마당만. 시즌 주인 머리 ← | 이름 | 공유 | 관리,
// 혼자 시즌은 공유 없음. 시즌 주인이 아니면 "관리" 없음.
// 명세: flows 10 단계 표 "만든 뒤"·분기표, 0-14 "시즌 주인 머리의 순서", 0-15 초대 입구(혼자 시즌 입구 없음, 시트에 사람 수·답 수 없음),
// 10-B "진입점 … 시즌 주인에게만", 시안 5-1·D-1·D-4, #171 모의 "시즌 주인의 시즌 찾기"(혼자 시즌은 GET /invites/{code}가 404).
import { expect, test, type Page } from '@playwright/test';
import { NEW_CODE, copiedTexts, installApi } from './fake-api';
import {
	createButton,
	inviteSheet,
	manageButton,
	onlyMeCard,
	shareButton,
	toStep4,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function createLinkSeason(page: Page): Promise<void> {
	await toStep4(page, '우리 연말');
	await createButton(page).click();
	await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${NEW_CODE}`);
}

test.describe('right after creating', () => {
	test('link_season_opens_the_yard_with_the_invite_sheet_showing_the_code', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await createLinkSeason(page);
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText(NEW_CODE);
		// 초대 시트에 사람 수·답 수가 없다(0-15, 12-04 Q2-5)
		expect(await sheet.innerText()).not.toMatch(/\d+\s*(명|개)/);
	});

	test('invite_sheet_copies_the_link_and_the_code_in_one_tap_each', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		await createLinkSeason(page);
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		const copyButtons = sheet.getByRole('button', { name: /복사/ });
		await expect(copyButtons).toHaveCount(2);
		await copyButtons.nth(0).click();
		await copyButtons.nth(1).click();
		await expect.poll(async () => (await copiedTexts(page)).length).toBeGreaterThanOrEqual(2);
		const copied = await copiedTexts(page);
		// 링크: /i/XXXX-XXXX 주소(web-client.md 1-2). 코드: 초대 코드 그 자체
		expect(copied.some((t) => /^https?:\/\/[^\s]+\/i\/H8PX-2KQN$/.test(t.trim()))).toBe(true);
		expect(copied.some((t) => /^H8PX-?2KQN$/.test(t.trim()))).toBe(true);
		// 복사했다는 알림(문구는 원본·추천이라 글자는 보지 않는다)
		await expect(page.getByRole('status').filter({ hasText: /복사/ }).first()).toBeVisible();
	});

	test('only_me_season_opens_the_yard_without_invite_sheet_or_share_button', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true });
		await toStep4(page, '나만의 연말');
		await onlyMeCard(page).click();
		await createButton(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${NEW_CODE}`);
		// 혼자 시즌은 GET /invites/{code}가 404라 GET /seasons로 찾는다(#171). 마당이 열리고 머리에 "관리"가 있다
		await expect(manageButton(page)).toBeVisible();
		await page.waitForTimeout(800);
		await expect(inviteSheet(page)).toHaveCount(0);
		await expect(shareButton(page)).toHaveCount(0);
		await expect(page.getByText('링크를 열 수 없', { exact: false })).toHaveCount(0);
		expect(api.callsTo('GET /seasons').length).toBeGreaterThan(0);
	});
});

test.describe('season owner head', () => {
	test('owner_head_has_share_then_manage_at_the_far_right', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{ title: '우리들의 크리스마스' }] });
		await page.goto(`/i/${api.season.invite_code}`);
		await expect(manageButton(page)).toBeVisible();
		await expect(shareButton(page)).toBeVisible();
		// 배치가 끝나기 전에 재면 흔들린다(#246): 조건이 참이 될 때까지 다시 잰다
		await expect
			.poll(async () => {
				const share = await shareButton(page).boundingBox();
				const manage = await manageButton(page).boundingBox();
				if (!share || !manage) return false;
				// 같은 머리 줄, 공유 왼쪽 · 관리 오른쪽
				return (
					manage.x > share.x + share.width - 1 &&
					Math.abs(manage.y + manage.height / 2 - (share.y + share.height / 2)) < 24 &&
					manage.y < 160
				);
			})
			.toBe(true);
	});

	test('share_button_opens_the_same_invite_sheet', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await page.goto(`/i/${api.season.invite_code}`);
		await shareButton(page).click();
		await expect(inviteSheet(page)).toBeVisible();
		await expect(inviteSheet(page)).toContainText(api.season.invite_code);
	});

	test('manage_opens_the_manage_address', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await page.goto(`/i/${api.season.invite_code}`);
		await manageButton(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	});

	test('only_me_season_owner_head_has_manage_but_no_share', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{ visibility: 'private' }] });
		await page.goto(`/i/${api.season.invite_code}`);
		await expect(manageButton(page)).toBeVisible();
		await expect(shareButton(page)).toHaveCount(0);
	});

	test('someone_who_is_not_the_owner_sees_no_manage', async ({ page }) => {
		await installApi(page, { loggedIn: true, seasons: [{ foreign: true, code: '7K3M-Q9TD' }] });
		await page.goto('/i/7K3M-Q9TD');
		await expect(page.getByRole('button', { name: '트리: 질문 보기' })).toBeVisible();
		await page.waitForTimeout(800);
		await expect(manageButton(page)).toHaveCount(0);
	});

	test('owner_yard_shows_no_people_or_answer_count', async ({ page }) => {
		const api = await installApi(page, {
			loggedIn: true,
			seasons: [{ others: ['귤껍질', '눈오리', '가랑비', '몽글', '털실', '솔잎', '별사탕'] }]
		});
		await page.goto(`/i/${api.season.invite_code}`);
		await expect(manageButton(page)).toBeVisible();
		const text = await visibleText(page);
		expect(text).not.toMatch(/\d+\s*명/);
		expect(text).not.toMatch(/답\s*\d+|\d+\s*개의?\s*답/);
	});
});

test('manage_address_of_a_season_that_is_not_mine_does_not_show_manage', async ({ page }) => {
	await installApi(page, { loggedIn: true, seasons: [{ foreign: true, code: '7K3M-Q9TD' }] });
	await page.goto('/i/7K3M-Q9TD/manage');
	await page.waitForTimeout(1500);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: '시즌 지우기' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: '답 받기 멈추기' })).toHaveCount(0); // 12-24 #737: 앞 판 "시즌 닫기"
});
