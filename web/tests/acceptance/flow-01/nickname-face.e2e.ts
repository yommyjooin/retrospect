// 닉네임 짓기 얼굴: 후보 429 뒤 "다른 얼굴"이 Retry-After 동안 쉬는 때와 그 안내(12-07 2차 47·48), 그림과 낭독 이름(피부, 정수 배율, 목록 42px, 눈길 작은 그림).
// 후보·저장·오류의 화면 흐름은 profile.e2e.ts, 기기 유지·처음 후보 실패는 profile-keep.e2e.ts(12-06 12차)가 본다.
// 명세: docs/architecture/web-client-scene.md 3절(3-3 후보 429), docs/product/requirements/person-icon-nickname.md 경계 상황,
// design/current/person-icon-parts.md 4절(낭독 이름: 피부는 말하지 않음, 정수 배율: 큰 그림 5px·목록 42px, 작은 그림은 머리 실루엣만),
// design/current/flow-01-entry.md 5-1·5-5·5-6·5-6B·"얼굴 안내"·"문구" 47·48·"사람 아이콘", docs/design/mobile-a4.md 12-06(#76 둘째 덩어리 준비)·12-07 2차.
import { expect, test, type Page, type Response } from '@playwright/test';
import { candidateBatch, installApi, type FakeApi, type Icon } from './fake-api';
import {
	CLOTH_HEX,
	HAIR_HEX,
	SKIN_HEX,
	YARD_PATH,
	accessibleName,
	alertWith,
	colorCounts,
	exactly,
	expectFace,
	expectOnSheet,
	expectOnSheetThenBackToYard,
	faceImg,
	first,
	leaveButton,
	lookWordsUpToOutfit,
	meButton,
	nicknameConfirm,
	nicknameField,
	openWriter,
	otherFace,
	paper,
	questionSheet,
	statusWith,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY = '창가 자리의 겨울 햇살';
const LEFT = /^남겼어요$/;

/** 로그인했고 닉네임이 없는 계정으로 글을 써서 남기기 → 닉네임 짓기(얼굴이 보일 때까지) */
async function toNaming(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await leaveButton(page).click();
	await expect(nicknameField(page)).toBeVisible();
	await expect(faceImg(page)).toBeVisible();
}

/** 가짜 서버의 기본 후보: 묶음 b의 i번째 */
const cand = (b: number, i: number): Icon => {
	const icon = candidateBatch(b)[i];
	if (!icon) throw new Error(`후보 ${b}.${i}`);
	return icon;
};

/** POST /me/icon-candidates 429 응답을 기다린다. 클릭 전에 불러 둔다 */
const candidates429 = (page: Page) =>
	page.waitForResponse(
		(r) =>
			r.request().method() === 'POST' &&
			new URL(r.url()).pathname === '/me/icon-candidates' &&
			r.status() === 429
	);

/** 429 응답이 페이지에 도착한 뒤, 앱이 그것을 처리할 때까지 브라우저 작업 큐를 비운다.
 * "다른 얼굴"은 후보를 받는 동안에도 꺼져 있어서 toBeDisabled만으로는 429를 처리했는지 알 수 없다.
 * 처리 전에 시계를 빨리 감으면 Retry-After 기다림이 감은 뒤에 시작돼 경계 검사가 흔들린다.
 * MessageChannel은 page.clock이 가짜로 바꾸지 않으므로 시계를 움직이지 않고 작업만 돈다. */
async function settle429(page: Page, response: Promise<Response>): Promise<void> {
	await (await response).finished();
	await page.evaluate(async () => {
		for (let i = 0; i < 20; i += 1) {
			await new Promise<void>((resolve) => {
				const ch = new MessageChannel();
				ch.port1.onmessage = () => resolve();
				ch.port2.postMessage(null);
			});
		}
	});
}

test.describe('candidate request limit timing', () => {
	test('candidate_429_keeps_the_face_turns_other_face_off_until_retry_after_and_saving_still_works', async ({
		page
	}) => {
		await page.clock.install();
		const api = await installApi(page, { loggedIn: true, nickname: null });
		api.on('POST /me/icon-candidates', (_c, self) =>
			self.servedBatches.length >= 1
				? {
						status: 429,
						body: { error: 'too_many_requests' },
						headers: { 'retry-after': '30' }
					}
				: undefined
		);
		await toNaming(page);
		for (let i = 1; i < 8; i += 1) await otherFace(page).click();
		await expectFace(page, cand(0, 7));
		const limited = candidates429(page);
		await otherFace(page).click();
		await expect.poll(() => api.callsTo('POST /me/icon-candidates').length).toBe(2);
		await settle429(page, limited);
		// 보이던 얼굴은 그대로, "다른 얼굴"만 Retry-After 동안 쉰다(web-client-scene.md 3-3, 요구사항 경계 상황)
		await expectFace(page, cand(0, 7));
		await expect(otherFace(page)).toBeDisabled();
		await page.clock.fastForward(25_000);
		await expect(otherFace(page)).toBeDisabled();
		await page.clock.fastForward(6_000);
		await expect(otherFace(page)).toBeEnabled();
		// 남은 횟수는 보이지 않는다
		expect(await page.locator('body').innerText()).not.toMatch(/\d+\s*(번|회)\s*남/);
	});
});

test.describe('how the face is drawn and read', () => {
	test('screen_reader_name_does_not_mention_skin_while_the_drawing_shows_it', async ({ page }) => {
		const light: Icon = { ...cand(0, 0), skin: 0 };
		const dark: Icon = { ...light, skin: 4 };
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installApi(page, {
			loggedIn: true,
			nickname: null,
			candidateBatches: [[light, dark]]
		});
		await toNaming(page);
		const nameLight = await accessibleName(faceImg(page));
		const pixLight = await colorCounts(page, faceImg(page));
		await otherFace(page).click();
		// 피부만 다른 얼굴: 그림은 바뀌고(큰 그림에서 피부가 보인다) 이름은 같다
		await expect
			.poll(async () => (await colorCounts(page, faceImg(page))).get(SKIN_HEX[4] ?? '') ?? 0)
			.toBeGreaterThan(0);
		const pixDark = await colorCounts(page, faceImg(page));
		expect(pixLight.get(SKIN_HEX[0] ?? '') ?? 0).toBeGreaterThan(0);
		expect(pixDark.get(SKIN_HEX[0] ?? '') ?? 0).toBe(0);
		await expectFace(page, dark);
		const nameDark = await accessibleName(faceImg(page));
		// 이름은 비지 않았다(앞머리 "내 사람 아이콘: "가 있어도 읽힌다, aria-name.ts)
		expect(nameLight).not.toBe('');
		expect(nameLight).toContain(lookWordsUpToOutfit(light));
		expect(nameDark).toBe(nameLight);
		expect(nameDark).not.toMatch(/피부|살색|밝은|짙은|어두운/);
	});

	test('large_face_is_drawn_in_whole_5px_cells', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installApi(page, {
			loggedIn: true,
			nickname: null,
			candidateBatches: [[{ ...cand(0, 0), skin: 2 }]]
		});
		await toNaming(page);
		await page.waitForTimeout(300);
		// 큰 그림 칸 하나 = 5px(정수 배율, 흐림 없음): 피부색 픽셀은 5×5 칸 단위로만 나온다
		const n = (await colorCounts(page, faceImg(page))).get(SKIN_HEX[2] ?? '') ?? 0;
		expect(n).toBeGreaterThan(0);
		expect(n % 25).toBe(0);
	});

	test('list_face_in_the_people_tab_is_42px', async ({ page }) => {
		await installApi(page, {
			loggedIn: true,
			nickname: null,
			otherNicknames: ['눈오리']
		});
		await toNaming(page);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		await expectOnSheet(page);
		await questionSheet(page).getByRole('tab', { name: '함께한 사람', exact: true }).click();
		for (const name of ['지니', '눈오리']) {
			const row = questionSheet(page).getByRole('listitem').filter({ hasText: name });
			const face = row.locator('canvas, img, svg, [role="img"]').first();
			await expect(face).toBeVisible();
			const box = await face.boundingBox();
			// 목록 얼굴 14×14칸 × 3px = 42px(person-icon-parts.md 4절, 12-06 대표)
			expect(box?.width, name).toBe(42);
			expect(box?.height, name).toBe(42);
		}
	});

	// 작은 그림(눈길)은 큰 그림 부위 중 머리 양옆 실루엣만 더한다. 안경은 그리지 않는다(person-icon-parts.md 4절 "작은 그림 칸 표").
	// 털모자를 쓰면 윗머리가 가려 짧은 머리는 머리색이 보이지 않고, 긴 머리는 양옆 실루엣으로 보인다.
	const PINK_HAIR = HAIR_HEX[7] ?? '';
	const PINK_GLASSES = CLOTH_HEX[6] ?? '';
	const YELLOW_HAT = CLOTH_HEX[3] ?? '';
	const small = (hairStyle: number): Icon => ({
		skin: 0,
		hair_style: hairStyle,
		hair_color: 7,
		headwear: 1,
		headwear_color: 3,
		accessory: 1,
		accessory_color: 6,
		outfit_color: 0,
		scarf_color: 2
	});
	for (const [id, style, hairSeen] of [
		['short_hair_under_a_knit_hat_shows_no_hair', 0, false],
		['long_hair_under_a_knit_hat_shows_side_silhouette', 1, true]
	] as const) {
		test(`small_figure_on_the_yard_${id}_and_no_glasses`, async ({ page }) => {
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await installApi(page, {
				loggedIn: true,
				nickname: null,
				candidateBatches: [[small(style)]]
			});
			await toNaming(page);
			await nicknameField(page).fill('지니');
			await nicknameConfirm(page).click();
			await expect(statusWith(page, LEFT)).toBeVisible();
			// 12-24 #737 F4: 질문 시트에 머문다. 시트를 닫아야 마당의 작은 그림이 보인다
			await expectOnSheetThenBackToYard(page);
			await expect(meButton(page, '지니')).toBeVisible();
			await page.waitForTimeout(2_500);
			const counts = await colorCounts(page, meButton(page, '지니'));
			// 작은 그림을 정말 찍었다: 색이 0개라는 아래 기대가 빈 그림으로 통과하지 않게 모자 색을 먼저 본다
			expect(counts.get(YELLOW_HAT) ?? 0, '작은 그림의 털모자').toBeGreaterThan(0);
			if (hairSeen) expect(counts.get(PINK_HAIR) ?? 0).toBeGreaterThan(0);
			else expect(counts.get(PINK_HAIR) ?? 0).toBe(0);
			expect(counts.get(PINK_GLASSES) ?? 0, '작은 그림에 안경').toBe(0);
		});
	}
});

// 12-07 2차 후보 429 안내(flow-01-entry.md "얼굴 안내", 문구 47·48, 정지 화면 5-5·5-6·5-6B).
// Retry-After ≤ 60: 꺼진 버튼 안에 남은 시간(17번 모양 "다른 얼굴 0:42"), 문장 없음.
// 61 이상: 버튼 꺼짐(시간 없음) + 버튼 아래 기다림 꼬리표 48번(role=status, 버튼의 aria-describedby). 남은 횟수는 어디에도 없다.
const faceWait = (len: string) => `새 얼굴은 ${len} 뒤에 다시 받을 수 있어요.`;
/** 남은 횟수 표시("1/10", "3번 남음")가 없다 */
const COUNT_LEFT = /\d+\s*\/\s*\d+|\d+\s*(번|회)\s*남/;

/** 첫 묶음 8개를 다 보고 "다른 얼굴"을 눌러 둘째 후보 요청이 429(Retry-After = retryAfter)를 받을 때까지 */
async function hitCandidate429(page: Page, retryAfter: string): Promise<FakeApi> {
	await page.clock.install();
	const api = await installApi(page, { loggedIn: true, nickname: null });
	api.on('POST /me/icon-candidates', (_c, self) =>
		self.servedBatches.length >= 1
			? { status: 429, body: { error: 'too_many_requests' }, headers: { 'retry-after': retryAfter } }
			: undefined
	);
	await toNaming(page);
	for (let i = 1; i < 8; i += 1) await otherFace(page).click();
	await expectFace(page, cand(0, 7));
	const limited = candidates429(page);
	await otherFace(page).click();
	await expect.poll(() => api.callsTo('POST /me/icon-candidates').length).toBe(2);
	await settle429(page, limited);
	return api;
}

test.describe('face candidate 429 notice', () => {
	test('short_429_shows_the_remaining_time_inside_the_off_other_face_button_and_counts_down_to_on', async ({
		page
	}) => {
		await hitCandidate429(page, '42');
		await expectFace(page, cand(0, 7));
		await expect(otherFace(page)).toBeDisabled();
		// 17번 모양: "다른 얼굴 0:42"(받는 사이 1초가 지났으면 0:41)
		await expect(otherFace(page)).toHaveText(/^\s*다른 얼굴\s*0:4[12]\s*$/);
		// 짧은 429는 안내 문장이 없다(48번도, 로그인 짧은 429 문장도)
		const shown = await visibleText(page);
		expect(shown).not.toContain('새 얼굴은');
		expect(shown).not.toContain('받을 수 있어요');
		expect(shown).not.toContain('잠시 후에 다시');
		expect(shown).not.toMatch(COUNT_LEFT);
		await expect(alertWith(page)).toHaveCount(0);
		// 1초마다 줄어든다
		await page.clock.runFor(10_000);
		await expect(otherFace(page)).toHaveText(/^\s*다른 얼굴\s*0:3[12]\s*$/);
		await page.clock.runFor(30_000);
		await expect(otherFace(page)).toBeDisabled();
		await expect(otherFace(page)).toHaveText(/0:0\d/);
		await page.clock.runFor(3_000);
		// 0이 되면 켜지고 시간은 사라진다
		await expect(otherFace(page)).toBeEnabled();
		await expect(otherFace(page)).not.toContainText(/\d:\d{2}/);
		await expect(otherFace(page)).toHaveAccessibleName('다른 얼굴');
	});

	test('retry_after_60_is_still_short_time_on_the_button_without_a_sentence', async ({ page }) => {
		await hitCandidate429(page, '60');
		await expect(otherFace(page)).toBeDisabled();
		await expect(otherFace(page)).toHaveText(/^\s*다른 얼굴\s*(1:00|0:59)\s*$/);
		const shown = await visibleText(page);
		expect(shown).not.toContain('새 얼굴은');
		expect(shown).not.toContain('분쯤');
		expect(shown).not.toMatch(COUNT_LEFT);
		await expect(otherFace(page)).toHaveAccessibleDescription('');
	});

	for (const [id, retryAfter, len] of [
		['ra_61', '61', '5분쯤'],
		['ra_300', '300', '5분쯤'],
		['ra_301', '301', '10분쯤'],
		['ra_1500', '1500', '25분쯤'],
		['ra_3301', '3301', '1시간쯤'],
		['ra_3600', '3600', '1시간쯤']
	] as const) {
		test(`long_429_${id}_turns_other_face_off_and_shows_the_48_wait_line_under_it`, async ({ page }) => {
			await hitCandidate429(page, retryAfter);
			const line = faceWait(len);
			await expectFace(page, cand(0, 7));
			await expect(otherFace(page)).toBeDisabled();
			// 긴 제한은 버튼에 시간을 쓰지 않는다
			await expect(otherFace(page)).not.toContainText(/\d:\d{2}/);
			await expect(otherFace(page)).toHaveAccessibleName('다른 얼굴');
			// 기다림 꼬리표: 글자 그대로, role=status(빨간 alert가 아님)
			const tag = statusWith(page, exactly(line));
			await expect(tag).toBeVisible();
			await expect(page.getByRole('alert').filter({ hasText: '새 얼굴은' })).toHaveCount(0);
			// "다른 얼굴" 아래, 버튼이 aria-describedby로 가리킨다
			const btn = await otherFace(page).boundingBox();
			const box = await tag.boundingBox();
			expect(btn).not.toBeNull();
			expect(box).not.toBeNull();
			expect(box?.y ?? -1).toBeGreaterThanOrEqual((btn?.y ?? 0) + (btn?.height ?? 0) - 1);
			await expect(otherFace(page)).toHaveAccessibleDescription(exactly(line));
			const shown = await visibleText(page);
			expect(shown).not.toContain('60분쯤');
			expect(shown).not.toMatch(len === '1시간쯤' ? /[02-9]\d*시간쯤|\d+분쯤/ : /시간쯤/);
			expect(shown).not.toMatch(COUNT_LEFT);
			// 닉네임 칸과 저장은 그대로 쓸 수 있다
			await expect(nicknameField(page)).toBeEditable();
			await nicknameField(page).fill('지니');
			await expect(nicknameConfirm(page)).toBeEnabled();
		});
	}

	test('long_429_line_goes_away_and_other_face_turns_on_after_retry_after', async ({ page }) => {
		const api = await hitCandidate429(page, '61');
		const tag = page.getByText(faceWait('5분쯤'), { exact: true });
		await expect(tag).toBeVisible();
		await page.clock.fastForward(59_000);
		await expect(otherFace(page)).toBeDisabled();
		await expect(tag).toBeVisible();
		await page.clock.fastForward(3_000);
		await expect(otherFace(page)).toBeEnabled();
		await expect(tag).toHaveCount(0);
		api.on('POST /me/icon-candidates', () => undefined);
		await otherFace(page).click();
		await expectFace(page, cand(1, 0));
	});
});
