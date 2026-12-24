// 초대장 공유(#737): 주 단추 "초대장 보내기"의 공유 표 줄마다.
// 명세: docs/design/flows/invite-card-737.md "공유" 표, 시험 문장 T2–T10, N3–N6. ❓Q0-737c 기본값 B(링크는 공유 글 끝, url 칸 없음),
// ❓Q0-737d 기본값 A(공유 창이 없으면 링크만 복사, 내려받기 없음). 링크 공유(canShare가 파일에 false)의 0-15 줄들은
// ../flow-04/invite-share.e2e.ts가 같은 시트에서 본다.
import { expect, test, type Page, type Request } from '@playwright/test';
import { API_ORIGIN } from '../flow-04/fake-api';
import {
	letFramesPass,
	markToasts,
	recorded,
	settleShare,
	toastsSince,
	type DeviceOptions,
	type ShareCall
} from './card-device';
import {
	CODE,
	COPY_FAILED,
	FILE_NAME,
	LINK_COPIED,
	OWNER_NICKNAME,
	SHARE_PLAIN,
	SHARE_TEXT,
	TITLE,
	cardImage,
	cardReady,
	codeCopyButton,
	collectPageErrors,
	entryButtons,
	inviteSheet,
	inviteUrlRe,
	linkCopyButton,
	mainButton,
	makingStatus,
	openFromHead,
	openYard,
	ownSeason,
	prepare,
	sharesReach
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

test.describe('card ready x file share (T2, T3, N5)', () => {
	test('send_shares_one_png_file_named_retrospect_invite_with_text_and_link_and_no_url_key', async ({ page }) => {
		const errors = collectPageErrors(page);
		const { sheet } = await readySheet(page, {
			share: 'files',
			outcome: 'resolve'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		const call = await onlyShare(page);
		expect(call.files).toHaveLength(1);
		const file = call.files?.[0];
		expect(file?.isFile).toBe(true);
		expect(file?.type).toBe('image/png');
		expect(file?.name).toBe(FILE_NAME);
		await expect.poll(async () => (await recorded(page)).shares[0]?.files?.[0]?.png).toBe(true);
		await expect
			.poll(async () => {
				const f = (await recorded(page)).shares[0]?.files?.[0];
				return [f?.width, f?.height];
			})
			.toEqual([1200, 900]);
		// ❓Q0-737c 기본값 B: text = 공유 글 + 줄바꿈 + 초대 링크, url 키 없음
		expect(call.keys).not.toContain('url');
		const [line, link, ...rest] = (call.text ?? '').split('\n');
		expect(line).toBe(SHARE_TEXT);
		expect(link ?? '').toMatch(URL_RE);
		expect(rest).toEqual([]);
		// shared: 토스트 없음, 복사 없음, 시트 그대로
		await letFramesPass(page);
		expect((await toastsSince(page, before)).texts).toEqual([]);
		expect((await recorded(page)).copies).toEqual([]);
		expect((await recorded(page)).shares).toHaveLength(1);
		await expect(sheet).toBeVisible();
		expect(errors).toEqual([]);
	});

	test('shared_file_name_has_no_season_title_nickname_or_invite_code', async ({ page }) => {
		const { sheet } = await readySheet(page, { share: 'files' });
		await mainButton(sheet).click();
		const name = (await onlyShare(page)).files?.[0]?.name ?? '';
		for (const bad of [TITLE, OWNER_NICKNAME, CODE, CODE.replace('-', '')]) expect(name).not.toContain(bad);
	});
});

test.describe('card ready x file share refused (T4, T5, T6, N3, N4)', () => {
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

test.describe('card ready x link share and no share sheet (T7, T8)', () => {
	test('when_files_cannot_be_shared_send_shares_text_and_url_without_files', async ({ page }) => {
		const { sheet } = await readySheet(page, {
			share: 'linkOnly',
			outcome: 'resolve'
		});
		const before = await markToasts(page);
		await mainButton(sheet).click();
		const call = await onlyShare(page);
		expect(call.keys).not.toContain('files');
		expect(call.url ?? '').toMatch(URL_RE);
		expect(call.text).toBe(SHARE_TEXT);
		await letFramesPass(page);
		expect((await toastsSince(page, before)).texts).toEqual([]);
		expect((await recorded(page)).copies).toEqual([]);
		// 카드 미리보기는 시트에 남는다(길게 눌러 저장)
		await expect(cardImage(sheet)).toBeVisible();
	});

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
		const now = await page.evaluate(() => Date.now());
		await page.clock.pauseAt(now + 50);
		await entryButtons(page).click();
		const sheet = inviteSheet(page);
		await expect(makingStatus(sheet)).toBeVisible();
		return sheet;
	}

	test('pressing_send_while_making_shares_text_and_url_without_files_right_away', async ({ page }) => {
		const sheet = await makingSheet(page, {
			share: 'files',
			outcome: 'resolve'
		});
		await mainButton(sheet).click();
		const call = await onlyShare(page);
		expect(call.cardShownAtCall).toBe(false);
		expect(call.keys).not.toContain('files');
		expect(call.url ?? '').toMatch(URL_RE);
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

test.describe('card failed x share (branch table "실패 또는 없음")', () => {
	test('after_a_card_failure_share_sends_no_file', async ({ page }) => {
		await prepare(page, { loggedIn: true, seasons: [ownSeason()] }, { share: 'files', outcome: 'resolve' });
		await openYard(page);
		await page.evaluate(() => {
			(window as unknown as { __inv: { fault: string } }).__inv.fault = 'toBlobNull';
		});
		await entryButtons(page).click();
		const sheet = page.getByRole('dialog').filter({
			has: page.getByRole('button', { name: SHARE_PLAIN, exact: true })
		});
		await sheet.getByRole('button', { name: SHARE_PLAIN, exact: true }).click();
		const call = await onlyShare(page);
		expect(call.keys).not.toContain('files');
		expect(call.url ?? '').toMatch(URL_RE);
	});
});
