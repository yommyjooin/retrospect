// 기념품 도착 장면(#489): 공개 후 마당의 Q8-1 세 때 — ① 넘겨보기("한 통씩") 끝 → (제목 카드 뒤) ② 넘겨보기를 끝내지 않고 마당을 처음 나갈 때
// ③ 공개 후 처음 남긴 직후(공개일 연출이 뜨면 연출 뒤). 조건: 그 시즌에서 함께한 사람(요약 viewer.is_participant) + 기기 키
// seen:keepsake-tree-{해}(해 = 그 시즌 reveal_at의 서울 해) 없음. 뜰 때 키를 적고, 적지 못하면 띄우지 않는다. 머리·아래 탭 숨김,
// 버튼 하나 "이 자리에 두기" → /azit(받은 것 있음). 움직임 줄이기면 멈춘 장면. 새로고침해도 다시 뜨지 않는다.
// 대비책(AZIT_TAB_ON 꺼짐)이면 장면이 없다.
// 명세: docs/design/flows/11-azit-diary.md 도착 장면 표·12/25 경계("이미 같은 해 트리가 있음"), flows 08 Q8-1·분기표·"해"(Q8-5),
// docs/content/azit-tab-copy.md 5·7절. 가짜 API는 흐름 03 ①(../flow-03/fake-api.ts, 시계 NOW 12-26 낮, 공개 12-25 19:00)을 쓴다
// (read-sheet-people·azit-visit/entry.e2e.ts와 같은 방식). 넘겨보기·연출 손잡이는 ../flow-03-flip, ../flow-03-reveal의 것.
// 제목 카드(09 "나만 보는 제목")는 아직 화면에 없어 ①은 끝 장 뒤(끝 장에서 바로, 또는 "트리로 가기" 뒤)를 받는다(README "모호한 점").
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import {
	ME,
	SEEN_AT,
	installApi as installYardApi,
	q,
	seedsWithoutMe,
	standardSeeds,
	type FakeApi as YardApi,
	type FakeApiOptions as YardOptions
} from '../flow-03/fake-api';
import {
	backButton,
	inviteButtons,
	leaveButton,
	openReadSheet,
	openYard,
	outsiderTree,
	paper,
	writeChip
} from '../flow-03/helpers';
import { goTreeButton, openMixedFlip, walkToEnd } from '../flow-03-flip/helpers';
import { endTitle, laterButton, skipButton } from '../flow-03-reveal/helpers';
import { MY_ICON, received } from './fake-api';
import {
	AZIT_PATH,
	AZIT_TAB_ON,
	COPY,
	SHELF_KEY,
	TOUR_KEYS,
	arrivalTitle,
	blockSceneKeyWrites,
	expectNoGlowFor,
	expectNoMovementFor,
	expectTabsHidden,
	hasBlur,
	isHiddenOrCovered,
	itemOf,
	keepsakeKey,
	keepsakeName,
	pathOf,
	placeButton,
	seedDeviceKeys,
	storageValue
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const ON = () => test.skip(!AZIT_TAB_ON, 'AZIT_TAB_ON 꺼짐(대비책): 도착 장면이 없다');

/** 공개 시각 = 서울 2026-01-01 00:00(기념품 해 2026) */
const NEW_YEAR_2026 = '2025-12-31T15:00:00Z';
/** 공개 시각 = 서울 2025-12-31 23:59:59.999(기념품 해 2025) */
const EVE_2025 = '2025-12-31T14:59:59.999Z';

/**
 * 흐름 03 가짜 API로 공개 후 마당을 준비한다. 둘러보기 봄 키와 첫 책장 봄 키는 적고, 도착 장면 봄 키는 모두 지운다(extraKeys만 적는다).
 * 장면 버튼 뒤의 /azit이 받은 기념품을 보이도록 GET /me/azit을 계약 모양으로 준다.
 */
async function setUp(
	page: Page,
	o: YardOptions = {},
	extraKeys: string[] = [],
	keepsakeYear = 2026
): Promise<YardApi> {
	const api = await installYardApi(page, { tourSeen: false, ...o });
	await seedDeviceKeys(page, [...TOUR_KEYS, SHELF_KEY, ...extraKeys], ['seen:keepsake-*']);
	api.on('GET /me/azit', () => ({
		status: 200,
		body: { nickname: ME, icon: MY_ICON, keepsakes: [received(keepsakeYear)], bubbles: [] }
	}));
	return api;
}

/** 도착 장면이 보인다: 제목, 기념품 이름, 그림, 버튼 하나 */
async function expectArrival(page: Page, year = 2026): Promise<void> {
	await expect(arrivalTitle(page)).toBeVisible();
	await expect(page.getByText(keepsakeName(year), { exact: true })).toBeVisible();
	await expect(page.getByRole('img', { name: COPY.arrivalArt(keepsakeName(year)), exact: true })).toBeVisible();
	await expect(placeButton(page)).toBeVisible();
	await expect(placeButton(page)).toHaveCount(1);
}

/** 도착 장면이 잠시 기다려도 없다 */
async function expectNoArrival(page: Page, ms = 1_000): Promise<void> {
	await page.waitForTimeout(ms);
	await expect(arrivalTitle(page)).toHaveCount(0);
	await expect(placeButton(page)).toHaveCount(0);
}

/** 마당 머리 ← "시즌 목록으로"로 마당을 나간다(넘겨보기를 끝내지 않음) */
async function leaveYard(page: Page): Promise<void> {
	await backButton(page).click();
}

test.describe('moment 2: leaving the yard without finishing the flip', () => {
	test('leaving_the_yard_the_first_time_shows_the_arrival_scene', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await expect(placeButton(page), '마당에 들어올 때는 없다').toHaveCount(0);
		await leaveYard(page);
		await expectArrival(page);
	});

	test('arrival_scene_hides_the_head_and_the_bottom_tabs', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await expectTabsHidden(page);
		expect(await isHiddenOrCovered(backButton(page)), '마당 머리 ←').toBe(true);
		expect(await isHiddenOrCovered(inviteButtons(page)), '마당 머리 공유').toBe(true);
	});

	test('showing_the_arrival_scene_writes_the_key_of_that_year', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await expect.poll(() => storageValue(page, keepsakeKey(2026))).not.toBeNull();
		expect(await storageValue(page, keepsakeKey(2025))).toBeNull();
	});

	test('place_button_goes_to_the_azit_with_the_keepsake_received', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await placeButton(page).click();
		await expect.poll(() => pathOf(page)).toBe(AZIT_PATH);
		await expect(itemOf(page, 2026)).toBeVisible();
		expect(await hasBlur(itemOf(page, 2026)), '받은 기념품은 또렷하다').toBe(false);
		await expect(arrivalTitle(page)).toHaveCount(0);
	});

	test('leaving_the_yard_again_after_the_scene_shows_no_scene', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await placeButton(page).click();
		await expect.poll(() => pathOf(page)).toBe(AZIT_PATH);
		await openYard(page);
		await leaveYard(page);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectNoArrival(page);
	});

	test('reloading_while_the_scene_is_shown_does_not_show_it_again', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await page.reload();
		await expectNoArrival(page);
		if (pathOf(page).startsWith('/i/')) {
			await leaveYard(page);
			await expect.poll(() => pathOf(page)).toBe('/seasons');
			await expectNoArrival(page);
		}
	});

	test('device_with_this_years_key_gets_no_scene', async ({ page }) => {
		// 이미 같은 해 트리가 있음(다른 시즌으로): 새 장면 없음, 표시 키가 같다(flows 11 12/25 경계)
		ON();
		await setUp(page, {}, [keepsakeKey(2026)]);
		await openYard(page);
		await leaveYard(page);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectNoArrival(page);
	});

	test('device_with_only_another_years_key_still_gets_the_scene', async ({ page }) => {
		ON();
		await setUp(page, {}, [keepsakeKey(2025), keepsakeKey(2027)]);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
	});

	test('season_revealed_at_seoul_new_year_midnight_uses_the_new_year_key', async ({ page }) => {
		ON();
		await setUp(page, { revealAt: NEW_YEAR_2026 }, [], 2026);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page, 2026);
		await expect.poll(() => storageValue(page, keepsakeKey(2026))).not.toBeNull();
		expect(await storageValue(page, keepsakeKey(2025))).toBeNull();
	});

	test('season_revealed_one_millisecond_before_seoul_new_year_uses_the_old_year_key', async ({ page }) => {
		ON();
		await setUp(page, { revealAt: EVE_2025 }, [], 2025);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page, 2025);
		await expect.poll(() => storageValue(page, keepsakeKey(2025))).not.toBeNull();
		expect(await storageValue(page, keepsakeKey(2026))).toBeNull();
	});

	test('person_who_did_not_join_gets_no_scene_when_leaving', async ({ page }) => {
		ON();
		await setUp(page, { seeds: seedsWithoutMe() });
		await openYard(page, outsiderTree);
		await leaveYard(page);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectNoArrival(page);
		expect(await storageValue(page, keepsakeKey(2026))).toBeNull();
	});

	test('person_with_only_private_answers_gets_no_scene_when_leaving', async ({ page }) => {
		// 나만 보는 답만 있으면 함께한 사람이 아니다(Q8-420b)
		ON();
		const seeds = standardSeeds().map((s) => (s.by === ME ? { ...s, private: true } : s));
		await setUp(page, { seeds });
		await openYard(page, outsiderTree);
		await leaveYard(page);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectNoArrival(page);
	});

	test('when_the_key_cannot_be_written_there_is_no_scene_and_leaving_still_works', async ({ page }) => {
		ON();
		await setUp(page);
		await blockSceneKeyWrites(page);
		await openYard(page);
		await leaveYard(page);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectNoArrival(page);
	});

	test('reduced_motion_arrival_scene_is_still', async ({ page }) => {
		ON();
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await expectNoMovementFor(page);
	});

	test('arrival_scene_lays_one_postcard_with_the_name_line_and_a_hidden_postmark_year_above_the_place_button', async ({ page }) => {
		// 12-22 #691(flows 11 "기념품 이름 줄과 우표" 도착 장면 줄): 엽서 한 장(우표 칸 + 소인 + 이름 줄)이 방 아래·버튼 위.
		// 이름 줄과 장면 문장은 이름 표의 이름("2026 회고 트리"). 소인은 해 네 자리만, aria-hidden. 움직임이 끝난 모양을 보려고 움직임 줄이기로 연다
		ON();
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		expect(keepsakeName(2026)).toBe('2026 회고 트리');
		const nameLine = page.getByText('2026 회고 트리', { exact: true });
		await expect(nameLine).toBeVisible();
		const nameBox = await nameLine.boundingBox();
		const button = await placeButton(page).boundingBox();
		if (!nameBox || !button) throw new Error('이름 줄·버튼 상자가 없다');
		expect(nameBox.y + nameBox.height, '엽서는 버튼 위').toBeLessThanOrEqual(button.y + 1);
		const postmarks = await page.evaluate(() =>
			Array.from(document.querySelectorAll('body *'))
				.filter((e) => (e.textContent ?? '').trim() === '2026' && e.children.length === 0)
				.filter((e) => {
					const r = e.getBoundingClientRect();
					return r.width > 0 && r.height > 0;
				})
				.map((e) => ({ hidden: e.closest('[aria-hidden="true"]') !== null, px: parseFloat(getComputedStyle(e).fontSize) }))
		);
		expect(postmarks.length, '소인(해 네 자리)이 보인다').toBeGreaterThanOrEqual(1);
		for (const p of postmarks) {
			expect(p.hidden, '소인은 aria-hidden').toBe(true);
			expect(p.px, '소인 글자 13px 이상').toBeGreaterThanOrEqual(13);
		}
	});

	test('arrival_scene_has_no_glow_frame_around_the_keepsake', async ({ page }) => {
		// 12-21 대표 #644 5번 "5-A": 기념품 놓기 장면의 노란 네모(빛 테두리)가 없다
		ON();
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await expectNoGlowFor(page);
	});

	test('reduced_motion_arrival_scene_has_no_glow_frame_either', async ({ page }) => {
		ON();
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await expectNoGlowFor(page);
	});

	test('arrival_scene_meets_touch_and_text_rules', async ({ page }) => {
		ON();
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expectArrival(page);
		await page.waitForTimeout(400);
		expect(await findSmallTouchTargets(page), '48px 미만').toEqual([]);
		expect(await findSmallText(page), '13px 미만').toEqual([]);
	});
});

test.describe('moment 1: finishing the one-by-one flip', () => {
	test('finishing_the_flip_brings_the_arrival_scene_after_the_end_page', async ({ page }) => {
		ON();
		// 연출을 아직 보지 않은 함께한 사람(한 통씩 입구는 연출 끝 장면이다, flow-03-flip README "모호한 점" 1)
		await setUp(page, { revealSeenAt: null });
		await openMixedFlip(page);
		await expect(placeButton(page), '넘겨보기 중에는 없다').toHaveCount(0);
		const seen = await walkToEnd(page);
		expect(seen.length).toBeGreaterThan(1);
		// 끝 장 "모두 넘겨 읽었어요"를 처음 넘기면(제목 카드가 생기면 그 뒤) 도착 장면. 끝 장에서 바로 떠도 받는다
		if (!(await placeButton(page).isVisible())) await goTreeButton(page).click();
		await expectArrival(page);
		await expect.poll(() => storageValue(page, keepsakeKey(2026))).not.toBeNull();
	});
});

test.describe('moment 3: the first answer after the reveal', () => {
	test('first_answer_after_the_reveal_brings_the_arrival_scene', async ({ page }) => {
		ON();
		// 연출 본 기록이 있어 남긴 뒤 연출이 없다(flows 6 "이미 본 사람이 공개 후 새 답을 남김")
		await setUp(page, { seeds: seedsWithoutMe(), revealSeenAt: SEEN_AT });
		await openYard(page, outsiderTree);
		await expectNoArrival(page, 300);
		await openReadSheet(page, outsiderTree);
		await writeChip(page, q(0)).click();
		await paper(page).fill('공개 뒤에 처음 남기는 답');
		await leaveButton(page).click();
		await expectArrival(page);
	});

	test('arrival_scene_waits_until_the_reveal_staging_after_the_first_answer_ends', async ({ page }) => {
		ON();
		await setUp(page, { seeds: seedsWithoutMe() });
		await openYard(page, outsiderTree);
		await openReadSheet(page, outsiderTree);
		await writeChip(page, q(0)).click();
		await paper(page).fill('공개 뒤에 처음 남기는 답');
		await leaveButton(page).click();
		await skipButton(page).click();
		await expect(endTitle(page)).toBeVisible();
		// 연출을 가리지 않는다
		await expect(arrivalTitle(page)).toHaveCount(0);
		await expect(placeButton(page)).toHaveCount(0);
		await laterButton(page).click();
		await expectArrival(page);
	});
});

test.describe('fallback', () => {
	test('fallback_leaving_the_yard_shows_no_arrival_scene', async ({ page }) => {
		test.skip(AZIT_TAB_ON, 'AZIT_TAB_ON 켜짐: 대비책 판이 아니다');
		await setUp(page);
		await openYard(page);
		await leaveYard(page);
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expectNoArrival(page);
		expect(await storageValue(page, keepsakeKey(2026))).toBeNull();
	});
});
