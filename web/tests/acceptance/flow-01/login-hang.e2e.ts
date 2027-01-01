// 남기기 → 로그인 시트(번호 → 인증번호 → 처음이면 닉네임·얼굴) → 쓰던 글 그대로 남음 → 질문 시트(12-24 #737 F4) → 뒤로 → 마당.
// 처음 닉네임 짓기는 POST /me/profile(닉네임 + 아이콘 한 요청, answers 계약 #76 2a, 이슈 #118).
// 명세: docs/design/flows.md 1-A 화면 순서·탭 수, 3절 분기표·로딩, 4절 화면 순서·분기표, 4-B 닉네임 짓기,
// web-client-parts.md 2-4·2-5·2-6 2, web-client-auth.md 2-2·2-6·4절, flow-01-entry.md 4-1–6-2.
import { expect, test } from '@playwright/test';
import { API_ORIGIN, CODE, ICON_KEYS, fetchLog, installApi } from './fake-api';
import {
	PHONE_DIGITS,
	TapCounter,
	YARD_PATH,
	anyStatusText,
	draftKeys,
	dumpDeviceStorage,
	expectOnSheetThenBackToYard,
	faceOf,
	firstCandidate,
	first,
	firstCallIndex,
	goToOtp,
	leaveButton,
	meButton,
	myAnswerRow,
	nicknameConfirm,
	nicknameField,
	openSheet,
	openWriter,
	otpField,
	paper,
	phoneField,
	phoneLogin,
	questionSheet,
	requestCode,
	sheetClose,
	statusWith,
	tree,
	typeOtp,
	writeRow
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const BODY = '바다 앞 작은 카페';
const LEFT = /^남겼어요$/;

test.describe('first leave with login', () => {
	test('first_timer_leaves_after_phone_code_and_nickname_and_stays_on_the_sheet_with_my_answer', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(nicknameField(page)).toBeVisible();
		// 닉네임 칸은 저절로 포커스하지 않는다(키보드가 아이콘을 가린다)
		await expect(nicknameField(page)).not.toBeFocused();
		// 얼굴은 서버 후보의 첫 번째(고르는 단계 없음)
		await expect(faceOf(page, await firstCandidate(api))).toBeVisible();
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();

		await expect(statusWith(page, LEFT)).toBeVisible();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${CODE}`);
		await expect(paper(page)).toBeHidden();
		// 12-24 #737 F4: 마당이 아니라 질문 시트. 그 줄은 바로 "내 답"이다. 뒤로 한 번에 마당
		await expect(myAnswerRow(page, first())).toBeVisible();
		await expectOnSheetThenBackToYard(page);
		await expect(meButton(page, '지니')).toBeVisible();

		// 보낸 값: 번호는 본문으로, 인증번호, 닉네임, 쓰던 글 그대로
		const req = api.callsTo('POST /auth/otp/request')[0]?.body as {
			phone: string;
		};
		expect(req.phone.replace(/\D/g, '')).toBe(PHONE_DIGITS);
		expect(api.callsTo('POST /auth/otp/verify')[0]?.body).toMatchObject({
			code: api.otp
		});
		// 처음 짓기는 POST /me/profile 한 요청(닉네임 + 보인 얼굴 = 첫 후보, 아이콘 키 9개). PUT /me/nickname은 부르지 않는다(#118).
		const profiles = api.callsTo('POST /me/profile');
		expect(profiles).toHaveLength(1);
		const sent = profiles[0]?.body as {
			nickname: string;
			icon: Record<string, unknown>;
		};
		expect(sent.nickname).toBe('지니');
		expect(Object.keys(sent.icon).sort()).toEqual([...ICON_KEYS].sort());
		expect(sent.icon).toEqual(api.servedBatches[0]?.[0]);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		expect(api.nickname).toBe('지니');
		expect(api.icon).toEqual(api.servedBatches[0]?.[0]);
		const posts = api.callsTo('POST /invites/{code}/answers');
		expect(posts).toHaveLength(1);
		expect(posts[0]?.body).toMatchObject({
			question_id: first().id,
			body: BODY
		});
		// 순서: 인증 → 아이콘 후보 → 처음 짓기 → 남기기
		const verify = firstCallIndex(api, 'POST /auth/otp/verify');
		const candidates = firstCallIndex(api, 'POST /me/icon-candidates');
		const nick = firstCallIndex(api, 'POST /me/profile');
		const post = firstCallIndex(api, 'POST /invites/{code}/answers');
		expect(verify).toBeLessThan(candidates);
		expect(candidates).toBeLessThan(nick);
		expect(nick).toBeLessThan(post);

		// 남기기가 성공하면 그 글의 저장분을 지운다(parts 2-4 7, 2-6 2)
		await expect.poll(() => draftKeys(page)).toEqual([]);
		// 시트를 다시 열면 그 질문은 "내 답"
		await openSheet(page);
		await expect(myAnswerRow(page, first())).toBeVisible();
	});

	test('returning_number_with_nickname_leaves_right_after_code_without_nickname_step', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nickname: '털실' });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(statusWith(page, LEFT)).toBeVisible();
		await expect(nicknameField(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		expect(api.callsTo('POST /me/profile')).toHaveLength(0);
		expect(api.callsTo('POST /me/icon-candidates')).toHaveLength(0);
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(1);
		await expect(meButton(page, '털실')).toBeVisible();
	});

	test('returning_number_without_nickname_is_asked_for_a_nickname_before_leaving', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nickname: null });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(nicknameField(page)).toBeVisible();
		// 닉네임을 짓기 전에는 남지 않았다
		expect(api.mine).toHaveLength(0);
		await expect(faceOf(page, await firstCandidate(api))).toBeVisible();
		await nicknameField(page).fill('솔방울');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(api.mine).toHaveLength(1);
		expect(api.mine[0]?.body).toBe(BODY);
		expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({ nickname: '솔방울' });
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
	});

	test('logged_in_person_with_nickname_leaves_without_login_sheet', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: '털실' });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		await expect(phoneLogin(page)).toHaveCount(0);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(0);
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(1);
	});

	test('logged_in_person_without_nickname_names_first_then_leaves', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: null });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).click();
		await expect(nicknameField(page)).toBeVisible();
		await expect(phoneLogin(page)).toHaveCount(0);
		await expect(faceOf(page, await firstCandidate(api))).toBeVisible();
		await nicknameField(page).fill('눈오리');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(api.mine[0]?.body).toBe(BODY);
		expect(api.callsTo('POST /me/profile')[0]?.body).toMatchObject({
			nickname: '눈오리',
			icon: api.servedBatches[0]?.[0]
		});
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
	});
});

// 로그인 단계의 정한 문구(flow-01-entry.md "문구" 8–12·화면 제목 넷·닉네임 설명, 12-06 8차·9차).
test.describe('login steps say the decided words', () => {
	test('login_sheet_phone_code_and_nickname_steps_show_decided_titles_and_lines', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).click();
		await expect(page.getByText('남기기 전에 로그인해요', { exact: true })).toBeVisible();
		await expect(
			page.getByText('쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.', {
				exact: true
			})
		).toBeVisible();
		await phoneLogin(page).click();
		await expect(page.getByText('휴대폰 번호를 알려 주세요', { exact: true })).toBeVisible();
		await expect(
			page.getByText('번호는 로그인에만 쓰고, 다른 사람에게는 닉네임만 보여요.', { exact: true })
		).toBeVisible();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await expect(page.getByText('문자로 온 6자리를 적어 주세요', { exact: true })).toBeVisible();
		await typeOtp(page, api.otp);
		await expect(page.getByText('닉네임을 지어 주세요', { exact: true })).toBeVisible();
		await expect(
			page.getByText('다른 사람에게는 이 이름만 보이고, 나중에 바꿀 수 있어요.', { exact: true })
		).toBeVisible();
		await expect(nicknameConfirm(page)).toBeVisible();
		// 동사 "걸기" 계열은 어느 단계에도 없다(12-06 3차)
		expect(await page.locator('body').innerText()).not.toMatch(/걸기|걸어|걸었|걸 수/);
	});
});

test.describe('draft survives the login detour', () => {
	test('closing_login_sheet_returns_to_writer_with_text_and_nothing_left', async ({ page }) => {
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).click();
		await expect(phoneLogin(page)).toBeVisible();
		await sheetClose(page).click();
		await expect(phoneLogin(page)).toBeHidden();
		await expect(paper(page)).toHaveValue(BODY);
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(0);
		// 다시 남기기 → 로그인 시트
		await leaveButton(page).click();
		await expect(phoneLogin(page)).toBeVisible();
	});

	test('leaving_at_phone_step_returns_to_writer_with_text', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).click();
		await phoneLogin(page).click();
		await expect(phoneField(page)).toBeVisible();
		// 브라우저 뒤로 가기로 로그인 단계를 빠져나온다(시트·단계는 기록을 쌓는다, web-client.md 1-2)
		for (let i = 0; i < 3 && !(await paper(page).isVisible()); i += 1) {
			await page.goBack();
			await page.waitForTimeout(300);
		}
		await expect(paper(page)).toBeVisible();
		await expect(paper(page)).toHaveValue(BODY);
	});

	test('reload_at_code_step_keeps_the_draft_and_logging_in_later_leaves_it_and_clears_it', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: false, nickname: '털실' });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await page.reload();
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await expect(paper(page)).toHaveValue(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(api.mine[0]?.body).toBe(BODY);
		await expect.poll(() => draftKeys(page)).toEqual([]);
	});

	test('leave_failure_after_naming_keeps_text_shows_banner_and_retry_does_not_ask_again', async ({
		page
	}) => {
		const api = await installApi(page, { isNewUser: true });
		let failOnce = true;
		api.on('POST /invites/{code}/answers', () => {
			if (!failOnce) return undefined;
			failOnce = false;
			return { status: 503, body: { error: 'unavailable' } };
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();

		await expect(page.getByText('남기지 못했어요. 다시 남겨 주세요.')).toBeVisible();
		await expect(paper(page)).toHaveValue(BODY);
		expect(await draftKeys(page)).toHaveLength(1);

		await leaveButton(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		await expect(nicknameField(page)).toHaveCount(0);
		await expect(phoneField(page)).toHaveCount(0);
		// 이름은 다시 묻지 않는다: 처음 짓기는 한 번
		expect(api.callsTo('POST /me/profile')).toHaveLength(1);
		expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		expect(api.callsTo('POST /auth/otp/verify')).toHaveLength(1);
		expect(api.mine[0]?.body).toBe(BODY);
	});

	test('network_cut_while_leaving_keeps_text_on_the_writer', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: '털실' });
		api.on('POST /invites/{code}/answers', () => ({ status: 0, abort: true }));
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).click();
		// 12-26 #454 acceptance-change: 끊김은 W-454f 문장. 앞 판은 "남기지 못했어요"
		await expect(page.getByText('남겨졌는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.', { exact: true })).toBeVisible();
		await expect(paper(page)).toHaveValue(BODY);
		expect(await draftKeys(page)).toHaveLength(1);
		await expect(statusWith(page, LEFT)).toHaveCount(0);
	});
});

test.describe('leaving once', () => {
	test('double_tapping_leave_sends_one_request', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: '털실' });
		api.on('POST /invites/{code}/answers', async (call, self) => {
			await new Promise((r) => setTimeout(r, 800));
			return self.defaultReply(call);
		});
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await leaveButton(page).dblclick();
		await expect(statusWith(page, LEFT)).toBeVisible();
		await page.waitForTimeout(300);
		expect(api.callsTo('POST /invites/{code}/answers')).toHaveLength(1);
	});
});

test.describe('three taps', () => {
	test('logged_in_person_new_to_season_leaves_within_three_taps', async ({ page }) => {
		const api = await installApi(page, { loggedIn: true, nickname: '털실' });
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		const taps = new TapCounter();
		await taps.tap(tree(page)); // 1. 트리 (안내 말풍선이 있어도 누름이 지나간다)
		await taps.tap(writeRow(page, first())); // 2. 질문 줄
		await page.keyboard.type(BODY); // 글쓰기는 입력칸에 저절로 포커스: 탭이 아니다
		await taps.tap(leaveButton(page)); // 3. 남기기
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(taps.count).toBeLessThanOrEqual(3);
		expect(api.mine[0]?.body).toBe(BODY);
	});

	test('first_timer_reaches_login_within_three_taps_with_the_invite_bubble_up', async ({ page }) => {
		const api = await installApi(page, { isNewUser: false, nickname: '털실' });
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		const taps = new TapCounter();
		const bubble = anyStatusText(page).first();
		await expect(bubble).toBeVisible();
		const box = await bubble.boundingBox();
		if (!box) throw new Error('초대 말풍선이 없다');
		await taps.tapAt(page, box.x + box.width / 2, box.y + box.height / 2); // 1. 트리(말풍선 위)
		await expect(questionSheet(page)).toBeVisible();
		await taps.tap(writeRow(page, first())); // 2
		await page.keyboard.type(BODY);
		await taps.tap(leaveButton(page)); // 3
		await expect(phoneLogin(page)).toBeVisible();
		expect(taps.count).toBeLessThanOrEqual(3);
		// 로그인 입력은 세지 않는다
		await phoneLogin(page).click();
		await phoneField(page).pressSequentially(PHONE_DIGITS);
		await requestCode(page).click();
		await otpField(page).pressSequentially(api.otp);
		await expect(statusWith(page, LEFT)).toBeVisible();
	});
});

test.describe('web session is a cookie', () => {
	test('web_never_keeps_the_session_token_in_javascript_storage', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();

		const stored = await dumpDeviceStorage(page);
		expect(stored).not.toContain(api.token);
		// 로그인 뒤 요청에 토큰을 싣지 않는다(쿠키는 브라우저가 싣는다)
		for (const call of api.calls) {
			expect(call.headers['authorization'], `${call.method} ${call.path}`).toBeUndefined();
			expect(call.url).not.toContain(api.token);
			expect(JSON.stringify(call.body ?? '')).not.toContain(api.token);
		}
	});

	// auth 계약 "웹 세션": 웹 요청은 X-Client: web. 웹 verify 응답에는 token 키가 없다(가짜 API도 주지 않는다).
	// 오류·측정 보고(POST /client-reports)는 이 규칙 밖이다(web-client-auth.md 5절 4).
	test('session_api_requests_carry_x_client_web_and_login_works_without_a_body_token', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		const expectWebOnly = () => {
			for (const call of api.calls.filter((c) => c.path !== '/client-reports')) {
				const what = `${call.method} ${call.path}`;
				expect(call.headers['x-client'], what).toBe('web');
				expect(call.headers['authorization'], what).toBeUndefined();
			}
		};
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		// 로그인까지의 요청(GET /auth/me, 인증번호 받기·확인)부터 웹 요청이다
		await expect.poll(() => api.callsTo('POST /auth/otp/verify').length).toBe(1);
		expectWebOnly();
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		expect(api.mine[0]?.body).toBe(BODY);

		for (const key of [
			'GET /auth/me',
			'POST /auth/otp/request',
			'POST /auth/otp/verify',
			'POST /me/icon-candidates',
			'POST /me/profile',
			'POST /invites/{code}/answers'
		]) {
			expect(api.callsTo(key).length, key).toBeGreaterThan(0);
		}
		expectWebOnly();
	});

	test('every_api_fetch_uses_credentials_include_and_no_store', async ({ page }) => {
		const api = await installApi(page, { isNewUser: true });
		await page.goto(YARD_PATH);
		await openWriter(page, first());
		await paper(page).pressSequentially(BODY);
		await goToOtp(page);
		await typeOtp(page, api.otp);
		await nicknameField(page).fill('지니');
		await nicknameConfirm(page).click();
		await expect(statusWith(page, LEFT)).toBeVisible();
		const log = (await fetchLog(page)).filter((e) => e.url.startsWith(API_ORIGIN));
		expect(log.length).toBeGreaterThan(0);
		for (const e of log) {
			expect(e.credentials, e.url).toBe('include');
			expect(e.cache, e.url).toBe('no-store');
		}
	});

	test('session_is_checked_with_auth_me_when_the_app_starts', async ({ page }) => {
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		expect(api.callsTo('GET /auth/me').length).toBeGreaterThan(0);
	});
});
