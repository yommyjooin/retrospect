// 읽기 시트 [함께한 사람] 칸: 사람 줄을 누르면 그 줄 바로 아래에 그 사람의 답 목록이 펼쳐진다(이슈 #460).
// 명세: docs/design/flows/07-after-reveal.md "[함께한 사람] 칸: 사람 아래 답 목록"(세 표·서버·페이지·접근성·숨기는 것), "누르는 곳 → 결과"
// ([함께한 사람] 사람 줄·펼친 답 줄·내 줄 × 내 답 없음), ❓Q7-460a 추천 B(질문 두 줄 + 답 미리보기 두 줄 + 날짜, 누르면 사람별 넘겨보기를 그 답부터),
// ❓Q7-460b 추천 A(여럿 펼침, 처음엔 모두 접힘), 문구 docs/content/read-sheet-459-460-copy.md 1·2·3·4절. 대표 결정 12-16(#460) "사람 아래 답 목록 펼침 (추천)".
// 가짜 API는 흐름 03 ①(../flow-03/fake-api.ts, 시계 NOW 12-26 낮, 공개 12-25 19:00)의 것을 쓴다. 계약 변경 없음.
import { expect, test, type Page } from '@playwright/test';
import {
	BODY,
	FIFTEEN,
	ME,
	OWNER,
	PRIVATE_BODIES_OF_OTHERS,
	REVEAL_QUESTION,
	fifteenSeeds,
	installApi,
	q,
	seedsWithoutMe,
	standardSeeds,
	type Seed
} from '../flow-03/fake-api';
import {
	openReadSheet,
	openYard,
	peopleTab,
	personAnswerLine,
	personPanel,
	personAnswerLines,
	personRow,
	personRows,
	questionsTab,
	readSheet,
	unfoldPerson,
	wholeDom,
	exactFoldRow
} from '../flow-03/helpers';
import { expectAt, flipBack, prevAnswer } from '../flow-03-flip/helpers';
import { withMyPrivate } from '../flow-03-flip/scenarios';
import { installAfter } from '../closed-season/helpers';
import { expectReallyVisible } from '../visible';
import { animationsSettled, settledBox } from '../read-sheet-login/helpers';
import {
	ANSWERS_FAILED,
	EMPTY_MINE_LINE,
	NO_ANSWERS_YET,
	PRIVATE_TAG,
	RETRY,
	WRITE_FROM_EMPTY,
	answerLineName,
	comesBefore,
	exactPersonRow,
	lineNames,
	panelSitsBelow,
	toPeopleTab,
	visibleLines
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 기본 시즌의 답 날짜(서울, 같은 해) */
const DAY = {
	skyQ0: '12월 1일', // 2026-12-01T14:59:59Z
	skyQ2: '12월 7일', // 2026-12-07T01:00:00Z
	garamQ0: '12월 2일', // 2026-12-01T15:00:00Z
	garamQ1: '12월 4일', // 2026-12-04T01:00:00Z
	meQ0: '12월 2일', // 2026-12-02T01:00:00Z
	meQ1: '12월 3일' // 2026-12-03T02:00:00Z
} as const;

/** 다온이 공개일 질문 → 질문 2 → 질문 0 순으로 남긴 시즌(서버 순서가 질문 순서와 거꾸로) */
const DAON_REVEAL_BODY = '다온이 공개일에 남긴 마음';
const DAON_Q2_BODY = '다온은 바느질을 배우고 싶어요';
const DAON_Q0_BODY = '다온이 늦게 남긴 웃음 이야기';
function daonReversedSeeds(): Seed[] {
	return [
		...standardSeeds().filter((s) => s.by !== '다온'),
		{ by: '다온', q: 'reveal', body: DAON_REVEAL_BODY, at: '2026-12-25T10:30:00Z' },
		{ by: '다온', q: 2, body: DAON_Q2_BODY, at: '2026-12-26T01:00:00Z' },
		{ by: '다온', q: 1, body: BODY.daonQ1, at: '2026-12-26T01:30:00Z' },
		{ by: '다온', q: 0, body: DAON_Q0_BODY, at: '2026-12-26T02:00:00Z' }
	];
}

/** 사람 줄을 담고 세로로 스크롤되는 가장 가까운 조상의 scrollTop(없으면 -1) */
async function scrollTopAbove(page: Page, nickname: string): Promise<number> {
	return personRow(page, nickname).evaluate((el) => {
		for (let n = el.parentElement; n; n = n.parentElement) {
			const s = getComputedStyle(n);
			if (/(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n.scrollTop;
		}
		return -1;
	});
}

/** [함께한 사람] 칸을 끝까지 내린다(잴 때마다 다시 내림). 내린 scrollTop을 준다 */
async function scrollPeopleToEnd(page: Page, nickname: string): Promise<number> {
	await animationsSettled(readSheet(page));
	await expect
		.poll(
			() =>
				personRow(page, nickname).evaluate((el) => {
					for (let n = el.parentElement; n; n = n.parentElement) {
						const s = getComputedStyle(n);
						if (/(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) {
							n.scrollTop = n.scrollHeight;
							return n.scrollHeight - n.clientHeight - n.scrollTop;
						}
					}
					return Number.POSITIVE_INFINITY;
				}),
			{ message: '[함께한 사람] 칸이 스크롤되고 끝에 닿는다' }
		)
		.toBeLessThanOrEqual(1);
	return scrollTopAbove(page, nickname);
}

async function openPeopleTab(page: Page): Promise<void> {
	await openYard(page);
	await openReadSheet(page);
	await toPeopleTab(page);
}

test.describe('people rows unfold in place (07 [함께한 사람] 칸, 12-16 #460)', () => {
	test('every_person_row_starts_folded', async ({ page }) => {
		await installApi(page);
		await openPeopleTab(page);
		const rows = personRows(page);
		const n = await rows.count();
		expect(n).toBeGreaterThan(1);
		for (let i = 0; i < n; i += 1) await expect(rows.nth(i)).toHaveAttribute('aria-expanded', 'false');
		await expect(personAnswerLines(readSheet(page))).toHaveCount(0);
	});

	test('person_row_screen_reader_name_is_nickname_and_answer_list', async ({ page }) => {
		// copy 1-A: "{닉네임}[(나)], 답 목록". 앞 판 "…, 답 넘겨 읽기"는 없다
		await installApi(page);
		await openPeopleTab(page);
		await expect(exactPersonRow(page, ME, true)).toBeVisible();
		for (const name of ['가람', '하늘', OWNER]) await expect(exactPersonRow(page, name)).toBeVisible();
		await expect(readSheet(page).getByRole('button', { name: /답 넘겨 읽기$/ })).toHaveCount(0);
	});

	test('tapping_a_person_row_unfolds_that_persons_answers_right_below_the_row_without_opening_a_flip', async ({
		page
	}) => {
		await installApi(page);
		await openPeopleTab(page);
		const row = personRow(page, '가람');
		const panel = await unfoldPerson(page, '가람');
		await expect(flipBack(page), '넘겨보기가 열리지 않는다').toHaveCount(0);
		await expect(readSheet(page)).toBeVisible();
		await expect(personAnswerLines(panel)).toHaveCount(2);
		// 그 줄 바로 아래: 문서 순서 가람 줄 → 목록 → 다음 사람(눈오리) 줄, 화면에서도 위아래로
		const next = personRow(page, '눈오리');
		expect(await comesBefore(row, panel), '가람 줄 → 목록').toBe(true);
		expect(await comesBefore(panel, next), '목록 → 눈오리 줄').toBe(true);
		expect(await panelSitsBelow(row, panel), '목록은 가람 줄 아래').toBe(true);
		expect(await panelSitsBelow(panel, next), '눈오리 줄은 목록 아래').toBe(true);
	});

	test('unfolded_lines_show_question_answer_preview_and_date_in_question_order', async ({ page }) => {
		// Q7-460a B: 질문 + 답 미리보기 + 날짜. 이름 "{질문}, {날짜}, 넘겨 읽기"(copy 2)
		await installApi(page);
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, '하늘');
		expect(await lineNames(panel)).toEqual([
			answerLineName(q(0).text, DAY.skyQ0),
			answerLineName(q(2).text, DAY.skyQ2)
		]);
		const first = personAnswerLine(panel, q(0));
		await expect(first).toContainText(q(0).text);
		await expect(first).toContainText(BODY.skyQ0);
		await expect(first).toContainText(DAY.skyQ0);
		const second = personAnswerLine(panel, q(2));
		await expect(second).toContainText(q(2).text);
		await expect(second).toContainText(BODY.skyQ2);
		await expect(second).toContainText(DAY.skyQ2);
	});

	test('unfolded_lines_follow_the_question_tab_order_not_the_server_order', async ({ page }) => {
		// 답 줄 순서: 공개 전 질문(position) → 공개일 질문. 다온은 공개일 질문 → 질문 2 → 질문 1 → 질문 0 순으로 남겼다
		await installApi(page, { seeds: daonReversedSeeds() });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, '다온');
		const names = await lineNames(panel);
		expect(names.map((n) => n.split(',')[0])).toEqual([q(0).text, q(1).text, q(2).text, REVEAL_QUESTION.text]);
	});

	test('unfolded_lines_have_no_face_or_nickname_and_no_write_or_my_answer_chips', async ({ page }) => {
		// 답 줄에 얼굴·닉네임 없음(바로 위 사람 줄에 있다). "쓰기"/"내 답" 칩은 펼친 목록에 없다(내 답 고치기는 [질문] 칸에서)
		await installApi(page);
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, ME);
		const buttons = panel.getByRole('button');
		await expect(buttons).toHaveCount(await personAnswerLines(panel).count());
		await expect(panel.getByRole('button', { name: /내 답|쓰기/ })).toHaveCount(0);
		for (const line of await visibleLines(panel)) expect(line).not.toContain(ME);
	});

	test('tapping_the_row_again_folds_it', async ({ page }) => {
		await installApi(page);
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, '하늘');
		await expect(personAnswerLines(panel).first()).toBeVisible();
		await personRow(page, '하늘').click();
		await expect(personRow(page, '하늘')).toHaveAttribute('aria-expanded', 'false');
		await expect(personAnswerLines(readSheet(page))).toHaveCount(0);
		await expect(readSheet(page).getByText(BODY.skyQ2).filter({ visible: true })).toHaveCount(0);
	});

	test('several_people_can_be_unfolded_at_once', async ({ page }) => {
		// Q7-460b A: 한 사람을 펼쳐도 다른 사람은 그대로다
		await installApi(page);
		await openPeopleTab(page);
		const garam = await unfoldPerson(page, '가람');
		const sky = await unfoldPerson(page, '하늘');
		await expect(personRow(page, '가람')).toHaveAttribute('aria-expanded', 'true');
		await expect(personRow(page, '하늘')).toHaveAttribute('aria-expanded', 'true');
		await expect(garam.getByText(BODY.garamQ1)).toBeVisible();
		await expect(sky.getByText(BODY.skyQ2)).toBeVisible();
		expect(await lineNames(garam)).toEqual([
			answerLineName(q(0).text, DAY.garamQ0),
			answerLineName(q(1).text, DAY.garamQ1)
		]);
	});

	test('person_rows_and_unfolded_lists_show_no_answer_counts', async ({ page }) => {
		// 원칙(숫자 비교 없음): 사람 줄에도 펼친 목록에도 답 개수가 없다. 날짜 글자만 숫자다
		await installApi(page);
		await openPeopleTab(page);
		for (const name of [ME, '가람', '하늘', '눈오리', '다온', OWNER]) await unfoldPerson(page, name);
		const rows = personRows(page);
		const n = await rows.count();
		for (let i = 0; i < n; i += 1) {
			const label = (await rows.nth(i).getAttribute('aria-label')) ?? '';
			expect(label, '사람 줄 이름').not.toMatch(/[0-9０-９]/);
			expect(await rows.nth(i).innerText(), '사람 줄 글').not.toMatch(/[0-9０-９]/);
		}
		const text = (await readSheet(page).innerText()).replace(/(\d{4}년\s*)?\d{1,2}월\s*\d{1,2}일/g, '');
		expect(text).not.toMatch(/[0-9０-９]/);
		expect(text).not.toMatch(/개의 답|답 \S*개/);
	});
});

test.describe('empty rows (07 펼친 사람 × 상태)', () => {
	test('an_answerless_owners_row_unfolds_to_the_no_answers_yet_line_without_a_button', async ({ page }) => {
		// 남 × 공개된 답 없음: 한 줄 "아직 남겨 둔 답이 없어요". 버튼 없음
		await installApi(page);
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, OWNER);
		await expect(panel.getByText(NO_ANSWERS_YET, { exact: true })).toBeVisible();
		await expectReallyVisible(panel.getByText(NO_ANSWERS_YET, { exact: true }));
		await expect(panel.getByRole('button')).toHaveCount(0);
		await expect(panel.getByText(EMPTY_MINE_LINE)).toHaveCount(0);
		await expect(flipBack(page)).toHaveCount(0);
	});

	test('my_row_without_answers_in_an_open_season_shows_the_line_the_sentence_and_the_write_button', async ({
		page
	}) => {
		// 나 × 내 답 없음 × 열린 시즌(답 없는 시즌 주인): 제목 / 문장 / [질문 보고 쓰기](보조 버튼)
		await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, ME);
		await expect(panel.getByText(NO_ANSWERS_YET, { exact: true })).toBeVisible();
		await expect(panel.getByText(EMPTY_MINE_LINE, { exact: true })).toBeVisible();
		const write = panel.getByRole('button', { name: WRITE_FROM_EMPTY, exact: true });
		await expect(write).toBeVisible();
		await expect(panel.getByRole('button')).toHaveCount(1);
		await expect(flipBack(page)).toHaveCount(0);
	});

	test('write_from_my_empty_row_switches_to_the_questions_tab_and_keeps_the_sheet_open', async ({ page }) => {
		// 누르면 시트가 [질문] 칸으로 바뀐다(시트는 닫지 않는다)
		await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, ME);
		await panel.getByRole('button', { name: WRITE_FROM_EMPTY, exact: true }).click();
		await expect(readSheet(page)).toBeVisible();
		await expect(questionsTab(page)).toHaveAttribute('aria-selected', 'true');
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'false');
		// #714: 칩 대신 줄 이름(내 답 없음 = 질문 글 그대로)
		await expect(exactFoldRow(page, q(0), false)).toBeVisible();
		await expect(flipBack(page)).toHaveCount(0);
	});

	test('my_empty_row_in_a_closed_season_shows_only_the_no_answers_yet_line', async ({ page }) => {
		// 나 × 내 답 없음 × 닫힌 시즌(#427에서 따름): 한 줄만. 문장·[질문 보고 쓰기] 없음
		await installAfter(page, { closed: true, viewerIsOwner: true, seeds: seedsWithoutMe() });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, ME);
		await expect(panel.getByText(NO_ANSWERS_YET, { exact: true })).toBeVisible();
		expect(await visibleLines(panel)).toEqual([NO_ANSWERS_YET]);
		await expect(panel.getByRole('button')).toHaveCount(0);
		await expect(page.getByText(EMPTY_MINE_LINE)).toHaveCount(0);
		await expect(page.getByRole('button', { name: WRITE_FROM_EMPTY })).toHaveCount(0);
	});

	test('in_an_open_season_my_empty_row_is_not_cut_to_one_line', async ({ page }) => {
		// 반례: 닫힌 시즌의 한 줄 규칙을 모든 시즌에 적용하면 실패한다
		await installAfter(page, { closed: false, viewerIsOwner: true, seeds: seedsWithoutMe() });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, ME);
		await expect(panel.getByText(EMPTY_MINE_LINE, { exact: true })).toBeVisible();
		await expect(panel.getByRole('button', { name: WRITE_FROM_EMPTY, exact: true })).toBeVisible();
	});

	test('closed_season_rows_unfold_like_an_open_season', async ({ page }) => {
		// 닫힌 시즌(사람 모두): 펼침은 열린 시즌과 같다
		await installAfter(page, { closed: true });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, '가람');
		expect(await lineNames(panel)).toEqual([
			answerLineName(q(0).text, DAY.garamQ0),
			answerLineName(q(1).text, DAY.garamQ1)
		]);
	});
});

test.describe('private answers in unfolded rows (07 나 × 보이는 답 있음)', () => {
	test('my_private_answer_is_in_my_row_in_question_order_with_the_private_label', async ({ page }) => {
		await installApi(page, { seeds: withMyPrivate(1) });
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, ME);
		expect(await lineNames(panel)).toEqual([
			answerLineName(q(0).text, DAY.meQ0),
			answerLineName(q(1).text, DAY.meQ1, true)
		]);
		const privateLine = personAnswerLine(panel, q(1));
		await expect(privateLine.getByText(PRIVATE_TAG, { exact: true })).toBeVisible();
		await expect(privateLine).toContainText(BODY.meQ1);
		await expect(personAnswerLine(panel, q(0)).getByText(PRIVATE_TAG)).toHaveCount(0);
	});

	test('other_peoples_rows_never_show_a_private_label_or_private_bodies', async ({ page }) => {
		// 남의 나만 보는 답은 서버가 행째 주지 않아 남의 줄에 나올 수 없다(몽글은 함께한 사람도 아니다)
		await installApi(page);
		await openPeopleTab(page);
		for (const name of ['가람', '눈오리', '다온', '하늘']) {
			const panel = await unfoldPerson(page, name);
			await expect(panel.getByText(PRIVATE_TAG)).toHaveCount(0);
		}
		await expect(personRow(page, '몽글')).toHaveCount(0);
		const dom = await wholeDom(page);
		for (const body of PRIVATE_BODIES_OF_OTHERS) expect(dom).not.toContain(body);
	});
});

test.describe('opening the person flip from an unfolded line (Q7-460a B)', () => {
	test('tapping_an_unfolded_answer_line_opens_the_person_flip_at_that_answer', async ({ page }) => {
		await installApi(page);
		await openPeopleTab(page);
		const panel = await unfoldPerson(page, '하늘');
		await personAnswerLine(panel, q(2)).click();
		await expect(flipBack(page)).toBeVisible();
		await expectAt(page, '하늘', q(2));
		// 그 사람의 다른 답은 ←/→로: 같은 질문 순서
		await prevAnswer(page).click();
		await expectAt(page, '하늘', q(0));
	});

	test('back_from_that_flip_returns_to_the_people_tab_with_unfolded_rows_kept', async ({ page }) => {
		// ← = 시트(펼친 채). 펼친 사람·칸 그대로
		await installApi(page);
		await openPeopleTab(page);
		await unfoldPerson(page, '가람');
		const sky = await unfoldPerson(page, '하늘');
		await personAnswerLine(sky, q(0)).click();
		await expectAt(page, '하늘', q(0));
		await flipBack(page).click();
		await expect(flipBack(page)).toBeHidden();
		await expect(readSheet(page)).toBeVisible();
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
		await expect(personRow(page, '가람')).toHaveAttribute('aria-expanded', 'true');
		await expect(personRow(page, '하늘')).toHaveAttribute('aria-expanded', 'true');
		await expect((await personPanel(page, '가람')).getByText(BODY.garamQ1)).toBeVisible();
		await expect((await personPanel(page, '하늘')).getByText(BODY.skyQ2)).toBeVisible();
	});

	test('back_from_that_flip_keeps_the_people_tab_scroll_position', async ({ page }) => {
		// 07 누르는 곳 → 결과 "넘겨보기에서 ←": 펼친 사람·스크롤 자리 그대로. 15명이라 [함께한 사람] 칸이 스크롤된다
		await installApi(page, { seeds: fifteenSeeds() });
		await openPeopleTab(page);
		const last = FIFTEEN[FIFTEEN.length - 1] ?? '';
		const panel = await unfoldPerson(page, last);
		const scrolled = await scrollPeopleToEnd(page, last);
		expect(scrolled, '[함께한 사람] 칸이 실제로 스크롤됐다').toBeGreaterThan(0);
		const row = personRow(page, last);
		const before = await settledBox(row);
		await personAnswerLine(panel, REVEAL_QUESTION).click();
		await expectAt(page, last, REVEAL_QUESTION);
		await flipBack(page).click();
		await expect(flipBack(page)).toBeHidden();
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
		await expect(row).toHaveAttribute('aria-expanded', 'true');
		const after = await settledBox(row);
		expect(Math.abs(after.top - before.top), `${last} 줄이 화면에서 같은 자리`).toBeLessThanOrEqual(2);
		expect(await scrollTopAbove(page, last), '스크롤 자리 그대로').toBeGreaterThanOrEqual(scrolled - 2);
	});

	test('each_person_row_aria_controls_points_to_its_own_unfolded_list', async ({ page }) => {
		// 07 접근성 "aria-controls = 펼친 목록". 가리키는 요소가 하나이고, 그 사람의 답만 담는다
		await installApi(page);
		await openPeopleTab(page);
		await unfoldPerson(page, '가람');
		await unfoldPerson(page, '하늘');
		const garamId = await personRow(page, '가람').getAttribute('aria-controls');
		const skyId = await personRow(page, '하늘').getAttribute('aria-controls');
		expect(garamId, '가람 줄 aria-controls').toBeTruthy();
		expect(skyId, '하늘 줄 aria-controls').toBeTruthy();
		expect(garamId).not.toBe(skyId);
		const garam = page.locator(`[id="${garamId ?? ''}"]`);
		const sky = page.locator(`[id="${skyId ?? ''}"]`);
		await expect(garam).toHaveCount(1);
		await expect(sky).toHaveCount(1);
		await expect(personAnswerLines(garam)).toHaveCount(2);
		await expect(garam.getByText(BODY.garamQ1)).toBeVisible();
		await expect(garam.getByText(BODY.skyQ2)).toHaveCount(0);
		await expect(sky.getByText(BODY.skyQ2)).toBeVisible();
		await expect(sky.getByText(BODY.garamQ1)).toHaveCount(0);
	});

	test('escape_from_that_flip_also_keeps_the_unfolded_rows', async ({ page }) => {
		await installApi(page);
		await openPeopleTab(page);
		const garam = await unfoldPerson(page, '가람');
		await personAnswerLine(garam, q(1)).click();
		await expectAt(page, '가람', q(1));
		await page.keyboard.press('Escape');
		await expect(flipBack(page)).toBeHidden();
		await expect(peopleTab(page)).toHaveAttribute('aria-selected', 'true');
		await expect(personRow(page, '가람')).toHaveAttribute('aria-expanded', 'true');
	});
});

test.describe('loading the unfolded list (07 불러오기 × 펼침)', () => {
	for (const kind of ['server-error', 'network-cut'] as const) {
		test(`answers_failure_shows_the_line_and_retry_in_the_unfolded_place_and_retry_loads_${kind}`, async ({
			page
		}) => {
			const api = await installApi(page);
			let broken = true;
			api.on('GET /invites/{code}/answers', () =>
				broken
					? kind === 'server-error'
						? { status: 500, body: { error: 'unavailable' } }
						: { status: 0, abort: true }
					: undefined
			);
			await openPeopleTab(page);
			// 사람 목록은 보인다(시즌 요약에서 따로 온다)
			await expect(exactPersonRow(page, '하늘')).toBeVisible();
			const panel = await unfoldPerson(page, '하늘');
			await expect(panel.getByText(ANSWERS_FAILED, { exact: true })).toBeVisible();
			const retry = panel.getByRole('button', { name: RETRY, exact: true });
			await expect(retry).toBeVisible();
			await expect(personAnswerLines(panel)).toHaveCount(0);
			const before = api.callsTo('GET /invites/{code}/answers').length;
			broken = false;
			await retry.click();
			await expect.poll(() => api.callsTo('GET /invites/{code}/answers').length).toBeGreaterThan(before);
			const again = await unfoldPerson(page, '하늘');
			expect(await lineNames(again)).toEqual([
				answerLineName(q(0).text, DAY.skyQ0),
				answerLineName(q(2).text, DAY.skyQ2)
			]);
			await expect(readSheet(page).getByText(ANSWERS_FAILED)).toHaveCount(0);
		});
	}

	test('the_unfolded_list_waits_for_every_answer_page', async ({ page }) => {
		// 답 60개(한 페이지 50개를 넘는다). 하람의 공개일 질문 답은 둘째 페이지에 있다. 일부만 그리면 빠져 보인다
		await installApi(page, { seeds: fifteenSeeds() });
		await openPeopleTab(page);
		const last = FIFTEEN[FIFTEEN.length - 1] ?? '';
		const panel = await unfoldPerson(page, last);
		const names = await lineNames(panel);
		expect(names.map((n) => n.split(',')[0])).toEqual([q(0).text, q(1).text, q(2).text, REVEAL_QUESTION.text]);
		await expect(panel.getByText(`${last}의 공개일 답`)).toBeVisible();
	});
});
