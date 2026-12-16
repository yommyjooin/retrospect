// 더보기(/more)와 그 "닉네임" 줄, 아래 탭 "더보기"(이슈 #283 PM 범위 12-12).
// 명세: flows 12-more.md "항목"(닉네임 맨 위, 계정 삭제 맨 아래), "닉네임 바꾸기 흐름" "들어오는 길"(줄에 지금 닉네임, 짓기 전 Q12-283d A),
// 화면 순서 5(200 뒤 닉네임 줄 = 응답 nickname), 문구 nickname-change-copy.md 1절. web-client.md 1-2(로그인 필요 경로는 로그인 전이면 `/`).
import { expect, test } from '@playwright/test';
import { openDiary, tabItem, yearEnd } from '../diary/helpers';
import { installApi, ME } from './fake-api';
import {
	accountDeleteLink,
	CHANGE_PATH,
	changeAndSeeToast,
	changeTitle,
	COPY,
	field,
	MORE_PATH,
	NAMING_TITLE,
	nicknameRow,
	openChange,
	openMore,
	pathname
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

test.describe('more screen', () => {
	test('more_nickname_row_shows_the_current_nickname', async ({ page }) => {
		await openMore(page);
		const row = nicknameRow(page);
		await expect(row).toHaveCount(1);
		await expect(row).toContainText(COPY.rowLabel);
		await expect(row).toContainText(ME);
		// 스크린리더 이름: "닉네임 바꾸기, 지금 이름 털실"(#487 face-change-copy 4절, 앞 판 copy 1 "닉네임 털실, 바꾸기")
		await expect(row).toHaveAccessibleName(COPY.rowAria(ME));
	});

	test('more_nickname_row_is_above_the_account_delete_link_which_goes_to_more_delete', async ({ page }) => {
		await openMore(page);
		const link = accountDeleteLink(page);
		await expect(link).toBeVisible();
		expect(new URL((await link.getAttribute('href')) ?? '', page.url()).pathname).toBe('/more/delete');
		const rowBox = await nicknameRow(page).boundingBox();
		const linkBox = await link.boundingBox();
		expect(rowBox && linkBox && rowBox.y < linkBox.y, '닉네임 줄이 계정 삭제보다 위').toBe(true);
	});

	test('tapping_the_nickname_row_opens_the_change_screen_at_more_nickname', async ({ page }) => {
		await openMore(page);
		await nicknameRow(page).click();
		await expect(changeTitle(page)).toBeVisible();
		expect(pathname(page)).toBe(CHANGE_PATH);
	});

	test('row_shows_the_nickname_from_the_put_response_after_a_change', async ({ page }) => {
		const api = await openChange(page);
		// 서버가 정리한 값(연속 띄어쓰기 한 칸)을 돌려준다. 줄은 칸 값이 아니라 응답 nickname이다.
		// PUT 뒤의 GET /me/profile은 붙잡아 두어, 줄이 PUT 응답만으로 바뀌는지 본다
		const hold = new Promise<void>(() => undefined);
		api.on('PUT /me/nickname', (_c, a) => {
			a.on('GET /me/profile', async () => {
				await hold;
				return undefined;
			});
			return undefined;
		});
		await changeAndSeeToast(page, '보리  빛');
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리 빛'));
		expect(api.sentNicknames()).toEqual(['보리  빛']);
	});
});

test.describe('more screen before naming (Q12-283d A)', () => {
	test('row_for_an_unnamed_account_reads_set_and_opens_nickname_naming', async ({ page }) => {
		await openMore(page, { nickname: null });
		const row = nicknameRow(page);
		await expect(row).toContainText(COPY.rowUnset);
		await expect(row).toHaveAccessibleName(COPY.rowAriaUnset);
		await row.click();
		// 닉네임 짓기(4-B): 제목 "닉네임을 지어 주세요", 빈 칸. 바꾸기 화면이 아니다
		await expect(page.getByRole('heading', { name: NAMING_TITLE, exact: true })).toBeVisible();
		await expect(field(page)).toHaveValue('');
		await expect(changeTitle(page)).toHaveCount(0);
	});
});

test.describe('logged out', () => {
	for (const [id, path] of [
		['more', MORE_PATH],
		['more_nickname', CHANGE_PATH]
	] as const) {
		test(`logged_out_${id}_goes_to_the_first_address`, async ({ page }) => {
			const api = await installApi(page, { loggedIn: false });
			await page.goto(path);
			await expect.poll(() => pathname(page)).toBe('/');
			await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true })).toBeVisible();
			expect(api.callsTo('PUT /me/nickname')).toHaveLength(0);
		});
	}
});

test.describe('bottom tab', () => {
	test('bottom_tab_more_goes_to_more', async ({ page }) => {
		await openDiary(page, { seasons: [yearEnd()] });
		const more = tabItem(page, '더보기');
		await expect(more).toBeVisible();
		const href = await more.getAttribute('href');
		if (href !== null) {
			expect(new URL(href, page.url()).pathname).toBe(MORE_PATH);
		} else {
			await more.click();
			await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		}
	});
});
