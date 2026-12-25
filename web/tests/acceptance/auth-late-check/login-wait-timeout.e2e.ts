// 새 확인에 밀린 로그인의 기다림은 20초까지(#600, 계약 web-client-auth.md 2-2 "늦은 세션 확인" 7, flows 01-entry 1-C 분기표 새 줄).
// 7: 20초 안에 in이 되지 않으면 로그인은 실패로 끝난다. 로그인 시트는 그 단계의 칸 아래에 "잠시 뒤에 다시 시도해 주세요."를 보인다.
//    토스트 없음, 시즌 탭으로 가지 않는다. 그 뒤 늦게 끝난 확인은 5와 같이 적용한다(200이면 로그인 상태, 화면은 "다른 탭에서 로그인" 줄, 추천).
// 흐름은 login-overtaken.e2e.ts와 같다. 다른 점: 탭 A의 시계를 가짜로 두고(page.clock), 새 확인을 붙잡은 채 20초를 흘린다.
import { expect, test } from '@playwright/test';
import {
	holdNext,
	installSharedApi,
	loginByPhone,
	NOW,
	OWNER_NICKNAME,
	otpField,
	pathname,
	phoneField,
	phoneLogin,
	requestCode,
	tab
} from './helpers';
import { API_ORIGIN } from '../flow-04/fake-api';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 로그인 시트의 그 밖 오류 한 줄(12-06 8차 28, commonMessages.serverLine) */
const SERVER_LINE = '잠시 뒤에 다시 시도해 주세요.';
const WAIT_MS = 20_000;

test.describe('login waiting for a new check gives up after 20s (contract 7)', () => {
	test('sheet_login_overtaken_by_a_check_that_does_not_end_in_20s_shows_the_server_line_and_stays', async ({
		context
	}) => {
		const api = await installSharedApi(context, { loggedIn: false, nickname: OWNER_NICKNAME, isNewUser: false, seasons: [{}] });
		const a = await context.newPage();
		await a.clock.install({ time: NOW });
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

		// 로그인의 프로필 응답이 닿는다(새 확인 때문에 버려짐). 여기서부터 20초를 잰다
		await a.bringToFront();
		const profileDone = a.waitForResponse((r) => r.url() === `${API_ORIGIN}/me/profile`);
		loginProfile.release();
		await (await profileDone).finished();
		await a.clock.runFor(WAIT_MS - 1_000);
		await expect(a.getByText(SERVER_LINE, { exact: false })).toHaveCount(0);
		await a.clock.runFor(1_000);
		await expect(a.getByText(SERVER_LINE, { exact: false }).first()).toBeVisible();
		expect(pathname(a)).toBe('/');
		await expect(a.getByRole('status').filter({ hasText: '로그인했어요' })).toHaveCount(0);

		// 그 뒤 늦게 끝난 확인(200): 로그인 상태(계약 5). 화면은 "다른 탭에서 로그인" 줄(추천)
		const meDone = a.waitForResponse((r) => r.url() === `${API_ORIGIN}/auth/me`);
		newCheck.release();
		await (await meDone).finished();
		await expect.poll(() => pathname(a)).toBe('/seasons');
		await tab(a, '더보기').click();
		await expect(a.getByText(OWNER_NICKNAME, { exact: true }).first()).toBeVisible();
	});
});
