// 흐름 01의 모든 화면: 누르는 것 48×48px 이상, 글자 13px 이상(입력칸 16px 이상), 자리표시자 없음.
// 닉네임 짓기 화면은 얼굴과 "다른 얼굴"이 보인 뒤에 잰다(#118).
// 명세: web-client-ui.md 5절, web-client-rules.md 1-3·1-4, docs/design/system.md 9-3(자리표시자 없음).
import { expect, test, type Page } from '@playwright/test';
import { findSmallText, findSmallTouchTargets } from '../../e2e/principles';
import { installApi } from './fake-api';
import {
	PHONE_DIGITS,
	YARD_PATH,
	faceImg,
	first,
	leaveButton,
	nicknameField,
	openSheet,
	openWriter,
	otherFace,
	otpField,
	paper,
	phoneField,
	phoneLogin,
	placeholderCount,
	questionSheet,
	requestCode,
	tree,
	typeOtp
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

async function check(page: Page, screen: string): Promise<void> {
	expect(await findSmallTouchTargets(page), `${screen}: 48px 미만`).toEqual([]);
	expect(await findSmallText(page), `${screen}: 13px 미만 글자·16px 미만 입력칸`).toEqual([]);
	expect(await placeholderCount(page), `${screen}: 자리표시자`).toBe(0);
}

test('every_screen_of_the_first_leave_meets_touch_text_and_no_placeholder_rules', async ({ page }) => {
	const api = await installApi(page, { isNewUser: true });
	await page.goto(YARD_PATH);
	await expect(tree(page)).toBeVisible();
	await check(page, '마당');
	await openSheet(page);
	await expect(questionSheet(page)).toBeVisible();
	await page.waitForTimeout(400);
	await check(page, '질문 시트');
	await openWriter(page, first());
	await check(page, '종이 글쓰기');
	await paper(page).pressSequentially('답');
	await leaveButton(page).click();
	await expect(phoneLogin(page)).toBeVisible();
	await page.waitForTimeout(400);
	await check(page, '로그인 시트');
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
	await check(page, '번호 입력');
	await phoneField(page).pressSequentially(PHONE_DIGITS);
	await requestCode(page).click();
	await expect(otpField(page)).toBeVisible();
	await check(page, '인증번호 입력');
	await typeOtp(page, api.otp);
	await expect(nicknameField(page)).toBeVisible();
	await expect(faceImg(page)).toBeVisible();
	await expect(otherFace(page)).toBeVisible();
	await check(page, '닉네임 짓기');
});

test('link_error_offline_and_first_address_screens_meet_touch_text_and_no_placeholder_rules', async ({
	page
}) => {
	const api = await installApi(page);
	await page.goto('/i/ZZZZ-ZZZZ');
	await expect(
		page
			.getByRole('button', { name: '코드로 들어가기' })
			.or(page.getByRole('link', { name: '코드로 들어가기' }))
	).toBeVisible();
	await check(page, '링크를 열 수 없음');

	api.on('GET /invites/{code}', () => ({ status: 0, abort: true }));
	await page.goto(YARD_PATH);
	await expect(page.getByRole('button', { name: '다시 시도하기', exact: true })).toBeVisible();
	await check(page, '연결 끊김');

	// 로그인 전 `/`는 웹 첫 주소 화면(로그인 버튼). 코드 칸은 "코드로 들어가기" 뒤(flows 1-C 화면 순서 2·6, #211)
	await page.goto('/');
	await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
	await check(page, '첫 주소');
	await page
		.getByRole('link', { name: '코드로 들어가기', exact: true })
		.or(page.getByRole('button', { name: '코드로 들어가기', exact: true }))
		.click();
	await expect(page.getByLabel('초대 코드', { exact: true })).toBeVisible();
	await check(page, '코드로 들어가기');
});
