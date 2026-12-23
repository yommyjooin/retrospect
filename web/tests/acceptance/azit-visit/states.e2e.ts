// 남의 아지트 방 화면의 상태(#501): 불러오는 중, 실패 → "다시 시도하기", 방문 불가(모든 404가 같은 화면, 이유 없음),
// 로그인 전(401) → 웹 첫 주소, 내 닉네임 주소 → 서버를 부르기 전에 /diary(PM 결정 12-17: #489가 /azit를 만들기 전까지).
// #489: 아지트 탭이 켜지면(AZIT_TAB_ON) 내 닉네임 주소는 /azit(acceptance-change).
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트" 상태 이름(방문 가능·방문 불가·내 아지트), 자리 표 "방문 불가" 칸,
// "서버가 내려주는 것과 숨기는 것" 방문 불가 응답, 경계 표 "불러오는 중 / 실패"·"`401`", contracts/azits.md "방문 불가 (`404`)".
// PM 범위(이슈 #501 12-17) 1·3·4·7.
import { expect, test, type Page } from '@playwright/test';
import { AZIT_TAB_ON } from '../../../src/lib/features/azit/tab-switch';
import { ME, installApi } from './fake-api';
import {
	LOAD_FAILED,
	O,
	REASON_WORDS,
	STRANGER,
	T_BOOK,
	T_XMAS,
	backArrow,
	decodedPath,
	keepsakeIn,
	notVisibleBack,
	roomPath,
	seasonRow,
	tryAgain,
	visibleText,
	waitRoomReady,
	world
} from './helpers';
import { LOADING_SEEN, LOADING_SPOKEN, spokenHas, visibleTextsMatching } from '../feedback-714/helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('loading and failure (방 그림 + 목록 자리 한 줄)', () => {
	test('shows_a_loading_line_while_the_azit_is_on_its_way', async ({ page }) => {
		const api = await installApi(page, world());
		api.on('GET /azits/{nickname}', (call, a) => ({ ...a.defaultReply(call), delayMs: 2500 }));
		await page.goto(roomPath(O));
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중(#714 R1: 화면 읽기 글)' }).toBe(true);
		expect(await visibleTextsMatching(page, LOADING_SEEN), '보이는 불러오기 글 없음(#714 R1)').toEqual([]);
		await expect(tryAgain(page)).toHaveCount(0);
		await expect(seasonRow(page, T_XMAS)).toHaveCount(0);
		await expect(notVisibleBack(page)).toHaveCount(0);
		await waitRoomReady(page, T_XMAS);
		await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: '불러오는 중이 끝났다' }).toBe(false);
	});

	test('server_failure_shows_one_line_and_try_again_then_the_list_after_retry', async ({ page }) => {
		const api = await installApi(page, world());
		api.on('GET /azits/{nickname}', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto(roomPath(O));
		await expect(tryAgain(page)).toBeVisible();
		await expect(page.getByText(LOAD_FAILED).first()).toBeVisible();
		await expect(seasonRow(page, T_XMAS)).toHaveCount(0);
		// 실패는 방문 불가가 아니다
		await expect(notVisibleBack(page)).toHaveCount(0);
		api.off('GET /azits/{nickname}');
		const before = api.callsTo('GET /azits/{nickname}').length;
		await tryAgain(page).click();
		await waitRoomReady(page, T_XMAS);
		expect(api.callsTo('GET /azits/{nickname}').length).toBeGreaterThan(before);
		await expect(tryAgain(page)).toHaveCount(0);
		await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
	});

	test('network_drop_shows_try_again_and_retry_brings_the_list', async ({ page }) => {
		const api = await installApi(page, world());
		api.on('GET /azits/{nickname}', () => ({ status: 0, abort: true }));
		await page.goto(roomPath(O));
		await expect(tryAgain(page)).toBeVisible();
		await expect(notVisibleBack(page)).toHaveCount(0);
		api.off('GET /azits/{nickname}');
		await tryAgain(page).click();
		await waitRoomReady(page, T_XMAS);
	});

	test('failure_draws_no_keepsakes_and_no_season_rows', async ({ page }) => {
		const api = await installApi(page, world());
		api.on('GET /azits/{nickname}', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto(roomPath(O));
		await expect(tryAgain(page)).toBeVisible();
		await expect(keepsakeIn(page, 2026)).toHaveCount(0);
		await expect(page.getByRole('link', { name: new RegExp(T_BOOK) })).toHaveCount(0);
	});
});

/**
 * 방문 불가(아직 못 보는 아지트) 화면의 보이는 글. #714 2차: 팻말에 주소의 닉네임이 보이므로 닉네임은 "{N}"으로 바꿔 견준다.
 * 다 그려진 것은 "돌아가기"와 heading "{닉네임}의 아지트"로 안다(시간으로 기다리지 않는다).
 */
async function notVisitableText(page: Page, nickname: string): Promise<string> {
	await page.goto(roomPath(nickname));
	await expect(notVisibleBack(page)).toBeVisible();
	await expect(page.getByRole('heading', { name: `${nickname}의 아지트`, exact: true })).toHaveCount(1);
	return (await visibleText(page)).replaceAll(nickname, '{N}').replace(/\s+/g, ' ').trim();
}

test.describe('not visitable (404)', () => {
	test('unknown_nickname_shows_the_not_yet_visible_azit_with_a_back_control', async ({ page }) => {
		// #714 acceptance-change: 앞 판 unknown_nickname_shows_the_not_visitable_line_with_a_back_control(한 줄 /볼 수 없/)
		await installApi(page, world());
		await page.goto(roomPath('없는이름'));
		await expect(notVisibleBack(page)).toBeVisible();
		await expect(await backArrow(page)).toBeVisible();
		await expect(tryAgain(page), '방문 불가는 실패가 아니다: 다시 시도하기 없음').toHaveCount(0);
		await expect(page.getByRole('link', { name: new RegExp(T_XMAS) })).toHaveCount(0);
	});

	test('not_visitable_line_does_not_say_why', async ({ page }) => {
		await installApi(page, world());
		await page.goto(roomPath(STRANGER));
		await expect(notVisibleBack(page)).toBeVisible();
		expect(await visibleText(page)).not.toMatch(REASON_WORDS);
	});

	test('not_visitable_screen_shows_the_address_nickname_on_the_sign_but_no_keepsakes', async ({ page }) => {
		// #714 acceptance-change: 앞 판 not_visitable_screen_does_not_show_the_nickname_or_keepsakes. 이제 팻말에 주소의 닉네임이 있다
		// (11 "아직 못 보는 아지트" 닉네임 줄: 서버에서 받은 값이 아니라 주소 글자라 없는 닉네임도 같다).
		// 귤껍질은 가짜 서버에 있고 받은 기념품도 있지만 함께한 시즌이 없다 → 404. 기념품이 없다
		await installApi(page, world());
		await page.goto(roomPath(STRANGER));
		await expect(notVisibleBack(page)).toBeVisible();
		expect(await visibleText(page)).toContain(STRANGER);
		await expect(keepsakeIn(page, 2026)).toHaveCount(0);
	});

	test('every_not_visitable_case_shows_the_same_screen', async ({ page }) => {
		await installApi(page, world());
		const unknown = await notVisitableText(page, '없는이름');
		// 있는 계정, 함께한 시즌 없음
		expect(await notVisitableText(page, STRANGER)).toBe(unknown);
		// 형식 틀림(21자, 보이지 않는 글자)도 같다
		expect(await notVisitableText(page, 'a'.repeat(21))).toBe(unknown);
		expect(await notVisitableText(page, 'Gi\u200bni')).toBe(unknown);
	});

	test('not_visitable_screen_is_the_same_when_the_server_404s_a_known_owner', async ({ page }) => {
		// 가람이 그사이 닉네임을 바꿈·계정을 지움·함께한 시즌이 없어짐 → 서버는 모두 같은 404
		const api = await installApi(page, world());
		const baseline = await notVisitableText(page, '없는이름');
		api.on('GET /azits/{nickname}', () => ({ status: 404, body: { error: 'not_found' } }));
		expect(await notVisitableText(page, O)).toBe(baseline);
	});
});

test.describe('login and my own nickname', () => {
	test('logged_out_person_opening_an_azit_address_lands_on_the_first_address', async ({ page }) => {
		await installApi(page, { ...world(), loggedIn: false });
		await page.goto(roomPath(O));
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
		await expect(seasonRow(page, T_XMAS)).toHaveCount(0);
	});

	test('logged_out_person_opening_an_azit_season_address_lands_on_the_first_address', async ({ page }) => {
		await installApi(page, { ...world(), loggedIn: false });
		await page.goto(`${roomPath(O)}/7K3M-Q9TD`);
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
	});

	test('my_own_nickname_address_goes_to_my_own_place_without_asking_the_azit', async ({ page }) => {
		// #489(acceptance-change): 아지트 탭이 켜지면 내 닉네임 주소는 `/azit`(flows 11 "남의 아지트" 주소, 계약 azits.md 방문 불가 3
		// "화면은 /azit로 보낸다"). 대비책(AZIT_TAB_ON 꺼짐)이면 지금처럼 `/diary`.
		const api = await installApi(page, world());
		await page.goto(roomPath(ME));
		await expect.poll(() => decodedPath(page)).toBe(AZIT_TAB_ON ? '/azit' : '/diary');
		await page.waitForTimeout(500);
		expect(api.azitCalls(), '내 닉네임으로 GET /azits/{nickname}를 부르지 않는다').toEqual([]);
		await expect(notVisibleBack(page)).toHaveCount(0);
	});
});
