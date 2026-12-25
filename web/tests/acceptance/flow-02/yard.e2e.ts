// 공개 전 마당: 남긴 사람(1-1, 1-2), 아직 안 남긴 사람(1-3, 1-3B), 시즌 이름 두 줄(1-4), 머리 공유 버튼, 첫 진입 안내, 새 답 반짝임(숫자 없음).
// 명세: design/current/flow-02-before.md 1-1–1-4·"문구"·"기존 시안과 다른 점"(마당 머리), docs/design/flows.md 0-14·0-15·2절(마당 구성, 첫 진입 안내,
// 새 답 반짝임, 분기표), web-client-scene.md 4-4(사람 버튼 이름), 이슈 #168 결정 댓글(summary.has_new_answers 임시 이름).
import { expect, test, type Page } from '@playwright/test';
import { expectReallyVisible } from '../visible';
import { installApi } from './fake-api';
import {
	HINT,
	YARD_PATH,
	allTextAndLabels,
	anyStatusText,
	backButton,
	inviteButtons,
	meButton,
	openYard,
	paper,
	personBubble,
	pinDeviceClock,
	questionSheet,
	statusWith,
	tree,
	SAME_YEAR_BEFORE_REVEAL,
	waitingPeople
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const OTHERS = ['몽글', '눈오리', '가람'];
const ANON_LINE = '답을 하나 남기면 누구인지 보여요';

/** 다시 들어온다(새로고침) */
async function reenter(page: Page): Promise<void> {
	await page.reload();
	await expect(tree(page)).toBeVisible();
}

/** 이 기기 첫 진입(초대 말풍선이 뜰 수 있다)을 지나 두 번째 진입에 선다. 흐름 01 entry.e2e.ts와 같이 첫 진입에서 트리를 눌러
 * 시트를 열고(말풍선 누름이 트리로 지나간다) 닫은 뒤 다시 들어온다 */
async function toSecondEntry(page: Page): Promise<void> {
	await openYard(page);
	await tree(page).click({ force: true });
	await expect(questionSheet(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(questionSheet(page)).toBeHidden();
	await reenter(page);
}

test.describe('yard of a person who left answers (1-1, 1-2)', () => {
	test('participant_sees_named_front_figures_and_me_marked_with_na', async ({ page }) => {
		await installApi(page, {
			mine: [{ question: 0, body: '뜨개질' }],
			others: OTHERS
		});
		await openYard(page);
		await expect(meButton(page, '털실')).toHaveCount(1);
		for (const name of OTHERS) {
			await expect(page.getByRole('button', { name, exact: true }), name).toHaveCount(1);
		}
		// 함께한 사람에게는 앞모습(12-05 Q0-7): 뒷모습이 없다
		await expect(waitingPeople(page)).toHaveCount(0);
	});

	test('person_with_only_a_private_answer_is_not_on_the_snow_path_and_sees_back_figures', async ({ page }) => {
		// 12-15 #420 A: 나만 보는 답만 있는 사람(배포 전 데이터)은 함께하지 않은 사람과 같다(flows 02 분기표 103줄: 눈길은 뒷모습, 내가 없음)
		await installApi(page, {
			mine: [{ question: 0, body: '비밀', is_private: true }],
			others: OTHERS
		});
		await openYard(page);
		await expect(waitingPeople(page)).toHaveCount(OTHERS.length);
		await expect(meButton(page, '털실')).toHaveCount(0);
		for (const name of OTHERS) {
			await expect(page.getByRole('button', { name, exact: true }), name).toHaveCount(0);
		}
	});

	test('participant_with_one_visible_and_one_private_answer_stands_on_the_snow_path', async ({ page }) => {
		// 보이는 답이 하나라도 있으면 함께한 사람(12-15 #420 A)
		await installApi(page, {
			mine: [
				{ question: 0, body: '비밀', is_private: true },
				{ question: 1, body: '보이는 답' }
			],
			others: OTHERS
		});
		await openYard(page);
		await expect(meButton(page, '털실')).toHaveCount(1);
		await expect(waitingPeople(page)).toHaveCount(0);
	});

	test('logged_in_yard_head_has_back_and_one_invite_share_button_without_a_number', async ({ page }) => {
		await installApi(page, {
			mine: [{ question: 0, body: '뜨개질' }],
			others: OTHERS
		});
		await openYard(page);
		await expect(backButton(page)).toBeVisible();
		// 시트가 닫힌 마당에서 "초대장 보내기"(#737, 앞 이름 "초대 링크 보내기")는 머리 공유 버튼 하나(aria-label, 12-06 2차 C)
		await expect(inviteButtons(page)).toHaveCount(1);
		await expect(inviteButtons(page)).toBeVisible();
		// 아이콘에 숫자(초대한 수·들어온 수)를 붙이지 않는다(시안 "원칙 점검")
		expect(await inviteButtons(page).innerText()).not.toMatch(/\d/);
	});

	test('tapping_a_person_shows_nickname_and_reveal_date_with_only_the_azit_link_and_no_way_to_answers', async ({ page }) => {
		// #714 acceptance-change: 앞 판 tapping_a_person_shows_nickname_and_reveal_date_without_a_way_to_answers(링크 0개).
		// 11 "공개 전 말풍선과 누르기": 닉네임 줄이 그 사람의 아지트 링크다. 답으로 가는 길은 여전히 없다
		await pinDeviceClock(page);
		await installApi(page, {
			...SAME_YEAR_BEFORE_REVEAL,
			mine: [{ question: 0, body: '뜨개질' }],
			others: OTHERS
		});
		await openYard(page);
		await page.getByRole('button', { name: '몽글', exact: true }).click({ force: true });
		const bubble = personBubble(page, '몽글');
		await expect(bubble).toBeVisible();
		// 답으로 가는 길 없음(11-18). 링크는 아지트 하나뿐
		await expect(bubble.getByRole('button')).toHaveCount(0);
		await expect(bubble.getByRole('link')).toHaveCount(1);
		const href = (await bubble.getByRole('link').getAttribute('href')) ?? '';
		expect(decodeURIComponent(new URL(href, 'https://x.invalid').pathname)).toBe('/azit/몽글');
		await expect(questionSheet(page)).toHaveCount(0);
		await expect(paper(page)).toHaveCount(0);
	});

	test('entry_hint_is_not_shown_again_once_i_have_an_answer_and_have_seen_it', async ({ page }) => {
		await installApi(page, {
			mine: [{ question: 0, body: '뜨개질' }],
			others: OTHERS
		});
		// 1·2번째 진입: 이 기기에서 처음이라 무엇이 뜨든(초대 말풍선·안내) 본 것으로 둔다
		await openYard(page);
		await page.waitForTimeout(3_000);
		await reenter(page);
		await page.waitForTimeout(3_000);
		// 3번째 진입: 답이 있고 안내를 이미 봤다 → 안 뜸(flows 2 첫 진입 안내 표)
		await reenter(page);
		await page.waitForTimeout(1_000);
		await expect(statusWith(page, HINT)).toHaveCount(0);
	});
});

test.describe('yard of a person who has not left an answer yet (1-3, 1-3B)', () => {
	test('logged_in_person_without_answers_sees_only_nameless_back_figures', async ({ page }) => {
		await installApi(page, { others: OTHERS });
		await openYard(page);
		await expect(waitingPeople(page)).toHaveCount(OTHERS.length);
		for (const name of OTHERS) {
			await expect(page.getByRole('button', { name, exact: true }), name).toHaveCount(0);
		}
		await expect(meButton(page, '털실')).toHaveCount(0);
	});

	test('share_button_is_in_the_head_before_leaving_an_answer_too', async ({ page }) => {
		await installApi(page, { others: OTHERS });
		await openYard(page);
		await expect(inviteButtons(page)).toHaveCount(1);
		await expect(inviteButtons(page)).toBeVisible();
		await expect(backButton(page)).toBeVisible();
	});

	test('logged_out_yard_has_no_share_button', async ({ page }) => {
		// flows 0-15: 처음 온 사람(로그인 전) 머리 공유 버튼 없음
		await installApi(page, { loggedIn: false, nickname: null, others: OTHERS });
		await openYard(page);
		await page.waitForTimeout(500);
		await expect(inviteButtons(page)).toHaveCount(0);
	});

	test('entry_hint_appears_on_every_entry_while_i_have_no_answer_for_about_2_5s', async ({ page }) => {
		await installApi(page, { others: OTHERS });
		// 첫 진입은 초대 말풍선이 뜰 수 있어 안내가 다음 진입으로 미뤄진다(flows Q0-8)
		await toSecondEntry(page);
		const hint = statusWith(page, HINT);
		await expect(hint).toBeVisible();
		await page.waitForTimeout(1_500);
		await expect(hint, '2.5초 전에 사라지면 안 된다').toBeVisible();
		await expect(hint).toBeHidden({ timeout: 2_500 });
		await reenter(page);
		await expect(statusWith(page, HINT)).toBeVisible();
		// #408: 장면 위 첫 진입 안내가 정말 보인다(장면에 잘리거나 덮이지 않음)
		await expectReallyVisible(statusWith(page, HINT));
	});

	test('tapping_a_back_figure_closes_the_hint_and_says_leave_one_answer_to_see_who', async ({ page }) => {
		await installApi(page, { others: OTHERS });
		await toSecondEntry(page);
		await expect(statusWith(page, HINT)).toBeVisible();
		await waitingPeople(page).first().click({ force: true });
		await expect(statusWith(page, ANON_LINE)).toBeVisible();
		// #408: 가린 사람(뒷모습) 말풍선이 정말 보인다
		await expectReallyVisible(statusWith(page, ANON_LINE));
		await expect(statusWith(page, HINT)).toHaveCount(0);
		await expect(questionSheet(page)).toHaveCount(0);
	});

	test('tapping_the_same_back_figure_again_closes_its_bubble', async ({ page }) => {
		await installApi(page, { others: OTHERS });
		await toSecondEntry(page);
		await waitingPeople(page).first().click({ force: true });
		await expect(statusWith(page, ANON_LINE)).toBeVisible();
		await waitingPeople(page).first().click({ force: true });
		await expect(page.getByText(ANON_LINE)).toBeHidden();
	});

	test('tapping_an_empty_spot_closes_the_back_figure_bubble', async ({ page }) => {
		await pinDeviceClock(page);
		await installApi(page, { ...SAME_YEAR_BEFORE_REVEAL, others: OTHERS });
		await toSecondEntry(page);
		await waitingPeople(page).first().click({ force: true });
		await expect(statusWith(page, ANON_LINE)).toBeVisible();
		// 공개일 칩은 누르지 않는 장면 위 글이다(flows 2 "장면 왼쪽 위 칩")
		await page.getByText('12월 25일 공개 예정').click({ force: true });
		await expect(page.getByText(ANON_LINE)).toBeHidden();
		await expect(questionSheet(page)).toHaveCount(0);
	});
});

// 1-4: 시즌 이름 두 줄까지, 넘으면 둘째 줄 끝 "…". h1 글은 전체(스크린리더가 다 읽는다). 공개일 칩은 머리 아래.
test.describe('season name in the yard head (1-4)', () => {
	const SHORT = '우리 집';
	const MEDIUM = '책방 친구들의 조용한 크리스마스 회고 모임';
	const LONG = '눈 내리는 골목 책방에서 함께 읽고 쓰고 웃던 우리들의 크리스마스 회고!';

	async function titleBox(page: Page, title: string) {
		const h1 = page.getByRole('heading', {
			level: 1,
			name: title,
			exact: true
		});
		await expect(h1).toBeVisible();
		const box = await h1.boundingBox();
		if (!box) throw new Error('시즌 이름 상자가 없다');
		const cut = await h1.evaluate(
			(el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
		);
		return { box, cut };
	}

	test('fixture_titles_have_the_intended_lengths', () => {
		// 40자는 계약 최대(seasons "title")
		expect([...LONG].length).toBe(40);
		expect([...MEDIUM].length).toBe(23);
	});

	test('a_name_needing_two_lines_shows_both_lines_without_cutting', async ({ page }) => {
		const api = await installApi(page, { title: SHORT });
		await openYard(page);
		const one = await titleBox(page, SHORT);
		api.title = MEDIUM;
		await page.reload();
		const two = await titleBox(page, MEDIUM);
		expect(two.box.height, '두 줄').toBeGreaterThan(one.box.height * 1.5);
		expect(two.box.height, '두 줄').toBeLessThan(one.box.height * 2.5);
		expect(two.cut, '두 줄에 다 들어가면 줄이지 않는다').toBe(false);
	});

	test('a_40_character_name_stops_at_two_lines_and_is_cut_but_reads_whole', async ({ page }) => {
		const api = await installApi(page, { title: SHORT });
		await openYard(page);
		const one = await titleBox(page, SHORT);
		api.title = LONG;
		await page.reload();
		// 접근 가능한 이름이 40자 전체(titleBox가 정확히 비교한다)
		const long = await titleBox(page, LONG);
		expect(long.box.height, '두 줄까지').toBeLessThan(one.box.height * 2.5);
		expect(long.box.height, '두 줄').toBeGreaterThan(one.box.height * 1.5);
		expect(long.cut, '넘친 글은 잘린다("…")').toBe(true);
	});

	test('reveal_chip_stays_below_a_two_line_name', async ({ page }) => {
		await pinDeviceClock(page);
		await installApi(page, { ...SAME_YEAR_BEFORE_REVEAL, title: LONG });
		await openYard(page);
		const { box } = await titleBox(page, LONG);
		const chip = await page.getByText('12월 25일 공개 예정').boundingBox();
		if (!chip) throw new Error('공개일 칩이 없다');
		expect(chip.y).toBeGreaterThanOrEqual(box.y + box.height - 0.5);
	});
});

// 새 답 반짝임(flows 2 "새 답 반짝임", #168 C-168b): 화면에서 볼 수 있는 이름·문구가 정해지지 않아(README "모호한 점") 숫자 없음만 본다.
test.describe('new answer sparkle', () => {
	for (const flag of [true, false]) {
		test(`yard_entry_shows_no_number_or_count_for_new_answers_${flag ? 'true' : 'false'}`, async ({
			page
		}) => {
			const api = await installApi(page, {
				mine: [{ question: 0, body: '뜨개질' }],
				others: OTHERS,
				hasNewAnswers: flag
			});
			await page.goto(YARD_PATH);
			await expect(tree(page)).toBeVisible();
			await expect.poll(() => api.callsTo('GET /invites/{code}/summary').length).toBeGreaterThan(0);
			for (let i = 0; i < 3; i += 1) {
				const all = await allTextAndLabels(page);
				expect(all).not.toMatch(/\d+\s*(개|건)/);
				expect(all).not.toMatch(/\d+\s*\/\s*\d+/);
				expect(all).not.toMatch(/새\s*답\s*\d|\d+\s*새/);
				const statuses = await anyStatusText(page).allInnerTexts();
				for (const s of statuses) expect(s).not.toMatch(/\d+\s*(개|명|건)/);
				await page.waitForTimeout(700);
			}
		});
	}
});
