// #674 질문 다듬기의 순서 바꾸기: ▲▼ 대신 ≡ 손잡이(시즌 만들기 2단계 /seasons/new, 시즌 관리 /i/{code}/manage → "질문").
// 명세: flows 05 확정 표("구역 머리글로 묶음, 끌기는 구역 안에서만. 답이 달린 질문·남이 보탠 질문도 끈다",
// "끌어 놓은 순서는 그대로 저장되고 참여자도 그 순서로 본다"), 분기표(공개 후·닫힌 시즌·지난 시즌은 순서 끌기 없음),
// flows 10 2단계 "끌기(구역 안)", 10-B 질문 다듬기 줄, 시안 design/current/a4-season.html #13(오른쪽 손잡이, 끌면 줄이 떠오름),
// seasons 계약 #295 "순서 바꾸기 ({zone_index})"(구역 목록 = 같은 구역의 보이는 공개 전 질문, 보관한 질문은 들지 않음).
// ≡ 동작(누르기로 들기·자리 누르기·길게 누르기·끌기·화살표 한 칸·옮긴 뒤 role=status)은 아지트 말풍선 쓰기 시트의 결정을 따른다:
// 대표 12-17 "≡ 끌기 만 … 그 버튼 눌러서 옮기거나, 길게 눌러 옮기거나 해야함, 위아래 버튼은 없앰", flows 11 "쓰기 시트" 순서 줄,
// 시안 design/current/azit-bubble-552.md "순서 (order-idle · order-lifted · order-dropped)".
// 말풍선과 다른 것(20자·3개 상한·"첫째 말풍선" 이름·문구)은 가져오지 않는다. 명세에 없어 가정한 것은 README "#674" 절.
// #675(대표 12-22 "p2 ios 그대로로 해줘", flows 10 "질문 다듬기의 편집 모드"): ≡ 는 "편집"을 누른 편집 모드에서만 보인다.
// 편집 모드의 질문 글은 버튼이 아니다. 들린 줄이 있으면 글을 눌러 그 자리에 놓는다(#674 그대로). 그래서 여는 손잡이가 "편집"을 누르고,
// 놓을 자리는 글(rowText)로 누른다. 평소 모드의 글 누르기 = 고치기 시트는 평소 모드에서 본다(README "#675").
import { expect, test, type Locator, type Page } from '@playwright/test';
import { installApi, q, type FakeApi, type SeedSeason } from './fake-api';
import {
	SMALL_SET,
	addQuestion,
	beforeOf,
	createButton,
	dialog,
	escapeRe,
	lastCreateBody,
	manageRow,
	next,
	questionCard,
	seasonNameField,
	setYearEndQuestions,
	toStep2
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

// --- 공개 이름(README "#674") ---

/** 질문 하나의 ≡ 손잡이: 이름에 질문 글 전체가 들고, 평소 "옮기기"(들렸을 때 "들었어요")가 든 버튼 */
const handle = (p: Page | Locator, text: string) =>
	p.getByRole('button', {
		name: new RegExp(`${escapeRe(text)}[\\s\\S]*(옮기기|들었어요)|(옮기기|들었어요)[\\s\\S]*${escapeRe(text)}`)
	});
/** 화면의 ≡ 손잡이 모두 */
const allHandles = (p: Page) => p.getByRole('button', { name: /옮기기|들었어요/ });
/** 지금 들린 손잡이(aria-pressed="true", 시안 order-lifted) */
const liftedHandles = (p: Page) => allHandles(p).and(p.locator('[aria-pressed="true"]'));
/** #675 편집 모드: "편집" / "완료" 단추, 줄의 −("{글} 빼기" 또는 "{글} 보관하기"), 줄의 글(편집 모드에서는 버튼이 아니다) */
const editButton = (p: Page) => p.getByRole('button', { name: '편집', exact: true });
const doneButton = (p: Page) => p.getByRole('button', { name: '완료', exact: true });
const minus = (p: Page, text: string) =>
	p.getByRole('button', { name: new RegExp(`^\\s*${escapeRe(text)}\\s*(빼기|보관하기)\\s*$`) });
const rowText = (p: Page, text: string) => p.getByText(text, { exact: true }).first();
async function enterEdit(page: Page): Promise<void> {
	await editButton(page).click();
	await expect(doneButton(page)).toBeVisible();
}
async function leaveEdit(page: Page): Promise<void> {
	await doneButton(page).click();
	await expect(editButton(page)).toBeVisible();
}
/** 옛 ▲▼ 버튼(#171 "끌기 대신"): 이름이 "위로"·"아래로"로 끝나거나(질문 글 뒤에 붙은 꼴 포함) ▲▼가 든 버튼, 또는 ▲▼ 글 */
const upDownButtons = (p: Page) =>
	p
		.getByRole('button', {
			name: /(^|\s)(위로|아래로)\s*$|위로 옮기|아래로 옮기|[▲▼]/
		})
		.or(p.getByText(/[▲▼]/));

/** 화면의 글 차례(위 → 아래). texts 각각의 첫 글 마디의 y로 늘어놓는다 */
async function screenOrder(page: Page, texts: string[]): Promise<string[]> {
	const ys = await Promise.all(
		texts.map(async (t) => {
			const box = await page.getByText(t, { exact: true }).first().boundingBox();
			return { t, y: box ? box.y : Number.NaN };
		})
	);
	if (ys.some((x) => Number.isNaN(x.y))) return [];
	return ys.sort((a, b) => a.y - b.y).map((x) => x.t);
}

const expectOrder = async (page: Page, texts: string[], msg?: string) =>
	expect.poll(() => screenOrder(page, texts), { message: msg }).toEqual(texts);

/** 글이 있는 role=status 글 모두 */
const statusTexts = (page: Page) =>
	page
		.getByRole('status')
		.allInnerTexts()
		.then((xs) => xs.map((x) => x.trim()).filter((x) => x !== ''));

/** 옮긴 뒤 알림: 글이 있는 role=status가 생기거나(앞에 없었으면) 글이 바뀐다(시안 order-dropped) */
async function expectAnnouncedAfter(page: Page, before: string[]): Promise<void> {
	await expect
		.poll(
			async () => {
				const now = await statusTexts(page);
				return now.length > 0 && now.join('\n') !== before.join('\n');
			},
			{
				message: '옮긴 뒤 role=status 알림(시안 order-dropped, flows 11 순서 줄)'
			}
		)
		.toBe(true);
}

const center = async (l: Locator) => {
	const b = await l.boundingBox();
	if (!b) throw new Error('상자가 없다');
	return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
};

/** 마우스로 ≡를 누른 채 (to)까지 끌어 놓는다 */
async function mouseDrag(page: Page, from: Locator, to: { x: number; y: number }): Promise<void> {
	const a = await center(from);
	await page.mouse.move(a.x, a.y);
	await page.mouse.down();
	await page.mouse.move(a.x, a.y + 4, { steps: 2 });
	await page.mouse.move(a.x, to.y, { steps: 16 });
	await page.mouse.up();
}

/** 손가락(터치)으로 ≡를 누른 채 (to)까지 끈다. holdMs > 0이면 먼저 그만큼 누르고 있는다. Chromium CDP 터치 */
async function touchDrag(page: Page, from: Locator, to: { x: number; y: number } | null, holdMs = 0): Promise<void> {
	const a = await center(from);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Input.dispatchTouchEvent', {
		type: 'touchStart',
		touchPoints: [{ x: a.x, y: a.y }]
	});
	if (holdMs > 0) await page.waitForTimeout(holdMs);
	if (to) {
		const steps = 16;
		for (let i = 1; i <= steps; i += 1) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: [{ x: a.x, y: a.y + ((to.y - a.y) * i) / steps }]
			});
		}
	}
	await cdp.send('Input.dispatchTouchEvent', {
		type: 'touchEnd',
		touchPoints: []
	});
	await cdp.detach();
}

const overlaps = (
	a: { x: number; y: number; width: number; height: number },
	b: { x: number; y: number; width: number; height: number }
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// --- 시즌 만들기 2단계(작은 세트: 지난날 넷, 오늘 하나, 다가올 날 하나) ---

const [P1, P2, P3, P4, NOW_Q, NEXT_Q] = SMALL_SET.map((x) => x.text) as [string, string, string, string, string, string];
const PAST = [P1, P2, P3, P4];
const ALL_CREATE = [P1, P2, P3, P4, NOW_Q, NEXT_Q];

async function openCreateStep2(page: Page, { edit = true }: { edit?: boolean } = {}): Promise<FakeApi> {
	const api = await installApi(page, { loggedIn: true });
	setYearEndQuestions(api, SMALL_SET);
	await toStep2(page, '연말 회고');
	await expectOrder(page, ALL_CREATE);
	if (edit) await enterEdit(page);
	return api;
}

/** 2단계에서 끝까지 가서 만들기 요청을 보낸다 */
async function finishCreate(page: Page, api: FakeApi): Promise<string[]> {
	await next(page).click();
	await seasonNameField(page).fill('우리 연말');
	await next(page).click();
	await createButton(page).click();
	await expect.poll(() => api.callsTo('POST /seasons').length).toBe(1);
	return beforeOf(lastCreateBody(api)).map((x) => x.text);
}

test.describe('create step 2: question order by handle', () => {
	test('create_has_no_up_down_buttons_and_a_handle_per_question_in_zones_with_two_or_more', async ({ page }) => {
		await openCreateStep2(page);
		await expect(upDownButtons(page), '▲▼ 버튼이 없다(대표 12-17 "위아래 버튼은 없앰", #674)').toHaveCount(0);
		for (const t of PAST) await expect(handle(page, t), `≡: ${t}`).toHaveCount(1);
		// 가정(README #674): 구역에 질문이 하나면 옮길 곳이 없어 ≡가 없다(말풍선 "칸이 1개면 ≡ 없음"과 같게)
		await expect(handle(page, NOW_Q)).toHaveCount(0);
		await expect(handle(page, NEXT_Q)).toHaveCount(0);
		await expect(allHandles(page)).toHaveCount(4);
		// #675: 편집 모드에서는 "+ 질문 더하기"가 없다. 평소 모드에서 더하고 다시 편집 모드로
		await leaveEdit(page);
		await expect(allHandles(page), '#675: 평소 모드에는 ≡ 가 없다').toHaveCount(0);
		await addQuestion(page, '오늘 더한 질문은?', '오늘');
		await enterEdit(page);
		await expect(handle(page, NOW_Q), '오늘 구역이 둘이 되면 ≡가 생긴다').toHaveCount(1);
		await expect(handle(page, '오늘 더한 질문은?')).toHaveCount(1);
	});

	test('create_handle_is_at_least_48px_inside_the_screen_and_does_not_overlap_its_minus', async ({ page }) => {
		await openCreateStep2(page);
		const vw = page.viewportSize()?.width ?? 0;
		for (const t of PAST) {
			const h = await handle(page, t).boundingBox();
			// #675: 편집 모드의 글은 버튼이 아니라 겹침은 같은 줄의 −(누르는 자리)와 본다
			const c = await minus(page, t).boundingBox();
			expect(h, `≡ 상자: ${t}`).not.toBeNull();
			expect(c, `− 상자: ${t}`).not.toBeNull();
			if (!h || !c) continue;
			expect(h.width, '≡ 폭 48 이상(시안 azit-bubble-552 "≡ 48×48")').toBeGreaterThanOrEqual(47.5);
			expect(h.height, '≡ 높이 48 이상').toBeGreaterThanOrEqual(47.5);
			expect(h.x, '≡가 화면 왼쪽 안').toBeGreaterThanOrEqual(0);
			expect(h.x + h.width, '≡가 화면 오른쪽 안').toBeLessThanOrEqual(vw + 0.5);
			expect(overlaps(h, c), '≡와 − 누르는 자리가 겹치지 않는다').toBe(false);
		}
	});

	test('create_pressing_a_question_opens_its_edit_sheet_and_pressing_its_handle_lifts_it_without_a_sheet', async ({
		page
	}) => {
		await openCreateStep2(page, { edit: false });
		await questionCard(page, P2).click();
		await expect(dialog(page), '평소 모드: 질문 누르기 = 고치기 시트(flows 5 화면 순서)').toBeVisible();
		await expect(liftedHandles(page), '질문 누르기는 들지 않는다').toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toHaveCount(0);
		await enterEdit(page);
		await handle(page, P2).click();
		await expect(handle(page, P2), '≡ 누르기 = 들기(aria-pressed, 시안 order-lifted)').toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(dialog(page), '≡ 누르기는 고치기 시트를 열지 않는다').toHaveCount(0);
		await expectOrder(page, ALL_CREATE, '들기만으로는 차례가 바뀌지 않는다');
	});

	test('create_lift_then_press_a_question_in_the_same_zone_moves_it_there_without_a_sheet_and_announces', async ({
		page
	}) => {
		await openCreateStep2(page);
		await handle(page, P4).click();
		const before = await statusTexts(page);
		await rowText(page, P1).click();
		// 들린 줄이 그 줄 자리로 들어가고 나머지는 한 칸씩 밀린다(시안 "누르기만")
		await expectOrder(page, [P4, P1, P2, P3, NOW_Q, NEXT_Q]);
		await expect(dialog(page), '들린 동안 질문 누르기는 놓기이고 고치기 시트가 아니다').toHaveCount(0);
		await expect(liftedHandles(page), '놓은 뒤 들린 것이 없다').toHaveCount(0);
		await expectAnnouncedAfter(page, before);
	});

	test('create_lift_then_press_a_lower_question_puts_it_in_that_place', async ({ page }) => {
		await openCreateStep2(page);
		await handle(page, P1).click();
		await rowText(page, P3).click();
		await expectOrder(page, [P2, P3, P1, P4, NOW_Q, NEXT_Q]);
	});

	test('create_pressing_the_same_handle_again_or_escape_cancels_without_moving', async ({ page }) => {
		await openCreateStep2(page);
		await handle(page, P3).click();
		await expect(handle(page, P3)).toHaveAttribute('aria-pressed', 'true');
		await handle(page, P3).click();
		await expect(liftedHandles(page), '같은 ≡를 다시 누르면 취소').toHaveCount(0);
		await expectOrder(page, ALL_CREATE);
		await handle(page, P3).click();
		await expect(handle(page, P3)).toHaveAttribute('aria-pressed', 'true');
		await page.keyboard.press('Escape');
		await expect(liftedHandles(page), 'Esc는 취소').toHaveCount(0);
		await expectOrder(page, ALL_CREATE);
		// 취소 뒤: 편집 모드의 글 누르기는 아무 일 없다(#675). "완료" 뒤 평소 모드에서 질문 누르기는 다시 고치기 시트
		await rowText(page, P1).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectOrder(page, ALL_CREATE);
		await leaveEdit(page);
		await questionCard(page, P1).click();
		await expect(dialog(page)).toBeVisible();
	});

	test('create_while_lifted_pressing_a_question_in_another_zone_only_cancels_the_lift_without_a_sheet', async ({
		page
	}) => {
		const api = await openCreateStep2(page);
		await handle(page, P1).click();
		await expect(handle(page, P1)).toHaveAttribute('aria-pressed', 'true');
		await rowText(page, NEXT_Q).click();
		// PM 결정(#674 QA 1차): 들린 동안 다른 구역 질문 누르기는 들기만 취소한다. 고치기 시트를 열지 않는다
		await expect(dialog(page), '들린 동안 누름은 고치기 시트를 열지 않는다').toHaveCount(0);
		await expect(liftedHandles(page), '다른 구역 누름 = 들기 취소').toHaveCount(0);
		await expect(handle(page, P1)).toHaveAttribute('aria-pressed', 'false');
		await expectOrder(page, ALL_CREATE, '차례 그대로');
		const sent = lastZones(await finishCreateZones(page, api));
		expect(sent[P1], '구역은 바뀌지 않는다').toBe('past');
	});

	test('create_dragging_the_handle_with_a_mouse_moves_the_question_within_its_zone_and_announces', async ({ page }) => {
		await openCreateStep2(page);
		const before = await statusTexts(page);
		const target = await center(rowText(page, P4));
		await mouseDrag(page, handle(page, P1), {
			x: target.x,
			y: target.box.y + target.box.height * 0.8
		});
		await expectOrder(page, [P2, P3, P4, P1, NOW_Q, NEXT_Q]);
		await expect(dialog(page), '끌기는 고치기 시트를 열지 않는다').toHaveCount(0);
		await expectAnnouncedAfter(page, before);
	});

	test('create_dragging_the_handle_with_a_finger_moves_the_question_within_its_zone', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', '터치 끌기는 Chromium CDP 터치로 흉내 낸다');
		await openCreateStep2(page);
		const target = await center(rowText(page, P1));
		await touchDrag(page, handle(page, P4), {
			x: target.x,
			y: target.box.y + target.box.height * 0.2
		});
		await expectOrder(page, [P4, P1, P2, P3, NOW_Q, NEXT_Q]);
		await expect(dialog(page)).toHaveCount(0);
	});

	test('create_dragging_past_the_zone_edge_keeps_the_question_in_its_zone', async ({ page }) => {
		const api = await openCreateStep2(page);
		const target = await center(rowText(page, NEXT_Q));
		await mouseDrag(page, handle(page, P1), { x: target.x, y: target.y });
		await expect(dialog(page)).toHaveCount(0);
		const order = await screenOrder(page, ALL_CREATE);
		expect(order.slice(4), '구역 밖으로는 놓이지 않는다(flows 5 "끌기는 구역 안에서만")').toEqual([NOW_Q, NEXT_Q]);
		expect([...order.slice(0, 4)].sort()).toEqual([...PAST].sort());
		const sent = lastZones(await finishCreateZones(page, api));
		expect(sent[P1]).toBe('past');
	});

	test('create_long_press_on_the_handle_then_pressing_a_place_moves_it', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', '길게 누르기는 Chromium CDP 터치로 흉내 낸다');
		await openCreateStep2(page);
		// 대표 12-17 "길게 눌러 옮기거나": 400ms 넘게 누른 뒤 떼고, 놓을 자리를 누른다(시안 "길게 누르기")
		await touchDrag(page, handle(page, P3), null, 700);
		await expect(handle(page, P3)).toHaveAttribute('aria-pressed', 'true');
		const place = await center(rowText(page, P1));
		await page.touchscreen.tap(place.x, place.y);
		await expectOrder(page, [P3, P1, P2, P4, NOW_Q, NEXT_Q]);
		await expect(dialog(page)).toHaveCount(0);
	});

	test('create_a_long_press_of_1500ms_on_the_handle_stays_lifted_after_release', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', '길게 누르기는 Chromium CDP 터치로 흉내 낸다');
		await openCreateStep2(page);
		// 오래 누른 뒤 떼도 들린 채 남는다(뒤따르는 click이 들기를 풀지 않는다, #674 QA 1차)
		await touchDrag(page, handle(page, P3), null, 1500);
		await expect(handle(page, P3)).toHaveAttribute('aria-pressed', 'true');
		await page.waitForTimeout(400);
		await expect(handle(page, P3), '뗀 뒤에도 들린 채').toHaveAttribute('aria-pressed', 'true');
		const place = await center(rowText(page, P1));
		await page.touchscreen.tap(place.x, place.y);
		await expectOrder(page, [P3, P1, P2, P4, NOW_Q, NEXT_Q]);
	});

	test('create_arrow_keys_on_a_handle_move_it_one_step_within_its_zone_and_keep_focus', async ({ page }) => {
		await openCreateStep2(page, { edit: false });
		await addQuestion(page, '오늘 더한 질문은?', '오늘');
		await enterEdit(page);
		const NOW2 = '오늘 더한 질문은?';
		const all = [P1, P2, P3, P4, NOW_Q, NOW2, NEXT_Q];
		await expectOrder(page, all);
		await handle(page, P4).focus();
		await page.keyboard.press('ArrowUp');
		await expectOrder(page, [P1, P2, P4, P3, NOW_Q, NOW2, NEXT_Q]);
		await expect(handle(page, P4), '옮긴 뒤에도 초점은 그 질문의 ≡').toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expectOrder(page, all);
		await expect(handle(page, P4)).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expectOrder(page, all, '지난날 맨 아래에서 아래쪽은 오늘 구역으로 넘어가지 않는다');
		await handle(page, NOW_Q).focus();
		await page.keyboard.press('ArrowUp');
		await expectOrder(page, all, '오늘 맨 위에서 위쪽은 지난날 구역으로 넘어가지 않는다');
		await page.keyboard.press('ArrowDown');
		await expectOrder(page, [P1, P2, P3, P4, NOW2, NOW_Q, NEXT_Q]);
		await expect(handle(page, NOW_Q)).toBeFocused();
	});

	test('create_arrow_keys_at_a_zone_edge_change_neither_the_order_nor_the_zone_in_the_request', async ({ page }) => {
		const api = await openCreateStep2(page, { edit: false });
		const NOW2 = '오늘 더한 질문은?';
		await addQuestion(page, NOW2, '오늘');
		await enterEdit(page);
		await handle(page, P4).focus();
		await page.keyboard.press('ArrowDown');
		await handle(page, NOW_Q).focus();
		await page.keyboard.press('ArrowUp');
		await handle(page, NOW2).focus();
		await page.keyboard.press('ArrowDown');
		const sent = await finishCreateZones(page, api);
		// 구역 머리글 아래 자리만 바뀌어도 화면 y 차례는 같을 수 있어 요청의 구역으로 본다
		expect(sent.map((x) => [x.text, x.zone ?? 'present'])).toEqual([
			[P1, 'past'],
			[P2, 'past'],
			[P3, 'past'],
			[P4, 'past'],
			[NOW_Q, 'present'],
			[NOW2, 'present'],
			[NEXT_Q, 'future']
		]);
	});

	test('create_moving_by_keyboard_announces_each_move', async ({ page }) => {
		await openCreateStep2(page);
		const before = await statusTexts(page);
		await handle(page, P2).focus();
		await page.keyboard.press('ArrowDown');
		await expectOrder(page, [P1, P3, P2, P4, NOW_Q, NEXT_Q]);
		await expectAnnouncedAfter(page, before);
		const first = await statusTexts(page);
		await page.keyboard.press('ArrowDown');
		await expectOrder(page, [P1, P3, P4, P2, NOW_Q, NEXT_Q]);
		await expectAnnouncedAfter(page, first);
	});

	test('create_handle_is_reached_by_tab_from_its_minus_before_the_next_row', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', 'WebKit은 기본 설정에서 Tab이 단추를 건너뛴다(azit-bubble README 6)');
		await openCreateStep2(page);
		// #675: 편집 모드 Tab 순서는 − → ≡ → 다음 줄 −(글은 버튼이 아니다)
		await minus(page, P2).focus();
		let reached = false;
		for (let i = 0; i < 3 && !reached; i += 1) {
			await page.keyboard.press('Tab');
			if (await minus(page, P3).evaluate((el) => el === document.activeElement)) break;
			reached = await handle(page, P2).evaluate((el) => el === document.activeElement);
		}
		expect(reached, '− → (Tab) → 그 줄의 ≡, 다음 줄보다 먼저').toBe(true);
	});

	test('create_the_moved_order_is_the_order_in_the_create_request', async ({ page }) => {
		const api = await openCreateStep2(page);
		await handle(page, P4).focus();
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('ArrowUp');
		await expectOrder(page, [P1, P4, P2, P3, NOW_Q, NEXT_Q]);
		expect(await finishCreate(page, api), '끌어 놓은 순서 그대로 저장(flows 5)').toEqual([
			P1,
			P4,
			P2,
			P3,
			NOW_Q,
			NEXT_Q
		]);
	});
});

/** 만들기 요청을 보내고 공개 전 질문의 글 → 구역 */
async function finishCreateZones(page: Page, api: FakeApi): Promise<{ text: string; zone?: string | null }[]> {
	await finishCreate(page, api);
	return beforeOf(lastCreateBody(api));
}
const lastZones = (xs: { text: string; zone?: string | null }[]) =>
	Object.fromEntries(xs.map((x) => [x.text, x.zone ?? 'present'])) as Record<string, string>;

// --- 시즌 관리 → 질문 다듬기 ---

const A = q('지난날 첫 질문은?', 'past');
const B = q('답이 달린 지난날 질문은?', 'past', { has_answers: true });
const C = q('지난날 셋째 질문은?', 'past');
const D = q('오늘 첫 질문은?', 'present');
const E = q('오늘 둘째 질문은?', 'present');
const F = q('하나뿐인 다가올 날 질문은?', 'future');
const G = q('보관한 지난날 질문은?', 'past', { archived: true });
const VISIBLE = [A, B, C, D, E, F].map((x) => x.text);

const seedQuestions = () => [A, B, C, G, D, E, F].map((x) => ({ ...x }));
const questionPatches = (api: FakeApi) => api.callsTo('PATCH /seasons/{id}/questions/{qid}');
/** 가짜 API가 저장한 보이는 공개 전 질문 차례 */
const savedOrder = (api: FakeApi) =>
	[...api.season.questions]
		.filter((x) => x.answer_phase === 'before_reveal' && !x.archived)
		.sort((a, b) => a.position - b.position)
		.map((x) => x.text);

async function openManageQuestions(
	page: Page,
	seed: SeedSeason = {},
	{ edit = true }: { edit?: boolean } = {}
): Promise<FakeApi> {
	const api = await installApi(page, {
		loggedIn: true,
		seasons: [{ questions: seedQuestions(), ...seed }]
	});
	await page.goto(`/i/${api.season.invite_code}/manage`);
	await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
	await manageRow(page, '질문').click();
	await expect(page.getByRole('heading', { name: '질문 목록', exact: true })).toBeVisible();
	if (edit) await enterEdit(page);
	return api;
}

test.describe('manage tidy questions: question order by handle', () => {
	test('manage_has_no_up_down_buttons_and_handles_for_answered_questions_too_but_not_archived_or_lone_ones', async ({
		page
	}) => {
		await openManageQuestions(page);
		await expectOrder(page, VISIBLE);
		await expect(upDownButtons(page), '▲▼ 버튼이 없다(#674)').toHaveCount(0);
		for (const x of [A, B, C, D, E]) await expect(handle(page, x.text), `≡: ${x.text}`).toHaveCount(1);
		// 답이 달린 질문도 끈다(flows 5 12-12 대표). 보관한 질문은 구역 목록에 들지 않는다(계약 #295)
		await expect(handle(page, G.text), '보관한 질문은 ≡ 없음').toHaveCount(0);
		await expect(handle(page, F.text), '가정: 구역에 하나면 ≡ 없음').toHaveCount(0);
	});

	test('manage_handle_is_at_least_48px_and_does_not_overlap_its_minus', async ({ page }) => {
		await openManageQuestions(page);
		const vw = page.viewportSize()?.width ?? 0;
		for (const x of [A, B, D]) {
			const h = await handle(page, x.text).boundingBox();
			const c = await minus(page, x.text).boundingBox();
			expect(h).not.toBeNull();
			expect(c).not.toBeNull();
			if (!h || !c) continue;
			expect(h.width).toBeGreaterThanOrEqual(47.5);
			expect(h.height).toBeGreaterThanOrEqual(47.5);
			expect(h.x + h.width).toBeLessThanOrEqual(vw + 0.5);
			expect(overlaps(h, c)).toBe(false);
		}
	});

	test('manage_pressing_a_question_opens_its_sheet_and_pressing_its_handle_does_not', async ({ page }) => {
		const api = await openManageQuestions(page, {}, { edit: false });
		await questionCard(page, A.text).click();
		await expect(dialog(page)).toBeVisible();
		await expect(liftedHandles(page)).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toHaveCount(0);
		await enterEdit(page);
		await handle(page, A.text).click();
		await expect(handle(page, A.text)).toHaveAttribute('aria-pressed', 'true');
		await expect(dialog(page)).toHaveCount(0);
		expect(questionPatches(api), '들기만으로는 요청이 없다').toHaveLength(0);
	});

	test('manage_moving_by_keyboard_sends_one_patch_with_only_zone_index_for_that_question', async ({ page }) => {
		const api = await openManageQuestions(page);
		const before = await statusTexts(page);
		await handle(page, C.text).focus();
		await page.keyboard.press('ArrowUp');
		await expectOrder(page, [A.text, C.text, B.text, D.text, E.text, F.text]);
		await expect.poll(() => questionPatches(api).length).toBe(1);
		const call = questionPatches(api)[0];
		expect(call?.path).toBe(`/seasons/${api.season.id}/questions/${C.id}`);
		// 계약 #295: 구역 목록(보관한 질문 빼고)에서 1부터 센 자리. 본문은 {zone_index} 하나
		expect(call?.body).toEqual({ zone_index: 2 });
		await expect(handle(page, C.text)).toBeFocused();
		await expectAnnouncedAfter(page, before);
		expect(savedOrder(api)).toEqual([A.text, C.text, B.text, D.text, E.text, F.text]);
	});

	test('manage_lift_then_press_a_place_saves_zone_index_and_the_order_stays_after_reopening', async ({ page }) => {
		const api = await openManageQuestions(page);
		await handle(page, C.text).click();
		await rowText(page, A.text).click();
		await expect(dialog(page)).toHaveCount(0);
		await expectOrder(page, [C.text, A.text, B.text, D.text, E.text, F.text]);
		await expect.poll(() => questionPatches(api).length).toBe(1);
		expect(questionPatches(api)[0]?.body).toEqual({ zone_index: 1 });
		await page.reload();
		await expect(page.getByRole('heading').first()).toBeVisible();
		if (
			await manageRow(page, '질문')
				.isVisible()
				.catch(() => false)
		)
			await manageRow(page, '질문').click();
		await expect(page.getByRole('heading', { name: '질문 목록', exact: true })).toBeVisible();
		await expectOrder(page, [C.text, A.text, B.text, D.text, E.text, F.text], '다시 열어도 옮긴 차례');
	});

	test('manage_mouse_drag_saves_zone_index_and_announces', async ({ page }) => {
		const api = await openManageQuestions(page);
		const before = await statusTexts(page);
		const target = await center(rowText(page, C.text));
		await mouseDrag(page, handle(page, A.text), {
			x: target.x,
			y: target.box.y + target.box.height * 0.8
		});
		await expectOrder(page, [B.text, C.text, A.text, D.text, E.text, F.text]);
		await expect.poll(() => questionPatches(api).length).toBe(1);
		expect(questionPatches(api)[0]?.path).toBe(`/seasons/${api.season.id}/questions/${A.id}`);
		expect(questionPatches(api)[0]?.body).toEqual({ zone_index: 3 });
		await expect(dialog(page)).toHaveCount(0);
		await expectAnnouncedAfter(page, before);
	});

	test('manage_finger_drag_saves_zone_index', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', '터치 끌기는 Chromium CDP 터치로 흉내 낸다');
		const api = await openManageQuestions(page);
		const target = await center(rowText(page, D.text));
		await touchDrag(page, handle(page, E.text), {
			x: target.x,
			y: target.box.y + target.box.height * 0.2
		});
		await expectOrder(page, [A.text, B.text, C.text, E.text, D.text, F.text]);
		await expect.poll(() => questionPatches(api).length).toBe(1);
		expect(questionPatches(api)[0]?.body).toEqual({ zone_index: 1 });
	});

	test('manage_a_long_press_of_1500ms_on_the_handle_stays_lifted_after_release', async ({ page, browserName }) => {
		test.skip(browserName !== 'chromium', '길게 누르기는 Chromium CDP 터치로 흉내 낸다');
		const api = await openManageQuestions(page);
		await touchDrag(page, handle(page, C.text), null, 1500);
		await page.waitForTimeout(400);
		await expect(handle(page, C.text), '뗀 뒤에도 들린 채').toHaveAttribute('aria-pressed', 'true');
		const place = await center(rowText(page, A.text));
		await page.touchscreen.tap(place.x, place.y);
		await expectOrder(page, [C.text, A.text, B.text, D.text, E.text, F.text]);
		await expect.poll(() => questionPatches(api).length).toBe(1);
		expect(questionPatches(api)[0]?.body).toEqual({ zone_index: 1 });
	});

	test('manage_an_answered_question_moves_too', async ({ page }) => {
		const api = await openManageQuestions(page);
		await handle(page, B.text).focus();
		await page.keyboard.press('ArrowDown');
		await expectOrder(page, [A.text, C.text, B.text, D.text, E.text, F.text]);
		await expect.poll(() => questionPatches(api).length).toBe(1);
		expect(questionPatches(api)[0]?.path).toBe(`/seasons/${api.season.id}/questions/${B.id}`);
		expect(questionPatches(api)[0]?.body).toEqual({ zone_index: 3 });
	});

	test('manage_dragging_into_another_zone_never_changes_its_zone', async ({ page }) => {
		const api = await openManageQuestions(page);
		const target = await center(rowText(page, F.text));
		await mouseDrag(page, handle(page, A.text), { x: target.x, y: target.y });
		await expect(dialog(page)).toHaveCount(0);
		await expect.poll(() => screenOrder(page, VISIBLE).then((o) => o.slice(3))).toEqual([D.text, E.text, F.text]);
		for (const c of questionPatches(api)) {
			expect(Object.keys(c.body as object), '구역 바꾸기 요청을 보내지 않는다(구역은 고치기 시트에서만)').toEqual([
				'zone_index'
			]);
		}
		expect(api.season.questions.find((x) => x.id === A.id)?.zone).toBe('past');
		expect(savedOrder(api).slice(3)).toEqual([D.text, E.text, F.text]);
	});

	test('manage_arrow_keys_at_a_zone_edge_send_nothing', async ({ page }) => {
		const api = await openManageQuestions(page);
		await handle(page, C.text).focus();
		await page.keyboard.press('ArrowDown');
		await handle(page, D.text).focus();
		await page.keyboard.press('ArrowUp');
		await handle(page, A.text).focus();
		await page.keyboard.press('ArrowUp');
		await expectOrder(page, VISIBLE);
		await page.waitForTimeout(300);
		expect(questionPatches(api), '구역 끝에서는 요청이 없다').toHaveLength(0);
	});

	test('manage_a_refused_save_shows_a_message_and_returns_to_the_saved_order', async ({ page }) => {
		const api = await openManageQuestions(page);
		api.on('PATCH /seasons/{id}/questions/{qid}', () => ({
			status: 503,
			body: { error: 'unavailable' }
		}));
		await handle(page, C.text).focus();
		await page.keyboard.press('ArrowUp');
		await expect.poll(() => questionPatches(api).length).toBe(1);
		// 가정(README #674): 저장 실패면 화면이 저장된 차례로 돌아가고 한 줄로 알린다(서버와 다른 차례를 보이지 않는다)
		await expectOrder(page, VISIBLE, '저장되지 않은 차례를 남기지 않는다');
		await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first()).toBeVisible();
	});

	const noHandleCases: [string, SeedSeason][] = [
		['after-reveal', { revealAt: '2026-12-01T19:00:00+09:00', others: ['귤껍질'] }],
		['closed', { closed: true, others: ['귤껍질'] }]
	];
	for (const [id, seed] of noHandleCases) {
		test(`manage_has_no_handles_when_order_cannot_change_${id}`, async ({ page }) => {
			// flows 5 분기표: 공개 후·닫힌 시즌은 순서 끌기 없음(Q5-7, Q5-14, Q10-10)
			// #675 Q10-675d 기본값 A: 이 단계에도 "편집"이 있고 편집 모드의 줄은 [−][글], ≡ 없음
			await openManageQuestions(page, seed);
			await expect(page.getByText(A.text, { exact: true }).first()).toBeVisible();
			await expect(minus(page, A.text), '편집 모드의 −').toHaveCount(1);
			await expect(allHandles(page)).toHaveCount(0);
			await expect(upDownButtons(page)).toHaveCount(0);
		});
	}
});
