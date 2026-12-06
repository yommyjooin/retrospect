// 처음 짓기: 서버가 뽑은 얼굴 후보(POST /me/icon-candidates, 8개) + 닉네임과 얼굴을 한 요청으로 저장(POST /me/profile).
// 명세: contracts/answers.md "사람 아이콘"·GET/POST /me/profile·POST /me/icon-candidates·PUT /me/nickname(409 profile_required),
// docs/product/requirements/person-icon-nickname.md A절·경계 상황, docs/architecture/web-client-scene.md 3절(3-3 후보, 3-4 저장·임시 저장),
// design/current/person-icon-parts.md 4절(낭독 이름: 피부는 말하지 않음, 정수 배율: 큰 그림 5px·목록 42px, 작은 그림은 머리 실루엣만),
// design/current/flow-01-entry.md 5-1·"사람 아이콘", docs/design/mobile-a4.md 12-06(#76 둘째 덩어리 준비).
import { expect, test, type Page, type Response } from '@playwright/test';
import {
	ICON_KEYS,
	SAVED_ICON,
	defaultCandidate,
	iconKey,
	installApi,
	type FakeApi,
	type Icon
} from './fake-api';
import {
	CLOTH_HEX,
	accessibleName,
	escapeRe,
	HAIR_HEX,
	SKIN_HEX,
	YARD_PATH,
	alertWith,
	colorCounts,
	expectFace,
	faceImg,
	first,
	leaveButton,
	lookWordsUpToOutfit,
	meButton,
	nicknameConfirm,
	nicknameField,
	openSheet,
	openWriter,
	otherFace,
	paper,
	questionSheet,
	statusWith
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

const cand = (b: number, i: number) => defaultCandidate(b, i);
const profileBody = (api: FakeApi, n = 0) =>
	api.callsTo('POST /me/profile')[n]?.body as { nickname: string; icon: Record<string, unknown> } | undefined;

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

test.describe('face candidates from the server', () => {
	test('naming_screen_shows_the_first_server_candidate_face_on_arrival', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNaming(page);
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
		await expectFace(page, cand(0, 0));
		await expect(otherFace(page)).toBeEnabled();
		// 고르는 단계는 없다(여러 얼굴을 늘어놓지 않는다, 11-18)
		await expect(page.getByRole('img', { name: /머리.*옷/ })).toHaveCount(1);
	});

	test('other_face_shows_the_next_candidate_without_a_new_request', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNaming(page);
		await otherFace(page).click();
		await expectFace(page, cand(0, 1));
		await otherFace(page).click();
		await expectFace(page, cand(0, 2));
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
	});

	test('after_all_eight_faces_other_face_asks_the_server_again_and_shows_its_first', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNaming(page);
		for (let i = 1; i < 8; i += 1) {
			await otherFace(page).click();
			await expectFace(page, cand(0, i));
		}
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
		await otherFace(page).click();
		await expect.poll(() => api.callsTo('POST /me/icon-candidates').length).toBe(2);
		await expectFace(page, cand(1, 0));
	});

	test('candidate_429_keeps_the_face_turns_other_face_off_until_retry_after_and_saving_still_works', async ({
		page
	}) => {
		await page.clock.install();
		const api = await installApi(page, { loggedIn: true, nickname: null });
		api.on('POST /me/icon-candidates', (_c, self) =>
			self.candidateBatches.length >= 1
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

	test('saving_still_works_while_other_face_rests_after_429', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		api.on('POST /me/icon-candidates', (_c, self) =>
			self.candidateBatches.length >= 1
				? {
						status: 429,
						body: { error: 'too_many_requests' },
						headers: { 'retry-after': '600' }
					}
				: undefined
		);
		await toNaming(page);
		for (let i = 1; i < 8; i += 1) await otherFace(page).click();
		await expectFace(page, cand(0, 7));
		const limited = candidates429(page);
		await otherFace(page).click();
		await settle429(page, limited);
		await expect(otherFace(page)).toBeDisabled();
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(profileBody(api)?.icon).toEqual(cand(0, 7));
	});
});

test.describe('saving nickname and face together', () => {
	test('saving_sends_the_nickname_and_the_shown_face_in_one_profile_request', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNaming(page);
		await otherFace(page).click();
		await otherFace(page).click();
		await expectFace(page, cand(0, 2));
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();

		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		const sent = profileBody(api);
		expect(sent?.nickname).toBe('지니');
		// 아이콘 키 9개 그대로(서버가 준 값, 웹이 바꾸거나 빼지 않는다)
		expect(Object.keys(sent?.icon ?? {}).sort()).toEqual([...ICON_KEYS].sort());
		expect(sent?.icon).toEqual(cand(0, 2));
		// 처음 짓기에 PUT /me/nickname을 쓰지 않는다(닉네임 없는 계정에는 409 profile_required)
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		// 남긴 답은 저장된 이름으로
		expect(api.mine[0]?.author_nickname).toBe('지니');
		expect(api.mine[0]?.body).toBe(BODY);
		await expect(meButton(page, '지니')).toBeVisible();
	});

	test('icon_taken_shows_another_face_saves_nothing_and_waits_for_another_tap', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		let once = true;
		api.on('POST /me/profile', (call, self) => {
			if (!once) return undefined;
			once = false;
			// 저장하려던 얼굴을 다른 계정이 막 가져갔다
			const icon = (call.body as { icon: Icon }).icon;
			self.takenIconKeys.add(iconKey(icon));
			return { status: 409, body: { error: 'icon_taken' } };
		});
		await toNaming(page);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect.poll(() => api.callsTo('POST /me/profile').length).toBe(1);
		// 새 얼굴로 바뀐다(가져간 얼굴이 아니다)
		await expect(faceImg(page)).not.toHaveAccessibleName(
			new RegExp(escapeRe(lookWordsUpToOutfit(cand(0, 0))))
		);
		const shown = await accessibleName(faceImg(page));
		// 저절로 다시 보내지 않는다. 닉네임도 저장되지 않았고 답도 남지 않았다.
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.nickname).toBeNull();
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(0);
		await expect(nicknameField(page)).toHaveValue('지니');
		// 한 번 더 누르면 지금 보이는 얼굴로 저장된다
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		const second = profileBody(api, 1)?.icon as Icon | undefined;
		expect(second).toBeDefined();
		expect(iconKey(second as Icon)).not.toBe(iconKey(cand(0, 0)));
		expect(shown).toContain(lookWordsUpToOutfit(second as Icon));
	});

	test('nickname_taken_keeps_the_same_face', async ({ page }) => {
		const api = await installApi(page, {
			loggedIn: true,
			nickname: null,
			takenNicknames: ['털실']
		});
		await toNaming(page);
		await otherFace(page).click();
		await expectFace(page, cand(0, 1));
		await nicknameField(page).fill('털실');
		await nicknameConfirm(page).click();
		await expect(alertWith(page)).toBeVisible();
		await expectFace(page, cand(0, 1));
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(profileBody(api, 1)?.icon).toEqual(cand(0, 1));
	});

	test('profile_exists_reads_the_saved_profile_and_leaves_the_answer_with_that_name', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		api.on('POST /me/profile', (_call, self) => {
			// 다른 기기에서 먼저 지었다
			self.nickname = '털실';
			self.icon = SAVED_ICON;
			return { status: 409, body: { error: 'profile_exists' } };
		});
		await toNaming(page);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		// 다시 읽고(GET /me/profile) 짓기를 닫고 하던 일(남기기)을 잇는다(web-client-scene.md 3-4, 요구사항 경계 상황)
		await expect(statusWith(page, LEFT)).toBeVisible();
		await expect(nicknameField(page)).toHaveCount(0);
		const reread = api.calls.findIndex(
			(c, i) =>
				c.method === 'GET' &&
				c.path === '/me/profile' &&
				i > api.calls.findIndex((x) => x.path === '/me/profile' && x.method === 'POST')
		);
		expect(reread).toBeGreaterThan(-1);
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.mine[0]?.author_nickname).toBe('털실');
		await expect(meButton(page, '털실')).toBeVisible();
	});

	test('face_shown_on_naming_survives_a_reload_and_is_forgotten_after_saving', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await toNaming(page);
		await otherFace(page).click();
		await expectFace(page, cand(0, 1));
		await page.reload();
		await toNaming(page);
		// 후보를 다시 받아도(둘째 묶음) 기기에 둔 얼굴을 먼저 보인다(web-client-scene.md 3-4 1)
		await expectFace(page, cand(0, 1));
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(profileBody(api)?.icon).toEqual(cand(0, 1));
		// 저장이 성공하면 기기의 얼굴 임시 저장(iconDraft)을 지운다(3-4 3)
		const keys = await page.evaluate(() => Object.keys(localStorage));
		expect(keys.filter((k) => k.includes('iconDraft'))).toEqual([]);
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
			candidates: () => [light, dark]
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
		expect(nameLight).toContain(lookWordsUpToOutfit(light));
		expect(nameDark).toBe(nameLight);
		expect(nameDark).not.toMatch(/피부|살색|밝은|짙은|어두운/);
	});

	test('large_face_is_drawn_in_whole_5px_cells', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installApi(page, {
			loggedIn: true,
			nickname: null,
			candidates: () => [{ ...cand(0, 0), skin: 2 }]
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
		await openSheet(page);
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
				candidates: () => [small(style)]
			});
			await toNaming(page);
			await nicknameField(page).fill('지니');
			await nicknameConfirm(page).click();
			await expect(statusWith(page, LEFT)).toBeVisible();
			await page.waitForTimeout(2_500);
			const counts = await colorCounts(page, meButton(page, '지니'));
			if (hairSeen) expect(counts.get(PINK_HAIR) ?? 0).toBeGreaterThan(0);
			else expect(counts.get(PINK_HAIR) ?? 0).toBe(0);
			expect(counts.get(PINK_GLASSES) ?? 0, '작은 그림에 안경').toBe(0);
		});
	}
});
