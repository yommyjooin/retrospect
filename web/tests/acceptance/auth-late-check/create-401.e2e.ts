// 시즌 만들기 중 요청의 401은 계약 11이 아니다(#561, flows 01-entry 1-C 분기표 "처음 온 사람이 /seasons/new를 엶·만들기 중 401").
// 401 → 웹 첫 주소 화면 위에 만들기용 로그인 시트(한 줄 "만든 시즌을 다시 찾고 관리하려면 로그인이 필요해요."). 다른 탭 로그아웃과 달리 시트를 연다.
// 계약 web-client-auth.md 2-2 "늦은 세션 확인" 11 "요청의 401은 이 문장이 정하지 않는다"(ca9a339). 그 회귀를 막는다(QA M5).
import { expect, test } from '@playwright/test';
import { createButton, LOGIN_LINE_FOR_CREATE, toStep4 } from '../flow-04/helpers';
import { endSession, installSharedApi, phoneLogin } from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test('season_create_request_401_opens_the_login_sheet_for_create', async ({ context }) => {
	const api = await installSharedApi(context, { loggedIn: true, seasons: [] });
	const page = await context.newPage();
	await toStep4(page);
	// 서버에서 세션이 끝났다(다른 기기 로그아웃 등). 이 탭은 아직 모른다
	endSession(api);
	const created = page.waitForResponse((r) => r.url().endsWith('/seasons') && r.request().method() === 'POST');
	await createButton(page).click();
	expect((await created).status()).toBe(401);
	const sheet = page.getByRole('dialog').filter({ hasText: LOGIN_LINE_FOR_CREATE });
	await expect(sheet).toBeVisible();
	await expect(phoneLogin(page).last()).toBeVisible();
	await expect(page.getByRole('status').filter({ hasText: /\S/ })).toHaveCount(0);
});
