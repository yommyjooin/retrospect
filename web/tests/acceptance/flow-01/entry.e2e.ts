// 처음 들어오기: 초대 링크 → (불러오는 중) → 마당, 링크 오류, 끊김, 첫 진입 안내, 첫 주소 코드 입구.
// 명세: docs/design/flows.md 1-A·1-B·2절, design/current/flow-01-entry.md 1-1–1-4·2-1·2-2·7-1–7-3,
// docs/architecture/web-client.md 1-2(경로), contracts/seasons.md GET /invites/{code}.
import { expect, test } from '@playwright/test';
import { commonMessages } from '../../../src/lib/ui/messages';
import { CODE, installApi } from './fake-api';
import {
	YARD_PATH,
	alertWith,
	anyStatusText,
	openSheet,
	questionSheet,
	statusWith,
	tree,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const HINT = /트리를 누르면\s*질문에 답할 수 있어요/;

test.describe('invite link opens the yard', () => {
	test('invite_link_opens_the_yard_without_any_landing_screen', async ({ page }) => {
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		expect(api.callsTo('GET /invites/{code}').length).toBeGreaterThan(0);
		// 랜딩 화면 없음(12-04): 누르지 않고 바로 마당이다. 로그인 칸도 없다.
		await expect(page.getByLabel('휴대폰 번호', { exact: true })).toHaveCount(0);
	});

	test('yard_shows_reveal_chip_with_the_seasons_reveal_date', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expect(page.getByText('12월 25일 공개 예정')).toBeVisible();
	});

	for (const [raw, id] of [
		['7k3m-q9td', 'lowercase'],
		['7k3mq9td', 'no_hyphen'],
		['7K3MQ9TD', 'normal_form']
	] as const) {
		test(`invite_path_is_rewritten_to_display_form_${id}`, async ({ page }) => {
			await installApi(page);
			await page.goto(`/i/${raw}`);
			await expect(tree(page)).toBeVisible();
			await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${CODE}`);
		});
	}

	test('first_timer_is_not_asked_to_log_in_before_writing', async ({ page }) => {
		const api = await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		expect(api.callsTo('POST /auth/otp/request')).toHaveLength(0);
		await expect(page.getByRole('button', { name: '휴대폰 번호로 로그인' })).toHaveCount(0);
	});
});

test.describe('loading', () => {
	test('loading_shows_night_sky_without_text_then_one_line_after_one_second', async ({ page }) => {
		const api = await installApi(page);
		let release!: () => void;
		const gate = new Promise<void>((r) => (release = r));
		api.on('GET /invites/{code}', async () => {
			await gate;
			return undefined;
		});
		const requested = page.waitForRequest((r) => r.url().includes('/invites/') && r.method() === 'GET');
		await page.goto(YARD_PATH, { waitUntil: 'commit' });
		await requested;
		// 처음 1초: 글자 없음
		expect((await visibleText(page)).trim()).toBe('');
		await page.waitForTimeout(1_400);
		// 1초가 넘으면 한 줄
		const line = (await visibleText(page)).trim();
		expect(line).not.toBe('');
		expect(line.split('\n').filter((l) => l.trim() !== '')).toHaveLength(1);
		release();
		await expect(tree(page)).toBeVisible();
	});
});

test.describe('link cannot be opened', () => {
	const cases = [
		['unknown_code', '/i/ZZZZ-ZZZZ'],
		['malformed_code', '/i/abc'],
		['code_with_U', '/i/7K3M-Q9TU']
	] as const;

	for (const [id, path] of cases) {
		test(`link_error_screen_offers_enter_by_code_${id}`, async ({ page }) => {
			await installApi(page);
			await page.goto(path);
			await expect(
				page
					.getByRole('button', { name: '코드로 들어가기' })
					.or(page.getByRole('link', { name: '코드로 들어가기' }))
			).toBeVisible();
			await expect(tree(page)).toHaveCount(0);
		});
	}

	test('link_error_screen_is_identical_for_every_404_reason', async ({ page }) => {
		// 없는 코드·형식 틀림·private 시즌은 계약상 모두 같은 404다(가짜 API는 맞는 코드 하나만 200). 모르는 경로도 같은 화면(web-client.md 1-2).
		await installApi(page);
		const texts: string[] = [];
		for (const path of ['/i/ZZZZ-ZZZZ', '/i/abc', '/i/AAAA-AAAA', '/nope/where']) {
			await page.goto(path);
			const enter = page
				.getByRole('button', { name: '코드로 들어가기' })
				.or(page.getByRole('link', { name: '코드로 들어가기' }));
			await expect(enter).toBeVisible();
			texts.push((await visibleText(page)).trim());
		}
		expect(new Set(texts).size, texts.join('\n---\n')).toBe(1);
		// 어느 경우인지 화면에 코드가 드러나지 않는다
		expect(texts[0]).not.toContain('ZZZZ');
	});

	test('enter_by_code_from_link_error_goes_to_first_address_code_field', async ({ page }) => {
		await installApi(page);
		await page.goto('/i/ZZZZ-ZZZZ');
		await page
			.getByRole('button', { name: '코드로 들어가기' })
			.or(page.getByRole('link', { name: '코드로 들어가기' }))
			.click();
		await expect(page.getByLabel('초대 코드', { exact: true })).toBeVisible();
		await expect.poll(() => new URL(page.url()).pathname).toBe('/');
	});
});

test.describe('network cut', () => {
	test('network_cut_on_first_load_shows_retry_and_retry_opens_the_yard', async ({ page }) => {
		const api = await installApi(page);
		let fail = true;
		api.on('GET /invites/{code}', () => (fail ? { status: 0, abort: true } : undefined));
		await page.goto(YARD_PATH);
		await expect(page.getByText(commonMessages.offlineTitle)).toBeVisible();
		const retry = page.getByRole('button', { name: commonMessages.retry });
		await expect(retry).toBeVisible();
		await expect(tree(page)).toHaveCount(0);
		fail = false;
		await retry.click();
		await expect(tree(page)).toBeVisible();
	});

	test('network_cut_is_not_shown_as_link_error', async ({ page }) => {
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({ status: 0, abort: true }));
		await page.goto(YARD_PATH);
		await expect(page.getByRole('button', { name: commonMessages.retry })).toBeVisible();
		await expect(page.getByRole('button', { name: '코드로 들어가기' })).toHaveCount(0);
	});
});

test.describe('bubbles on entering the yard', () => {
	test('invite_bubble_stays_until_tapped_on_first_entry', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		await expect(anyStatusText(page).first()).toBeVisible();
		// 첫 진입 안내(2.5초)와 달리 누를 때까지 떠 있다(12-04 Q1-2)
		await page.waitForTimeout(3_500);
		await expect(anyStatusText(page).first()).toBeVisible();
		await expect(statusWith(page, HINT)).toHaveCount(0);
	});

	test('tapping_the_invite_bubble_passes_through_to_the_tree', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		const bubble = anyStatusText(page).first();
		await expect(bubble).toBeVisible();
		const box = await bubble.boundingBox();
		if (!box) throw new Error('말풍선 상자가 없다');
		await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
		await expect(questionSheet(page)).toBeVisible();
	});

	test('invite_bubble_is_shown_only_once_per_device', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await expect(anyStatusText(page).first()).toBeVisible();
		await openSheet(page);
		await page.keyboard.press('Escape');
		await expect(questionSheet(page)).toBeHidden();
		await page.reload();
		await expect(tree(page)).toBeVisible();
		// 다시 들어오면 초대 말풍선은 없다. 떠 있는 것이 있어도 2.5초 안내뿐이라 3.5초 뒤에는 아무것도 없다.
		await page.waitForTimeout(3_500);
		await expect(anyStatusText(page)).toHaveCount(0);
	});

	test('entry_hint_appears_on_reentry_while_i_have_no_answer_and_fades_after_about_2_5s', async ({
		page
	}) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		await page.keyboard.press('Escape');
		await page.reload();
		await expect(tree(page)).toBeVisible();
		const hint = statusWith(page, HINT);
		await expect(hint).toBeVisible();
		await page.waitForTimeout(1_500);
		await expect(hint, '2.5초 전에 사라지면 안 된다').toBeVisible();
		await expect(hint).toBeHidden({ timeout: 2_500 });
		// 답이 없으면 들어올 때마다 뜬다
		await page.reload();
		await expect(tree(page)).toBeVisible();
		await expect(statusWith(page, HINT)).toBeVisible();
	});

	test('tapping_the_tree_while_entry_hint_is_up_closes_it_and_opens_the_sheet', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		await page.keyboard.press('Escape');
		await page.reload();
		await expect(statusWith(page, HINT)).toBeVisible();
		await tree(page).click({ force: true });
		await expect(questionSheet(page)).toBeVisible();
		await expect(statusWith(page, HINT)).toHaveCount(0);
	});

	test('returning_from_sheet_is_not_an_entry_and_shows_no_hint', async ({ page }) => {
		await installApi(page);
		await page.goto(YARD_PATH);
		await openSheet(page);
		await page.keyboard.press('Escape');
		await page.reload();
		await expect(statusWith(page, HINT)).toBeVisible();
		await expect(statusWith(page, HINT)).toBeHidden({ timeout: 4_000 });
		await openSheet(page);
		await page.keyboard.press('Escape');
		await expect(questionSheet(page)).toBeHidden();
		await page.waitForTimeout(500);
		await expect(statusWith(page, HINT)).toHaveCount(0);
	});
});

test.describe('first address code entry', () => {
	test('first_address_code_field_formats_mixed_input_and_enters_the_yard', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		const field = page.getByLabel('초대 코드', { exact: true });
		await field.pressSequentially('7k3m q9td');
		await expect(field).toHaveValue(CODE);
		await page.getByRole('button', { name: '들어가기', exact: true }).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${CODE}`);
	});

	test('first_address_wrong_code_shows_one_error_and_keeps_the_field', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		const field = page.getByLabel('초대 코드', { exact: true });
		await field.pressSequentially('ZZZZZZZZ');
		await page.getByRole('button', { name: '들어가기', exact: true }).click();
		await expect(alertWith(page)).toBeVisible();
		await expect(field).toHaveValue('ZZZZ-ZZZZ');
		await expect(field).toHaveAttribute('aria-invalid', 'true');
		expect(new URL(page.url()).pathname).toBe('/');
	});

	test('first_address_offers_new_season_next_to_the_code_field', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		await expect(page.getByLabel('초대 코드', { exact: true })).toBeVisible();
		await expect(
			page
				.getByRole('button', { name: '새 시즌 만들기' })
				.or(page.getByRole('link', { name: '새 시즌 만들기' }))
		).toBeVisible();
	});
});
