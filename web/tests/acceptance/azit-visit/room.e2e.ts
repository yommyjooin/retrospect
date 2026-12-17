// 남의 아지트 방 화면(`/azit/{닉네임}`, #501): 머리(O의 닉네임 + 뒤로), 방(O의 받은 기념품), 방 아래 "함께한 시즌" 목록
// (시즌 이름 + 공개일, 서버 순서, 개수 없음, 다음 페이지), 시즌을 누르면 시즌 안 화면, 뒤로 → 방.
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트"(화면 순서, 자리 표 "방문 가능" 칸, 함께한 시즌 목록, 주소),
// "첫 책장" 표 "남의 아지트" 줄, "12/25 아지트 탭 화면"(기념품 이름), 00-common-states.md 0-16(날짜), contracts/azits.md
// (GET /azits/{nickname}: JointSeason, Keepsake, 순서, next_cursor). PM 범위(이슈 #501 12-17) 2·5.
import { expect, test } from '@playwright/test';
import { dayLabel, hasDayLabel } from '../date-rule/date-label';
import { NOW, type SeedOwner } from './fake-api';
import {
	CODE_BOOK,
	CODE_EVE,
	CODE_LAST_YEAR,
	CODE_NEW_YEAR,
	CODE_TREE,
	CODE_XMAS,
	O,
	QA,
	REVEAL_BOOK,
	REVEAL_EVE,
	REVEAL_LAST_YEAR,
	REVEAL_NEW_YEAR,
	REVEAL_XMAS,
	T_BOOK,
	T_EVE,
	T_LAST_YEAR,
	T_NEW_YEAR,
	T_TREE,
	T_XMAS,
	answerOf,
	backArrow,
	book,
	buttonOrLink,
	decodedPath,
	docTop,
	garam,
	headerText,
	keepsakeIn,
	lastYear,
	openRoom,
	roomPath,
	scrollUntilVisible,
	seasonPath,
	seasonRow,
	visibleText,
	waitRoomReady,
	world,
	xmas
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('head and room', () => {
	test('room_head_shows_the_owner_nickname', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		expect(await headerText(page), '머리에 O의 닉네임').toContain(O);
	});

	test('room_head_has_a_back_control_at_the_top_left', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await expect(await backArrow(page)).toBeVisible();
	});

	test('room_shows_the_owners_received_keepsakes_from_the_server', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await expect(keepsakeIn(page, 2026).first(), '2026 트리').toBeVisible();
		await expect(keepsakeIn(page, 2025).first(), '2025 트리').toBeVisible();
	});

	test('owner_with_no_keepsakes_has_no_keepsake_in_the_room', async ({ page }) => {
		const o = world();
		o.owners = [{ ...garam(), keepsakes: [] }];
		await openRoom(page, O, o);
		await waitRoomReady(page, T_XMAS);
		await page.waitForTimeout(400);
		await expect(keepsakeIn(page, 2026)).toHaveCount(0);
		await expect(keepsakeIn(page, 2025)).toHaveCount(0);
	});

	test('room_has_no_upcoming_keepsakes_blurred_items_or_receive_dates', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		const text = await visibleText(page);
		// 곧 올 기념품의 "공개 뒤 받아요" 줄과 기념품 목록 머리는 남의 방에 없다(flows 11 자리 표 "방")
		expect(text).not.toMatch(/받아요|받을 수 있|곧 올|기념품 목록/);
	});

	test('room_has_no_speech_bubble_start_buttons_or_button_row', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		// 내 아지트 "목록 없음"의 시작하기 두 버튼과 1/8 버튼 줄(꾸미기·한마디)은 남의 방에 없다
		for (const name of ['초대 코드로 들어가기', '시즌 만들기', '꾸미기', '한마디']) {
			await expect(buttonOrLink(page, name), name).toHaveCount(0);
		}
	});
});

test.describe('joint season list', () => {
	test('each_joint_season_row_shows_its_title_and_reveal_day', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		const cases: [string, string][] = [
			[T_XMAS, REVEAL_XMAS],
			[T_BOOK, REVEAL_BOOK],
			[T_LAST_YEAR, REVEAL_LAST_YEAR]
		];
		for (const [title, reveal] of cases) {
			const row = seasonRow(page, title);
			await expect(row, title).toBeVisible();
			const label = dayLabel(reveal, NOW);
			expect(hasDayLabel(await row.innerText(), label), `${title}: ${label}`).toBe(true);
		}
	});

	test('reveal_day_this_year_has_no_year_and_another_year_has_the_year', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		const thisYear = await seasonRow(page, T_XMAS).innerText();
		expect(hasDayLabel(thisYear, '12월 25일')).toBe(true);
		expect(thisYear).not.toMatch(/2026\s*년/);
		expect(hasDayLabel(await seasonRow(page, T_LAST_YEAR).innerText(), '2025년 12월 25일')).toBe(true);
	});

	test('reveal_day_year_is_counted_in_seoul_at_the_new_year_boundary', async ({ page }) => {
		// 서울 2026-01-01 00:00(UTC 12-31 15:00)은 올해 "1월 1일", 그 1ms 전은 "2025년 12월 31일"
		const owner: SeedOwner = { ...garam([CODE_NEW_YEAR, CODE_EVE]) };
		await openRoom(page, O, {
			seasons: [
				{ code: CODE_NEW_YEAR, title: T_NEW_YEAR, revealAt: REVEAL_NEW_YEAR },
				{ code: CODE_EVE, title: T_EVE, revealAt: REVEAL_EVE }
			],
			owners: [owner]
		});
		await waitRoomReady(page, T_NEW_YEAR);
		const ny = await seasonRow(page, T_NEW_YEAR).innerText();
		expect(hasDayLabel(ny, '1월 1일'), ny).toBe(true);
		expect(ny).not.toMatch(/\d{4}\s*년/);
		const eve = await seasonRow(page, T_EVE).innerText();
		expect(hasDayLabel(eve, '2025년 12월 31일'), eve).toBe(true);
	});

	test('joint_seasons_keep_the_server_order_latest_reveal_first', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		const order = [T_XMAS, T_BOOK, T_LAST_YEAR];
		const tops: number[] = [];
		for (const t of order) tops.push(await docTop(seasonRow(page, t)));
		for (let i = 1; i < tops.length; i += 1) {
			expect(tops[i], `${order[i]}는 ${order[i - 1]} 아래`).toBeGreaterThan(tops[i - 1] ?? Infinity);
		}
	});

	test('seasons_with_the_same_reveal_day_keep_the_server_tie_order_not_title_order', async ({ page }) => {
		// 같은 공개일이면 서버가 Season.id 내림차순으로 준다(가짜는 코드 내림차순). 화면이 이름순으로 다시 놓지 않는다
		await openRoom(page, O, {
			seasons: [
				book(),
				{ code: CODE_TREE, title: T_TREE, revealAt: REVEAL_BOOK, answers: [{ by: O, q: 0, body: '사과나무 한 그루' }] }
			],
			owners: [garam([CODE_BOOK, CODE_TREE])]
		});
		// 가짜 서버 순서: H4NP-2WQX(가을 독서 모임) → C5JD-9XRE(나무 심기 모임)
		await waitRoomReady(page, T_BOOK);
		expect(await docTop(seasonRow(page, T_TREE))).toBeGreaterThan(await docTop(seasonRow(page, T_BOOK)));
	});

	test('joint_season_rows_show_no_counts', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		for (const t of [T_XMAS, T_BOOK, T_LAST_YEAR]) {
			const text = await seasonRow(page, t).innerText();
			expect(text, t).not.toMatch(/\d+\s*(개|명|번째)/);
			expect(text, t).not.toMatch(/답\s*\d+/);
		}
	});

	test('tapping_a_joint_season_opens_its_season_page_with_the_display_invite_code', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await seasonRow(page, T_BOOK).click();
		await expect.poll(() => decodedPath(page)).toBe(decodeURIComponent(seasonPath(O, CODE_BOOK)));
	});

	test('back_from_the_season_page_returns_to_the_room', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await seasonRow(page, T_XMAS).click();
		await expect(answerOf(page, QA)).toBeVisible();
		await (await backArrow(page)).click();
		await expect.poll(() => decodedPath(page)).toBe(`/azit/${O}`);
		await expect(seasonRow(page, T_XMAS)).toBeVisible();
	});

	test('device_back_from_the_season_page_returns_to_the_room', async ({ page }) => {
		await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await seasonRow(page, T_LAST_YEAR).click();
		await expect.poll(() => decodedPath(page)).toBe(decodeURIComponent(seasonPath(O, CODE_LAST_YEAR)));
		await page.goBack();
		await expect.poll(() => decodedPath(page)).toBe(`/azit/${O}`);
		await expect(seasonRow(page, T_LAST_YEAR)).toBeVisible();
	});
});

test.describe('pages', () => {
	test('next_page_of_joint_seasons_is_fetched_with_the_cursor_and_shown_once', async ({ page }) => {
		const api = await openRoom(page, O, { ...world(), seasonsPageMax: 2 });
		await waitRoomReady(page, T_XMAS);
		await scrollUntilVisible(page, seasonRow(page, T_LAST_YEAR));
		await expect(seasonRow(page, T_LAST_YEAR)).toBeVisible();
		const calls = api.callsTo('GET /azits/{nickname}');
		expect(calls.length, '두 번 부른다').toBeGreaterThanOrEqual(2);
		expect(calls[1]?.query.get('cursor'), '둘째 요청은 받은 next_cursor 그대로').toBe('azit-p2');
		for (const t of [T_XMAS, T_BOOK, T_LAST_YEAR]) await expect(seasonRow(page, t), t).toHaveCount(1);
	});

	test('one_page_without_next_cursor_is_fetched_once', async ({ page }) => {
		const api = await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await page.waitForTimeout(800);
		expect(api.callsTo('GET /azits/{nickname}')).toHaveLength(1);
	});

	test('nickname_with_a_space_is_asked_to_the_server_as_that_nickname', async ({ page }) => {
		const spaced = '포근한 털모자';
		const api = await openRoom(page, spaced, {
			seasons: [xmas(), lastYear()],
			owners: [{ nickname: spaced, joint: [CODE_XMAS, CODE_LAST_YEAR] }]
		});
		await waitRoomReady(page, T_XMAS);
		const call = api.callsTo('GET /azits/{nickname}')[0];
		expect(decodeURIComponent((call?.path ?? '').slice('/azits/'.length))).toBe(spaced);
		expect(await headerText(page)).toContain(spaced);
	});
});

test.describe('room never asks for answers', () => {
	test('room_screen_shows_no_answer_bodies', async ({ page }) => {
		const api = await openRoom(page);
		await waitRoomReady(page, T_XMAS);
		const text = await visibleText(page);
		for (const s of [xmas(), book(), lastYear()]) {
			for (const a of s.answers ?? []) expect(text, a.body).not.toContain(a.body);
		}
		// 방 화면은 시즌 안 화면에 들어가기 전에 답 목록을 부르지 않는다(답 본문은 시즌 안 화면에서만)
		expect(api.calls.filter((c) => /\/answers$/.test(c.path))).toEqual([]);
	});
});

test('room_codes_in_rows_point_to_the_right_season_pages', async ({ page }) => {
	await openRoom(page);
	await waitRoomReady(page, T_XMAS);
	const pairs: [string, string][] = [
		[T_XMAS, CODE_XMAS],
		[T_BOOK, CODE_BOOK],
		[T_LAST_YEAR, CODE_LAST_YEAR]
	];
	for (const [title, code] of pairs) {
		await page.goto(roomPath(O));
		await waitRoomReady(page, T_XMAS);
		await seasonRow(page, title).click();
		await expect.poll(() => decodedPath(page), title).toBe(`/azit/${O}/${code}`);
	}
});
