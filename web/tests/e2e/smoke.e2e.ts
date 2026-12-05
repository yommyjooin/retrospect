// 빌드 결과가 뜨는지와 원칙 검사 틀이 동작하는지 본다. 화면은 다음 이슈에서 생긴다.
import { expect, test } from '@playwright/test';
import { findSecretsInStorage, findSmallText, findSmallTouchTargets } from './principles';

test('첫 주소가 콘솔 오류 없이 뜨고 남색 테마다', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (m) => {
		if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
	});
	page.on('pageerror', (e) => errors.push(e.message));
	// 파비콘은 아직 없다(designer 몫). 그 밖의 실패한 요청은 오류다.
	page.on('response', (r) => {
		if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`${r.status()} ${r.url()}`);
	});
	await page.goto('/');
	await expect(page.locator('html')).toHaveClass(/theme-night/);
	await expect(page.locator('main')).toBeAttached();
	expect(errors).toEqual([]);
	expect(await findSmallTouchTargets(page)).toEqual([]);
	expect(await findSmallText(page)).toEqual([]);
	expect(await findSecretsInStorage(page)).toEqual([]);
});

test.describe('검사 틀', () => {
	test('48px보다 작은 버튼을 찾는다', async ({ page }) => {
		await page.setContent(
			'<button style="width:40px;height:48px">작음</button><button style="width:48px;height:48px">맞음</button>'
		);
		expect(await findSmallTouchTargets(page)).toEqual(['작음 40x48']);
	});

	test('13px보다 작은 글자와 16px보다 작은 입력칸을 찾는다', async ({ page }) => {
		await page.setContent(
			'<p style="font-size:12px">작은 글</p><p style="font-size:13px">메타</p><input style="font-size:14px">'
		);
		expect(await findSmallText(page)).toEqual(['작은 글 12px', '<input> 14px']);
	});

	test('기기 저장소의 토큰·번호를 찾는다', async ({ page }) => {
		await page.goto('/');
		await page.evaluate(() => {
			localStorage.setItem('draft:ABCD-EFGH:q1', JSON.stringify({ body: '010-1234-5678' }));
			localStorage.setItem('seen:intro', '{"v":1}');
		});
		expect(await findSecretsInStorage(page)).toEqual(['draft:ABCD-EFGH:q1']);
	});
});
