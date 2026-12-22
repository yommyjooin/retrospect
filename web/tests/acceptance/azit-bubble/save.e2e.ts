// 쓰기 시트 저장과 오류(#552).
// 명세: docs/design/flows/11-azit-diary.md "아지트 말풍선" "쓰기 시트"(저장·바뀐 것 없음·저장 중·저장 성공·모두 비우기), "저장 단위" A,
// "오류·예외" 표, "경계"(말풍선을 저장해 목록 빔 → 하나 이상). 계약 contracts/azits.md PUT /me/azit/bubbles(요청 {"bubbles": [...]}, 오류 코드).
// 문구 docs/content/azit-bubble-copy.md 4절.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Reply } from '../azit-tab/fake-api';
import { COPY, cleanBubble } from './copy';
import { useNormalBubbleEdition } from './hidden-edition';
import {
	PUT_KEY,
	addButton,
	editButton,
	expectFirstShown,
	expectShown,
	expectStays,
	field,
	fieldValues,
	oldBubbleButton,
	moveButton,
	openMine,
	putBodies,
	saveButton,
	sheet
} from './world';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// 보통 판(#592): 상수 AZIT_BUBBLE_ENABLED와 상관없이, 앱보다 먼저 기기 키 dev:azit-bubble='on'을 적는다(hidden-edition.ts)
test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

const GUIDES = [COPY.writeGuide, COPY.keepsakeGuide];

async function openEmptySheet(page: Page) {
	const m = await openMine(page, { bubbles: [], keepsakes: [] });
	await editButton(page).click();
	const s = sheet(page);
	await expect(s).toBeVisible();
	return { ...m, s };
}

async function openSheetWith(page: Page, bubbles: string[]) {
	const m = await openMine(page, { bubbles });
	await editButton(page).click();
	const s = sheet(page);
	await expect(s).toBeVisible();
	return { ...m, s };
}

/** 보낸 PUT 본문의 bubbles(정리한 값으로 비교한다: 화면이 정리해서 보내든 그대로 보내든 계약상 같다) */
function sentLists(bodies: unknown[]): string[][] {
	return bodies.map((b) => {
		expect(b !== null && typeof b === 'object' && !Array.isArray(b), 'PUT 본문은 JSON 객체').toBe(true);
		const list = (b as Record<string, unknown>)['bubbles'];
		expect(Array.isArray(list), 'PUT 본문 bubbles는 배열').toBe(true);
		return (list as unknown[]).map((x) => {
			expect(typeof x).toBe('string');
			return cleanBubble(x as string);
		});
	});
}

const toast = (p: Page, text: string) => p.getByText(text, { exact: true });

async function fillThree(page: Page, s: Locator, texts: [string, string, string]): Promise<void> {
	await field(s, 0).fill(texts[0]);
	await addButton(s).click();
	await field(s, 1).fill(texts[1]);
	await addButton(s).click();
	await field(s, 2).fill(texts[2]);
	await expect(page.getByRole('dialog')).toHaveCount(1);
}

test.describe('saving bubbles', () => {
	test('save_sends_one_put_with_the_whole_list_in_field_order', async ({ page }) => {
		const { s, api } = await openEmptySheet(page);
		await fillThree(page, s, ['하나', '둘', '셋']);
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		expect(sentLists(putBodies(api))).toEqual([['하나', '둘', '셋']]);
		const call = api.callsTo(PUT_KEY)[0];
		expect(call?.path, '경로·쿼리에 닉네임·계정이 없다').toBe('/me/azit/bubbles');
		expect(call?.query.toString()).toBe('');
	});

	test('save_leaves_out_empty_and_blank_fields_and_keeps_the_rest_in_order', async ({ page }) => {
		const { s, api } = await openEmptySheet(page);
		await fillThree(page, s, ['앞 말', '   ', '뒷 말']);
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		expect(sentLists(putBodies(api))).toEqual([['앞 말', '뒷 말']]);
	});

	test('save_sends_the_order_set_with_the_move_handle', async ({ page }) => {
		const { s, api } = await openSheetWith(page, ['가', '나', '다']);
		await moveButton(s, 2).focus();
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('ArrowUp');
		expect(await fieldValues(s)).toEqual(['다', '가', '나']);
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		expect(sentLists(putBodies(api))).toEqual([['다', '가', '나']]);
	});

	test('after_save_the_sheet_closes_the_first_saved_bubble_shows_and_the_saved_toast_appears', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await field(s, 0).fill('새로 쓴 말');
		await addButton(s).click();
		await field(s, 1).fill('두 번째 말');
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await expect(toast(page, COPY.savedToast)).toBeVisible();
		await expectShown(page, ['새로 쓴 말', '두 번째 말', ...GUIDES], '새로 쓴 말', '저장 뒤 첫 글부터');
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(1);
	});

	test('the_room_shows_the_cleaned_list_from_the_save_response', async ({ page }) => {
		const { s } = await openEmptySheet(page);
		await field(s, 0).fill('  ＡＢ  안녕  ');
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await expectShown(page, ['AB 안녕', 'ＡＢ 안녕', ...GUIDES], 'AB 안녕');
	});

	test('saving_an_empty_list_clears_shows_the_cleared_toast_and_leaves_only_the_keepsake_guide_standing', async ({ page }) => {
		// 12-22 #691 "쓰기 안내 숨김": 0개 저장으로 시트가 닫히면 쓰기 안내 숨김이 있음이 된다. 기념품 목록 없음이면 기념품 안내만 서 있다.
		// 옛 기대(두 안내가 돌아온다)는 12-22가 덮었다
		const { s, api } = await openSheetWith(page, ['지울 말']);
		await field(s, 0).fill('');
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		expect(sentLists(putBodies(api))).toEqual([[]]);
		await expect(page.getByRole('alertdialog'), '확인 창 없음').toHaveCount(0);
		await expectFirstShown(page, GUIDES, COPY.keepsakeGuide, '비운 뒤 기념품 안내');
		await expect(toast(page, COPY.clearedToast)).toBeVisible();
		await expectShown(page, ['지울 말', ...GUIDES], COPY.keepsakeGuide, '비운 뒤 기념품 안내');
		await expectStays(page, ['지울 말', ...GUIDES], COPY.keepsakeGuide, '쓰기 안내로 바뀌지 않는다', 4_600);
		// 12-21 #644: 안내 말풍선은 단추가 아니다. 말풍선 편집 단추는 그대로 있다
		await expect(oldBubbleButton(page)).toHaveCount(0);
		await expect(editButton(page)).toHaveCount(1);
	});

	test('save_with_no_changes_sends_nothing_and_closes_without_a_toast', async ({ page }) => {
		const { s, api } = await openSheetWith(page, ['가', '나']);
		await addButton(s).click();
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		expect(api.callsTo(PUT_KEY), '빈 칸을 뺀 목록이 저장된 목록과 같다').toEqual([]);
		await expect(toast(page, COPY.savedToast)).toHaveCount(0);
	});

	test('while_saving_the_button_reads_saving_and_cannot_be_pressed_again', async ({ page }) => {
		const { s, api, store } = await openEmptySheet(page);
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => (release = r));
		const base = api.overrides.get(PUT_KEY);
		api.on(PUT_KEY, async (call, a) => {
			await gate;
			return base?.(call, a);
		});
		await field(s, 0).fill('천천히 저장');
		await saveButton(s).click();
		const saving = s.getByRole('button', { name: /저장 중/ });
		await expect(saving).toBeVisible();
		await expect(saving).toBeDisabled();
		await saving.click({ force: true }).catch(() => undefined);
		await expect(field(s, 0), '저장 중에는 칸도 고칠 수 없다').not.toBeEditable();
		expect(api.callsTo(PUT_KEY)).toHaveLength(1);
		release();
		await expect(sheet(page)).toHaveCount(0);
		expect(api.callsTo(PUT_KEY)).toHaveLength(1);
		expect(store.bubbles).toEqual(['천천히 저장']);
	});

	test('a_filtered_text_400_invalid_bubble_shows_the_filter_line_and_keeps_the_text', async ({ page }) => {
		const { s, api } = await openEmptySheet(page);
		await field(s, 0).fill('시발');
		await saveButton(s).click();
		await expect(s.getByText(COPY.filtered, { exact: true })).toBeVisible();
		await expect(sheet(page)).toBeVisible();
		await expect(field(s, 0)).toHaveValue('시발');
		expect(api.callsTo(PUT_KEY)).toHaveLength(1);
		await expect(s.getByText(COPY.saveFailed, { exact: true })).toHaveCount(0);
	});

	const failures: [string, Reply][] = [
		['503', { status: 503, body: { error: 'unavailable' } }],
		['offline', { status: 0, abort: true }],
		['403-csrf', { status: 403, body: { error: 'forbidden' } }],
		['400-invalid-body', { status: 400, body: { error: 'invalid_body' } }]
	];
	for (const [id, reply] of failures) {
		test(`a_failed_save_shows_the_failure_line_keeps_the_text_and_can_be_retried_${id}`, async ({ page }) => {
			const { s, api, store } = await openEmptySheet(page);
			const base = api.overrides.get(PUT_KEY);
			let failOnce = true;
			api.on(PUT_KEY, (call, a) => {
				if (failOnce) {
					failOnce = false;
					return { ...reply };
				}
				return base?.(call, a);
			});
			await field(s, 0).fill('다시 저장할 말');
			await saveButton(s).click();
			await expect(s.getByText(COPY.saveFailed, { exact: true })).toBeVisible();
			await expect(field(s, 0)).toHaveValue('다시 저장할 말');
			expect(api.callsTo(PUT_KEY), '저절로 다시 보내지 않는다').toHaveLength(1);
			await saveButton(s).click();
			await expect(sheet(page)).toHaveCount(0);
			expect(sentLists(putBodies(api))).toEqual([['다시 저장할 말'], ['다시 저장할 말']]);
			expect(store.bubbles).toEqual(['다시 저장할 말']);
		});
	}

	test('nickname_required_409_closes_the_sheet_and_loads_the_room_again', async ({ page }) => {
		const { s, api } = await openEmptySheet(page);
		api.on(PUT_KEY, () => ({ status: 409, body: { error: 'nickname_required' } }));
		const before = api.callsTo('GET /me/azit').length;
		await field(s, 0).fill('닉네임 없이');
		await saveButton(s).click();
		await expect(sheet(page)).toHaveCount(0);
		await expect.poll(() => api.callsTo('GET /me/azit').length, '방을 다시 부른다').toBeGreaterThan(before);
	});

	test('unauthorized_401_on_save_goes_to_the_web_first_address', async ({ page }) => {
		const { s, api } = await openEmptySheet(page);
		await field(s, 0).fill('로그인이 풀림');
		api.loggedIn = false;
		await saveButton(s).click();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
	});
});
