// 남의 아지트 시즌 안 화면: 답마다 그 답의 한마디 보기(#511).
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 자리 표("시즌 안 화면": 그 답의 한마디(쓴 사람 아이콘·닉네임·날짜),
// "한마디 불러오기": 마당 읽기 시트와 같은 방법(#495 계약), "한마디 순서": 최신순), 경계 표("숨긴 한마디": 답 주인 O와 쓴 사람에게만),
// docs/design/flows/07-after-reveal.md "최소 범위 [12/25]" "쓰는 곳과 보이는 것"(남의 카드 × 한마디 없음: 문장 없음, 한마디 한 줄의 모양,
// 내가 쓴 한마디 "(나)"·지우기), "화면 상태"(불러오는 중: 답은 보인다), "서버가 내려주는 것과 숨기는 것",
// 계약 contracts/comments.md GET /answers/{answer_id}/comments(최신순: created_at 내림차순, 같으면 id 내림차순).
// 12-17 대표 원문: "남의 아지트에서 그 사람 답 볼 때, 거기서 바로 한마디 쓸 수 있게 한다. 이건 12/25 이전."
import { randomUUID } from 'node:crypto';
import fc from 'fast-check';
import { expect, test } from '@playwright/test';
import { sortComments, type StoredComment } from '../hanmadi/comment-rules';
import { GET_COMMENTS } from '../hanmadi/fake-comments';
import { MY_PLACEHOLDER, SHOW_HIDDEN, deleteIn, hideIn, meMark, unhideIn } from '../hanmadi/helpers';
import { AT_EARLY_26, AT_LATE_25, AT_NOON_26, C, othersOnGaram, withMineOnGaram } from '../hanmadi/scenarios';
import {
	BODY,
	HIDDEN_BY_OWNER,
	ME,
	O,
	O_SEASON,
	Q1_NEW,
	Q1_OLD,
	answerArticle,
	bodiesOf,
	hiddenOthersOnGaramQ0,
	itemIn,
	itemTextsIn,
	itemsIn,
	listIn,
	onGaramQ1,
	openAzitSeason,
	q,
	seoulDay
} from './helpers';
import { installAzitHanmadi } from './fake';

// #568 acceptance-change(12-19 대표 U1): 시즌 안 화면 목록에는 한마디 목록·입력 줄·답마다 "다시 시도하기"가 없다(목록 카드 + 한 장 화면).
// 이 파일은 앞 판(답 article 안의 한마디)을 본다. 새 규칙은 ../season-view/(목록 카드·한 장·부르는 때·실패 줄)와 이 폴더 request-results·parity-results(한 장 화면)가 본다.
test.skip(true, '#568: 시즌 안 목록에서 한마디가 한 장 화면으로 옮겼다(../season-view)');

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('each owner answer shows its own comments', () => {
	test('each_owner_answer_shows_its_comments_with_nickname_body_and_seoul_date', async ({ page }) => {
		await openAzitSeason(page, [...othersOnGaram(), ...onGaramQ1()]);
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(2);
		const t0 = await itemTextsIn(a0);
		expect(t0[0]).toContain('눈오리');
		expect(t0[0]).toContain(C.duckOnGaram);
		expect(t0[0]).toContain(seoulDay(AT_EARLY_26));
		expect(t0[1]).toContain('하늘');
		expect(t0[1]).toContain(C.skyOnGaram);
		// 서울 날짜 경계: 12-25 23:59:59 서울은 "12월 25일"
		expect(t0[1]).toContain(seoulDay(AT_LATE_25));
		const a1 = answerArticle(page, q(1));
		await expect(a1).toContainText(BODY.garamQ1);
		await expect(itemsIn(a1)).toHaveCount(2);
	});

	test('comments_of_one_answer_do_not_show_under_the_other_answer', async ({ page }) => {
		await openAzitSeason(page, [...othersOnGaram(), ...onGaramQ1()]);
		const a0 = answerArticle(page, q(0));
		const a1 = answerArticle(page, q(1));
		await expect(itemsIn(a0)).toHaveCount(2);
		await expect(itemsIn(a1)).toHaveCount(2);
		await expect(a0).not.toContainText(Q1_OLD);
		await expect(a0).not.toContainText(Q1_NEW);
		await expect(a1).not.toContainText(C.skyOnGaram);
		await expect(a1).not.toContainText(C.duckOnGaram);
	});

	test('comments_are_newest_first_as_the_server_sends_them', async ({ page }) => {
		// 쓴 순서: 하늘(12-25 23:59:59) → 눈오리(12-26 00:00) → 나(12-26 낮). 화면: 나 → 눈오리 → 하늘
		await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(3);
		expect(bodiesOf(await itemTextsIn(a0), [C.meOnGaram, C.duckOnGaram, C.skyOnGaram])).toEqual([
			C.meOnGaram,
			C.duckOnGaram,
			C.skyOnGaram
		]);
	});

	test('second_answer_comments_are_newest_first_too', async ({ page }) => {
		// 질문 1 답: 하늘(12-25 21:00 서울) → 눈오리(12-25 22:00 서울)로 썼다. 화면: 눈오리 → 하늘
		await openAzitSeason(page, onGaramQ1());
		const a1 = answerArticle(page, q(1));
		await expect(itemsIn(a1)).toHaveCount(2);
		expect(bodiesOf(await itemTextsIn(a1), [Q1_OLD, Q1_NEW])).toEqual([Q1_NEW, Q1_OLD]);
	});

	test('comments_written_at_the_same_time_keep_the_server_order', async ({ page }) => {
		// 같은 시각이면 서버가 id 내림차순으로 준다. 화면은 받은 순서를 바꾸지 않는다
		const same = '2026-12-26T00:10:00Z';
		const bodies = ['같은 때 쓴 한마디 가', '같은 때 쓴 한마디 나', '같은 때 쓴 한마디 다'];
		const { comments } = await openAzitSeason(
			page,
			bodies.map((body, i) => ({ on: { by: O, q: 0 }, by: ['하늘', '눈오리', '다온'][i] ?? '하늘', body, at: same }))
		);
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(3);
		const server = sortComments(comments.commentsOn(comments.answerIdOf(O, 0))).map((c) => c.body);
		expect(bodiesOf(await itemTextsIn(a0), bodies)).toEqual(server);
	});

	test('each_comment_line_shows_the_writers_face', async ({ page }) => {
		// flows 7 "한마디 한 줄의 모양": 쓴 사람 얼굴·닉네임 + 글 + 날짜. 얼굴의 접근 가능한 이름은 정하지 않아 그림 요소가 있는지만 본다
		await openAzitSeason(page, othersOnGaram());
		const items = itemsIn(answerArticle(page, q(0)));
		await expect(items).toHaveCount(2);
		for (let i = 0; i < 2; i += 1) {
			expect(await items.nth(i).locator('svg, img, canvas, [role="img"]').count(), `줄 ${i}에 얼굴 그림`).toBeGreaterThan(0);
		}
	});

	test('my_comment_shows_me_mark_and_delete_and_others_have_neither', async ({ page }) => {
		await openAzitSeason(page, withMineOnGaram());
		const a0 = answerArticle(page, q(0));
		const mine = itemIn(a0, C.meOnGaram);
		await expect(mine).toContainText(meMark(ME));
		await expect(deleteIn(mine)).toBeVisible();
		for (const body of [C.skyOnGaram, C.duckOnGaram]) {
			const other = itemIn(a0, body);
			await expect(other).toBeVisible();
			await expect(other).not.toContainText(/\(나\)/);
			await expect(deleteIn(other)).toHaveCount(0);
		}
	});
});

test.describe('comment requests', () => {
	test('comments_are_requested_for_each_owner_answer_by_its_own_answer_id', async ({ page }) => {
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const q0 = comments.answerIdOf(O, 0);
		const q1 = comments.answerIdOf(O, 1);
		await expect
			.poll(() => new Set(comments.callsTo(GET_COMMENTS).map((c) => c.path)))
			.toEqual(new Set([`/answers/${q0}/comments`, `/answers/${q1}/comments`]));
		// 남의 답(하늘·눈오리·나)의 한마디는 부르지 않는다
		await page.waitForTimeout(500);
		const asked = new Set(comments.callsTo(GET_COMMENTS).map((c) => c.path));
		expect(asked).toEqual(new Set([`/answers/${q0}/comments`, `/answers/${q1}/comments`]));
	});

	test('answer_body_shows_while_its_comments_are_still_loading', async ({ page }) => {
		// flows 7 "한마디 불러오는 중": 답은 보인다
		const fake = await installAzitHanmadi(page, othersOnGaram());
		fake.comments.on(GET_COMMENTS, (call, f) => ({ ...f.defaultReply(call), delayMs: 2_500 }));
		await page.goto(O_SEASON);
		const a0 = answerArticle(page, q(0));
		await expect(a0).toContainText(BODY.garamQ0, { timeout: 2_000 });
		await expect(itemsIn(a0)).toHaveCount(0);
		await expect(itemsIn(a0)).toHaveCount(2, { timeout: 10_000 });
	});
});

test.describe('empty and hidden comments', () => {
	test('an_answer_without_comments_has_no_empty_line_or_sentence', async ({ page }) => {
		// flows 7 "남의 카드 × 한마디 없음": 한마디 자리가 비어 있다. 문장 없음
		const { comments } = await openAzitSeason(page, othersOnGaram());
		const a1 = answerArticle(page, q(1));
		await expect(a1).toContainText(BODY.garamQ1);
		await expect.poll(() => comments.callsTo(GET_COMMENTS).length).toBeGreaterThanOrEqual(2);
		await page.waitForTimeout(500);
		await expect(itemsIn(a1)).toHaveCount(0);
		await expect(a1.getByRole('listitem')).toHaveCount(0);
		const text = await a1.innerText();
		expect(text).not.toMatch(/한마디가 없|아직|없어요|없습니다|첫 한마디/);
	});

	test('a_comment_the_owner_hid_from_others_is_not_shown_to_the_visitor', async ({ page }) => {
		// 숨긴 한마디: 답 주인 O와 쓴 사람에게만. 서버가 주지 않으니 화면에 없다
		await openAzitSeason(page, [...othersOnGaram(), ...hiddenOthersOnGaramQ0()]);
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(2);
		expect(await page.evaluate(() => document.body.innerText)).not.toContain(HIDDEN_BY_OWNER);
	});

	test('my_comment_the_owner_hid_still_shows_to_me_without_a_hidden_mark', async ({ page }) => {
		// 숨긴 한마디 × 쓴 사람: 그대로 보인다. 숨겼다고 알리지 않는다(서버도 is_hidden null)
		await openAzitSeason(page, withMineOnGaram(true));
		const mine = itemIn(answerArticle(page, q(0)), C.meOnGaram);
		await expect(mine).toBeVisible();
		await expect(mine).not.toContainText(/숨/);
		await expect(deleteIn(mine)).toBeVisible();
	});

	test('a_visitor_has_no_hide_or_show_hidden_controls', async ({ page }) => {
		// V는 O의 답 주인이 아니다: 숨기기·"숨긴 한마디 보기"·"다시 보이기"가 없다
		await openAzitSeason(page, [...withMineOnGaram(), ...hiddenOthersOnGaramQ0()]);
		const a0 = answerArticle(page, q(0));
		await expect(itemsIn(a0)).toHaveCount(3);
		const n = await itemsIn(a0).count();
		for (let i = 0; i < n; i += 1) {
			await expect(hideIn(itemsIn(a0).nth(i))).toHaveCount(0);
			await expect(unhideIn(itemsIn(a0).nth(i))).toHaveCount(0);
		}
		await expect(page.getByRole('button', { name: SHOW_HIDDEN })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /숨기기|다시 보이기/ })).toHaveCount(0);
	});

	test('the_season_page_has_no_my_answer_comment_input', async ({ page }) => {
		// 시즌 안 화면은 O의 답만 보인다. 내 답 카드의 "내 답에 한마디" 줄은 없다
		await openAzitSeason(page, othersOnGaram());
		await expect(listIn(answerArticle(page, q(0)))).toBeVisible();
		await expect(page.getByPlaceholder(MY_PLACEHOLDER)).toHaveCount(0);
		await expect(page.getByText(BODY.meQ0)).toHaveCount(0);
	});
});

test.describe('server order is kept (property)', () => {
	test('any_set_of_comments_shows_in_the_order_the_server_sends', async ({ page }) => {
		test.setTimeout(150_000);
		const pool = ['솔잎 향', '귤 껍질', '눈 오는 밤', '털장갑', '군고구마', '썰매 길', '창가 햇살', '겨울 바다'].map(
			(w) => `${w} 이야기 고마워요`
		);
		const writers = ['하늘', '눈오리', '다온', ME];
		// 같은 시각이 자주 나오게 셋 중에서 고른다(같으면 id 내림차순)
		const times = [AT_LATE_25, AT_EARLY_26, AT_NOON_26];
		const { comments } = await installAzitHanmadi(page);
		const answerId = comments.answerIdOf(O, 0);
		await fc.assert(
			fc.asyncProperty(
				fc.uniqueArray(fc.integer({ min: 0, max: pool.length - 1 }), { minLength: 1, maxLength: 6 }),
				fc.array(fc.integer({ min: 0, max: times.length - 1 }), { minLength: 6, maxLength: 6 }),
				fc.array(fc.integer({ min: 0, max: writers.length - 1 }), { minLength: 6, maxLength: 6 }),
				async (picks, ts, ws) => {
					const rows: StoredComment[] = picks.map((p, i) => ({
						id: randomUUID(),
						answerId,
						by: writers[ws[i] ?? 0] ?? '하늘',
						body: pool[p] ?? '',
						createdAt: new Date(times[ts[i] ?? 0] ?? AT_NOON_26).toISOString(),
						isHidden: false
					}));
					comments.comments.splice(0, comments.comments.length, ...rows);
					await page.goto(O_SEASON);
					const a0 = answerArticle(page, q(0));
					await expect(itemsIn(a0)).toHaveCount(rows.length);
					const shown = bodiesOf(await itemTextsIn(a0), pool);
					expect(shown).toEqual(sortComments(rows).map((r) => r.body));
				}
			),
			{ numRuns: 5 }
		);
	});
});
