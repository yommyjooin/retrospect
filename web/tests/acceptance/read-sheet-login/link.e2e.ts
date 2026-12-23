// 공개 후 읽기 시트의 로그인 버튼: 누구에게·언제·어디에·어떤 모양으로 보이는가(이슈 #262, 자리·모양 #459).
// 명세: docs/design/flows/01-entry.md 1-C "공개 후 읽기 시트의 로그인 버튼" 첫 표(자리·모양·두 칸·누가 보나·언제·닫힌 시즌·겹침·
// 로그인 시트를 닫고 돌아옴), ❓Q1-459a 추천 A(스크롤 영역 밖 고정, 두 칸 모두), "고르지 않은 안"(마당 머리 로그인 버튼 없음),
// 07-after-reveal.md "함께하지 않은 사람의 읽기 시트" 로그인 버튼·닫힌 시즌 줄, 문구 docs/content/season-tab-copy.md 6-B·8-A,
// docs/content/read-sheet-459-460-copy.md 5절(글자·이름 그대로, 역할은 버튼). 12-16 대표 원문(#459): "'이미 답을 남겼다면 로그인' 버튼을
// 맨 아래 가운데로 옮겨주고, 주황색으로". 앞 판(#262)의 "맨 위 한 줄 바로 아래 밑줄 글자 링크" 테스트는 이 판으로 바꿨다(README).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { seedsWithoutMe, standardSeeds, q, REVEAL_QUESTION } from '../flow-03/fake-api';
import { exactFoldRow, leaveButton, outsiderTree, peopleTab, questionsTab, readSheet, readTree, writeChip } from '../flow-03/helpers';
import { expectReallyVisible } from '../visible';
import {
	LINK_NAME,
	LINK_TEXT,
	YARD_PATH,
	anyLoginLinkTrace,
	boxOf,
	ensureReadSheet,
	exactly,
	fillsOf,
	installReadSheetApi,
	isOrange,
	loginButton,
	loginSheet,
	markSheetScroller,
	openGuestReadSheet,
	openLoginFromLink,
	outsiderLead,
	settledBox,
	sheetCloseIn,
	sheetSettled,
	type Box
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 처음 온 사람(로그인 안 함). 로그인하면 될 계정은 이 시험에서 쓰지 않는다 */
const GUEST = { seeds: standardSeeds() } as const;

/**
 * 시트 내용이 화면보다 길도록 공개일 질문을 더 둔다(함께하지 않은 사람도 공개일 질문 문장을 본다, 07 "공개일 질문 카드").
 * 글에 숫자가 없다. 마지막 문장으로 "끝까지 스크롤한 뒤 맨 아래 내용"을 찾는다.
 */
const LONG_EXTRA = [
	'한 해 동안 가장 자주 걸었던 길은 어디였나요?',
	'요즘 가장 자주 떠올리는 얼굴은 누구인가요?',
	'이번 겨울에 꼭 먹고 싶은 음식은 무엇인가요?',
	'올해 처음 해 본 일 가운데 기억에 남는 것은 무엇인가요?',
	'가장 오래 붙잡고 있던 물건은 무엇인가요?',
	'다시 가 보고 싶은 장소는 어디인가요?',
	'올해 누군가에게 들은 말 가운데 남은 것은 무엇인가요?',
	'요즘 기다려지는 작은 일은 무엇인가요?',
	'다음 계절에 해 보고 싶은 일은 무엇인가요?',
	'이 시즌을 한 단어로 부른다면 무엇인가요?',
	'올해의 나에게 건네고 싶은 말은 무엇인가요?',
	'맨 아래 공개일 질문, 마지막으로 남기고 싶은 말은 무엇인가요?'
];
const LAST_EXTRA = LONG_EXTRA[LONG_EXTRA.length - 1] ?? '';

/** 공개 전 시즌: 공개 시각이 가짜 시계 NOW(12-26 낮)보다 뒤 */
const NOT_YET_REVEALED = '2026-12-31T19:00:00+09:00';

/** 링크 또는 그 안의 요소에 밑줄이 있는가(text-decoration underline) */
async function hasUnderline(loc: Locator): Promise<boolean> {
	return loc.evaluate((el) => {
		const nodes = [el, ...Array.from(el.querySelectorAll('*'))];
		return nodes.some((n) => getComputedStyle(n).textDecorationLine.includes('underline'));
	});
}

/** 시트가 화면에 보이는 아래 끝(시트 상자 아래 끝과 화면 아래 끝 중 위) */
async function visibleSheetBottom(page: Page): Promise<{ box: Box; bottom: number }> {
	const box = await settledBox(readSheet(page));
	const vh = page.viewportSize()?.height ?? 0;
	return { box, bottom: Math.min(box.bottom, vh) };
}

/** 맨 아래 가운데: 버튼 아래 끝이 시트가 보이는 아래 끝에서 48px 안, 가로 가운데가 시트 가운데에서 2px 안 */
async function expectBottomCenter(page: Page, button: Locator): Promise<void> {
	const b = await settledBox(button);
	const { box: sheet, bottom } = await visibleSheetBottom(page);
	expect(b.bottom, '버튼이 화면 안').toBeLessThanOrEqual(bottom + 1);
	expect(bottom - b.bottom, '버튼이 시트 아래쪽에 붙음(아래 여백 48px 안)').toBeLessThanOrEqual(48);
	const center = (b.left + b.right) / 2;
	const sheetCenter = (sheet.left + sheet.right) / 2;
	expect(Math.abs(center - sheetCenter), '가로 가운데').toBeLessThanOrEqual(2);
}

test.describe('who sees the button (1-C 누가 보나, 언제)', () => {
	test('guest_after_reveal_sees_the_login_button_in_the_questions_only_read_sheet', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button, `읽기 시트 안에 이름 "${LINK_NAME}"인 버튼`).toBeVisible();
		await expect(button).toHaveCount(1);
		await expect(button).toHaveText(exactly(LINK_TEXT));
	});

	test('the_login_entry_is_a_button_not_a_link', async ({ page }) => {
		// 12-16 #459: 글자 링크가 주 버튼이 됐다. 역할이 링크에서 버튼으로 바뀐다(copy 5절)
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await expect(loginButton(readSheet(page))).toBeVisible();
		await expect(page.getByRole('link', { name: LINK_NAME })).toHaveCount(0);
		await expect(page.getByRole('link', { name: /이미 답을 남겼다면/ })).toHaveCount(0);
	});

	test('the_login_button_is_not_an_underlined_text_link', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		expect(await hasUnderline(button), '밑줄 없음').toBe(false);
	});

	test('the_login_button_is_filled_orange', async ({ page }) => {
		// 대표 원문 "주황색으로", 1-C 모양 "주 버튼(강조색 주황)". 버튼 면(요소·자손·::before/::after 중 하나)이 주황이다
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		const fills = await fillsOf(button);
		expect(fills.filter(isOrange), `주황 면이 있다(칠한 색: ${fills.join(' / ') || '없음'})`).not.toEqual([]);
	});

	test('the_login_button_has_the_same_fill_as_the_writer_leave_button', async ({ page }) => {
		// 주 버튼 모양: 같은 시즌 화면의 다른 주 버튼(글쓰기 머리 "남기기", system.md 4절 강조 버튼)과 같은 면 색
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		const mine = (await fillsOf(button)).filter(isOrange);
		await writeChip(page, q(0)).click();
		await expect(leaveButton(page)).toBeVisible();
		const leave = (await fillsOf(leaveButton(page))).filter(isOrange);
		expect(leave, '"남기기"의 주황 면').not.toEqual([]);
		expect(
			mine.some((c) => leave.includes(c)),
			`같은 주황(로그인 ${mine.join('/')}, 남기기 ${leave.join('/')})`
		).toBe(true);
	});

	test('the_login_button_fits_inside_the_screen_width', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		const box = await settledBox(button);
		const width = page.viewportSize()?.width ?? 0;
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(width);
		// 누르는 영역 48px 이상(system.md)
		expect(box.bottom - box.top).toBeGreaterThanOrEqual(48);
	});

	test('logged_in_outsider_read_sheet_has_no_login_button', async ({ page }) => {
		// 1-C "누가 보나": 처음 온 사람(로그인 안 함)만. 로그인한 사람에게는 없다
		await installReadSheetApi(page, { loggedIn: true, seeds: seedsWithoutMe() });
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await ensureReadSheet(page, outsiderTree);
		await expect(outsiderLead(page), '로그인한 함께하지 않은 사람의 질문만 시트').toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
		await peopleTab(page).click();
		await page.waitForTimeout(300);
		await expect(anyLoginLinkTrace(page), '[함께한 사람] 칸에도 없다').toHaveCount(0);
	});

	test('logged_in_participant_read_sheet_has_no_login_button', async ({ page }) => {
		await installReadSheetApi(page, { loggedIn: true, seeds: standardSeeds() });
		await page.goto(YARD_PATH);
		await expect(readTree(page)).toBeVisible();
		await ensureReadSheet(page, readTree);
		// 함께한 사람(나)은 질문 0에 내 답이 있어 접힌 줄 이름이 "{질문}, 내 답 있음"이다(07 "[질문] 칸" 접근성 줄, #714)
		await expect(exactFoldRow(page, q(0), true)).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
		await peopleTab(page).click();
		await page.waitForTimeout(300);
		await expect(anyLoginLinkTrace(page), '[함께한 사람] 칸에도 없다').toHaveCount(0);
	});

	test('logged_in_owner_read_sheet_has_no_login_button', async ({ page }) => {
		await installReadSheetApi(page, { loggedIn: true, viewerIsOwner: true, seeds: seedsWithoutMe() });
		await page.goto(YARD_PATH);
		await expect(readTree(page)).toBeVisible();
		await ensureReadSheet(page, readTree);
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('guest_question_sheet_before_reveal_has_no_login_button', async ({ page }) => {
		// 1-C "언제": 공개 후만. 공개 전 질문 시트에는 없다. 공개 전 로그인 입구는 "남기기" 하나다
		await installReadSheetApi(page, { seeds: seedsWithoutMe(), revealAt: NOT_YET_REVEALED });
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await outsiderTree(page).click({ force: true });
		const sheet = page.getByRole('dialog', { name: '질문에 답하기' });
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('button', { name: `${q(0).text}, 쓰기`, exact: true })).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});

	test('guest_yard_after_reveal_has_no_login_button_outside_the_read_sheet', async ({ page }) => {
		// 1-C "고르지 않은 안": 로그인 전 마당 머리의 "로그인" 버튼(Q1-234e C)은 만들지 않는다. 버튼은 읽기 시트 안에만
		await installReadSheetApi(page, GUEST);
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await page.waitForTimeout(500);
		await expect(page.getByRole('button', { name: /로그인/ })).toHaveCount(0);
		await expect(page.getByRole('link', { name: /로그인/ })).toHaveCount(0);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});
});

test.describe('where the button sits (1-C 자리 12-16 #459, Q1-459a A)', () => {
	test('the_login_button_sits_at_the_bottom_center_of_the_read_sheet', async ({ page }) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		await expectBottomCenter(page, button);
	});

	test('the_login_button_is_seen_without_scrolling_and_nothing_covers_it', async ({ page }) => {
		// 내용이 화면보다 길어도 처음 연 그대로(스크롤하지 않고) 버튼이 보이고 덮이지 않는다
		await installReadSheetApi(page, { ...GUEST, extraRevealQuestions: LONG_EXTRA });
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		await expectReallyVisible(button, { minVisibleShare: 0.95 });
		await expectBottomCenter(page, button);
	});

	test('the_login_button_is_outside_the_scrolling_area', async ({ page }) => {
		// system.md 시트 규칙 "주 버튼은 스크롤 영역 밖 아래 고정"
		await installReadSheetApi(page, { ...GUEST, extraRevealQuestions: LONG_EXTRA });
		await openGuestReadSheet(page);
		await expect(loginButton(readSheet(page))).toBeVisible();
		await expect(readSheet(page).getByText(LONG_EXTRA[0] ?? '', { exact: false }).first()).toBeVisible();
		await sheetSettled(page);
		const scroller = await markSheetScroller(page, readSheet(page));
		await expect(loginButton(scroller), '스크롤되는 영역 안에 버튼이 없다').toHaveCount(0);
	});

	test('the_login_button_stays_put_while_the_sheet_content_scrolls_to_the_end', async ({ page }) => {
		await installReadSheetApi(page, { ...GUEST, extraRevealQuestions: LONG_EXTRA });
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button).toBeVisible();
		await expect(readSheet(page).getByText(LONG_EXTRA[0] ?? '', { exact: false }).first()).toBeVisible();
		await sheetSettled(page);
		const before = await settledBox(button);
		const scroller = await markSheetScroller(page, readSheet(page));
		// 내용 높이가 바뀌는 중이어도 끝에 닿도록 잴 때마다 다시 끝까지 내린다
		await expect
			.poll(
				() =>
					scroller.evaluate((el) => {
						el.scrollTop = el.scrollHeight;
						return el.scrollHeight - el.clientHeight - el.scrollTop;
					}),
				{ message: '스크롤이 끝에 닿는다' }
			)
			.toBeLessThanOrEqual(1);
		expect(await scroller.evaluate((el) => el.scrollTop), '실제로 스크롤했다').toBeGreaterThan(0);
		const after = await settledBox(button);
		expect(Math.abs(after.top - before.top), '스크롤해도 버튼 자리 그대로').toBeLessThanOrEqual(1);
		expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(1);
		await expectReallyVisible(button, { minVisibleShare: 0.95 });
		await expectBottomCenter(page, button);
	});

	test('the_last_question_card_can_scroll_clear_of_the_login_button', async ({ page }) => {
		// 1-C 겹침: 공개일 질문 카드는 스크롤 내용이라 고정 버튼 위에 놓인다. 끝까지 내리면 맨 아래 내용이 버튼에 가리지 않는다
		await installReadSheetApi(page, { ...GUEST, extraRevealQuestions: LONG_EXTRA });
		await openGuestReadSheet(page);
		await expect(loginButton(readSheet(page))).toBeVisible();
		await expect(readSheet(page).getByText(LONG_EXTRA[0] ?? '', { exact: false }).first()).toBeVisible();
		await sheetSettled(page);
		const scroller = await markSheetScroller(page, readSheet(page));
		const last = readSheet(page).getByText(LAST_EXTRA, { exact: false }).first();
		const button = loginButton(readSheet(page));
		// 잴 때마다 다시 끝까지 내린다(내용 높이가 바뀌는 중에 한 번만 내리면 끝에 닿지 않는다)
		await expect
			.poll(
				async () => {
					await scroller.evaluate((el) => {
						el.scrollTop = el.scrollHeight;
					});
					const l = await boxOf(last);
					const b = await boxOf(button);
					return l.bottom - (b.top + 1);
				},
				{ message: '끝까지 내리면 맨 아래 질문 글 아래 끝이 버튼 위 끝보다 위' }
			)
			.toBeLessThanOrEqual(0);
		await expectReallyVisible(last, { minVisibleShare: 0.95 });
		const lastBox = await settledBox(last);
		const buttonBox = await settledBox(button);
		expect(lastBox.bottom, '맨 아래 질문 글이 버튼 위에 있다').toBeLessThanOrEqual(buttonBox.top + 1);
	});

	test('the_login_button_is_on_the_people_tab_too_at_the_same_place', async ({ page }) => {
		// 1-C 두 칸: [질문]·[함께한 사람] 어느 칸을 보든 보인다(고정 자리는 칸 밖이다), Q1-459a A
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		const onQuestions = await settledBox(loginButton(readSheet(page)));
		await peopleTab(page).click();
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
		const button = loginButton(readSheet(page));
		await expect(button, '[함께한 사람] 칸에도 버튼').toBeVisible();
		await expect(button).toHaveCount(1);
		await expectReallyVisible(button, { minVisibleShare: 0.95 });
		const onPeople = await settledBox(button);
		expect(Math.abs(onPeople.top - onQuestions.top), '칸을 바꿔도 같은 자리').toBeLessThanOrEqual(1);
		await expectBottomCenter(page, button);
	});

	test('closed_season_guest_read_sheet_has_the_button_at_the_bottom_center', async ({ page }) => {
		// 1-C "닫힌 시즌": 둔다. 자리는 열린 시즌과 같다(맨 아래 가운데). 07 "닫힌 시즌": "쓰기" 없음, 로그인 버튼은 있다
		await installReadSheetApi(page, { ...GUEST, closed: true });
		await openGuestReadSheet(page);
		const button = loginButton(readSheet(page));
		await expect(button, '닫힌 시즌에도 버튼').toBeVisible();
		await expect(button).toHaveText(exactly(LINK_TEXT));
		for (const x of [q(0), q(1), q(2), REVEAL_QUESTION]) {
			await expect(readSheet(page).getByText(x.text, { exact: false }).first(), x.text).toBeVisible();
		}
		await expectBottomCenter(page, button);
		await expect(writeChip(page, q(0)), '닫힌 시즌은 쓰기 없음').toHaveCount(0);
	});

	test('closed_season_logged_in_outsider_read_sheet_has_no_button', async ({ page }) => {
		await installReadSheetApi(page, { loggedIn: true, seeds: seedsWithoutMe(), closed: true });
		await page.goto(YARD_PATH);
		await expect(outsiderTree(page)).toBeVisible();
		await ensureReadSheet(page, outsiderTree);
		await expect(readSheet(page).getByText(q(0).text).first()).toBeVisible();
		await page.waitForTimeout(500);
		await expect(anyLoginLinkTrace(page)).toHaveCount(0);
	});
});

test.describe('coming back from the login sheet (1-C 로그인 시트를 닫고 돌아옴)', () => {
	test('closing_the_login_sheet_opened_on_the_people_tab_keeps_that_tab_and_the_button_at_the_bottom', async ({
		page
	}) => {
		await installReadSheetApi(page, GUEST);
		await openGuestReadSheet(page);
		await peopleTab(page).click();
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
		const before = await settledBox(loginButton(readSheet(page)));
		await openLoginFromLink(page);
		await sheetCloseIn(loginSheet(page)).click();
		await expect(loginSheet(page)).toHaveCount(0);
		await expect(readSheet(page)).toBeVisible();
		await expect(peopleTab(page), '같은 칸').toHaveAttribute('aria-selected', 'true');
		await expect(questionsTab(page)).toHaveAttribute('aria-selected', 'false');
		const after = await settledBox(loginButton(readSheet(page)));
		expect(Math.abs(after.top - before.top), '버튼은 그대로 맨 아래').toBeLessThanOrEqual(1);
	});

	test('closing_the_login_sheet_keeps_the_scroll_position_of_the_read_sheet', async ({ page }) => {
		await installReadSheetApi(page, { ...GUEST, extraRevealQuestions: LONG_EXTRA });
		await openGuestReadSheet(page);
		await expect(readSheet(page).getByText(LONG_EXTRA[0] ?? '', { exact: false }).first()).toBeVisible();
		await sheetSettled(page);
		const scroller = await markSheetScroller(page, readSheet(page));
		await scroller.evaluate((el) => {
			el.scrollTop = el.scrollHeight;
		});
		await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
		const top = await scroller.evaluate((el) => el.scrollTop);
		await openLoginFromLink(page);
		await sheetCloseIn(loginSheet(page)).click();
		await expect(loginSheet(page)).toHaveCount(0);
		await expect(readSheet(page)).toBeVisible();
		await expect
			.poll(() => page.locator('[data-rsl-scroller="1"]').evaluate((el) => el.scrollTop), {
				message: '같은 스크롤 자리'
			})
			.toBeGreaterThanOrEqual(top - 2);
	});
});
