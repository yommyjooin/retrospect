// 시즌 주인이 아닌 로그인한 사람의 마당 머리 공유 버튼(#357 → #737).
// #737 ❓Q0-737a 기본값 B(invite-card-737.md "들어오는 길", "0-15에서 바뀌는 것"): 주인 아닌 사람의 입구도 초대 시트 + 카드를 연다.
// 그래서 0-15 공유 결과 표의 "주인 아닌 머리" 칸(시트 없이 공유 창, 마당 토스트 shareFailed)은 쓰지 않는다. 결과는 "초대 시트" 칸을 따른다:
// shared·cancelled는 아무것도 띄우지 않고 복사하지 않는다. 공유 창이 없거나 AbortError가 아닌 오류로 거절하면
// 링크 복사와 같은 방법(클립보드 API, 막히면 복사 대체)으로 주소를 복사하고 시트 안 토스트 "링크를 복사했어요".
// 복사도 실패하면 시트 안 copyFailed("복사하지 못했어요. 길게 눌러 직접 복사해 주세요."). 결과마다 토스트는 많아야 하나.
// 공유 창이 열린 동안 다시 누르면 무시한다. 시트는 그대로.
// #766: 공유는 늘 {text, url}이고 글은 보내는 사람의 닉네임으로 시작한다. 글 전체는 ../invite-card/share.e2e.ts가 본다.
// 명세: docs/design/flows/00-common-states.md 0-15 "공유 결과 표(#357)", invite-card-737.md "공유" 표,
// docs/architecture/web-client.md 플랫폼 `share`.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	awaitNotice,
	deviceCopies,
	deviceShareCalls,
	distinct,
	fakeShareDevice,
	freshNotices,
	mostAtOnce,
	settleShare,
	visibleNotices,
	watchNotices,
	type DeviceClipboard,
	type DeviceShare
} from '../flow-04/share-device';
import { CODE, installApi, type FakeApiOptions } from './fake-api';
import { HINT, inviteButtons, openYard, tree } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const COPIED = '링크를 복사했어요';
const COPY_FAILED = /^복사하지 못했어요\.\s*길게 눌러 직접 복사해 주세요\.$/;
const SHARE_FAILED = /공유하지 못했어요/;
/** 초대 주소: /i/{코드}(web-client.md 1-2). 앞은 웹 출처 */
const INVITE_URL = new RegExp(`^https?://[^\\s/]+/i/${CODE}$`);
/** 마당 첫 진입 안내는 공유와 상관없이 뜰 수 있다 */
const IGNORE = HINT;

const PARTICIPANT: FakeApiOptions = {
	mine: [{ question: 0, body: '뜨개질' }],
	others: ['몽글', '눈오리']
};
const NOT_JOINED: FakeApiOptions = { others: ['몽글', '눈오리'] };
const BEFORE_NICKNAME: FakeApiOptions = {
	nickname: null,
	others: ['몽글', '눈오리']
};

const inviteSheet = (p: Page) => p.getByRole('dialog', { name: '초대장 보내기' });
const sendIn = (sheet: Locator) => sheet.getByRole('button', { name: '초대장 보내기', exact: true });

function collectPageErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	return errors;
}

/** 마당을 열고 머리 공유 버튼으로 초대 시트를 연다. 시즌 주인이 아니다(관리 없음). 시트를 여는 것만으로는 공유 창을 부르지 않는다 */
async function sheetFromHead(page: Page, options: FakeApiOptions, share: DeviceShare, clipboard: DeviceClipboard) {
	await installApi(page, options);
	await fakeShareDevice(page, share, clipboard);
	await openYard(page);
	await expect(page.getByRole('button', { name: '관리', exact: true })).toHaveCount(0);
	const head = inviteButtons(page);
	await expect(head).toHaveCount(1);
	await head.click();
	const sheet = inviteSheet(page);
	await expect(sheet).toBeVisible();
	await expect(sheet.getByRole('img', { name: /초대장/ })).toBeVisible();
	expect(await deviceShareCalls(page)).toEqual([]);
	return sheet;
}

/** 시트 그대로: 초대 시트가 열려 있고 주 단추가 있다 */
async function expectSheetStays(page: Page, sheet: Locator): Promise<void> {
	await expect(sheet).toBeVisible();
	await expect(sendIn(sheet)).toBeVisible();
	await expect(tree(page)).toBeAttached();
}

test.describe('non-owner yard head opens the invite sheet (#737 Q0-737a B)', () => {
	for (const [id, options] of [
		['participant', PARTICIPANT],
		['not-joined', NOT_JOINED],
		['before-nickname', BEFORE_NICKNAME]
	] as const) {
		test(`head_button_opens_the_invite_sheet_without_calling_share__${id}`, async ({ page }) => {
			const sheet = await sheetFromHead(page, options, 'resolve', 'api');
			await expect(sendIn(sheet)).toBeVisible();
			expect(await deviceShareCalls(page)).toEqual([]);
		});
	}
});

test.describe('non-owner invite sheet: device share sheet results (#357)', () => {
	test('shared_shows_no_toast_copies_nothing_and_keeps_the_sheet', async ({ page }) => {
		const errors = collectPageErrors(page);
		const sheet = await sheetFromHead(page, PARTICIPANT, 'resolve', 'api');
		const before = await visibleNotices(page, IGNORE);
		await sendIn(sheet).click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
		const seen = await watchNotices(page, before, 1500, IGNORE);
		expect(distinct(seen)).toEqual([]);
		const calls = await deviceShareCalls(page);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url ?? '').toMatch(INVITE_URL);
		// #766: 시즌 주인이 아니라 보내는 사람(나)의 닉네임이다
		expect((calls[0]?.text ?? '').split('\n')[0]).toBe('털실님의 회고 초대장이 도착했어요.');
		expect(await deviceCopies(page)).toEqual([]);
		await expectSheetStays(page, sheet);
		expect(errors).toEqual([]);
	});

	test('cancelled_with_abort_error_shows_nothing_and_copies_nothing', async ({ page }) => {
		const errors = collectPageErrors(page);
		const sheet = await sheetFromHead(page, PARTICIPANT, 'abort', 'api');
		const before = await visibleNotices(page, IGNORE);
		await sendIn(sheet).click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
		const seen = await watchNotices(page, before, 1500, IGNORE);
		expect(distinct(seen)).toEqual([]);
		expect(await deviceShareCalls(page)).toHaveLength(1);
		expect(await deviceCopies(page)).toEqual([]);
		await expectSheetStays(page, sheet);
		expect(errors).toEqual([]);
	});
});

test.describe('non-owner invite sheet: copied (#357)', () => {
	const copiedCases: {
		id: string;
		share: DeviceShare;
		clipboard: DeviceClipboard;
		via: 'api' | 'fallback';
	}[] = [
		{
			id: 'no-share-sheet-clipboard-api',
			share: 'none',
			clipboard: 'api',
			via: 'api'
		},
		{
			id: 'no-share-sheet-clipboard-api-refused-fallback',
			share: 'none',
			clipboard: 'apiBlocked',
			via: 'fallback'
		},
		{
			id: 'no-share-sheet-clipboard-api-missing-fallback',
			share: 'none',
			clipboard: 'apiMissing',
			via: 'fallback'
		},
		{
			id: 'share-refused-not-allowed-clipboard-api',
			share: 'notAllowed',
			clipboard: 'api',
			via: 'api'
		},
		{
			id: 'share-refused-not-allowed-fallback',
			share: 'notAllowed',
			clipboard: 'apiBlocked',
			via: 'fallback'
		}
	];
	for (const c of copiedCases) {
		test(`copies_the_invite_address_and_shows_one_link_copied_toast__${c.id}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const sheet = await sheetFromHead(page, PARTICIPANT, c.share, c.clipboard);
			const before = await visibleNotices(page, IGNORE);
			await sendIn(sheet).click();
			const toast = await awaitNotice(page, before, IGNORE);
			expect(toast).toBe(COPIED);
			const seen = await watchNotices(page, before, 1500, IGNORE);
			expect(distinct(seen)).toEqual([COPIED]);
			expect(mostAtOnce(seen)).toBe(1);
			const copies = await deviceCopies(page);
			expect(copies).toHaveLength(1);
			expect(copies[0]?.via).toBe(c.via);
			expect((copies[0]?.text ?? '').trim()).toMatch(INVITE_URL);
			expect(await deviceShareCalls(page)).toHaveLength(c.share === 'none' ? 0 : 1);
			await expectSheetStays(page, sheet);
			expect(errors).toEqual([]);
		});
	}

	for (const [id, options] of [
		['not-joined', NOT_JOINED],
		['before-nickname', BEFORE_NICKNAME]
	] as const) {
		test(`copy_fallback_works_for_every_non_owner_head__${id}`, async ({ page }) => {
			const sheet = await sheetFromHead(page, options, 'none', 'apiBlocked');
			const before = await visibleNotices(page, IGNORE);
			await sendIn(sheet).click();
			expect(await awaitNotice(page, before, IGNORE)).toBe(COPIED);
			const copies = await deviceCopies(page);
			expect(copies).toHaveLength(1);
			expect((copies[0]?.text ?? '').trim()).toMatch(INVITE_URL);
			await expectSheetStays(page, sheet);
		});
	}
});

test.describe('non-owner invite sheet: failed (#357, #737)', () => {
	for (const [id, share] of [
		['no-share-sheet', 'none'],
		['share-refused-not-allowed', 'notAllowed']
	] as const) {
		test(`when_share_and_both_copies_fail_one_copy_failed_toast_shows_in_the_sheet__${id}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const sheet = await sheetFromHead(page, PARTICIPANT, share, 'fail');
			const before = await visibleNotices(page, IGNORE);
			await sendIn(sheet).click();
			const toast = await awaitNotice(page, before, IGNORE);
			// 시트에는 길게 누를 주소 글자가 있다: 마당 토스트 shareFailed가 아니라 copyFailed
			expect(toast).toMatch(COPY_FAILED);
			expect(toast).not.toMatch(SHARE_FAILED);
			const seen = await watchNotices(page, before, 1500, IGNORE);
			expect(distinct(seen)).toHaveLength(1);
			expect(mostAtOnce(seen)).toBe(1);
			expect(await deviceCopies(page)).toEqual([]);
			await expectSheetStays(page, sheet);
			expect(errors).toEqual([]);
		});
	}
});

test.describe('non-owner invite sheet: pressing again while the share sheet is open (#357)', () => {
	for (const how of ['resolve', 'abort', 'notAllowed'] as const) {
		test(`second_press_is_ignored_and_no_false_failure_toast_then_settles_${how}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const sheet = await sheetFromHead(page, PARTICIPANT, 'pending', 'api');
			const send = sendIn(sheet);
			const before = await visibleNotices(page, IGNORE);
			await send.click();
			await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
			// 버튼이 잠겼으면 눌러도 아무 일이 없어야 하고, 잠기지 않았어도 무시해야 한다
			await send.click({ force: true, timeout: 2000 }).catch(() => undefined);
			await send.click({ force: true, timeout: 2000 }).catch(() => undefined);
			const whileOpen = await watchNotices(page, before, 1000, IGNORE);
			expect(distinct(whileOpen)).toEqual([]);
			expect(await deviceShareCalls(page)).toHaveLength(1);
			expect(await deviceCopies(page)).toEqual([]);

			await settleShare(page, how);
			const after = await watchNotices(page, before, 1500, IGNORE);
			if (how === 'notAllowed') {
				// 거절 뒤 복사 한 번 → copied
				expect(distinct(after)).toEqual([COPIED]);
				expect(await deviceCopies(page)).toHaveLength(1);
			} else {
				expect(distinct(after)).toEqual([]);
				expect(await deviceCopies(page)).toEqual([]);
			}
			expect(await deviceShareCalls(page)).toHaveLength(1);
			await expectSheetStays(page, sheet);
			expect(errors).toEqual([]);
		});
	}

	test('the_send_button_works_again_after_the_result', async ({ page }) => {
		const sheet = await sheetFromHead(page, PARTICIPANT, 'pending', 'api');
		const send = sendIn(sheet);
		await send.click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
		await settleShare(page, 'resolve');
		await expect(send).toBeEnabled();
		await send.click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(2);
		expect(await freshNotices(page, [], IGNORE)).toEqual([]);
	});
});
