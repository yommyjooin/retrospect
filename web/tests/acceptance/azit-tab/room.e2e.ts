// 내 아지트 방 화면 `/azit`(#489): 주소, 방 그림(빈 방 + 책장, 내 사람 아이콘, 받은 기념품), 목록 없음(말풍선 한 줄 + 방 아래 버튼 둘, 목록 틀 없음),
// 곧 올 것만(흐린 항목 + 공개일 줄), 받은 것 있음(또렷한 항목 + 방 탁자 위 그림), 서버 순서 그대로, 불러오는 중, 실패(503·끊김), 401,
// 내 방과 남이 보는 내 방의 받은 기념품이 같다(#9).
// 명세: docs/design/flows/11-azit-diary.md "아래 탭과 주소", "12/25 아지트 탭 화면"(첫 책장 표, 화면 상태 이름, 자리 표, 기념품 목록의 항목, 12/25 경계),
// requirements/azit.md "12/25 조각", contracts/azits.md GET /me/azit·MyKeepsake·순서(화면은 셈하지 않고 서버 순서대로 그린다, PM 브리핑),
// docs/content/azit-tab-copy.md 2–6·9절, 날짜 00-common-states.md 0-16(../date-rule/date-label.ts).
import { expect, test, type Page } from '@playwright/test';
import { dayLabel } from '../date-rule/date-label';
import { NOW, OWNER, VISITOR, installApi, received, upcoming, type MyKeepsake } from './fake-api';
import {
	AZIT_PATH,
	AZIT_TAB_ON,
	COPY,
	SHELF_KEY,
	bookshelfImg,
	bubble,
	controlsOutsideTabs,
	enterByCodeButton,
	escapeRe,
	failedLine,
	hasBlur,
	isInTheMiddleOf,
	isInside,
	itemOf,
	itemTexts,
	keepsakeImg,
	keepsakeItems,
	keepsakeList,
	keepsakeName,
	loadingLine,
	myIcon,
	newSeasonButton,
	openAzit,
	pathOf,
	readableTextOf,
	retryButton,
	roomArt,
	seedDeviceKeys,
	storageValue,
	waitRoom
} from './helpers';
import { LOADING_SEEN, LOADING_SPOKEN, spokenHas, visibleTextsMatching } from '../feedback-714/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 서울 2026-12-25 19:00(같은 해, "12월 25일") */
const XMAS = '2026-12-25T19:00:00+09:00';
/** 서울 2027-01-01 00:00 = 해가 바뀐 바로 그때(기념품 해 2027, "2027년 1월 1일") */
const NEW_YEAR = '2026-12-31T15:00:00Z';
/** 서울 2026-12-31 23:59:59.999(기념품 해 2026, "12월 31일") */
const EVE = '2026-12-31T14:59:59.999Z';

const ON = () => test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다');

/** 방 그림 안에 기념품 그림이 없다(이름이 "…크리스마스 트리"·"…회고 트리"(12-22 #691 이름 표)·"…기념품"인 img) */
const anyKeepsakeImg = (p: Page) => p.getByRole('img', { name: /\d{4}\s*(크리스마스 트리|회고 트리|기념품)$/ });

test.describe('address', () => {
	test('logged_out_person_opening_the_azit_address_lands_on_the_first_address', async ({ page }) => {
		await installApi(page, { loggedIn: false });
		await page.goto(AZIT_PATH);
		await expect.poll(() => pathOf(page)).toBe('/');
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
		await expect(roomArt(page)).toHaveCount(0);
	});

	test('logged_in_person_opening_the_azit_address_sees_the_room', async ({ page }) => {
		ON();
		await openAzit(page);
		await waitRoom(page);
		expect(pathOf(page)).toBe(AZIT_PATH);
	});

	test('the_azit_tab_head_reads_my_azit', async ({ page }) => {
		// 12-21 대표 #644 1번: "1. 나의 아지트로 하고, …". 방 화면 머리 글은 정확히 "나의 아지트"이고 화면 읽기가 제목으로 읽는다
		ON();
		await openAzit(page, { keepsakes: [received(2025)] });
		await waitRoom(page);
		const head = page.getByRole('heading', { name: '나의 아지트', exact: true });
		await expect(head).toHaveCount(1);
		await expect(head).toBeVisible();
	});

	test('fallback_azit_address_goes_through_the_first_address_to_the_season_tab', async ({ page }) => {
		test.skip(AZIT_TAB_ON, 'AZIT_TAB_ON 켜짐: 대비책 판이 아니다');
		const api = await openAzit(page, {}, false);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect(roomArt(page)).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(api.callsTo('GET /me/azit'), '대비책에서는 GET /me/azit을 부르지 않는다').toEqual([]);
		// 첫 책장 장면도 없다(장면 버튼이 가는 곳이 아지트다)
		await expect(page.getByText(COPY.shelfTitle, { exact: true })).toHaveCount(0);
		expect(await storageValue(page, SHELF_KEY)).toBeNull();
	});

	test('logged_in_first_address_is_still_the_season_tab', async ({ page }) => {
		await installApi(page);
		await seedDeviceKeys(page, [SHELF_KEY]);
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
	});

	test('azit_document_title_is_azit_retrospect', async ({ page }) => {
		ON();
		await openAzit(page);
		await waitRoom(page);
		await expect(page).toHaveTitle(COPY.docTitle);
	});

	test('room_asks_get_me_azit_and_does_not_count_from_the_diary', async ({ page }) => {
		// 화면은 셈하지 않는다: GET /me/azit의 keepsakes를 그대로 쓴다(PM 브리핑, 계약 azits "서버 셈 한 곳")
		ON();
		const api = await openAzit(page, { keepsakes: [received(2025)] });
		await expect(itemOf(page, 2025)).toBeVisible();
		await page.waitForTimeout(500);
		expect(api.callsTo('GET /me/azit').length).toBeGreaterThan(0);
		expect(api.callsTo('GET /me/diary'), 'GET /me/diary로 세지 않는다').toEqual([]);
		expect(api.calls.filter((c) => c.path.startsWith('/azits/'))).toEqual([]);
	});
});

test.describe('no keepsakes (목록 없음)', () => {
	test('empty_room_shows_the_room_with_the_bookshelf_and_my_icon_in_the_middle', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [] });
		await waitRoom(page);
		await expect(bookshelfImg(page)).toBeVisible();
		expect(await isInside(bookshelfImg(page), roomArt(page)), '책장은 방 그림 안').toBe(true);
		await expect(myIcon(page)).toBeVisible();
		expect(await isInTheMiddleOf(myIcon(page), roomArt(page))).toBe('ok');
	});

	test('empty_room_shows_the_one_line_bubble_in_the_middle_of_the_room', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [] });
		await expect(bubble(page)).toBeVisible();
		await expect(bubble(page)).toHaveCount(1);
		expect(await isInTheMiddleOf(bubble(page), roomArt(page))).toBe('ok');
	});

	test('empty_room_has_two_buttons_below_the_room_not_inside_the_bubble', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [] });
		await expect(enterByCodeButton(page)).toBeVisible();
		await expect(newSeasonButton(page)).toBeVisible();
		const room = await roomArt(page).boundingBox();
		const bubbleBox = await bubble(page).boundingBox();
		for (const b of [enterByCodeButton(page), newSeasonButton(page)]) {
			const box = await b.boundingBox();
			if (!room || !box || !bubbleBox) throw new Error('상자가 없다');
			expect(box.y, '버튼은 방 아래').toBeGreaterThanOrEqual(room.y + room.height - 1);
			expect(box.y, '버튼은 말풍선 밖(아래)').toBeGreaterThan(bubbleBox.y + bubbleBox.height);
		}
	});

	// 12-21 #644 B1이 G1 ①(흰 바탕·검정 글씨)을 덮었다: 두 카드의 무게 차는 start-cards.e2e.ts가 본다

	test('empty_room_draws_no_keepsake_list_frame', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [] });
		await expect(bubble(page)).toBeVisible();
		await expect(keepsakeList(page)).toHaveCount(0);
		await expect(keepsakeItems(page)).toHaveCount(0);
		await expect(anyKeepsakeImg(page)).toHaveCount(0);
		await expect(loadingLine(page)).toHaveCount(0);
	});

	test('enter_by_code_button_opens_the_code_entry', async ({ page }) => {
		// `/`의 코드 입력과 같은 길(시즌 탭 "초대 코드로 들어가기"와 같은 화면: 칸 "초대 코드" + "들어가기")
		ON();
		await openAzit(page, { keepsakes: [] });
		await enterByCodeButton(page).click();
		await expect(page.getByLabel('초대 코드', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: '들어가기', exact: true })).toBeVisible();
	});

	test('new_season_button_opens_season_creation', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [] });
		await newSeasonButton(page).click();
		await expect.poll(() => pathOf(page)).toBe('/seasons/new');
	});

	test('before_a_nickname_there_is_no_icon_and_the_bubble_stays_in_the_middle', async ({ page }) => {
		ON();
		await openAzit(page, { nickname: null, keepsakes: [] });
		await expect(bubble(page)).toBeVisible();
		await expect(myIcon(page)).toHaveCount(0);
		expect(await isInTheMiddleOf(bubble(page), roomArt(page))).toBe('ok');
	});
});

test.describe('upcoming only (곧 올 것만)', () => {
	test('upcoming_item_shows_the_keepsake_name_and_the_reveal_day_line', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming(XMAS)] });
		const item = itemOf(page, 2026);
		await expect(item).toBeVisible();
		const text = (await item.innerText()).replace(/\s+/g, ' ');
		expect(text).toContain(keepsakeName(2026));
		expect(text).toContain(COPY.upcomingLine(dayLabel(XMAS, NOW)));
		// 같은 해 날짜에는 연도가 없다(0-16)
		expect(text).not.toMatch(/\d{4}\s*년/);
	});

	test('upcoming_reveal_day_in_another_year_shows_the_year', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming(NEW_YEAR)] });
		const item = itemOf(page, 2027);
		await expect(item).toBeVisible();
		expect(dayLabel(NEW_YEAR, NOW)).toBe('2027년 1월 1일');
		expect((await item.innerText()).replace(/\s+/g, ' ')).toContain(COPY.upcomingLine('2027년 1월 1일'));
	});

	test('upcoming_reveal_day_one_millisecond_before_seoul_new_year_is_this_year', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming(EVE)] });
		const item = itemOf(page, 2026);
		await expect(item).toBeVisible();
		const text = (await item.innerText()).replace(/\s+/g, ' ');
		expect(text).toContain(COPY.upcomingLine('12월 31일'));
		expect(text).not.toMatch(/1월 1일/);
	});

	test('upcoming_item_picture_is_blurred_and_not_drawn_in_the_room', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming(XMAS)] });
		await expect(itemOf(page, 2026)).toBeVisible();
		expect(await hasBlur(itemOf(page, 2026)), '곧 올 기념품 그림은 흐리다').toBe(true);
		await expect(keepsakeImg(page, 2026), '곧 올 기념품은 방에 없다(그림은 장식)').toHaveCount(0);
		await expect(anyKeepsakeImg(page)).toHaveCount(0);
	});

	test('upcoming_only_has_no_bubble_and_no_start_buttons', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming(XMAS)] });
		await expect(itemOf(page, 2026)).toBeVisible();
		await expect(bubble(page)).toHaveCount(0);
		await expect(enterByCodeButton(page)).toHaveCount(0);
		await expect(newSeasonButton(page)).toHaveCount(0);
		await expect(bookshelfImg(page)).toBeVisible();
	});
});

test.describe('received (받은 것 있음)', () => {
	test('received_item_shows_only_the_name_and_is_not_blurred', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [received(2025)] });
		const item = itemOf(page, 2025);
		await expect(item).toBeVisible();
		// 12-22 #691: 엽서 카드의 소인(해)은 aria-hidden 장식이라 읽히는 글에서 뺀다. 읽히는 글은 이름뿐
		const text = await readableTextOf(item);
		expect(text).toBe(keepsakeName(2025));
		expect(await hasBlur(item), '받은 기념품은 또렷하다').toBe(false);
	});

	test('received_keepsake_is_drawn_inside_the_room_picture', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [received(2025)] });
		await expect(keepsakeImg(page, 2025).first()).toBeVisible();
		let inside = false;
		const n = await keepsakeImg(page, 2025).count();
		for (let i = 0; i < n; i += 1) if (await isInside(keepsakeImg(page, 2025).nth(i), roomArt(page))) inside = true;
		expect(inside, '받은 기념품 그림이 방 그림 안(탁자 위)').toBe(true);
	});

	test('received_with_upcoming_draws_only_the_received_one_in_the_room', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [upcoming(XMAS), received(2025)] });
		await expect(keepsakeImg(page, 2025).first()).toBeVisible();
		await expect(keepsakeImg(page, 2026)).toHaveCount(0);
		expect(await hasBlur(itemOf(page, 2026))).toBe(true);
		expect(await hasBlur(itemOf(page, 2025))).toBe(false);
	});

	test('items_follow_the_server_order', async ({ page }) => {
		ON();
		const list: MyKeepsake[] = [upcoming(XMAS), upcoming(NEW_YEAR), received(2025, 'a-1'), received(2024)];
		await openAzit(page, { keepsakes: list });
		await expect(keepsakeItems(page)).toHaveCount(4);
		// 항목마다 글이 기념품 이름(해로 시작)으로 시작한다. 위에서 아래 차례가 서버 차례와 같다
		expect((await itemTexts(page)).map((t) => t.slice(0, 4))).toEqual(['2026', '2027', '2025', '2024']);
	});

	test('unknown_object_type_is_named_year_keepsake', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [received(2025, null, 'cake')] });
		await expect(itemOf(page, 2025, 'cake')).toBeVisible();
		expect(await readableTextOf(itemOf(page, 2025, 'cake'))).toBe(keepsakeName(2025, 'cake'));
	});

	test('received_room_has_no_bubble_and_no_start_buttons', async ({ page }) => {
		ON();
		await openAzit(page, { keepsakes: [received(2025)] });
		await expect(itemOf(page, 2025)).toBeVisible();
		await expect(bubble(page)).toHaveCount(0);
		await expect(enterByCodeButton(page)).toHaveCount(0);
		await expect(newSeasonButton(page)).toHaveCount(0);
		await expect(bookshelfImg(page)).toBeVisible();
		await expect(myIcon(page)).toBeVisible();
	});

	test('room_has_nothing_to_tap_but_the_edit_button_and_received_keepsake_cards_no_window_no_button_row_no_links', async ({
		page
	}) => {
		// 창문 누름 없음, 버튼 줄(꾸미기·다이어리·한마디)·참여 중 카드 없음, 항목 링크 없음(flows 11 자리 표, 기념품 목록 "누름")
		ON();
		await openAzit(page, { keepsakes: [upcoming(XMAS), received(2025), received(2024)] });
		await expect(keepsakeItems(page)).toHaveCount(3);
		// 12-21 #644(flows 11 "말풍선 단추 자리"): 말풍선 편집 단추("말풍선 편집", 닉네임 있음 × 판 보통이면 늘 하나)가 예외다.
		// 12-22 #691: 말풍선 목록이 비어 멈춤 단추는 없다(목록 여럿일 때만). 받은 기념품 카드는 단추 "{이름}, 방에서 보기"(기념품 카드 누름),
		// 곧 올 기념품 카드는 단추가 아니다. 숨김 판이면 편집 단추가 없다
		const edit = page.getByRole('button', { name: '말풍선 편집', exact: true });
		// 12-23 #714 R6: 멈춤 단추 이름 "정지"/"재생"(앞 판 "말풍선 멈추기"/"말풍선 이어 보기"도 함께 센다)
		const badge = page.getByRole('button', { name: /^(말풍선 (멈추기|이어 보기)|정지|재생)$/ });
		expect(await edit.count(), '말풍선 편집 단추는 많아야 하나').toBeLessThanOrEqual(1);
		expect(await badge.count(), '말풍선 목록이 비면 멈춤 단추가 없다(12-22 #691)').toBe(0);
		const cards = [2025, 2024].map((y) => page.getByRole('button', { name: `${keepsakeName(y)}, 방에서 보기`, exact: true }));
		for (const c of cards) await expect(c, '받은 기념품 카드는 단추 하나').toHaveCount(1);
		await expect(page.getByRole('button', { name: new RegExp(escapeRe(keepsakeName(2026))) }), '곧 올 기념품은 단추가 아니다').toHaveCount(0);
		const allowed: string[] = [];
		for (const b of [edit, ...cards]) {
			if ((await b.count()) === 1) allowed.push((await b.innerText()).trim(), ((await b.getAttribute('aria-label')) ?? '').trim());
		}
		expect(await page.getByRole('button', { name: /^말풍선 (쓰기$|고치기)/ }).count(), '옛 말풍선 단추 없음').toBe(0);
		const others = (await controlsOutsideTabs(page)).filter((n) => !allowed.includes(n));
		expect(others).toEqual([]);
		const text = await page.evaluate(() => document.body.innerText);
		expect(text).not.toMatch(/꾸미기|한마디|참여 중|하늘/);
	});
});

test.describe('loading and failure', () => {
	// 12-22 #714 1b R1: 방 불러오기는 1차 묶음 불러오기 점(보이는 글 없음, 화면 읽기 "불러오는 중"). 앞 이름 loading_shows_the_room_and_one_loading_line_without_the_bubble
	test('loading_shows_the_room_and_no_visible_loading_text_without_the_bubble', async ({ page }) => {
		ON();
		const api = await installApi(page, { keepsakes: [] });
		api.on('GET /me/azit', () => ({ ...api.meAzit(), delayMs: 2_500 }));
		await seedDeviceKeys(page, [SHELF_KEY]);
		await page.goto(AZIT_PATH);
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중(#714 R1: 화면 읽기 글)' }).toBe(true);
		expect(await visibleTextsMatching(page, LOADING_SEEN), '보이는 불러오기 글 없음').toEqual([]);
		await expect(roomArt(page)).toBeVisible();
		await expect(bubble(page)).toHaveCount(0);
		await expect(enterByCodeButton(page)).toHaveCount(0);
		await expect(keepsakeItems(page)).toHaveCount(0);
		// 받은 뒤에 말풍선을 정한다
		await expect(bubble(page)).toBeVisible({ timeout: 8_000 });
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중이 끝났다' }).toBe(false);
	});

	for (const c of [
		{ id: 'server_503', reply: { status: 503, body: { error: 'unavailable' } } },
		{ id: 'network_drop', reply: { status: 0, abort: true } }
	]) {
		test(`failure_${c.id}_shows_the_room_one_line_and_try_again_only`, async ({ page }) => {
			ON();
			const api = await installApi(page, { keepsakes: [received(2025)] });
			api.on('GET /me/azit', () => c.reply);
			await seedDeviceKeys(page, [SHELF_KEY]);
			await page.goto(AZIT_PATH);
			await expect(failedLine(page)).toBeVisible();
			await expect(retryButton(page)).toBeVisible();
			await expect(roomArt(page)).toBeVisible();
			// 실패를 "목록 없음"으로 보이지 않는다: 말풍선·버튼 둘·기념품 없음
			await expect(bubble(page)).toHaveCount(0);
			await expect(enterByCodeButton(page)).toHaveCount(0);
			await expect(newSeasonButton(page)).toHaveCount(0);
			await expect(anyKeepsakeImg(page)).toHaveCount(0);
			await expect(keepsakeItems(page)).toHaveCount(0);
		});
	}

	test('try_again_asks_again_and_shows_the_list', async ({ page }) => {
		ON();
		const api = await installApi(page, { keepsakes: [received(2025)] });
		api.on('GET /me/azit', () => ({ status: 503, body: { error: 'unavailable' } }));
		await seedDeviceKeys(page, [SHELF_KEY]);
		await page.goto(AZIT_PATH);
		await expect(retryButton(page)).toBeVisible();
		const before = api.callsTo('GET /me/azit').length;
		api.off('GET /me/azit');
		await retryButton(page).click();
		await expect(itemOf(page, 2025)).toBeVisible();
		expect(api.callsTo('GET /me/azit').length).toBe(before + 1);
		await expect(failedLine(page)).toHaveCount(0);
		await expect(retryButton(page)).toHaveCount(0);
	});

	test('unauthorized_azit_response_goes_to_the_first_address', async ({ page }) => {
		ON();
		const api = await installApi(page, { keepsakes: [] });
		api.on('GET /me/azit', (_c, a) => {
			a.loggedIn = false;
			return { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } };
		});
		await seedDeviceKeys(page, [SHELF_KEY]);
		await page.goto(AZIT_PATH);
		await expect.poll(() => pathOf(page)).toBe('/');
	});
});

test.describe('my room and my room seen by others (#9)', () => {
	/** 받은 기념품 이름(img 이름 + 보이는 글에서 "YYYY 크리스마스 트리"·"YYYY 회고 트리"(12-22 #691)·"YYYY 기념품") */
	async function keepsakeNames(page: Page, withText: boolean): Promise<string[]> {
		return page.evaluate((text) => {
			const re = /\d{4}\s*(?:년\s*)?(?:크리스마스\s*트리|회고\s*트리|기념품)/g;
			const out = new Set<string>();
			const norm = (s: string) => s.replace(/\s+/g, ' ').replace(/ ?년/, '').trim();
			for (const el of Array.from(document.querySelectorAll('[role="img"], img, svg'))) {
				const name = el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? '';
				for (const m of name.matchAll(re)) out.add(norm(m[0]));
			}
			if (text) for (const m of document.body.innerText.matchAll(re)) out.add(norm(m[0]));
			return [...out].sort();
		}, withText);
	}

	test('received_keepsakes_in_my_room_are_the_same_as_what_others_see_in_my_room', async ({ page }) => {
		ON();
		const list: MyKeepsake[] = [upcoming(XMAS), received(2025, 'a-1'), received(2024), received(2023, null, 'cake')];
		const expected = [keepsakeName(2025), keepsakeName(2024), keepsakeName(2023, 'cake')].sort();
		const api = await openAzit(page, { keepsakes: list });
		await expect(keepsakeImg(page, 2025).first()).toBeVisible();
		await expect(keepsakeImg(page, 2023, 'cake').first()).toBeVisible();
		const mine = await keepsakeNames(page, false);
		expect(mine, '내 방 그림의 기념품').toEqual(expected);
		// 같은 기념품 목록에서 남(가람)이 보는 내 방(GET /azits/털실)
		api.viewer = VISITOR;
		await page.goto(`/azit/${encodeURIComponent(OWNER)}`);
		await expect(page.getByText(/작년 연말 회고/).first()).toBeVisible();
		const theirs = await keepsakeNames(page, true);
		expect(theirs, '남이 보는 내 방의 기념품').toEqual(expected);
		expect(theirs).toEqual(mine);
	});
});
