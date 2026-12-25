// 처음 들어오기: 초대 링크 → (불러오는 중) → 마당, 링크 오류, 처음 불러오기 실패(까닭 둘), 초대 말풍선·첫 진입 안내,
// 로그인 전 눈길 위 뒷모습, 첫 주소 코드 입구.
// 명세: docs/design/flows.md 1-A(1-3 까닭 표)·1-B·2절, design/current/flow-01-entry.md 1-1–1-4·2-1·2-2·2-4·7-1–7-3·"문구"·"마당 아래 공간과 가린 사람",
// docs/design/mobile-a4.md 12-06 6차(Q7-14)·8차 1·2·27·28·9차 16·10차(Q1-10 20초),
// docs/architecture/web-client.md 1-2(경로), web-client-scene.md 3-3·4-4, contracts/seasons.md GET /invites/{code}(people_count).
import { expect, test, type Page } from '@playwright/test';
import { dayLabel } from '../date-rule/date-label';
import { CODE, CODE_NORMAL, installApi } from './fake-api';
import {
	CLOTH_HEX,
	HAIR_HEX,
	SAME_YEAR_BEFORE_REVEAL,
	SAME_YEAR_REVEAL_AT,
	SKIN_HEX,
	YARD_PATH,
	alertWith,
	anyStatusText,
	colorCounts,
	openSheet,
	pinDeviceClock,
	questionSheet,
	statusWith,
	tree,
	visibleText,
	waitingPeople
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const HINT = /트리를 누르면\s*질문에 답할 수 있어요/;

/**
 * Esc로 질문 시트를 닫고, 닫기가 끝날 때(시트가 사라질 때)까지 기다린다.
 * 시트 닫기는 history.back()이라 비동기다(Sheet.svelte 머리말). 끝나기 전에 page.reload()를 부르면
 * 뒤로 가기가 다시 불러오기를 끊어 reload가 load를 기다리다 멈춘다(#393). 시트가 사라진 것은 popstate로
 * page.state가 바뀌었다는 뜻이라 그 뒤의 reload는 끊기지 않는다.
 */
async function closeSheetWithEscape(page: Page): Promise<void> {
	await page.keyboard.press('Escape');
	await expect(questionSheet(page)).toBeHidden();
}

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
		// #717: 기기와 공개일을 같은 해로 고정한다(실제 날짜에 기대면 서울 12-23부터 공개일이 다음 해가 된다)
		await pinDeviceClock(page);
		await installApi(page, { ...SAME_YEAR_BEFORE_REVEAL });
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
		// 1초가 넘으면 한 줄(12-06 8차 1)
		const line = (await visibleText(page)).trim();
		expect(line).toBe('마당을 불러오고 있어요');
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

// 처음 불러오기 실패(1-3): 화면 하나, 한 줄만 까닭에 따라 둘(flows 1-A "처음 불러오기 실패의 까닭", 12-06 8차 27·28, 10차 20초).
const LOAD_FAILED = '마당을 불러오지 못했어요';
const NO_RESPONSE_LINE = '와이파이나 데이터를 확인하고 다시 시도해 주세요.';
const SERVER_LINE = '잠시 뒤에 다시 시도해 주세요.';
const retryButton = (p: Page) => p.getByRole('button', { name: '다시 시도하기', exact: true });

test.describe('first load fails', () => {
	test('network_cut_on_first_load_shows_no_response_line_and_retry_opens_the_yard', async ({ page }) => {
		const api = await installApi(page);
		let fail = true;
		api.on('GET /invites/{code}', () => (fail ? { status: 0, abort: true } : undefined));
		await page.goto(YARD_PATH);
		await expect(page.getByText(LOAD_FAILED, { exact: true })).toBeVisible();
		await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toBeVisible();
		await expect(page.getByText(SERVER_LINE, { exact: true })).toHaveCount(0);
		await expect(retryButton(page)).toBeVisible();
		await expect(tree(page)).toHaveCount(0);
		fail = false;
		await retryButton(page).click();
		await expect(tree(page)).toBeVisible();
	});

	for (const [id, status] of [
		['unavailable_503', 503],
		['internal_500', 500]
	] as const) {
		test(`server_error_${id}_on_first_load_shows_the_server_line_not_the_network_line`, async ({ page }) => {
			const api = await installApi(page);
			api.on('GET /invites/{code}', () => ({
				status,
				body: { error: 'unavailable' }
			}));
			await page.goto(YARD_PATH);
			await expect(page.getByText(LOAD_FAILED, { exact: true })).toBeVisible();
			await expect(page.getByText(SERVER_LINE, { exact: true })).toBeVisible();
			await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toHaveCount(0);
			await expect(retryButton(page)).toBeVisible();
			// 서버 오류는 링크 오류(404)가 아니다
			await expect(page.getByRole('button', { name: '코드로 들어가기' })).toHaveCount(0);
		});
	}

	test('retry_picks_the_reason_again_server_error_then_network_cut', async ({ page }) => {
		const api = await installApi(page);
		let mode: 'server' | 'cut' = 'server';
		api.on('GET /invites/{code}', () =>
			mode === 'server' ? { status: 503, body: { error: 'unavailable' } } : { status: 0, abort: true }
		);
		await page.goto(YARD_PATH);
		await expect(page.getByText(SERVER_LINE, { exact: true })).toBeVisible();
		mode = 'cut';
		await retryButton(page).click();
		await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toBeVisible();
		await expect(page.getByText(SERVER_LINE, { exact: true })).toHaveCount(0);
	});

	test('first_load_without_an_answer_for_20_seconds_shows_the_server_line', async ({ page }) => {
		// 실제 시간으로 잰다(구현이 setTimeout이든 AbortSignal.timeout이든 같게 보려고). 20초 ± 여유.
		test.setTimeout(90_000);
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({ status: 0, hang: true }));
		const requested = page.waitForRequest((r) => r.url().includes('/invites/') && r.method() === 'GET');
		await page.goto(YARD_PATH, { waitUntil: 'commit' });
		await requested;
		const t0 = Date.now();
		await page.waitForTimeout(16_000);
		// 20초 전에는 아직 불러오는 중이다(10초 같은 짧은 시간 초과가 아니다)
		await expect(page.getByText(LOAD_FAILED, { exact: true })).toHaveCount(0);
		await expect(page.getByText(LOAD_FAILED, { exact: true })).toBeVisible({
			timeout: 12_000
		});
		expect(Date.now() - t0).toBeLessThan(28_000);
		await expect(page.getByText(SERVER_LINE, { exact: true })).toBeVisible();
		await expect(page.getByText(NO_RESPONSE_LINE, { exact: true })).toHaveCount(0);
	});

	test('network_cut_is_not_shown_as_link_error', async ({ page }) => {
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({ status: 0, abort: true }));
		await page.goto(YARD_PATH);
		await expect(retryButton(page)).toBeVisible();
		await expect(page.getByRole('button', { name: '코드로 들어가기' })).toHaveCount(0);
	});

	test('old_offline_line_is_not_used', async ({ page }) => {
		const api = await installApi(page);
		api.on('GET /invites/{code}', () => ({ status: 0, abort: true }));
		await page.goto(YARD_PATH);
		await expect(retryButton(page)).toBeVisible();
		// 12-06 9차 28: 옛 한 줄은 닫았다
		expect(await visibleText(page)).not.toContain('켜져 있는지 보고');
	});
});

test.describe('bubbles on entering the yard', () => {
	test('invite_bubble_says_leave_one_answer_and_the_seasons_reveal_date', async ({ page }) => {
		// #717: 기기 서울 2026-12-20, 공개일 서울 2026-12-25(같은 해). 실제 날짜에 기대지 않는다.
		await pinDeviceClock(page);
		await installApi(page, { ...SAME_YEAR_BEFORE_REVEAL });
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		// 12-06 8차 2: "답을 하나 남겨 주세요. / {날짜}에 함께 공개돼요." 가짜 시즌의 공개일은 12월 25일(서울).
		// 말하는 이 줄("{주인}님이 회고에 초대했어요")은 시즌 주인 닉네임 계약(#99) 뒤라 보지 않는다.
		const bubble = statusWith(page, /답을 하나 남겨 주세요\.\s*12월 25일에 함께 공개돼요\./);
		await expect(bubble).toBeVisible();
		expect(await bubble.innerText()).not.toMatch(/걸어|걸기/);
	});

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
		await closeSheetWithEscape(page);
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
		await closeSheetWithEscape(page);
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
		await closeSheetWithEscape(page);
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

// 로그인 전·남기기 전 눈길 위 사람은 뒷모습(12-05 A안, Q0-7, flows 2 "마당 구성"): 함께한 사람 수(people_count)만큼,
// 얼굴·이름 없음, 옷·모자 색은 자리마다 무작위(flow-01-entry.md "가린 사람", web-client-scene.md 3-3).
const FIGURE_HEX = new Set([...HAIR_HEX, ...CLOTH_HEX]);

/** 사람 버튼마다 그 상자 안에 보이는 부위 색 목록(정렬한 글) */
async function figureSignatures(page: Page): Promise<string[]> {
	const out: string[] = [];
	const n = await waitingPeople(page).count();
	for (let i = 0; i < n; i += 1) {
		const counts = await colorCounts(page, waitingPeople(page).nth(i));
		out.push(
			[...counts.keys()]
				.filter((h) => FIGURE_HEX.has(h))
				.sort()
				.join(',')
		);
	}
	return out;
}

/**
 * 초대 말풍선 본문의 날짜(#717). 01-entry 2: "12월 25일"은 그 시즌 공개일로 바뀐다. 날짜 글자는 0-16 규칙(모든 화면 같은 규칙):
 * 서울 날짜, 기준 해는 기기 지금의 서울 해, 같은 해면 "12월 25일", 다르면 "2027년 1월 5일". 공개일이 가까워도 본문은 그대로다.
 * 기대값은 date-rule/date-label.ts(명세 표를 옮긴 계산기)로 낸다. 말풍선 본문에서 "{날짜}에 함께 공개돼요." 앞의 날짜 글자를 통째로 비교한다.
 */
async function inviteBubbleDate(page: Page, device: string, revealAt: string): Promise<string> {
	await pinDeviceClock(page, device);
	// 서버 시계도 기기와 같은 때(공개 전)에 둔다(#717 Q1-717a: 본문은 서버 단계로 가른다)
	await installApi(page, { revealAt, clock: () => new Date(device) });
	await page.goto(YARD_PATH);
	await expect(tree(page)).toBeVisible();
	const bubble = statusWith(page, /답을 하나 남겨 주세요\./);
	await expect(bubble).toBeVisible();
	const text = (await bubble.innerText()).replace(/\s+/g, ' ').trim();
	const m = /답을 하나 남겨 주세요\.\s*(.+?)에 함께 공개돼요\./.exec(text);
	if (!m?.[1]) throw new Error(`말풍선 본문 모양이 다르다: ${text}`);
	return m[1].trim();
}

test.describe('invite bubble reveal date follows the screen date rule', () => {
	for (const [id, device, revealAt] of [
		// 오늘(#717에서 깨진 날): 공개일 이틀 전에도 같은 본문
		['two_days_before_reveal', '2026-12-23T09:00:00+09:00', SAME_YEAR_REVEAL_AT],
		['day_before_reveal', '2026-12-24T12:00:00+09:00', SAME_YEAR_REVEAL_AT],
		['three_weeks_before_reveal', '2026-12-04T12:00:00+09:00', SAME_YEAR_REVEAL_AT],
		// 공개일이 다음 해(서울 12-23부터 가짜 API 기본값이 이렇다)
		['reveal_next_year', '2026-12-23T09:00:00+09:00', '2027-12-25T00:00:00+09:00']
	] as const) {
		test(`invite_bubble_date_${id}`, async ({ page }) => {
			const got = await inviteBubbleDate(page, device, revealAt);
			expect(got).toBe(dayLabel(revealAt, device));
		});
	}

	test.describe('device clock in UTC', () => {
		// 기기 시간대나 UTC로 날짜·해를 계산하면 아래 반례에서 걸린다(0-16 시간대·기준 해)
		test.use({ timezoneId: 'UTC' });
		const NEW_YEAR_REVEAL = '2027-01-05T00:00:00+09:00';

		test('invite_bubble_date_has_the_year_one_minute_before_seoul_new_year', async ({ page }) => {
			// 서울 2026-12-31 23:59(UTC 14:59). 페이지가 뜨는 사이 시계가 흘러도 서울 해가 바뀌지 않게 1분 앞
			const got = await inviteBubbleDate(page, '2026-12-31T14:59:00Z', NEW_YEAR_REVEAL);
			expect(got).toBe('2027년 1월 5일');
		});

		test('invite_bubble_date_drops_the_year_at_seoul_new_year_while_utc_is_still_dec_31', async ({ page }) => {
			// 서울 2027-01-01 0시(UTC로는 아직 2026-12-31 15:00)
			const got = await inviteBubbleDate(page, '2026-12-31T15:00:00Z', NEW_YEAR_REVEAL);
			expect(got).toBe('1월 5일');
		});

		test('invite_bubble_date_is_the_seoul_date_of_a_utc_reveal_at', async ({ page }) => {
			// reveal_at을 UTC로 받아도(서울 12-25 0시 = UTC 12-24 15:00) 서울 날짜로 보인다
			const got = await inviteBubbleDate(page, '2026-12-20T03:00:00Z', '2026-12-24T15:00:00Z');
			expect(got).toBe('12월 25일');
		});
	});
});

test.describe('back figures on the snow path before leaving an answer', () => {
	for (const count of [0, 3, 7]) {
		test(`before_login_yard_shows_one_back_figure_per_person_count_${count}`, async ({ page }) => {
			await installApi(page, { peopleCount: count });
			await page.goto(YARD_PATH);
			await expect(tree(page)).toBeVisible();
			await expect(waitingPeople(page)).toHaveCount(count);
		});
	}

	test('logged_in_person_new_to_the_season_also_sees_nameless_back_figures', async ({ page }) => {
		await installApi(page, {
			loggedIn: true,
			nickname: '털실',
			peopleCount: 4
		});
		await page.goto(YARD_PATH);
		await expect(tree(page)).toBeVisible();
		// 함께하지 않은 계정의 요약은 null이고 사람 수만 있다(answers 계약). 내 사람도 아직 없다.
		await expect(waitingPeople(page)).toHaveCount(4);
	});

	test('back_figures_show_no_face_skin', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installApi(page, { peopleCount: 5 });
		await page.goto(YARD_PATH);
		await expect(waitingPeople(page)).toHaveCount(5);
		await page.waitForTimeout(500);
		for (let i = 0; i < 5; i += 1) {
			const counts = await colorCounts(page, waitingPeople(page).nth(i));
			const skin = SKIN_HEX.filter((h) => (counts.get(h) ?? 0) > 0);
			expect(skin, `${i}번째 뒷모습에 피부색`).toEqual([]);
			const figure = [...counts.keys()].filter((h) => FIGURE_HEX.has(h));
			expect(figure.length, `${i}번째 뒷모습에 부위 색(머리·천 색 목록)이 없다`).toBeGreaterThan(0);
		}
	});

	test('back_figure_colors_are_picked_at_random_not_one_fixed_outfit', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installApi(page, { peopleCount: 6 });
		const seen = new Set<string>();
		for (let load = 0; load < 2; load += 1) {
			await page.goto(YARD_PATH);
			await expect(waitingPeople(page)).toHaveCount(6);
			await page.waitForTimeout(500);
			for (const sig of await figureSignatures(page)) seen.add(sig);
		}
		// 한 벌 색으로 모두 같게 그리면 한 가지뿐이다
		expect(seen.size).toBeGreaterThan(1);
	});

	test('tapping_a_back_figure_says_leave_one_answer_to_see_who', async ({ page }) => {
		await installApi(page, { peopleCount: 3 });
		await page.goto(YARD_PATH);
		await expect(waitingPeople(page)).toHaveCount(3);
		await waitingPeople(page).first().click({ force: true });
		// 12-06 6차 Q7-14
		await expect(statusWith(page, '답을 하나 남기면 누구인지 보여요')).toBeVisible();
	});
});

/** 웹 첫 주소 화면의 보조 링크 "코드로 들어가기"(링크나 버튼, flows 1-C) */
const codeEntryLink = (p: Page) =>
	p
		.getByRole('link', { name: '코드로 들어가기', exact: true })
		.or(p.getByRole('button', { name: '코드로 들어가기', exact: true }));

test.describe('first address code entry', () => {
	test('first_address_code_field_formats_mixed_input_and_enters_the_yard', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		// 로그인 전 `/`는 웹 첫 주소 화면. 코드 칸은 보조 링크 "코드로 들어가기" 뒤(flows 1-C 화면 순서 6, #211)
		await codeEntryLink(page).click();
		const field = page.getByLabel('초대 코드', { exact: true });
		await field.pressSequentially('7k3m q9td');
		// 12-06 12차(flows 1-B): 값은 "-" 없는 8글자. "-"는 칸이 그린 글자다(acceptance-change #192)
		await expect(field).toHaveValue(CODE_NORMAL);
		await page.getByRole('button', { name: '들어가기', exact: true }).click();
		await expect(tree(page)).toBeVisible();
		await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${CODE}`);
	});

	test('first_address_wrong_code_shows_one_error_and_keeps_the_field', async ({ page }) => {
		await installApi(page);
		await page.goto('/');
		// 로그인 전 `/`는 웹 첫 주소 화면. 코드 칸은 보조 링크 "코드로 들어가기" 뒤(flows 1-C 화면 순서 6, #211)
		await codeEntryLink(page).click();
		const field = page.getByLabel('초대 코드', { exact: true });
		await field.pressSequentially('ZZZZZZZZ');
		await page.getByRole('button', { name: '들어가기', exact: true }).click();
		// 12-06 9차 16
		await expect(alertWith(page)).toHaveText('초대 코드를 다시 확인해 주세요.');
		await expect(field).toHaveValue('ZZZZZZZZ');
		await expect(field).toHaveAttribute('aria-invalid', 'true');
		expect(new URL(page.url()).pathname).toBe('/');
	});

	test('logged_in_first_address_goes_to_the_season_tab_with_new_season_and_no_code_field', async ({
		page
	}) => {
		// 로그인한 사람의 `/`는 시즌 탭 `/seasons`. "새 시즌 만들기"는 시즌 탭에만 있다(#261 PM 정리 1·3, flows 1-C 분기표)
		await installApi(page, { loggedIn: true });
		await page.goto('/');
		await expect.poll(() => new URL(page.url()).pathname).toBe('/seasons');
		await expect(page.getByLabel('초대 코드', { exact: true })).toHaveCount(0);
		await expect(
			page
				.getByRole('button', { name: '새 시즌 만들기' })
				.or(page.getByRole('link', { name: '새 시즌 만들기' }))
		).toBeVisible();
	});
});
