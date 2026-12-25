// #730 13a번: 말풍선 쓰기 시트는 내용 높이(대표 12-22 "4. 시트높이 + 로그인 시트 모두 내용 높이로", 12-23 "이 창 높이 조정하기로 했던건 언제 함?").
// 명세: docs/design/flows/11-azit-diary.md "쓰기 시트 높이 (12-23 #730)" 표(열 때, 저장 단추 자리, 칸 1 → 2 → 3, 칸 지우기,
// 순서 안내 줄이 생김·사라짐)와 시험 문장(390 × 844, 키보드 없음), "절대 일어나지 않는다" 첫 줄. 17절 C-730a(최소 높이 없음).
// 시트 판은 공개 이름이 없어 ./helpers.ts settledPanel로 잰다(README "재는 법"). 허용 오차 ±1px.
// 키보드 줄은 데스크톱 Playwright에서 화면 키보드를 띄울 수 없어 쓰지 않는다(README "못 쓴 것").
import { expect, test, type Page } from '@playwright/test';
import { useNormalBubbleEdition } from '../azit-bubble/hidden-edition';
import { addButton, editButton, fields, openMine, removeButton, saveButton, sheet } from '../azit-bubble/world';
import { W390, boxOf, settledPanel, type Panel } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR', viewport: W390 });

test.beforeEach(async ({ context }) => {
	await useNormalBubbleEdition(context);
});

const VH = W390.height;
/** 머리 높이(system.md 6절 "최대 = 보이는 높이 − 56") */
const HEAD = 56;
/** 내용 사이 빈틈 상한(손잡이·여백·칸 사이). 지금 높이(tall) 시트는 칸 1개에서 수백 px 빈틈이 생긴다 */
const MAX_GAP = 64;

async function openWith(page: Page, bubbles: string[]) {
	await openMine(page, { bubbles });
	await editButton(page).click();
	const s = sheet(page);
	await expect(s).toBeVisible();
	await expect(fields(s)).toHaveCount(Math.max(1, bubbles.length));
	return s;
}

/** 저장 단추 아래 끝과 시트 판 아래 끝의 거리 */
async function saveGap(page: Page, p: Panel): Promise<number> {
	const b = await boxOf(saveButton(sheet(page)));
	return p.bottom - (b.y + b.height);
}

function expectContentHeight(p: Panel, what: string): void {
	expect(Math.abs(p.height - p.natural), `${what}: 시트 높이 = 내용 높이(±1). 지금 ${p.height}, 내용 ${p.natural}`).toBeLessThanOrEqual(1);
	expect(p.maxGap, `${what}: 시트 안에 빈 자리가 없다(내용 사이 가장 큰 빈틈 ${p.maxGap})`).toBeLessThanOrEqual(MAX_GAP);
	expect(p.bottom, `${what}: 시트는 화면 아래에 붙는다`).toBeGreaterThanOrEqual(VH - 1);
	expect(p.bottom, `${what}: 시트는 화면 아래에 붙는다`).toBeLessThanOrEqual(VH + 1);
}

test.describe('bubble write sheet is content height at 390x844 (#730 13a)', () => {
	test('one_saved_bubble_opens_a_content_height_sheet_whose_top_is_below_56', async ({ page }) => {
		const s = await openWith(page, ['오늘은 뜨개 하는 날']);
		const p = await settledPanel(s);
		expectContentHeight(p, '칸 1개');
		expect(p.top, '칸 1개: 위끝이 머리(56) 아래').toBeGreaterThan(HEAD);
	});

	test('one_field_sheet_does_not_reach_up_to_the_header', async ({ page }) => {
		// 절대 일어나지 않는다: 칸이 1개인데(내용이 넘치지 않는데) 시트 위끝이 머리 아래 56까지 올라온다
		const s = await openWith(page, ['하나']);
		const p = await settledPanel(s);
		expect(p.top, '위끝이 56 + 1보다 아래').toBeGreaterThan(HEAD + 1);
		expect(p.height, `높이가 최대(보이는 높이 − 56 = ${VH - HEAD})가 아니다`).toBeLessThan(VH - HEAD - 1);
	});

	test('an_empty_list_opens_a_content_height_sheet_too', async ({ page }) => {
		const s = await openWith(page, []);
		const p = await settledPanel(s);
		expectContentHeight(p, '빈 목록(빈 칸 1개)');
		expect(p.top).toBeGreaterThan(HEAD);
	});

	test('three_saved_bubbles_open_a_content_height_sheet', async ({ page }) => {
		const s = await openWith(page, ['가', '나', '다']);
		const p = await settledPanel(s);
		expectContentHeight(p, '칸 3개');
		expect(p.top).toBeGreaterThanOrEqual(HEAD - 1);
	});
});

test.describe('adding and removing fields move only the top edge (#730 13a)', () => {
	test('adding_a_field_keeps_the_bottom_and_raises_the_top', async ({ page }) => {
		const s = await openWith(page, ['오늘은 뜨개 하는 날']);
		const one = await settledPanel(s);
		await addButton(s).click();
		await expect(fields(s)).toHaveCount(2);
		const two = await settledPanel(s);
		expect(Math.abs(two.bottom - one.bottom), '칸 1 → 2: 아래 끝 그대로').toBeLessThanOrEqual(1);
		expect(two.top, '칸 1 → 2: 위끝이 올라간다(y가 작아진다)').toBeLessThan(one.top - 1);
		expectContentHeight(two, '칸 2개(더한 뒤)');
	});

	test('adding_the_third_field_keeps_the_bottom_and_raises_the_top_again', async ({ page }) => {
		const s = await openWith(page, ['가', '나']);
		const two = await settledPanel(s);
		await addButton(s).click();
		await expect(fields(s)).toHaveCount(3);
		const three = await settledPanel(s);
		expect(Math.abs(three.bottom - two.bottom), '칸 2 → 3: 아래 끝 그대로').toBeLessThanOrEqual(1);
		expect(three.top, '칸 2 → 3: 위끝이 올라간다').toBeLessThan(two.top - 1);
		expectContentHeight(three, '칸 3개(더한 뒤)');
	});

	test('removing_a_field_with_x_keeps_the_bottom_and_lowers_the_top', async ({ page }) => {
		const s = await openWith(page, ['가', '나']);
		const two = await settledPanel(s);
		await removeButton(s, 1).click();
		await expect(fields(s)).toHaveCount(1);
		const one = await settledPanel(s);
		expect(Math.abs(one.bottom - two.bottom), '칸 2 → 1: 아래 끝 그대로').toBeLessThanOrEqual(1);
		expect(one.top, '칸 2 → 1: 위끝이 내려온다(y가 커진다)').toBeGreaterThan(two.top + 1);
		expectContentHeight(one, '칸 1개(지운 뒤)');
	});

	test('removing_from_three_fields_lowers_the_top_and_brings_back_the_add_button', async ({ page }) => {
		const s = await openWith(page, ['가', '나', '다']);
		const three = await settledPanel(s);
		await removeButton(s, 0).click();
		await expect(fields(s)).toHaveCount(2);
		await expect(addButton(s)).toBeVisible();
		const two = await settledPanel(s);
		expect(Math.abs(two.bottom - three.bottom), '칸 3 → 2: 아래 끝 그대로').toBeLessThanOrEqual(1);
		expect(two.top, '칸 3 → 2: 위끝이 내려온다').toBeGreaterThan(three.top + 1);
		expectContentHeight(two, '칸 2개(3에서 지운 뒤)');
	});

	test('removing_the_last_field_leaves_one_empty_field_height', async ({ page }) => {
		const s = await openWith(page, ['하나뿐']);
		const filled = await settledPanel(s);
		await removeButton(s, 0).click();
		await expect(fields(s)).toHaveCount(1);
		await expect(fields(s).first()).toHaveValue('');
		const empty = await settledPanel(s);
		expect(Math.abs(empty.bottom - filled.bottom), '아래 끝 그대로').toBeLessThanOrEqual(1);
		expectContentHeight(empty, '마지막 칸을 지움(빈 칸 하나)');
		expect(empty.top).toBeGreaterThan(HEAD);
	});
});

test.describe('save button stays at the sheet bottom (#730 13a)', () => {
	test('save_button_to_sheet_bottom_distance_is_the_same_with_one_two_and_three_fields', async ({ page }) => {
		const s = await openWith(page, ['오늘은 뜨개 하는 날']);
		const gaps: number[] = [];
		gaps.push(await saveGap(page, await settledPanel(s)));
		await addButton(s).click();
		await expect(fields(s)).toHaveCount(2);
		gaps.push(await saveGap(page, await settledPanel(s)));
		await addButton(s).click();
		await expect(fields(s)).toHaveCount(3);
		gaps.push(await saveGap(page, await settledPanel(s)));
		const [g1, g2, g3] = gaps as [number, number, number];
		expect(Math.abs(g2 - g1), `칸 1·2: 저장 단추 아래 거리 ${g1} / ${g2}`).toBeLessThanOrEqual(1);
		expect(Math.abs(g3 - g1), `칸 1·3: 저장 단추 아래 거리 ${g1} / ${g3}`).toBeLessThanOrEqual(1);
		for (const g of gaps) expect(g, '저장 단추는 시트 안').toBeGreaterThanOrEqual(0);
	});

	test('save_button_is_the_lowest_control_in_the_sheet_with_one_field', async ({ page }) => {
		const s = await openWith(page, ['하나']);
		await settledPanel(s);
		const save = await boxOf(saveButton(s));
		const add = await boxOf(addButton(s));
		const f = await boxOf(fields(s).first());
		expect(save.y, '저장 줄은 추가 단추 아래').toBeGreaterThanOrEqual(add.y + add.height - 1);
		expect(save.y, '저장 줄은 칸 아래').toBeGreaterThanOrEqual(f.y + f.height - 1);
	});
});
