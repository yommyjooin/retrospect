// 초대장 입구(#737): "들어오는 길" 표, "시즌과 카드" 표, "권한" 표 줄마다.
// 명세: docs/design/flows/invite-card-737.md "들어오는 길"·"시즌과 카드"·"권한", 시험 문장 T12·T18·T19.
// ❓Q0-737a 기본값 B: 시즌 주인이 아닌 사람의 입구도 초대 시트 + 카드다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { NEW_CODE } from '../flow-04/fake-api';
import { createButton, manageRow, toStep4 } from '../flow-04/helpers';
import { joinedDrawn, recorded, type DeviceOptions } from './card-device';
import {
	CODE,
	OWNER_NICKNAME,
	REVEAL_DAY,
	REVEALED_AT,
	SEND,
	SHARE_PLAIN,
	TITLE,
	altWithSender,
	altWithoutSender,
	anyInviteDialog,
	cardImage,
	cardReady,
	entryButtons,
	foreignSeason,
	inviteSheet,
	inviteUrlRe,
	mainButton,
	manageButton,
	openFromHead,
	openFromPeople,
	openYard,
	ownSeason,
	plainShareButton,
	prepare,
	sharesReach,
	tree
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const FILES: DeviceOptions = { share: 'files', outcome: 'resolve' };
/** 지난 시즌: 공개 2026-11-01, 전환 2026-11-15(지금 12-08보다 앞) */
const PAST = {
	revealAt: '2026-11-01T19:00:00+09:00',
	pastSeasonAt: '2026-11-15T19:00:00+09:00'
};
/** 시즌 관리의 초대 줄. 이름은 명세에 "초대 링크·코드 보내기"(10-B)로만 있고 #737이 바꾸는지 정하지 않았다(README 모호한 점) */
const manageInviteRow = (p: Page) => p.getByRole('button', { name: /^초대(장| 링크) 보내기$/ });

async function expectReadyWithSender(sheet: Locator, nickname: string | null): Promise<void> {
	const img = await cardReady(sheet);
	await expect(img).toHaveAttribute(
		'alt',
		nickname === null ? altWithoutSender(TITLE, REVEAL_DAY) : altWithSender(nickname, TITLE, REVEAL_DAY)
	);
	await expect(mainButton(sheet)).toBeVisible();
}

test.describe('entries open the invite sheet with a card', () => {
	test('right_after_creating_a_link_season_the_sheet_shows_a_card', async ({ page }) => {
		await prepare(page, { loggedIn: true }, FILES);
		await toStep4(page, TITLE);
		await createButton(page).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${NEW_CODE}`);
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		await expectReadyWithSender(sheet, OWNER_NICKNAME);
		// 입구는 공유 창을 바로 열지 않는다
		expect((await recorded(page)).shares).toEqual([]);
	});

	test('owner_yard_head_button_named_send_invite_card_opens_the_sheet_with_a_card', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, FILES);
		await openYard(page);
		await expect(manageButton(page)).toBeVisible();
		await expect(entryButtons(page)).toHaveCount(1);
		await expect(page.getByRole('button', { name: '초대 링크 보내기', exact: true })).toHaveCount(0);
		await entryButtons(page).click();
		await expectReadyWithSender(inviteSheet(page), OWNER_NICKNAME);
		expect((await recorded(page)).shares).toEqual([]);
	});

	for (const [id, nickname] of [
		['not-joined', OWNER_NICKNAME],
		['before-nickname', null]
	] as const) {
		test(`non_owner_head_button_opens_the_sheet_with_a_card_and_does_not_call_share__${id}`, async ({ page }) => {
			await prepare(page, { loggedIn: true, nickname, seasons: [foreignSeason()] }, FILES);
			await openYard(page);
			await expect(manageButton(page)).toHaveCount(0);
			const sheet = await openFromHead(page);
			await expectReadyWithSender(sheet, nickname);
			expect((await recorded(page)).shares).toEqual([]);
		});
	}

	test('logged_out_people_tab_bottom_button_opens_the_sheet_with_a_card_without_sender', async ({ page }) => {
		await prepare(page, { loggedIn: false, seasons: [foreignSeason()] }, FILES);
		await openYard(page);
		// 로그인 전에는 머리 공유 버튼이 없다(시트가 닫힌 마당에 이 이름의 버튼이 없다)
		await expect(entryButtons(page)).toHaveCount(0);
		const sheet = await openFromPeople(page);
		await expectReadyWithSender(sheet, null);
		expect((await recorded(page)).shares).toEqual([]);
	});

	test('non_owner_logged_in_people_tab_bottom_button_opens_the_sheet_with_a_card', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [foreignSeason()] }, FILES);
		const sheet = await openFromPeople(page);
		await expectReadyWithSender(sheet, OWNER_NICKNAME);
		expect((await recorded(page)).shares).toEqual([]);
	});

	test('owner_people_tab_bottom_button_opens_the_sheet_with_a_card', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, FILES);
		const sheet = await openFromPeople(page);
		await expectReadyWithSender(sheet, OWNER_NICKNAME);
	});

	test('manage_invite_row_opens_the_sheet_with_a_card', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, FILES);
		await page.goto(`/i/${CODE}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		await manageInviteRow(page).click();
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		await expectReadyWithSender(sheet, OWNER_NICKNAME);
		expect((await recorded(page)).shares).toEqual([]);
	});

	test('switching_only_me_to_link_opens_the_sheet_with_a_card', async ({ page }) => {
		const { api } = await prepare(page, { loggedIn: true, seasons: [{ visibility: 'private' }] }, FILES);
		await page.goto(`/i/${CODE}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		await manageRow(page, '누가').click();
		const who = page.getByRole('dialog');
		await who.getByRole('radio', { name: /^링크가 있는 사람/ }).click();
		await who.getByRole('button', { name: '저장', exact: true }).click();
		await expect.poll(() => api.callsTo('PUT /seasons/{id}/visibility').length).toBe(1);
		// 10-B "혼자 → 링크로 바꿈": 바꾼 뒤 초대 시트를 띄운다(만든 직후와 같게)
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		await expectReadyWithSender(sheet, OWNER_NICKNAME);
	});

	test('after_reveal_the_entry_still_opens_the_sheet_with_a_card', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [foreignSeason({ revealAt: REVEALED_AT })] }, FILES);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await expect(mainButton(sheet)).toBeVisible();
	});
});

test.describe('closed season (T12)', () => {
	test('closed_season_entry_keeps_its_name_but_draws_no_card_and_shares_without_the_answer_sentence', async ({
		page
	}) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason({ closed: true })] }, FILES);
		await openYard(page);
		// 입구 이름은 시즌 상태로 바뀌지 않는다
		await expect(entryButtons(page)).toHaveCount(1);
		await entryButtons(page).click();
		const sheet = anyInviteDialog(page);
		await expect(plainShareButton(sheet)).toBeVisible();
		await expect(cardImage(sheet)).toHaveCount(0);
		await expect(mainButton(sheet)).toHaveCount(0);
		const r = await recorded(page);
		expect(r.texts).toEqual([]);
		expect(r.blobs).toEqual([]);
		await plainShareButton(sheet).click();
		await sharesReach(page, 1);
		const call = (await recorded(page)).shares[0];
		expect(call?.keys ?? []).not.toContain('files');
		expect(call?.url ?? '').toMatch(inviteUrlRe(CODE));
		expect(`${call?.title ?? ''} ${call?.text ?? ''}`).not.toContain('답을 남기고');
		// 시트를 연 뒤에도 카드를 그리지 않았다
		expect((await recorded(page)).texts).toEqual([]);
		expect(joinedDrawn((await recorded(page)).texts)).toBe('');
	});
});

test.describe('no entry (T19)', () => {
	const anyEntry = (p: Page) =>
		p
			.getByRole('button', { name: SEND, exact: true })
			.or(p.getByRole('button', { name: '초대 링크 보내기', exact: true }));

	test('only_me_season_owner_yard_has_no_invite_card_entry', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [{ visibility: 'private' }] }, FILES);
		await page.goto(`/i/${CODE}`);
		await expect(manageButton(page)).toBeVisible();
		await expect(anyEntry(page)).toHaveCount(0);
		await tree(page).click({ force: true });
		await page.getByRole('tab', { name: '함께한 사람', exact: true }).click();
		await expect(page.getByText('혼자 쓰는 시즌이에요.', { exact: false }).first()).toBeVisible();
		await expect(anyEntry(page)).toHaveCount(0);
		await expect(inviteSheet(page)).toHaveCount(0);
	});

	test('past_season_screen_has_no_invite_card_entry', async ({ page }) => {
		const { api } = await prepare(page, { loggedIn: true, seasons: [ownSeason(PAST)] }, FILES);
		// 공개 연출은 이미 본 것으로 둔다(시즌 요약 viewer.reveal_seen: true)
		api.on('GET /invites/{code}/summary', (call, a) => {
			const reply = a.defaultReply(call);
			const body = reply.body as { viewer?: { reveal_seen: boolean } } | undefined;
			if (body?.viewer) body.viewer.reveal_seen = true;
			return reply;
		});
		await page.goto(`/i/${CODE}`);
		await expect(tree(page)).toBeVisible();
		await expect(anyEntry(page)).toHaveCount(0);
		await expect(page.getByRole('dialog', { name: SEND })).toHaveCount(0);
	});

	test('the_main_button_is_never_named_share_while_the_card_is_ready', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, FILES);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await expect(sheet.getByRole('button', { name: SHARE_PLAIN, exact: true })).toHaveCount(0);
	});
});
