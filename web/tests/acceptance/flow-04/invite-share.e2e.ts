// 초대 시트의 "공유하기"(#291): 카카오톡 버튼 없음, 위에서 아래로 링크 상자+복사 → 초대 코드+복사 → 맨 아래 "공유하기".
// "공유하기"는 기기 공유 창(navigator.share)을 연다. 공유 창이 없으면 주소를 복사하고 링크 복사와 같은 토스트,
// 사용자가 닫으면(AbortError) 아무것도 띄우지 않는다, 복사가 실패하면 지금의 복사 실패 문구.
// 명세: flows 0-15 "초대 시트 구성" 표·"공유하기를 누른 뒤" 분기표(12-11 #291), 10 단계 표 "만든 뒤 × 링크 시즌",
// 16-C "초대 시트의 카카오톡 공유", 시안 flow-04-season 5-1, `docs/architecture/web-client.md` 플랫폼 `share`.
// navigator.share·클립보드는 브라우저 API 경계에서 가짜로 갈아 끼운다(installApi의 복사 기록 뒤에 심는다).
// #737(invite-card-737.md "0-15에서 바뀌는 것"): 시트 맨 위에 초대장 카드, 맨 아래 단추는 카드 준비됨이면 "초대장 보내기".
// 이 파일은 카드 준비됨 × 링크 공유(canShare가 파일에 false) 줄, 곧 "공유" 표의 "준비됨 | 링크 공유 | (0-15 표의 모든 줄)"을 본다.
// 파일 공유·카드 실패·닫힌 시즌은 ../invite-card/가 본다.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { NEW_CODE, copiedTexts, installApi, type FakeApi } from './fake-api';
import { createButton, inviteSheet, manageButton, shareButton, toStep4 } from './helpers';
import {
	awaitNotice,
	deviceCopies,
	deviceShareCalls,
	distinct,
	fakeShareDevice,
	mostAtOnce,
	settleShare,
	visibleNotices,
	watchNotices,
	type DeviceClipboard,
	type DeviceShare
} from './share-device';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 시트 맨 아래 버튼(시안 5-1 `data-act="share"`). #737: 카드 준비됨이면 "초대장 보내기"(앞 글 "공유하기") */
const shareInSheet = (sheet: Locator) => sheet.getByRole('button', { name: '초대장 보내기', exact: true });
/** 카드 준비됨: 시트의 초대장 미리보기 그림 */
const cardReady = async (sheet: Locator) => {
	await expect(sheet.getByRole('img', { name: /초대장/ })).toBeVisible();
};
/** 초대 주소: /i/{코드}(web-client.md 1-2). 앞은 웹 출처 */
const inviteUrlRe = (code: string) => new RegExp(`^https?://[^\\s/]+/i/${code}$`);
const NUMBER_COUNT = /\d+\s*(명|개)/;

type ShareMode = 'resolve' | 'abort' | 'none';
type ClipboardMode = 'ok' | 'fail';

interface ShareCall {
	url?: string;
	text?: string;
	title?: string;
}

/**
 * 기기 공유 창과 클립보드를 갈아 끼운다. installApi 뒤에 부른다(복사 기록 스크립트보다 나중에 돈다).
 * - resolve: navigator.share가 부름을 적고 끝난다(앱을 골라 보냄).
 * - abort: navigator.share가 부름을 적고 AbortError로 거절한다(사용자가 닫음).
 * - none: navigator.share·canShare가 없다(브라우저가 지원하지 않음).
 * - clipboard fail: writeText가 NotAllowedError로 거절하고 execCommand('copy')도 false.
 */
async function fakeDevice(page: Page, share: ShareMode, clipboard: ClipboardMode = 'ok'): Promise<void> {
	await page.addInitScript(
		({ share, clipboard }) => {
			const calls: unknown[] = [];
			Object.defineProperty(window, '__shareCalls', { value: calls });
			const nav = navigator as unknown as Record<string, unknown>;
			const proto = Navigator.prototype as unknown as Record<string, unknown>;
			if (share === 'none') {
				delete proto.share;
				delete proto.canShare;
				try {
					delete nav.share;
					delete nav.canShare;
				} catch {
					/* 인스턴스에 없으면 그만 */
				}
			} else {
				const fn = (data: unknown) => {
					calls.push(JSON.parse(JSON.stringify(data ?? null)));
					return share === 'abort'
						? Promise.reject(new DOMException('Share canceled', 'AbortError'))
						: Promise.resolve();
				};
				Object.defineProperty(navigator, 'share', {
					value: fn,
					configurable: true,
					writable: true
				});
				// #737: 파일(초대장)은 공유하지 못하는 기기(링크 공유). 0-15 표 그대로 {text, url}을 받는다
				Object.defineProperty(navigator, 'canShare', {
					value: (d: { files?: unknown[] } | null) => !(Array.isArray(d?.files) && d.files.length > 0),
					configurable: true,
					writable: true
				});
			}
			if (clipboard === 'fail') {
				const reject = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
				Object.defineProperty(navigator, 'clipboard', {
					value: { writeText: reject, write: reject },
					configurable: true
				});
				document.execCommand = () => false;
			}
		},
		{ share, clipboard }
	);
}

async function shareCalls(page: Page): Promise<ShareCall[]> {
	return page.evaluate(() => (window as unknown as { __shareCalls: ShareCall[] }).__shareCalls.slice());
}

/** 화면에 보이는 토스트·알림(role=status·alert)의 글. 빈 글은 뺀다 */
async function notices(page: Page): Promise<string[]> {
	const all = page.getByRole('status').or(page.getByRole('alert'));
	const n = await all.count();
	const out: string[] = [];
	for (let i = 0; i < n; i += 1) {
		const el = all.nth(i);
		if (!(await el.isVisible())) continue;
		const t = (await el.innerText()).trim();
		if (t && !t.includes('초대장을 만드는 중')) out.push(t);
	}
	return out;
}

/** before에 없던 토스트·알림 글(원래 있던 안내가 사라지는 것은 보지 않는다) */
async function newNotices(page: Page, before: string[]): Promise<string[]> {
	return (await notices(page)).filter((t) => !before.includes(t));
}

/** 새 토스트·알림 하나가 뜰 때까지 기다려 그 글을 돌려준다 */
async function nextNotice(page: Page, before: string[]): Promise<string> {
	let found = '';
	await expect
		.poll(async () => {
			const now = await notices(page);
			found = now.find((t) => !before.includes(t)) ?? '';
			return found;
		})
		.not.toBe('');
	return found;
}

function collectPageErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	return errors;
}

/** 4단계에서 링크 시즌을 만들고 만든 직후의 초대 시트를 연다 */
async function sheetRightAfterCreate(page: Page): Promise<Locator> {
	await toStep4(page, '우리 연말');
	await createButton(page).click();
	await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${NEW_CODE}`);
	const sheet = inviteSheet(page);
	await expect(sheet).toBeVisible();
	await cardReady(sheet);
	return sheet;
}

/** 시즌 주인 마당 머리의 공유 버튼으로 초대 시트를 연다 */
async function sheetFromYardHead(page: Page, api: FakeApi): Promise<Locator> {
	await page.goto(`/i/${api.season.invite_code}`);
	await expect(manageButton(page)).toBeVisible();
	await shareButton(page).click();
	const sheet = inviteSheet(page);
	await expect(sheet).toBeVisible();
	await cardReady(sheet);
	return sheet;
}

/** 시트의 링크 "복사" 버튼(복사 버튼 둘 중 위, after-create.e2e.ts와 같은 셈) */
const linkCopyIn = (sheet: Locator) => sheet.getByRole('button', { name: /복사/ }).first();

test.describe('invite sheet layout', () => {
	test('invite_sheet_has_no_kakaotalk_button_or_text', async ({ page }) => {
		await installApi(page, { loggedIn: true });
		const sheet = await sheetRightAfterCreate(page);
		await expect(sheet.getByRole('button', { name: /카카오/ })).toHaveCount(0);
		await expect(sheet.getByRole('link', { name: /카카오/ })).toHaveCount(0);
		expect(await sheet.innerText()).not.toMatch(/카카오/);
		await expect(shareInSheet(sheet)).toBeVisible();
	});

	test('share_button_is_the_last_thing_in_the_sheet_below_the_code_row_and_visible_at_390_and_360', async ({
		page
	}) => {
		await installApi(page, { loggedIn: true });
		const sheet = await sheetRightAfterCreate(page);
		for (const width of [390, 360]) {
			await page.setViewportSize({ width, height: width === 360 ? 740 : 844 });
			const share = shareInSheet(sheet);
			await expect(share).toBeVisible();
			await expect(share).toBeInViewport();
			// 배치가 끝나기 전에 재면 흔들린다(#246): 참이 될 때까지 다시 잰다
			await expect
				.poll(async () => {
					const shareBox = await share.boundingBox();
					const codeBox = await sheet.getByText(NEW_CODE, { exact: true }).first().boundingBox();
					const linkBox = await linkCopyIn(sheet).boundingBox();
					if (!shareBox || !codeBox || !linkBox) return 'no box';
					// 위 → 아래: 코드 < 초대장 보내기. #737: 링크 상자와 코드 줄의 버튼 모양은 시안 A-1(보조 단추 둘)로 바뀔 수 있어
					// 링크 복사와 코드의 위아래는 보지 않는다("0-15에서 바뀌는 것")
					if (!(shareBox.y >= codeBox.y + codeBox.height - 1)) return `share ${shareBox.y} not below code`;
					// 맨 아래: 시트 안 다른 버튼은 모두 공유하기보다 위에 있다
					const buttons = sheet.getByRole('button');
					const n = await buttons.count();
					for (let i = 0; i < n; i += 1) {
						const b = buttons.nth(i);
						if ((await b.innerText()).trim() === '초대장 보내기') continue;
						if (!(await b.isVisible())) continue;
						const box = await b.boundingBox();
						if (box && box.y > shareBox.y) return `button ${i} below share`;
					}
					return 'ok';
				})
				.toBe('ok');
		}
	});
});

test.describe('share with the device share sheet', () => {
	test('share_opens_the_device_share_sheet_once_with_the_invite_address_and_no_copy_or_toast', async ({ page }) => {
		const errors = collectPageErrors(page);
		await installApi(page, { loggedIn: true });
		await fakeDevice(page, 'resolve');
		const sheet = await sheetRightAfterCreate(page);
		const before = await notices(page);
		await shareInSheet(sheet).click();
		await expect.poll(async () => (await shareCalls(page)).length).toBe(1);
		await page.waitForTimeout(800);
		const calls = await shareCalls(page);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url ?? '').toMatch(inviteUrlRe(NEW_CODE));
		// 공유하는 글에 사람 수·답 수가 없다(0-15 숫자 원칙)
		expect(`${calls[0]?.title ?? ''} ${calls[0]?.text ?? ''}`).not.toMatch(NUMBER_COUNT);
		expect(await copiedTexts(page)).toEqual([]);
		expect(await newNotices(page, before)).toEqual([]);
		await expect(sheet).toBeVisible();
		expect(errors).toEqual([]);
	});

	test('closing_the_device_share_sheet_shows_nothing_copies_nothing_and_keeps_the_invite_sheet', async ({ page }) => {
		const errors = collectPageErrors(page);
		await installApi(page, { loggedIn: true });
		await fakeDevice(page, 'abort');
		const sheet = await sheetRightAfterCreate(page);
		const before = await notices(page);
		await shareInSheet(sheet).click();
		await expect.poll(async () => (await shareCalls(page)).length).toBe(1);
		await page.waitForTimeout(800);
		expect(await shareCalls(page)).toHaveLength(1);
		expect(await copiedTexts(page)).toEqual([]);
		expect(await newNotices(page, before)).toEqual([]);
		await expect(sheet).toBeVisible();
		await expect(shareInSheet(sheet)).toBeVisible();
		expect(errors).toEqual([]);
	});

	test('share_from_the_owner_yard_head_sheet_also_opens_the_device_share_sheet_with_the_invite_address', async ({
		page
	}) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await fakeDevice(page, 'resolve');
		// 입구는 공유 창을 바로 열지 않는다(0-15): 머리 버튼을 눌러 시트가 열린 것만으로는 부름이 없다
		const sheet = await sheetFromYardHead(page, api);
		await page.waitForTimeout(400);
		expect(await shareCalls(page)).toHaveLength(0);
		await shareInSheet(sheet).click();
		await expect.poll(async () => (await shareCalls(page)).length).toBe(1);
		expect((await shareCalls(page))[0]?.url ?? '').toMatch(inviteUrlRe(api.season.invite_code));
		expect(await copiedTexts(page)).toEqual([]);
	});

	test('share_from_the_manage_invite_row_sheet_also_opens_the_device_share_sheet', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await fakeDevice(page, 'resolve');
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		await page.getByRole('button', { name: /^초대(장| 링크) 보내기$/ }).click();
		const sheet = inviteSheet(page);
		await expect(sheet).toBeVisible();
		await page.waitForTimeout(400);
		expect(await shareCalls(page)).toHaveLength(0);
		await shareInSheet(sheet).click();
		await expect.poll(async () => (await shareCalls(page)).length).toBe(1);
		expect((await shareCalls(page))[0]?.url ?? '').toMatch(inviteUrlRe(api.season.invite_code));
	});
});

test.describe('share without a device share sheet', () => {
	test('without_device_share_the_address_is_copied_and_the_same_toast_as_link_copy_shows', async ({ page }) => {
		const errors = collectPageErrors(page);
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await fakeDevice(page, 'none');
		let sheet = await sheetFromYardHead(page, api);
		const before = await notices(page);
		await shareInSheet(sheet).click();
		await expect.poll(async () => (await copiedTexts(page)).length).toBe(1);
		expect(((await copiedTexts(page))[0] ?? '').trim()).toMatch(inviteUrlRe(api.season.invite_code));
		const shareToast = await nextNotice(page, before);
		expect(shareToast).toMatch(/복사/);
		await expect(sheet).toBeVisible();
		expect(errors).toEqual([]);

		// 같은 문구: 링크 "복사"를 누를 때 뜨는 토스트(새로 연 페이지에서 잰다)
		await page.reload();
		sheet = await sheetFromYardHead(page, api);
		const before2 = await notices(page);
		await linkCopyIn(sheet).click();
		const linkToast = await nextNotice(page, before2);
		expect(shareToast).toBe(linkToast);
	});

	test('without_device_share_a_failed_copy_shows_the_copy_failure_message_and_keeps_the_sheet', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, seasons: [{}] });
		await fakeDevice(page, 'none', 'fail');
		let sheet = await sheetFromYardHead(page, api);
		const before = await notices(page);
		await shareInSheet(sheet).click();
		const failure = await nextNotice(page, before);
		await expect(sheet).toBeVisible();
		expect(await copiedTexts(page)).toEqual([]);

		// 지금의 복사 실패 문구: 같은 실패에서 링크 "복사"가 띄우는 문구와 같다. 성공 문구와는 다르다
		await page.reload();
		sheet = await sheetFromYardHead(page, api);
		const before2 = await notices(page);
		await linkCopyIn(sheet).click();
		const linkFailure = await nextNotice(page, before2);
		expect(failure).toBe(linkFailure);
		expect(failure).not.toMatch(/복사했/);
	});
});

// 공유 결과 표(#357): 복사 대체, 거절 뒤 복사, 열린 동안 다시 누름, 결과마다 토스트 많아야 하나.
// 기기는 share-device.ts의 fakeShareDevice로 갈아 끼운다(클립보드 API와 복사 대체를 따로 막을 수 있다).
const LINK_COPIED = '링크를 복사했어요';
const COPY_FAILED = /^복사하지 못했어요\.\s*길게 눌러 직접 복사해 주세요\.$/;

/** 시즌 주인 마당 머리 → 초대 시트(가짜 기기를 먼저 심는다) */
async function ownerSheetWith(page: Page, share: DeviceShare, clipboard: DeviceClipboard) {
	const api = await installApi(page, { loggedIn: true, seasons: [{}] });
	await fakeShareDevice(page, share, clipboard);
	const sheet = await sheetFromYardHead(page, api);
	return { api, sheet };
}

/** 같은 기기 조건에서 링크 "복사"를 눌렀을 때의 토스트와 복사된 글(새로 연 페이지에서 잰다) */
async function linkCopyResult(page: Page, api: FakeApi): Promise<{ toast: string; copied: string[] }> {
	await page.reload();
	const sheet = await sheetFromYardHead(page, api);
	const before = await visibleNotices(page);
	await linkCopyIn(sheet).click();
	const toast = await awaitNotice(page, before);
	return {
		toast,
		copied: (await deviceCopies(page)).map((c) => c.text.trim())
	};
}

test.describe('share result table in the invite sheet: copied (#357)', () => {
	const cases: {
		id: string;
		share: DeviceShare;
		clipboard: DeviceClipboard;
		via: 'api' | 'fallback';
	}[] = [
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
	for (const c of cases) {
		test(`share_copies_the_address_and_shows_the_same_toast_as_link_copy__${c.id}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const { api, sheet } = await ownerSheetWith(page, c.share, c.clipboard);
			const url = inviteUrlRe(api.season.invite_code);
			const before = await visibleNotices(page);
			await shareInSheet(sheet).click();
			const toast = await awaitNotice(page, before);
			expect(toast).toBe(LINK_COPIED);
			const seen = await watchNotices(page, before, 1500);
			expect(distinct(seen)).toEqual([LINK_COPIED]);
			expect(mostAtOnce(seen)).toBe(1);
			const copies = await deviceCopies(page);
			expect(copies).toHaveLength(1);
			expect(copies[0]?.via).toBe(c.via);
			expect((copies[0]?.text ?? '').trim()).toMatch(url);
			expect(await deviceShareCalls(page)).toHaveLength(c.share === 'none' ? 0 : 1);
			await expect(sheet).toBeVisible();
			await expect(shareInSheet(sheet)).toBeVisible();
			expect(errors).toEqual([]);

			// 같은 기기 조건에서 링크 "복사"와 결과가 같다: 같은 주소, 같은 토스트
			const link = await linkCopyResult(page, api);
			expect(link.toast).toBe(toast);
			expect(link.copied).toHaveLength(1);
			expect(link.copied[0] ?? '').toMatch(url);
		});
	}
});

test.describe('share result table in the invite sheet: failed (#357)', () => {
	for (const [id, share] of [
		['no-share-sheet', 'none'],
		['share-refused-not-allowed', 'notAllowed']
	] as const) {
		test(`when_share_and_both_copies_fail_one_copy_failed_toast_shows_and_the_sheet_stays__${id}`, async ({ page }) => {
			const errors = collectPageErrors(page);
			const { api, sheet } = await ownerSheetWith(page, share, 'fail');
			const before = await visibleNotices(page);
			await shareInSheet(sheet).click();
			const toast = await awaitNotice(page, before);
			expect(toast).toMatch(COPY_FAILED);
			const seen = await watchNotices(page, before, 1500);
			expect(distinct(seen)).toEqual([toast]);
			expect(mostAtOnce(seen)).toBe(1);
			expect(await deviceCopies(page)).toEqual([]);
			expect(await deviceShareCalls(page)).toHaveLength(share === 'none' ? 0 : 1);
			await expect(sheet).toBeVisible();
			await expect(shareInSheet(sheet)).toBeVisible();
			expect(errors).toEqual([]);

			// 같은 조건의 링크 "복사"와 같은 문장
			await page.reload();
			const sheet2 = await sheetFromYardHead(page, api);
			const before2 = await visibleNotices(page);
			await linkCopyIn(sheet2).click();
			expect(await awaitNotice(page, before2)).toBe(toast);
		});
	}

	test('copy_failed_says_long_press_so_the_link_address_text_can_be_selected', async ({ page }) => {
		const { api, sheet } = await ownerSheetWith(page, 'none', 'fail');
		const code = api.season.invite_code;
		// 링크 상자의 주소 글자(글 또는 읽기 전용 칸). 그 글자와 조상이 user-select: none이 아니다
		const selectable = await sheet.evaluate((root, code) => {
			const hasCode = (t: string) => t.includes(`/i/${code}`);
			let target: Element | null = null;
			for (const el of Array.from(root.querySelectorAll('input, textarea'))) {
				if (hasCode((el as HTMLInputElement).value ?? '')) target = el;
			}
			if (!target) {
				const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
				for (let n = walker.nextNode(); n; n = walker.nextNode()) {
					if (hasCode(n.textContent ?? '')) {
						target = n.parentElement;
						break;
					}
				}
			}
			if (!target) return 'no address text';
			for (let el: Element | null = target; el && el !== root.parentElement; el = el.parentElement) {
				const st = getComputedStyle(el);
				const us = st.userSelect || st.getPropertyValue('-webkit-user-select');
				if (us === 'none') return `user-select none on ${el.tagName}`;
			}
			return 'ok';
		}, code);
		expect(selectable).toBe('ok');
	});
});

test.describe('share result table in the invite sheet: cancelled and pressing again (#357)', () => {
	test('cancelled_shows_no_toast_and_does_not_fall_back_to_copy_even_when_copy_would_work', async ({ page }) => {
		const { sheet } = await ownerSheetWith(page, 'abort', 'api');
		const before = await visibleNotices(page);
		await shareInSheet(sheet).click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
		const seen = await watchNotices(page, before, 1500);
		expect(distinct(seen)).toEqual([]);
		expect(await deviceCopies(page)).toEqual([]);
		await expect(sheet).toBeVisible();
	});

	for (const how of ['resolve', 'abort', 'notAllowed'] as const) {
		test(`second_press_while_the_share_sheet_is_open_is_ignored_without_a_false_failure_toast_then_settles_${how}`, async ({
			page
		}) => {
			const errors = collectPageErrors(page);
			const { sheet } = await ownerSheetWith(page, 'pending', 'api');
			const share = shareInSheet(sheet);
			const before = await visibleNotices(page);
			await share.click();
			await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
			// 버튼이 잠겼으면 눌러도 아무 일이 없어야 하고, 잠기지 않았어도 무시해야 한다
			await share.click({ force: true, timeout: 2000 }).catch(() => undefined);
			await share.click({ force: true, timeout: 2000 }).catch(() => undefined);
			const whileOpen = await watchNotices(page, before, 1000);
			expect(distinct(whileOpen)).toEqual([]);
			expect(await deviceShareCalls(page)).toHaveLength(1);
			expect(await deviceCopies(page)).toEqual([]);

			await settleShare(page, how);
			const after = await watchNotices(page, before, 1500);
			if (how === 'notAllowed') {
				expect(distinct(after)).toEqual([LINK_COPIED]);
				expect(await deviceCopies(page)).toHaveLength(1);
			} else {
				expect(distinct(after)).toEqual([]);
				expect(await deviceCopies(page)).toEqual([]);
			}
			expect(await deviceShareCalls(page)).toHaveLength(1);
			await expect(sheet).toBeVisible();
			expect(errors).toEqual([]);
		});
	}

	test('share_button_works_again_after_the_result', async ({ page }) => {
		const { sheet } = await ownerSheetWith(page, 'pending', 'api');
		const share = shareInSheet(sheet);
		await share.click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(1);
		await settleShare(page, 'abort');
		await expect(share).toBeEnabled();
		await share.click();
		await expect.poll(async () => (await deviceShareCalls(page)).length).toBe(2);
	});
});
