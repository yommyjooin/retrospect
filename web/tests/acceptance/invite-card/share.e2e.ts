// 초대장 공유(#737): 주 단추 "초대장 보내기"의 공유 표 줄마다.
// 명세: docs/design/flows/invite-card-737.md "공유" 표, 시험 문장 T4–T6, T8–T10, T21–T27, N3–N6, N9. #766(대표 12-25 "이미지는 같이 보내지 않는걸로"):
// 공유는 늘 {text, url}만 보낸다. 파일을 공유할 수 있는 기기에서도 files가 없다. 카드 준비됨·만드는 중·실패 어느 때 눌러도 글이 같다.
// 공유 창이 없으면 링크만 복사한다(Q0-737d A, 내려받기 없음). 0-15 공유 결과 표의 줄들은 ../flow-04/invite-share.e2e.ts가 같은 시트에서 본다.
import { expect, test, type Page, type Request } from '@playwright/test';
import { API_ORIGIN } from '../flow-04/fake-api';
import {
	joinedDrawn,
	letFramesPass,
	markToasts,
	recorded,
	settleShare,
	squash,
	toastsSince,
	type DeviceOptions,
	type ShareCall
} from './card-device';
import {
	CODE,
	COPY_FAILED,
	LINK_COPIED,
	OWNER_NICKNAME,
	SHARE_PLAIN,
	REVEALED_AT,
	REVEAL_DAY,
	TITLE,
	TITLE_40,
	NICK_20,
	cardImage,
	cardReady,
	codeCopyButton,
	collectPageErrors,
	entryButtons,
	foreignSeason,
	inviteSheet,
	inviteUrlRe,
	linkCopyButton,
	mainButton,
	makingStatus,
	openFromHead,
	openFromPeople,
	openYard,
	ownSeason,
	prepare,
	shareText,
	sharesReach,
	stopClock
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const URL_RE = inviteUrlRe(CODE);

/** 시즌 주인 마당 머리 → 초대 시트 → 카드 준비됨 */
async function readySheet(page: Page, device: DeviceOptions) {
	const setup = await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, device);
	const sheet = await openFromHead(page);
	await cardReady(sheet);
	return { ...setup, sheet };
}

async function onlyShare(page: Page): Promise<ShareCall> {
	await sharesReach(page, 1);
	const call = (await recorded(page)).shares[0];
	if (!call) throw new Error('공유 부름이 없다');
	return call;
}

/** 공유 부름은 글과 주소 둘뿐이다: files도 title도 없다(#766) */
function expectTextAndUrl(call: ShareCall, text: string): void {
	expect([...call.keys].sort()).toEqual(['text', 'url']);
	expect(call.text).toBe(text);
	expect(call.url ?? '').toMatch(URL_RE);
}

/** 공유 창은 있고 canShare만 없는 기기로 바꾼다(prepare 뒤, 페이지를 열기 전) */
const withoutCanShare = (page: Page) =>
	page.addInitScript(() => {
		delete (navigator as unknown as { canShare?: unknown }).canShare;
		delete (Navigator.prototype as unknown as { canShare?: unknown }).canShare;
	});

const OWNER_TEXT = shareText(OWNER_NICKNAME, TITLE, REVEAL_DAY);

test.describe('card ready x share (T21, N5)', () => {
	for (const share of ['files', 'linkOnly'] as const) {
		test(`send_shares_only_the_two_line_text_and_the_invite_url_without_the_image__${share}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const { sheet } = await readySheet(page, { share, outcome: 'resolve' });
			const before = await markToasts(page);
			await mainButton(sheet).click();
			expectTextAndUrl(await onlyShare(page), OWNER_TEXT);
			// shared: 토스트 없음, 복사 없음, 시트와 엽서 미리보기 그대로
			await letFramesPass(page);
			expect((await toastsSince(page, before)).texts).toEqual([]);
			expect((await recorded(page)).copies).toEqual([]);
			expect((await recorded(page)).shares).toHaveLength(1);
			await expect(sheet).toBeVisible();
			await expect(cardImage(sheet)).toBeVisible();
			expect(errors).toEqual([]);
		});
	}
});

test.describe('share without canShare (T21)', () => {
	test('a_device_with_share_but_no_can_share_gets_the_same_text_and_url', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, { share: 'files' });
		await withoutCanShare(page);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		expect(await page.evaluate(() => 'canShare' in navigator)).toBe(false);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), OWNER_TEXT);
	});
});

test.describe('share text (T22-T25, T27, N9)', () => {
	test('the_text_reads_exactly_as_the_spec_example', async ({ page }) => {
		await prepare(
			page,
			{ loggedIn: true, nickname: '욤주', seasons: [ownSeason({ title: '두근두근 크리스마스' })] },
			{ share: 'files' }
		);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		expectTextAndUrl(
			await onlyShare(page),
			'욤주님의 회고 초대장이 도착했어요.\n‘두근두근 크리스마스’, 12월 25일에 함께 열어요.'
		);
	});

	test('a_reveal_day_in_another_year_uses_the_drawn_date_line_with_the_year_and_one_period', async ({ page }) => {
		await prepare(
			page,
			{ loggedIn: true, seasons: [ownSeason({ revealAt: '2027-01-01T19:00:00+09:00' })] },
			{ share: 'files' }
		);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		const second = ((await onlyShare(page)).text ?? '').split('\n')[1] ?? '';
		const dateLine = /^‘우리들의 크리스마스’, (.*에 함께 열어요)\.$/.exec(second)?.[1] ?? '';
		expect(dateLine, second).toMatch(/2027.*1월 1일/);
		expect(joinedDrawn((await recorded(page)).texts)).toContain(squash(dateLine));
	});

	test('the_text_keeps_the_date_line_of_the_open_sheet_after_the_reveal_time_passes', async ({ page }) => {
		// 지금은 12-08 10:00, 공개는 10:05. 시트를 연 뒤 시계를 10:10으로 옮긴다
		await prepare(
			page,
			{ loggedIn: true, seasons: [ownSeason({ revealAt: '2026-12-08T10:05:00+09:00' })] },
			{ share: 'files' }
		);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await stopClock(page);
		await expect(cardImage(sheet)).toHaveAttribute('alt', /12월 8일 공개\.$/);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), shareText(OWNER_NICKNAME, TITLE, '12월 8일'));
	});

	test('a_participant_shares_their_own_nickname_not_the_owners', async ({ page }) => {
		await prepare(page, { loggedIn: true, nickname: NICK_20, seasons: [foreignSeason()] }, { share: 'files' });
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), shareText(NICK_20, TITLE, REVEAL_DAY));
	});

	test('logged_out_text_starts_without_a_nickname', async ({ page }) => {
		await prepare(page, { loggedIn: false, seasons: [foreignSeason()] }, { share: 'files' });
		const sheet = await openFromPeople(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), shareText(null, TITLE, REVEAL_DAY));
	});

	test('before_nickname_text_starts_without_a_nickname', async ({ page }) => {
		await prepare(page, { loggedIn: true, nickname: null, seasons: [foreignSeason()] }, { share: 'files' });
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), shareText(null, TITLE, REVEAL_DAY));
	});

	test('a_40_character_title_is_in_the_text_in_full', async ({ page }) => {
		await prepare(
			page,
			{ loggedIn: true, nickname: NICK_20, seasons: [foreignSeason({ title: TITLE_40 })] },
			{ share: 'files' }
		);
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), shareText(NICK_20, TITLE_40, REVEAL_DAY));
	});

	test('after_reveal_the_second_line_is_only_the_quoted_title', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [foreignSeason({ revealAt: REVEALED_AT })] }, { share: 'files' });
		const sheet = await openFromHead(page);
		await cardReady(sheet);
		await mainButton(sheet).click();
		expectTextAndUrl(await onlyShare(page), shareText(OWNER_NICKNAME, TITLE, null));
	});
});

test.describe('card ready x share refused (T4, T5, T6, N3, N4)', () => {
	test('abort_error_shows_no_toast_copies_nothing_downloads_nothing_and_keeps_the_sheet', async ({ page }) => {
		const downloads: string[] = [];
		page.on('download', (d) => downloads.push(d.suggestedFilename()));
		const { sheet } = await readySheet(page, {
			share: 'files',
			outcome: 'abort'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		await sharesReach(page, 1);
		await letFramesPass(page);
		const r = await recorded(page);
		expect((await toastsSince(page, before)).texts).toEqual([]);
		expect(r.copies).toEqual([]);
		expect(r.downloads).toEqual([]);
		expect(downloads).toEqual([]);
		expect(r.shares).toHaveLength(1);
		await expect(sheet).toBeVisible();
		await expect(mainButton(sheet)).toBeVisible();
	});

	test('not_allowed_error_copies_the_invite_link_once_and_shows_one_link_copied_toast', async ({ page }) => {
		const { sheet } = await readySheet(page, {
			share: 'files',
			outcome: 'notAllowed',
			clipboard: 'ok'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		await expect.poll(async () => (await recorded(page)).copies.length).toBe(1);
		await expect.poll(async () => (await toastsSince(page, before)).texts).toEqual([LINK_COPIED]);
		await letFramesPass(page);
		const seen = await toastsSince(page, before);
		expect(seen.texts).toEqual([LINK_COPIED]);
		expect(seen.mostAtOnce).toBe(1);
		const r = await recorded(page);
		expect(r.copies).toHaveLength(1);
		expect((r.copies[0] ?? '').trim()).toMatch(URL_RE);
		expect(r.shares).toHaveLength(1);
		await expect(sheet).toBeVisible();
	});

	test('not_allowed_error_and_a_failed_copy_show_one_copy_failed_toast', async ({ page }) => {
		const { sheet } = await readySheet(page, {
			share: 'files',
			outcome: 'notAllowed',
			clipboard: 'fail'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		await expect.poll(async () => (await toastsSince(page, before)).texts.length).toBe(1);
		await letFramesPass(page);
		const seen = await toastsSince(page, before);
		expect(seen.texts).toHaveLength(1);
		expect(seen.texts[0] ?? '').toMatch(COPY_FAILED);
		expect(seen.mostAtOnce).toBe(1);
		expect((await recorded(page)).copies).toEqual([]);
		await expect(sheet).toBeVisible();
	});
});

test.describe('card ready x no share sheet (T8)', () => {
	test('without_a_share_sheet_send_copies_the_link_shows_link_copied_and_downloads_nothing', async ({ page }) => {
		const downloads: string[] = [];
		page.on('download', (d) => downloads.push(d.suggestedFilename()));
		const { sheet } = await readySheet(page, {
			share: 'none',
			clipboard: 'ok'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		await expect.poll(async () => (await toastsSince(page, before)).texts).toEqual([LINK_COPIED]);
		await letFramesPass(page);
		const seen = await toastsSince(page, before);
		expect(seen.texts).toEqual([LINK_COPIED]);
		expect(seen.mostAtOnce).toBe(1);
		const r = await recorded(page);
		expect(r.copies).toHaveLength(1);
		expect((r.copies[0] ?? '').trim()).toMatch(URL_RE);
		expect(r.downloads).toEqual([]);
		expect(downloads).toEqual([]);
		await expect(sheet).toBeVisible();
		await expect(cardImage(sheet)).toBeVisible();
	});

	test('without_a_share_sheet_a_failed_copy_shows_one_copy_failed_toast', async ({ page }) => {
		const { sheet } = await readySheet(page, {
			share: 'none',
			clipboard: 'fail'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		await expect.poll(async () => (await toastsSince(page, before)).texts.length).toBe(1);
		await letFramesPass(page);
		const seen = await toastsSince(page, before);
		expect(seen.texts[0] ?? '').toMatch(COPY_FAILED);
		expect(seen.texts).toHaveLength(1);
		expect(seen.mostAtOnce).toBe(1);
		expect((await recorded(page)).downloads).toEqual([]);
		await expect(sheet).toBeVisible();
	});
});

test.describe('card still making (T9)', () => {
	/** 글꼴이 끝나지 않고 시계가 멈춘 채 시트를 연다: 카드는 계속 만드는 중이다 */
	async function makingSheet(page: Page, device: DeviceOptions) {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, { ...device, fonts: 'hang' });
		await openYard(page);
		await stopClock(page);
		await entryButtons(page).click();
		const sheet = inviteSheet(page);
		await expect(makingStatus(sheet)).toBeVisible();
		return sheet;
	}

	test('pressing_send_while_making_shares_the_same_text_and_url_right_away', async ({ page }) => {
		const sheet = await makingSheet(page, {
			share: 'files',
			outcome: 'resolve'
		});
		await mainButton(sheet).click();
		const call = await onlyShare(page);
		expect(call.cardShownAtCall).toBe(false);
		// 카드 준비됨과 같은 글이다(#766)
		expectTextAndUrl(call, OWNER_TEXT);
		await expect(cardImage(sheet)).toHaveCount(0);
	});

	test('pressing_send_while_making_without_a_share_sheet_copies_the_link_right_away', async ({ page }) => {
		const sheet = await makingSheet(page, { share: 'none', clipboard: 'ok' });
		await mainButton(sheet).click();
		await expect.poll(async () => (await recorded(page)).copies.length).toBe(1);
		expect(((await recorded(page)).copies[0] ?? '').trim()).toMatch(URL_RE);
		await expect(cardImage(sheet)).toHaveCount(0);
	});
});

test.describe('pressing again while the share sheet is open (T10)', () => {
	for (const how of ['resolve', 'abort', 'notAllowed'] as const) {
		test(`second_press_while_open_is_ignored_share_is_called_once__${how}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const { sheet } = await readySheet(page, {
				share: 'files',
				outcome: 'pending',
				clipboard: 'ok'
			});
			const before = await markToasts(page);
			const main = mainButton(sheet);
			await main.click();
			await sharesReach(page, 1);
			await main.click({ force: true, timeout: 2000 }).catch(() => undefined);
			await main.click({ force: true, timeout: 2000 }).catch(() => undefined);
			await letFramesPass(page);
			expect((await recorded(page)).shares).toHaveLength(1);
			expect((await toastsSince(page, before)).texts).toEqual([]);
			expect((await recorded(page)).copies).toEqual([]);
			await settleShare(page, how);
			if (how === 'notAllowed') {
				await expect.poll(async () => (await toastsSince(page, before)).texts).toEqual([LINK_COPIED]);
			}
			await letFramesPass(page);
			const seen = await toastsSince(page, before);
			expect(seen.texts).toEqual(how === 'notAllowed' ? [LINK_COPIED] : []);
			expect((await recorded(page)).shares).toHaveLength(1);
			await expect(sheet).toBeVisible();
			// 결과가 난 뒤에는 다시 누를 수 있다
			await expect(main).toBeEnabled();
			expect(errors).toEqual([]);
		});
	}
});

test.describe('secondary buttons', () => {
	test('link_copy_and_code_copy_copy_the_link_and_the_code_with_their_toasts', async ({ page }) => {
		const { sheet } = await readySheet(page, {
			share: 'files',
			clipboard: 'ok'
		});
		let before = await markToasts(page);
		await linkCopyButton(sheet).click();
		await expect.poll(async () => (await toastsSince(page, before)).texts).toEqual([LINK_COPIED]);
		before = await markToasts(page);
		await codeCopyButton(sheet).click();
		await expect.poll(async () => (await toastsSince(page, before)).texts).toEqual(['코드를 복사했어요']);
		const copies = (await recorded(page)).copies.map((c) => c.trim());
		expect(copies[0] ?? '').toMatch(URL_RE);
		expect(copies[1] ?? '').toMatch(/^7K3M-?Q9TD$/);
		expect((await recorded(page)).shares).toEqual([]);
	});
});

test.describe('nothing is counted or sent (N6)', () => {
	test('sharing_twice_shows_no_count_and_sends_no_request_or_beacon', async ({ page }) => {
		const { sheet } = await readySheet(page, {
			share: 'files',
			outcome: 'resolve'
		});
		const requests: Request[] = [];
		page.on('request', (r) => requests.push(r));
		const textBefore = await sheet.innerText();
		await mainButton(sheet).click();
		await sharesReach(page, 1);
		await expect(mainButton(sheet)).toBeEnabled();
		await mainButton(sheet).click();
		await sharesReach(page, 2);
		await letFramesPass(page);
		expect(await sheet.innerText()).toBe(textBefore);
		const sent = requests
			.filter((r) => r.url().startsWith(API_ORIGIN) || r.method() !== 'GET')
			.map((r) => `${r.method()} ${r.url()}`);
		expect(sent).toEqual([]);
		expect((await recorded(page)).beacons).toEqual([]);
	});
});

test.describe('card failed x share (T27)', () => {
	test('after_a_card_failure_share_sends_the_same_text_and_url', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason({ title: TITLE_40 })] }, { share: 'files', outcome: 'resolve' });
		await openYard(page);
		await page.evaluate(() => {
			(window as unknown as { __inv: { fault: string } }).__inv.fault = 'toBlobNull';
		});
		await entryButtons(page).click();
		const sheet = page.getByRole('dialog').filter({
			has: page.getByRole('button', { name: SHARE_PLAIN, exact: true })
		});
		await sheet.getByRole('button', { name: SHARE_PLAIN, exact: true }).click();
		expectTextAndUrl(await onlyShare(page), shareText(OWNER_NICKNAME, TITLE_40, REVEAL_DAY));
	});
});
