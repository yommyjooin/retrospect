// 시즌 주인 "질문 목록"에서 빠르게 두 번 누름(#732 가운데 이 목록의 시트). 타이머가 아니라 단추의 자리로 막는다.
// 명세: flows 10 "질문 목록 (12-24 #737 안 A)"의 "빠르게 두 번 누름" 표, 시험 29–32.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { FakeApi } from '../flow-04/fake-api';
import {
	A,
	B,
	CHROMIUM_TOUCH,
	COPY,
	G,
	WHERE,
	addButton,
	adds,
	anySheet,
	bodies,
	boxOf,
	deletes,
	field,
	fold,
	frames,
	inList,
	inSheet,
	open,
	openAdd,
	openCreate,
	openManage,
	openRow,
	patches,
	restingBox,
	row,
	save,
	sheet,
	swipe,
	swiped,
	writes
} from '../flow-04/question-list';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

type How = 'tap' | 'mouse';
const WIDTHS = [
	{ width: 320, height: 640 },
	{ width: 390, height: 844 },
	{ width: 1280, height: 800 }
];
const del = (p: Page) => inList(p, '지우기');
const confirm = (p: Page) => sheet(p, COPY.deleteTitle);
const center = (b: { x: number; y: number; width: number; height: number }) => ({
	x: b.x + b.width / 2,
	y: b.y + b.height / 2
});
const press = (page: Page, how: How, p: { x: number; y: number }) =>
	how === 'tap' ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y);
/** 답을 늦춰 둘째 누름이 요청 중에 오게 한다 */
const slow = (api: FakeApi, key: string) => api.on(key, (c, a) => ({ ...a.defaultReply(c), delayMs: 400 }));
async function pressTwice(page: Page, how: How, target: Locator): Promise<void> {
	// 만들기의 고정된 "다음" 띠에 가리지 않게 화면 가운데로 옮긴 뒤 좌표를 잰다
	await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	const at = center(await restingBox(page, target));
	if (how === 'mouse') return page.mouse.dblclick(at.x, at.y);
	await press(page, how, at);
	await press(page, how, at);
}

for (const size of WIDTHS) {
	test.describe(`width ${size.width}`, () => {
		test.use({ viewport: size });

		for (const how of ['tap', 'mouse'] as const) {
			test(`a_second_${how}_at_the_same_place_after_the_sheet_opened_deletes_nothing__open_row_${size.width}`, async ({
				page
			}) => {
				const api = await openManage(page);
				await openRow(page, A.text);
				await del(page).scrollIntoViewIfNeeded();
				const at = center(await boxOf(del(page)));
				await press(page, how, at);
				await restingBox(page, inSheet(confirm(page), '지우기'));
				await press(page, how, at);
				await frames(page);
				expect(writes(api)).toHaveLength(0);
				await expect(page.getByText(A.text, { exact: true }).or(field(page)).first()).toBeVisible();
			});

			test(`two_quick_${how}s_on_delete_never_delete__${size.width}`, async ({ page }) => {
				const api = await openManage(page);
				await openRow(page, A.text);
				await del(page).scrollIntoViewIfNeeded();
				await pressTwice(page, how, del(page));
				await frames(page, 30);
				expect(writes(api)).toHaveLength(0);
			});
		}

		test(`a_second_tap_at_the_swiped_button_deletes_nothing__${size.width}`, async ({ page, browserName }) => {
			test.skip(browserName !== 'chromium', CHROMIUM_TOUCH);
			const api = await openManage(page);
			await swipe(page, A.text, 0.25);
			const at = center(await restingBox(page, swiped(page, A.text, '지우기')));
			await press(page, 'tap', at);
			await restingBox(page, inSheet(confirm(page), '지우기'));
			await press(page, 'tap', at);
			await frames(page);
			expect(writes(api)).toHaveLength(0);
		});

		test(`buttons_that_open_a_sheet_are_right_of_the_center_and_the_sheet_danger_button_is_left__${size.width}`, async ({
			page
		}) => {
			const middle = size.width / 2;
			const right = async (l: Locator, what: string) => {
				const b = await restingBox(page, l);
				expect(b.x, `${what}: 가운데 선의 오른쪽`).toBeGreaterThanOrEqual(middle - 0.5);
				expect(b.x + b.width, `${what}: 화면 안`).toBeLessThanOrEqual(size.width + 0.5);
				return b.x;
			};
			const left = async (title: string, danger: string, keep: string) => {
				const s = sheet(page, title);
				const d = await restingBox(page, inSheet(s, danger));
				const k = await restingBox(page, inSheet(s, keep));
				expect(d.x + d.width, `${danger}: 가운데 선의 왼쪽`).toBeLessThanOrEqual(middle + 0.5);
				expect(k.x, `${keep}: ${danger}의 오른쪽`).toBeGreaterThanOrEqual(d.x + d.width - 0.5);
				expect(Math.abs(k.y + k.height / 2 - d.y - d.height / 2), '한 줄에 나란하다').toBeLessThanOrEqual(1);
				return d.x + d.width;
			};
			await openManage(page);
			await openRow(page, A.text);
			const rowDelete = await right(del(page), '열린 줄 지우기');
			await right(inList(page, '보관하기'), '열린 줄 보관하기');
			const rowFold = await right(fold(page), '접기');
			await del(page).click();
			expect(await left(COPY.deleteTitle, '지우기', '그대로 두기')).toBeLessThanOrEqual(rowDelete);
			await inSheet(confirm(page), '그대로 두기').click();
			await field(page).fill('고친 글은?');
			await fold(page).click();
			expect(await left(COPY.discardTitle, '버리기', '계속 고치기')).toBeLessThanOrEqual(rowFold);
		});

		test(`the_last_question_guide_has_its_season_button_left_of_the_center__${size.width}`, async ({ page }) => {
			await openManage(page, { questions: [{ ...A }, { ...G }] });
			await openRow(page, A.text);
			const opener = await boxOf(del(page));
			await del(page).click();
			const guide = sheet(page, COPY.lastTitle);
			const go = await restingBox(page, inSheet(guide, '시즌 지우기로'));
			const keep = await restingBox(page, inSheet(guide, '그대로 두기'));
			expect(go.x + go.width).toBeLessThanOrEqual(size.width / 2 + 0.5);
			expect(go.x + go.width).toBeLessThanOrEqual(opener.x);
			expect(keep.x).toBeGreaterThanOrEqual(go.x + go.width - 0.5);
		});

		test(`pressing_remove_twice_on_an_edited_new_row_does_not_discard_it__${size.width}`, async ({ page }) => {
			await openCreate(page);
			await openRow(page, A.text);
			await field(page).fill('버리면 안 되는 글은?');
			const remove = inList(page, '빼기');
			await remove.evaluate((el) => el.scrollIntoView({ block: 'center' }));
			const from = await restingBox(page, remove);
			expect(from.x, '빼기: 가운데 선의 오른쪽').toBeGreaterThanOrEqual(size.width / 2 - 0.5);
			await press(page, 'mouse', center(from));
			const discard = await restingBox(page, inSheet(sheet(page, COPY.discardTitle), '버리기'));
			expect(discard.x + discard.width).toBeLessThanOrEqual(from.x);
			await press(page, 'mouse', center(from));
			await frames(page);
			await expect(field(page)).toHaveValue('버리면 안 되는 글은?');
		});

		test(`swiped_buttons_are_right_of_the_center__${size.width}`, async ({ page, browserName }) => {
			test.skip(browserName !== 'chromium', CHROMIUM_TOUCH);
			await openManage(page);
			for (const [text, name] of [
				[A.text, '지우기'],
				[B.text, '보관하기']
			] as const) {
				await swipe(page, text, 0.25);
				const b = await restingBox(page, swiped(page, text, name));
				const start = (await boxOf(row(page, text))).x;
				expect(b.x, name).toBeGreaterThanOrEqual(size.width / 2 - 0.5);
				// 밀린 줄 밖을 눌러 되돌린다
				await page.touchscreen.tap(size.width / 2, 4);
				await expect.poll(async () => (await boxOf(row(page, text))).x).toBeGreaterThan(start + 40);
			}
		});
	});
}

test.describe('keyboard', () => {
	const cases: { id: string; open: (p: Page) => Promise<Locator>; danger: [string, string] }[] = [
		{
			id: 'delete',
			open: async (p) => {
				await openManage(p);
				await openRow(p, A.text);
				return del(p);
			},
			danger: [COPY.deleteTitle, '지우기']
		},
		{
			id: 'fold_of_an_edited_row',
			open: async (p) => {
				await openManage(p);
				await openRow(p, A.text);
				await field(p).fill('버리면 안 되는 글은?');
				return fold(p);
			},
			danger: [COPY.discardTitle, '버리기']
		},
		{
			id: 'the_last_question',
			open: async (p) => {
				await openManage(p, { questions: [{ ...A }, { ...G }] });
				await openRow(p, A.text);
				return del(p);
			},
			danger: [COPY.lastTitle, '시즌 지우기로']
		}
	];
	for (const c of cases) {
		test(`the_sheet_never_starts_on_its_danger_button_and_enter_twice_does_no_harm__${c.id}`, async ({ page }) => {
			const opener = await c.open(page);
			await opener.focus();
			await page.keyboard.press('Enter');
			const [title, name] = c.danger;
			await expect(inSheet(sheet(page, title), name)).toBeVisible();
			await expect(inSheet(sheet(page, title), name)).not.toBeFocused();
			await page.keyboard.press('Enter');
			await frames(page);
			await expect(page.getByText(A.text, { exact: true }).or(field(page)).first()).toBeVisible();
			if (c.id === 'fold_of_an_edited_row') await expect(field(page)).toHaveValue('버리면 안 되는 글은?');
			await expect(sheet(page, '시즌을 지울까요?')).toHaveCount(0);
		});
	}

	test('enter_twice_on_delete_sends_no_delete', async ({ page }) => {
		const api = await openManage(page);
		await openRow(page, A.text);
		await del(page).focus();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await frames(page, 30);
		expect(deletes(api)).toHaveLength(0);
	});
});

for (const how of ['tap', 'mouse'] as const) {
	test.describe(`one request for two presses: ${how}`, () => {
		test(`delete_in_the_sheet_twice_by_${how}_sends_one_delete`, async ({ page }) => {
			const api = await openManage(page);
			slow(api, 'DELETE /seasons/{id}/questions/{qid}');
			await openRow(page, A.text);
			await del(page).click();
			await restingBox(page, inSheet(confirm(page), '지우기'));
			await pressTwice(page, how, inSheet(confirm(page), '지우기'));
			await expect(page.getByText(A.text, { exact: true })).toHaveCount(0);
			await expect(anySheet(page)).toHaveCount(0);
			expect(writes(api)).toHaveLength(1);
		});

		test(`save_and_archive_twice_by_${how}_send_one_request_each`, async ({ page }) => {
			const api = await openManage(page);
			slow(api, 'PATCH /seasons/{id}/questions/{qid}');
			await openRow(page, A.text);
			await field(page).fill('두 번 누른 글은?');
			await pressTwice(page, how, save(page));
			await expect(row(page, '두 번 누른 글은?')).toBeVisible();
			await openRow(page, B.text);
			await inList(page, '보관하기').scrollIntoViewIfNeeded();
			await pressTwice(page, how, inList(page, '보관하기'));
			await expect(row(page, B.text)).toHaveCount(0);
			await frames(page, 30);
			expect(bodies(patches(api))).toEqual([{ text: '두 번 누른 글은?' }, { archived: true }]);
		});

		for (const where of WHERE) {
			test(`${where}_add_twice_by_${how}_makes_one_row`, async ({ page }) => {
				const api = await open(page, where);
				slow(api, 'POST /seasons/{id}/questions');
				await openAdd(page, 'present');
				await field(page).fill('두 번 누른 새 질문은?');
				await pressTwice(page, how, addButton(page));
				await expect(row(page, '두 번 누른 새 질문은?')).toHaveCount(1);
				await frames(page, 30);
				await expect(page.getByText('두 번 누른 새 질문은?', { exact: true })).toHaveCount(1);
				if (where === 'manage') expect(adds(api)).toHaveLength(1);
			});
		}
	});
}
