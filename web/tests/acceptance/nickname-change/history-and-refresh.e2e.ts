// 흐름 12 화면 순서 2·4·5, 되돌리기 토스트 분기표: 뒤로 간 뒤 이어서 바꾸기, 방문 기록, 요청 응답 순서.
import { expect, test, type Page, type Request } from '@playwright/test';
import { installApi } from './fake-api';
import {
	CHANGE_PATH,
	COPY,
	MORE_PATH,
	changeAndSeeToast,
	changeTitle,
	field,
	nicknameRow,
	openChange,
	pathname,
	sendChange,
	sheet,
	sheetConfirm,
	statusWith,
	submit,
	undoButton
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

function gate() {
	let release: () => void = () => undefined;
	const wait = new Promise<void>((resolve) => {
		release = resolve;
	});
	return { wait, release };
}

function isApiRequest(request: Request, method: string, path: string): boolean {
	return request.method() === method && new URL(request.url()).pathname === path;
}

async function afterPaint(page: Page): Promise<void> {
	await page.evaluate(
		() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
	);
}

test('undo_uses_the_exact_name_saved_after_back_closed_the_pending_sheet', async ({ page }) => {
	const api = await openChange(page, { nickname: '지니' });
	const firstChange = gate();
	api.on('PUT /me/nickname', async () => {
		await firstChange.wait;
		return undefined;
	});

	const firstResponse = page.waitForResponse((response) => isApiRequest(response.request(), 'PUT', '/me/nickname'));
	await sendChange(page, '지 니');
	await expect.poll(() => api.sentNicknames()).toEqual(['지 니']);
	await page.goBack();
	await expect(sheet(page)).toHaveCount(0);
	await expect(changeTitle(page)).toBeVisible();
	firstChange.release();
	const response = await firstResponse;
	expect(response.status()).toBe(200);
	await response.finished();
	await afterPaint(page);

	await expect(changeTitle(page)).toBeVisible();
	expect(pathname(page)).toBe(CHANGE_PATH);
	await expect(undoButton(page)).toHaveCount(0);
	api.off('PUT /me/nickname');

	await changeAndSeeToast(page, '보리');
	await undoButton(page).click();
	await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
	expect(api.sentNicknames()).toEqual(['지 니', '보리', '지 니']);
	await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('지 니'));
});

test('going_forward_after_a_direct_entry_change_keeps_the_address_and_screen_in_sync', async ({ page }) => {
	const api = await installApi(page);
	await page.goto(CHANGE_PATH);
	await expect(changeTitle(page)).toBeVisible();
	await expect(field(page)).toBeEnabled();

	await changeAndSeeToast(page, '보리');
	await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));
	await page.goForward();
	await afterPaint(page);

	const at = pathname(page);
	if (at === CHANGE_PATH) {
		await expect(changeTitle(page)).toBeVisible();
		await expect(field(page)).toBeEnabled();
		await expect(sheet(page)).toHaveCount(0);
		await expect(submit(page)).toBeDisabled();
		await field(page).fill('보리 빛');
		await expect(submit(page)).toBeEnabled();
		await expect(sheet(page)).toHaveCount(0);
		await submit(page).click();
		await expect(sheetConfirm(page)).toBeEnabled();
	} else {
		expect(at).toBe(MORE_PATH);
		await expect(nicknameRow(page)).toBeVisible();
		await expect(sheet(page)).toHaveCount(0);
	}
	expect(api.sentNicknames()).toEqual(['보리']);
});

test('going_forward_after_the_session_ends_keeps_the_login_address_and_screen_in_sync', async ({ page }) => {
	const api = await openChange(page);
	api.on('PUT /me/nickname', (_call, current) => {
		current.loggedIn = false;
		return undefined;
	});
	await sendChange(page, '보리');

	const login = page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
	await expect.poll(() => pathname(page)).toBe('/');
	await expect(login).toBeVisible();
	// 화면과 확인 시트 기록이 남았더라도 로그인하지 않은 상태로 다시 열 수 없다.
	for (let i = 0; i < 2; i++) {
		await page.goForward();
		await afterPaint(page);
		await expect.poll(() => pathname(page)).toBe('/');
		await expect(login).toBeVisible();
		await expect(changeTitle(page)).toHaveCount(0);
		await expect(sheet(page)).toHaveCount(0);
	}
	expect(api.sentNicknames()).toEqual(['보리']);
});

test('a_profile_response_from_before_undo_does_not_replace_the_undone_nickname', async ({ page }) => {
	const api = await openChange(page, { nickname: '지니' });
	const firstProfile = gate();
	let captured = false;
	api.on('GET /me/profile', async (call, current) => {
		if (captured || current.nickname !== '보리') return undefined;
		const staleProfile = current.defaultReply(call);
		captured = true;
		await firstProfile.wait;
		return staleProfile;
	});

	const firstRequest = page.waitForRequest((request) => isApiRequest(request, 'GET', '/me/profile'));
	await changeAndSeeToast(page, '보리');
	await expect.poll(() => captured).toBe(true);
	const staleRequest = await firstRequest;
	await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));

	const freshResponse = page.waitForResponse((response) => isApiRequest(response.request(), 'GET', '/me/profile'));
	await undoButton(page).click();
	await expect(statusWith(page, COPY.toastUndone)).toBeVisible();
	const response = await freshResponse;
	expect(await response.json()).toMatchObject({ nickname: '지니' });
	await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('지니'));

	firstProfile.release();
	const staleResponse = await staleRequest.response();
	if (staleResponse !== null) await staleResponse.finished();
	await afterPaint(page);

	await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('지니'));
	expect(api.sentNicknames()).toEqual(['보리', '지니']);
});
