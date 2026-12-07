// 닉네임 짓기의 얼굴(사람 아이콘): 서버 후보를 받아 보이고, "다른 얼굴"로 다음 후보, 닉네임과 아이콘을 한 요청으로 저장.
// 명세: contracts/answers.md "사람 아이콘"·`GET /me/profile`·`POST /me/icon-candidates`·`POST /me/profile`·`PUT /me/nickname`(#76 2a),
// requirements/person-icon-nickname.md A절·경계 상황, docs/design/flows.md 4-B, flow-01-entry.md 5-1·"사람 아이콘"·"문구",
// person-icon-parts.md 4절(화면 낭독 이름), 이슈 #118.
import { expect, test, type Page } from '@playwright/test';
import {
	FakeApi,
	ICON_KEYS,
	candidateBatch,
	iconKey,
	installApi,
	testIcon,
	type Call,
	type Icon
} from './fake-api';
import {
	CLOTH_WORDS,
	HAIR_COLOR_WORDS,
	NO_RESPONSE_LINE,
	OLD_CUT_LINE,
	SERVER_LINE,
	YARD_PATH,
	alertExactly,
	alertWith,
	exactly,
	faceImg,
	faceOf,
	first,
	firstCandidate,
	goToOtp,
	lookWordsUpToOutfit,
	meButton,
	nicknameConfirm,
	nicknameField,
	openWriter,
	otherFace,
	paper,
	recordAnnouncements,
	statusWith,
	typeOtp,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY = '창가에서 마신 첫 커피';
const SAVED = /^남겼어요$/;
// 12-07 2차 46(flow-01-entry.md "문구"). 글자 그대로 본다
const TAKEN_TOAST = '그 얼굴은 방금 다른 사람이 받아서, 새 얼굴로 바꿨어요';
/** 남은 횟수 표시("1/10", "3번 남음")가 없다(12-07 2차) */
const COUNT_LEFT = /\d+\s*\/\s*\d+|\d+\s*(번|회)\s*남/;

/** person-icon-parts.md 4절의 낭독 이름 예 "갈색 긴 머리, 초록 베레모, 파란 옷, 보라 목도리"와 같은 아이콘 */
const DOC_ICON: Icon = {
	skin: 1,
	hair_style: 1,
	hair_color: 1,
	headwear: 3,
	headwear_color: 2,
	accessory: 0,
	accessory_color: 0,
	outfit_color: 1,
	scarf_color: 4
};

/** 처음 온 사람: 글을 쓰고 남기기 → 번호 → 인증번호 → 닉네임 짓기 화면까지 */
async function toNaming(page: Page, api: FakeApi): Promise<void> {
	await page.goto(YARD_PATH);
	await openWriter(page, first());
	await paper(page).pressSequentially(BODY);
	await goToOtp(page);
	await typeOtp(page, api.otp);
	await expect(nicknameField(page)).toBeVisible();
	await firstCandidate(api);
}

function batch(api: FakeApi, n: number): Icon[] {
	const b = api.servedBatches[n];
	if (!b) throw new Error(`후보 묶음 ${n}번을 준 적이 없다`);
	return b;
}

function at(b: Icon[], i: number): Icon {
	const icon = b[i];
	if (!icon) throw new Error(`후보 ${i}번이 없다`);
	return icon;
}

test.describe('face on the naming screen', () => {
	test('naming_screen_already_shows_a_face_from_server_candidates_with_a_screen_reader_name', async ({
		page
	}) => {
		const api = await installApi(page, {
			isNewUser: true,
			candidateBatches: [[DOC_ICON, ...candidateBatch(1).slice(0, 7)]]
		});
		await toNaming(page, api);
		// 들어오면 서버에 후보를 한 번 받는다(클라이언트는 뽑지 않는다)
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
		const face = faceOf(page, DOC_ICON);
		await expect(face).toBeVisible();
		// 고르는 단계는 없다: 얼굴은 하나만 보인다(여러 얼굴을 늘어놓지 않는다, 11-18)
		await expect(faceImg(page)).toHaveCount(1);
		// 낭독 이름: 머리·모자·옷을 말한다. 없음인 장신구(안경)와 피부는 말하지 않는다
		await expect(face).toHaveAccessibleName(/갈색 긴 머리/);
		await expect(face).toHaveAccessibleName(/초록 베레모/);
		await expect(face).toHaveAccessibleName(/파란 옷/);
		await expect(face).not.toHaveAccessibleName(/안경|피부/);
		// 칸은 빈 칸(미리 채우지 않음), "다른 얼굴"이 있다
		await expect(nicknameField(page)).toHaveValue('');
		await expect(otherFace(page)).toBeVisible();
		await expect(otherFace(page)).toBeEnabled();
		// 평소 이름은 정확히 "다른 얼굴"(남은 시간은 짧은 429 동안만 붙는다, 12-07 2차 47)
		await expect(otherFace(page)).toHaveAccessibleName('다른 얼굴');
	});

	test('other_face_shows_the_next_candidate_each_time_without_asking_the_server_again', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNaming(page, api);
		const b0 = batch(api, 0);
		await expect(faceOf(page, at(b0, 0))).toBeVisible();
		for (let i = 1; i < 8; i += 1) {
			await otherFace(page).click();
			await expect(faceOf(page, at(b0, i)), `후보 ${i}번`).toBeVisible();
			await expect(faceOf(page, at(b0, i - 1)), `후보 ${i - 1}번은 사라짐`).toHaveCount(0);
		}
		// 8개를 다 보일 때까지 새 후보를 요청하지 않는다(requirements A: 다 쓰면 다시 받는다)
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
	});

	test('other_face_after_all_eight_candidates_asks_for_new_candidates_and_shows_one', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNaming(page, api);
		const b0 = batch(api, 0);
		for (let i = 1; i < 8; i += 1) {
			await otherFace(page).click();
			await expect(faceOf(page, at(b0, i))).toBeVisible();
		}
		await otherFace(page).click();
		await expect.poll(() => api.callsTo('POST /me/icon-candidates').length).toBe(2);
		await expect(faceOf(page, at(batch(api, 1), 0))).toBeVisible();
		await expect(faceOf(page, at(b0, 7))).toHaveCount(0);
		// 새 묶음에서도 다음 후보로 간다
		await otherFace(page).click();
		await expect(faceOf(page, at(batch(api, 1), 1))).toBeVisible();
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(2);
	});
});

test.describe('saving nickname and face together', () => {
	test('save_sends_the_nickname_and_the_shown_face_as_nine_icon_keys_in_one_request', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNaming(page, api);
		const b0 = batch(api, 0);
		await otherFace(page).click();
		await otherFace(page).click();
		const shown = at(b0, 2);
		await expect(faceOf(page, shown)).toBeVisible();
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();

		const saves = api.callsTo('POST /me/profile');
		expect(saves).toHaveLength(1);
		const body = saves[0]?.body as { nickname?: unknown; icon?: Record<string, unknown> };
		expect(body.nickname).toBe('지니');
		// 아이콘은 키가 정확히 9개, 값은 보던 얼굴 그대로(정수)
		expect(Object.keys(body.icon ?? {}).sort()).toEqual([...ICON_KEYS].sort());
		expect(body.icon).toEqual(shown);
		for (const k of ICON_KEYS) expect(Number.isInteger(body.icon?.[k]), k).toBe(true);
		// 처음 짓기는 PUT /me/nickname을 쓰지 않는다(닉네임 없는 계정에는 409 profile_required)
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
	});

	test('after_saving_the_answer_is_left_right_away_and_the_yard_shows_me', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await toNaming(page, api);
		await nicknameField(page).fill('포근한 털실');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		await expect(meButton(page, '포근한 털실')).toBeVisible();
		// 저장 → 남기기 한 번(사람이 다시 누르지 않는다)
		const posts = api.callsTo('POST /invites/{code}/answers');
		expect(posts).toHaveLength(1);
		expect(posts[0]?.body).toMatchObject({ question_id: first().id, body: BODY });
		expect(api.mine[0]?.author_nickname).toBe('포근한 털실');
		const saveAt = api.calls.findIndex((c) => c.method === 'POST' && c.path === '/me/profile');
		const postAt = api.calls.findIndex((c) => c.method === 'POST' && c.path.endsWith('/answers'));
		expect(saveAt).toBeGreaterThanOrEqual(0);
		expect(saveAt).toBeLessThan(postAt);
	});

	test('pressing_save_twice_quickly_saves_the_profile_once', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		api.on('POST /me/profile', async (call, self) => {
			await new Promise((r) => setTimeout(r, 800));
			return self.defaultReply(call);
		});
		await toNaming(page, api);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).dblclick();
		await expect(statusWith(page, SAVED)).toBeVisible();
		await page.waitForTimeout(300);
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(1);
	});
});

test.describe('saving errors', () => {
	test('icon_taken_shows_the_46_toast_then_a_new_face_announcement_keeps_the_name_and_a_second_press_saves', async ({
		page
	}) => {
		const taken = testIcon(0);
		const api = await installApi(page, { isNewUser: true });
		await toNaming(page, api);
		await expect(faceOf(page, taken)).toBeVisible();
		// 후보를 받은 뒤 그사이 다른 계정이 그 얼굴을 저장했다(서버는 후보를 잡아 두지 않는다)
		api.takenIconKeys.add(iconKey(taken));
		await nicknameField(page).fill('지니');
		const announced = await recordAnnouncements(page);
		await nicknameConfirm(page).click();

		// 토스트 46 글자 그대로(12-07 2차). 닉네임 칸 오류(alert)가 아니고 "남겼어요"도 아니다
		await expect(statusWith(page, exactly(TAKEN_TOAST))).toBeVisible();
		await expect(alertWith(page)).toHaveCount(0);
		await expect(nicknameField(page)).not.toHaveAttribute('aria-invalid', 'true');
		await expect(statusWith(page, SAVED)).toHaveCount(0);
		// 서버는 아무것도 저장하지 않았다. 화면은 새 후보를 받아 그 얼굴로 바꾼다(requirements A, 12-06 답 N2)
		await expect.poll(() => api.callsTo('POST /me/icon-candidates').length).toBe(2);
		const fresh = at(batch(api, 1), 0);
		await expect(faceOf(page, fresh)).toBeVisible();
		await expect(faceOf(page, taken)).toHaveCount(0);
		expect(api.nickname).toBeNull();
		expect(api.mine).toHaveLength(0);
		// 닉네임은 그대로, 사람이 한 번 더 누른다(저절로 다시 저장하지 않는다, 답도 보내지 않는다)
		await expect(nicknameField(page)).toHaveValue('지니');
		await page.waitForTimeout(800);
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(0);
		// 스크린리더: 토스트를 먼저, 이어서 "새 얼굴: {바뀐 얼굴의 낭독 이름}"(flow-01-entry.md "얼굴 안내")
		const said = await announced();
		const toastAt = said.findIndex((t) => t.includes(TAKEN_TOAST));
		const faceLine = `새 얼굴: ${lookWordsUpToOutfit(fresh)}`;
		const faceAt = said.findIndex((t) => t.includes(faceLine));
		expect(toastAt, said.join(' | ')).toBeGreaterThan(-1);
		expect(faceAt, said.join(' | ')).toBeGreaterThan(-1);
		expect(toastAt, said.join(' | ')).toBeLessThanOrEqual(faceAt);
		if (toastAt === faceAt) {
			const t = said[toastAt] ?? '';
			expect(t.indexOf(TAKEN_TOAST)).toBeLessThan(t.indexOf(faceLine));
		}
		// 가져간 얼굴을 "새 얼굴"로 읽지 않는다
		expect(said.some((t) => t.includes(`새 얼굴: ${lookWordsUpToOutfit(taken)}`))).toBe(false);

		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		const saves = api.callsTo('POST /me/profile');
		expect(saves).toHaveLength(2);
		expect(saves[1]?.body).toMatchObject({ nickname: '지니', icon: fresh });
		expect(api.icon).toEqual(fresh);
		expect(api.mine[0]?.body).toBe(BODY);
	});

	test('profile_exists_carries_on_with_the_name_already_saved_leaves_the_answer_and_only_says_left', async ({
		page
	}) => {
		// 다른 기기에서 먼저 지었다(requirements 경계 상황 "두 기기에서 동시에 처음 짓기")
		const api = await installApi(page, { isNewUser: true });
		api.on('POST /me/profile', (_call, self) => {
			self.nickname = '먼저 지은 이름';
			self.icon = testIcon(400);
			return { status: 409, body: { error: 'profile_exists' } };
		});
		await toNaming(page, api);
		await nicknameField(page).fill('지니');
		const announced = await recordAnnouncements(page);
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.mine).toHaveLength(1);
		expect(api.mine[0]?.body).toBe(BODY);
		await expect(meButton(page, '먼저 지은 이름')).toBeVisible();
		await expect(nicknameField(page)).toHaveCount(0);
		expect(api.mine[0]?.author_nickname).toBe('먼저 지은 이름');
		// 409 뒤 GET /me/profile로 다시 읽는다(web-client-scene.md 3-4, 요구사항 경계 상황)
		const postAt = api.calls.findIndex((c) => c.method === 'POST' && c.path === '/me/profile');
		const rereadAt = api.calls.findIndex((c, i) => i > postAt && c.method === 'GET' && c.path === '/me/profile');
		expect(rereadAt).toBeGreaterThan(postAt);
		// 다시 저장하지 않고, 바꾸기로 처리하지 않는다
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		// 안내 없음(12-07 2차): 토스트·스크린리더 알림은 "남겼어요" 하나
		await page.waitForTimeout(800);
		expect(await announced()).toEqual(['남겼어요']);
		await expect(alertWith(page)).toHaveCount(0);
	});

	test('taken_nickname_from_profile_save_shows_an_error_and_keeps_the_same_face', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true, takenNicknames: ['눈오리'] });
		await toNaming(page, api);
		await otherFace(page).click();
		const shown = at(batch(api, 0), 1);
		await expect(faceOf(page, shown)).toBeVisible();
		await nicknameField(page).fill('눈오리');
		await nicknameConfirm(page).click();
		await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
		await expect(nicknameField(page)).toHaveAttribute('aria-invalid', 'true');
		// 닉네임 겹침은 얼굴을 바꾸지 않는다
		await expect(faceOf(page, shown)).toBeVisible();
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(1);
		expect(api.mine).toHaveLength(0);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.callsTo('POST /me/profile').at(-1)?.body).toMatchObject({ nickname: '지니', icon: shown });
	});

	test('network_cut_while_saving_shows_the_27_line_under_the_field_keeps_name_and_face_and_retry_saves', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: true });
		let cutOnce = true;
		api.on('POST /me/profile', () => {
			if (!cutOnce) return undefined;
			cutOnce = false;
			return { status: 0, abort: true };
		});
		await toNaming(page, api);
		const shown = at(batch(api, 0), 0);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		// 끊김은 27번 한 줄(12-07 2차). 옛 "연결이 잠깐 끊겼어요"·28번은 없다
		await expect(alertExactly(page, NO_RESPONSE_LINE)).toBeVisible();
		const shownText = await visibleText(page);
		expect(shownText).not.toContain(OLD_CUT_LINE);
		expect(shownText).not.toContain(SERVER_LINE);
		await expect(nicknameField(page)).toBeVisible();
		await expect(nicknameField(page)).toHaveValue('지니');
		await expect(faceOf(page, shown)).toBeVisible();
		expect(api.mine).toHaveLength(0);
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.callsTo('POST /me/profile').at(-1)?.body).toMatchObject({ nickname: '지니', icon: shown });
	});

	for (const { id, status, error } of [
		{ id: 'unavailable_503', status: 503, error: 'unavailable' },
		{ id: 'internal_500', status: 500, error: 'internal' }
	]) {
		test(`saving_${id}_shows_the_28_line_under_the_field_and_keeps_name_and_face`, async ({ page }) => {
			const api = await installApi(page, { isNewUser: true });
			api.on('POST /me/profile', () => ({ status, body: { error } }));
			await toNaming(page, api);
			await otherFace(page).click();
			const shown = at(batch(api, 0), 1);
			await expect(faceOf(page, shown)).toBeVisible();
			await nicknameField(page).fill('지니');
			await nicknameConfirm(page).click();
			// 그 밖은 28번 한 줄(12-07 2차)
			await expect(alertExactly(page, SERVER_LINE)).toBeVisible();
			const shownText = await visibleText(page);
			expect(shownText).not.toContain(OLD_CUT_LINE);
			expect(shownText).not.toContain(NO_RESPONSE_LINE);
			await expect(nicknameField(page)).toHaveValue('지니');
			await expect(faceOf(page, shown)).toBeVisible();
			expect(api.mine).toHaveLength(0);
			await expect(statusWith(page, SAVED)).toHaveCount(0);
			// 저절로 다시 보내지 않는다
			await page.waitForTimeout(800);
			expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		});
	}
});

test.describe('candidate request limit', () => {
	test('candidate_429_keeps_the_face_turns_off_other_face_and_saving_still_works', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		api.on('POST /me/icon-candidates', (_call, self) =>
			self.servedBatches.length >= 1
				? { status: 429, body: { error: 'too_many_requests' }, headers: { 'retry-after': '37' } }
				: undefined
		);
		await toNaming(page, api);
		const b0 = batch(api, 0);
		for (let i = 1; i < 8; i += 1) {
			await otherFace(page).click();
			await expect(faceOf(page, at(b0, i))).toBeVisible();
		}
		// 8개를 다 써서 새 후보를 요청 → 429
		await otherFace(page).click();
		await expect.poll(() => api.callsTo('POST /me/icon-candidates').length).toBe(2);
		// 보이던 얼굴은 그대로, "다른 얼굴"만 잠깐 꺼진다(requirements A·경계 상황)
		await expect(faceOf(page, at(b0, 7))).toBeVisible();
		await expect(otherFace(page)).toBeDisabled();
		// 남은 횟수를 보이지 않는다(12-07 2차: "1/10" 없음). 남은 시간은 버튼 안에만(47, nickname-face.e2e.ts)
		expect(await visibleText(page)).not.toMatch(COUNT_LEFT);
		await expect(page.getByText(/37\s*초/)).toHaveCount(0);
		// 저장은 된다
		await nicknameField(page).fill('지니');
		await expect(nicknameConfirm(page)).toBeEnabled();
		await nicknameConfirm(page).click();
		await expect(statusWith(page, SAVED)).toBeVisible();
		expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({ nickname: '지니', icon: at(b0, 7) });
	});
});

test.describe('fake api follows the contract', () => {
	// 가짜 API 자체의 계약 흉내를 확인한다(화면을 거치지 않는다). 구현이 옛 방식(PUT으로 처음 짓기)을 쓰면 이 409로 막힌다.
	test('put_nickname_without_a_nickname_is_409_profile_required_and_profile_post_follows_check_order', () => {
		const fake = new FakeApi({});
		fake.loggedIn = true;
		const put = fake.defaultReply(callOf('PUT', '/me/nickname', { nickname: '지니' }));
		expect(put).toMatchObject({ status: 409, body: { error: 'profile_required' } });
		expect(fake.nickname).toBeNull();

		const bad = { ...testIcon(1), extra: 1 };
		expect(fake.defaultReply(callOf('POST', '/me/profile', []))).toMatchObject({ status: 400 });
		expect(fake.defaultReply(callOf('POST', '/me/profile', { nickname: '', icon: bad }))).toMatchObject({
			body: { error: 'invalid_nickname' }
		});
		expect(fake.defaultReply(callOf('POST', '/me/profile', { nickname: '지니', icon: bad }))).toMatchObject({
			body: { error: 'invalid_icon' }
		});
		const hairOut = { ...testIcon(1), hair_color: 8 };
		expect(fake.defaultReply(callOf('POST', '/me/profile', { nickname: '지니', icon: hairOut }))).toMatchObject({
			body: { error: 'invalid_icon' }
		});
		const ok = fake.defaultReply(callOf('POST', '/me/profile', { nickname: '지니', icon: testIcon(1) }));
		expect(ok).toMatchObject({ status: 201, body: { nickname: '지니', icon: testIcon(1) } });
		// 같은 값으로 다시: 200, 다른 값: profile_exists
		expect(fake.defaultReply(callOf('POST', '/me/profile', { nickname: '지니', icon: testIcon(1) }))).toMatchObject(
			{ status: 200 }
		);
		expect(fake.defaultReply(callOf('POST', '/me/profile', { nickname: '지니', icon: testIcon(2) }))).toMatchObject(
			{ status: 409, body: { error: 'profile_exists' } }
		);
		const cands = fake.defaultReply(callOf('POST', '/me/icon-candidates', null)).body as { candidates: Icon[] };
		expect(cands.candidates).toHaveLength(8);
		expect(new Set(cands.candidates.map(iconKey)).size).toBe(8);
		// 시험 후보의 낭독 말은 서로 다르다(어느 후보가 보이는지 이름으로 가린다)
		const words = new Set(Array.from({ length: 128 }, (_v, n) => lookWordsUpToOutfit(testIcon(n))));
		expect(words.size).toBe(128);
		expect(HAIR_COLOR_WORDS).toHaveLength(8);
		expect(CLOTH_WORDS).toHaveLength(8);
		// 이미 쓰인 비교 키는 후보에 나오지 않는다(계약: 안 쓰인 조합에서 뽑는다)
		fake.takenIconKeys.add(iconKey(testIcon(9)));
		const next = fake.defaultReply(callOf('POST', '/me/icon-candidates', null)).body as { candidates: Icon[] };
		expect(next.candidates.map(iconKey)).not.toContain(iconKey(testIcon(9)));
	});

	test('fake_season_summary_and_answers_follow_the_93_contract_shape', () => {
		// #93: 시즌은 people_count(답 개수 없음), 요약 questions는 has_mine만, participants에 icon, 공개 전 답 목록은 내 답만
		const fake = new FakeApi({ loggedIn: true, nickname: '지니', participant: true, otherNicknames: ['눈오리'] });
		const season = (fake.defaultReply(callOf('GET', '/invites/7K3MQ9TD', null)).body as { season: object }).season;
		expect(season).toHaveProperty('people_count');
		expect(JSON.stringify(season)).not.toContain('answer_count');
		const summary = fake.defaultReply(callOf('GET', '/invites/7K3MQ9TD/summary', null)).body as {
			summary: { questions: object[]; participants: { icon: unknown }[] };
		};
		for (const q of summary.summary.questions) expect(Object.keys(q).sort()).toEqual(['has_mine', 'question_id']);
		for (const p of summary.summary.participants) expect(p.icon).not.toBeNull();
		const list = fake.defaultReply(callOf('GET', '/invites/7K3MQ9TD/answers', null)).body as {
			answers: { is_mine: boolean }[];
		};
		expect(list.answers.every((a) => a.is_mine)).toBe(true);
	});
});

function callOf(method: string, path: string, body: unknown): Call {
	// 웹이 보내는 요청처럼(auth 계약 "웹 세션": X-Client: web, Origin)
	const headers = { 'x-client': 'web', origin: 'http://localhost' };
	return { method, path, url: `https://api.example${path}`, body, headers };
}

