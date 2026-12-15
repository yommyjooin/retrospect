// 더보기 "연결된 로그인" 줄(이슈 #338).
// 명세: flows 12-more.md "항목" 표(연결된 로그인: 로그인 방법 하나만, 번호 계정 "010-••••-5678 · 나에게만 보여요", 카카오 계정 "카카오 계정",
// 회원번호 없음, 누르는 동작 없음, "카카오 연결"·"번호 연결" 없음, 알림·테마·내려받기 줄 없음), 시안 design/current/diary-more.md 8-1·8-2(줄 순서, 값만 › 없음),
// 계약 auth.md GET /auth/me(user.phone = mask_phone(e164) "+8210****5678", 카카오 null, login_method), server-foundation.md mask_phone.
// PM 판단(#338 브리핑): 화면은 서버가 준 가린 값에서만 흐름 글자 모양을 만든다. 번호 가운데 자리는 화면 어디에도 없다.
import { expect, test, type Page } from '@playwright/test';
import {
	accountDeleteLink,
	COPY,
	escapeRe,
	loginRowLabel,
	logoutRow,
	MORE_PATH,
	nicknameRow,
	openMoreScreen,
	pathname,
	phoneValueRe,
	shownMasked,
	visibleText,
	wholeDomText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/**
 * "연결된 로그인" 줄: 라벨 글을 담은 요소에서 위로 올라가, 값 글(valueText)까지 함께 담는 가장 작은 요소.
 * 그 요소의 글, 안의 누르는 요소 수, 자신이나 조상이 누르는 요소인지 돌려준다.
 */
async function loginRowFacts(
	page: Page,
	valueText: string
): Promise<{
	text: string;
	pressablesInside: number;
	insidePressable: boolean;
} | null> {
	return page.evaluate(
		([label, value]) => {
			const pressSel = 'a[href], button, [role="button"], [role="link"], [onclick], [tabindex]:not([tabindex="-1"])';
			const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
			let labelEl: Element | null = null;
			for (let n = walker.nextNode(); n; n = walker.nextNode()) {
				const el = n as HTMLElement;
				if (el.children.length === 0 && el.innerText?.trim() === label) {
					labelEl = el;
					break;
				}
				if (Array.from(el.childNodes).some((c) => c.nodeType === Node.TEXT_NODE && c.textContent?.trim() === label)) {
					labelEl = el;
					break;
				}
			}
			if (!labelEl) return null;
			let row: HTMLElement | null = labelEl as HTMLElement;
			while (row && !row.innerText.includes(value)) row = row.parentElement;
			if (!row) return null;
			return {
				text: row.innerText,
				pressablesInside: row.querySelectorAll(pressSel).length,
				insidePressable: row.closest(pressSel) !== null
			};
		},
		[COPY.loginRowLabel, valueText] as const
	);
}

test.describe('phone account login row', () => {
	test('phone_account_row_shows_the_masked_number_made_from_the_server_value_and_only_me', async ({ page }) => {
		await openMoreScreen(page, {
			loginMethod: 'phone',
			maskedPhone: '+8210****5678'
		});
		await expect(loginRowLabel(page)).toBeVisible();
		await expect.poll(() => visibleText(page)).toMatch(phoneValueRe('+8210****5678'));
	});

	// 화면이 글자를 박아 두지 않고 서버 값의 끝 4자리를 쓴다(PM 판단: 서버가 준 가린 값에서만 만든다)
	for (const [id, server] of [
		['ends_0427', '+8210****0427'],
		['ends_0000', '+8210****0000'],
		['ends_9999', '+8210****9999']
	] as const) {
		test(`phone_account_row_uses_the_last_four_digits_from_the_server_${id}`, async ({ page }) => {
			await openMoreScreen(page, { loginMethod: 'phone', maskedPhone: server });
			await expect.poll(() => visibleText(page)).toMatch(phoneValueRe(server));
			const text = await visibleText(page);
			expect(text).not.toContain(shownMasked('+8210****5678'));
		});
	}

	test('phone_account_screen_never_shows_the_raw_server_value_or_any_middle_digits', async ({ page }) => {
		await openMoreScreen(page, {
			loginMethod: 'phone',
			maskedPhone: '+8210****5678'
		});
		await expect.poll(() => visibleText(page)).toMatch(phoneValueRe('+8210****5678'));
		const all = await wholeDomText(page);
		// 서버 값 그대로("+82", "****")가 아니라 흐름 글자 모양이다
		expect(all).not.toContain('+82');
		expect(all).not.toContain('****');
		expect(all).not.toContain('+8210');
		// 가운데 자리로 읽힐 숫자 묶음이 없다: "010-" 뒤에 숫자가 오지 않고, 숫자 7개 이상 이어진 곳이 없다
		expect(all).not.toMatch(/010-?\s?\d/);
		expect(all).not.toMatch(/\d{7,}/);
		expect(all).not.toContain('1234');
	});

	test('phone_account_row_shows_no_kakao_value', async ({ page }) => {
		await openMoreScreen(page, { loginMethod: 'phone' });
		await expect.poll(() => visibleText(page)).toMatch(phoneValueRe('+8210****5678'));
		expect(await visibleText(page)).not.toContain(COPY.kakaoValue);
	});

	test('phone_account_row_is_not_pressable_and_has_no_chevron', async ({ page }) => {
		await openMoreScreen(page, { loginMethod: 'phone' });
		await expect.poll(() => visibleText(page)).toMatch(phoneValueRe('+8210****5678'));
		const facts = await loginRowFacts(page, shownMasked('+8210****5678'));
		expect(facts, '라벨과 값을 담은 줄을 찾는다').not.toBeNull();
		expect(facts?.insidePressable, '줄이 버튼·링크 안에 있지 않다').toBe(false);
		expect(facts?.pressablesInside, '줄 안에 누르는 요소가 없다').toBe(0);
		expect(facts?.text ?? '').not.toContain('›');
		await expect(page.getByRole('button', { name: /연결된 로그인/ })).toHaveCount(0);
		await expect(page.getByRole('link', { name: /연결된 로그인/ })).toHaveCount(0);
	});

	test('tapping_the_phone_account_row_does_nothing', async ({ page }) => {
		const api = await openMoreScreen(page, { loginMethod: 'phone' });
		await expect.poll(() => visibleText(page)).toMatch(phoneValueRe('+8210****5678'));
		const before = api.calls.length;
		await loginRowLabel(page).click();
		await page.getByText(shownMasked('+8210****5678')).first().click();
		await page.waitForTimeout(800);
		expect(pathname(page)).toBe(MORE_PATH);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		const after = api.calls.slice(before).map((c) => `${c.method} ${c.path}`);
		expect(after.filter((k) => !k.startsWith('GET '))).toEqual([]);
	});
});

test.describe('kakao account login row', () => {
	test('kakao_account_row_shows_kakao_account', async ({ page }) => {
		await openMoreScreen(page, { loginMethod: 'kakao' });
		await expect(page.getByText(COPY.kakaoValue, { exact: true })).toBeVisible();
	});

	test('kakao_account_row_shows_no_number_mask_or_only_me_tail', async ({ page }) => {
		await openMoreScreen(page, { loginMethod: 'kakao' });
		await expect(page.getByText(COPY.kakaoValue, { exact: true })).toBeVisible();
		const text = await visibleText(page);
		expect(text).not.toContain('010');
		expect(text).not.toContain('••••');
		expect(text).not.toContain(COPY.onlyMe);
		// 회원번호는 보이지 않는다: 숫자 6개 이상 이어진 곳이 없다
		expect(await wholeDomText(page)).not.toMatch(/\d{6,}/);
	});

	test('kakao_account_row_is_not_pressable_and_has_no_chevron', async ({ page }) => {
		const api = await openMoreScreen(page, { loginMethod: 'kakao' });
		await expect(page.getByText(COPY.kakaoValue, { exact: true })).toBeVisible();
		const facts = await loginRowFacts(page, COPY.kakaoValue);
		expect(facts, '라벨과 값을 담은 줄을 찾는다').not.toBeNull();
		expect(facts?.insidePressable).toBe(false);
		expect(facts?.pressablesInside).toBe(0);
		expect(facts?.text ?? '').not.toContain('›');
		const before = api.calls.length;
		await page.getByText(COPY.kakaoValue, { exact: true }).click();
		await page.waitForTimeout(800);
		expect(pathname(page)).toBe(MORE_PATH);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		expect(api.calls.slice(before).filter((c) => c.method !== 'GET')).toEqual([]);
	});
});

test.describe('more rows and order', () => {
	for (const method of ['phone', 'kakao'] as const) {
		test(`no_connect_buttons_for_${method}_account`, async ({ page }) => {
			await openMoreScreen(page, { loginMethod: method });
			await expect(page.getByRole('button', { name: /연결/ })).toHaveCount(0);
			await expect(page.getByRole('link', { name: /연결/ })).toHaveCount(0);
			expect(await visibleText(page)).not.toMatch(/카카오 연결|번호 연결/);
		});
	}

	test('rows_are_nickname_then_login_then_logout_then_account_delete_at_the_bottom', async ({ page }) => {
		await openMoreScreen(page);
		await expect(logoutRow(page)).toBeVisible();
		await expect(accountDeleteLink(page)).toBeVisible();
		const ys = await Promise.all(
			[nicknameRow(page), loginRowLabel(page), logoutRow(page), accountDeleteLink(page)].map(async (l) => {
				const b = await l.boundingBox();
				if (!b) throw new Error('보이지 않는 줄');
				return b.y;
			})
		);
		const [nick, login, logout, del] = ys as [number, number, number, number];
		expect(nick, '닉네임 < 연결된 로그인').toBeLessThan(login);
		expect(login, '연결된 로그인 < 로그아웃').toBeLessThan(logout);
		expect(logout, '로그아웃 < 계정 삭제').toBeLessThan(del);
	});

	test('more_has_no_notification_theme_or_download_rows', async ({ page }) => {
		await openMoreScreen(page);
		await expect(logoutRow(page)).toBeVisible();
		const text = await visibleText(page);
		for (const word of ['알림', '테마', '내려받기']) {
			expect(text, word).not.toMatch(new RegExp(escapeRe(word)));
		}
	});

	test('logout_row_is_one_pressable_row_at_least_48px_tall', async ({ page }) => {
		await openMoreScreen(page);
		await expect(logoutRow(page)).toHaveCount(1);
		const box = await logoutRow(page).boundingBox();
		expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
	});
});
