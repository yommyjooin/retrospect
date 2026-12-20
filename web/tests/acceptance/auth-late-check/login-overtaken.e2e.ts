// 새 확인에 밀린 로그인(#583, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 6, QA R1).
// 6: 로그인(markLoggedIn)의 프로필 읽기가 새 세션 확인 때문에 버려지면 로그인은 그 확인을 기다린 뒤 끝난다.
//    그 확인 뒤 in이면 성공: 로그인 시트는 실패 문구를 보이지 않는다.
// 웹 흐름: 로그인 전인 두 탭. 탭 A가 시트에서 인증번호를 넣는다 → A의 로그인 프로필 읽기(서버가 200으로 정함, 응답은 늦음).
// 그 사이 탭 B도 로그인한다 → A는 다른 탭 login 알림으로 새 세션 확인을 보낸다(GET /auth/me, 늦음).
// A의 로그인 프로필 응답이 먼저 닿고(새 확인 때문에 버려짐), 그 뒤 새 확인이 끝난다.
// 카카오 로그인(`/auth/kakao`)은 같은 규칙이지만 이 흐름을 두 탭으로 맞추기 어려워 모듈 시험(late-check.test.ts)이 본다.
import { expect, test } from '@playwright/test';
import {
	holdNext,
	installSharedApi,
	loginByPhone,
	OWNER_NICKNAME,
	otpField,
	pathname,
	phoneField,
	phoneLogin,
	releaseAndSettle,
	requestCode,
	settle,
	tab,
	trackApi
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 로그인 시트·화면의 실패 문구(flows 04-login 4절, 01-entry 1-C): 문구 없이 role=alert만 보아도 된다 */
const FAILED = '인증번호 확인이 실패했어요. 잠시 뒤에 다시 시도해 주세요.';

test.describe('login overtaken by a new session check (contract 6)', () => {
	test('login_whose_profile_read_is_overtaken_by_other_tab_login_shows_no_failure_and_ends_logged_in', async ({
		context
	}) => {
		const api = await installSharedApi(context, { loggedIn: false, nickname: OWNER_NICKNAME, isNewUser: false, seasons: [{}] });
		const a = await context.newPage();
		const tracker = trackApi(a);
		await a.goto('/');
		await expect(phoneLogin(a)).toBeVisible();
		const b = await context.newPage();
		await b.goto('/');
		await expect(phoneLogin(b)).toBeVisible();

		await a.bringToFront();
		await phoneLogin(a).click();
		await phoneField(a).fill('01012345678');
		await requestCode(a).click();
		const loginProfile = holdNext(api, 'GET /me/profile', { page: a });
		const newCheck = holdNext(api, 'GET /auth/me', { page: a });
		await otpField(a).fill('123456');
		expect((await loginProfile.arrived).status).toBe(200);

		await loginByPhone(b);
		expect((await newCheck.arrived).status).toBe(200);

		// 로그인의 프로필 응답이 먼저 닿는다: 새 확인 때문에 버려진다. 로그인은 새 확인을 기다린다
		await releaseAndSettle(a, loginProfile, '/me/profile', { inFlight: () => tracker.inFlight() - 1 });
		await expect(a.getByText(FAILED)).toHaveCount(0);
		await expect(a.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);

		await releaseAndSettle(a, newCheck, '/auth/me', tracker);
		await settle(a, tracker);
		await expect.poll(() => pathname(a)).toBe('/seasons');
		await expect(a.getByText(FAILED)).toHaveCount(0);
		await expect(a.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
		await expect(phoneLogin(a)).toHaveCount(0);
		await tab(a, '더보기').click();
		await expect(a.getByText(OWNER_NICKNAME, { exact: true }).first()).toBeVisible();
	});
});
