// 분기표(주 버튼을 누른 뒤): 겹침과 제안, 제안 0개·429·실패, 잠김 × 다른 이름(기다림 꼬리표), 그 사이 다른 기기에서 잠김,
// 막는 이름, profile_required, 401, 503·끊김. 200이 아니면 시트가 닫히고 바꾸기 화면에 머문다(칸 값 그대로).
// 명세: flows 12-more.md "분기표 (주 버튼을 누른 뒤)", 화면 순서 5(200이 아닌 응답), "경계 상황" 첫 줄,
// 4-B 겹침·제안 0개 줄, 계약 answers PUT /me/nickname 검사 순서·POST /me/nickname-suggestions, 문구 nickname-change-copy.md 5·6절.
import { expect, test, type Page } from '@playwright/test';
import { ME, type FakeApi } from './fake-api';
import {
	alertWith,
	changeTitle,
	COPY,
	exactly,
	expectNoMoreCalls,
	field,
	MORE_PATH,
	NAMING_TITLE,
	nicknameRow,
	openChange,
	pathname,
	retryButton,
	sendChange,
	sheet,
	sheetConfirm,
	START_WITH_NAME,
	statusWith,
	submit,
	suggestionGroup,
	textOnPage,
	visibleText
} from './helpers';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

const LOCKED = { lockedUntil: '2027-01-09T15:20:00+09:00' };
const LOCKED_LINE = COPY.lineLocked('1월 9일 오후 4시');

/** 200이 아닌 응답 뒤: 시트가 닫히고 바꾸기 화면, 칸 값 그대로 */
async function expectStayed(page: Page, value: string): Promise<void> {
	await expect(sheet(page)).toHaveCount(0);
	expect(pathname(page)).toBe('/more/nickname');
	await expect(changeTitle(page)).toBeVisible();
	await expect(field(page)).toHaveValue(value);
}

/** 칸의 aria-describedby가 가리키는 요소 중 하나가 이 글을 담는다 */
async function expectDescribedBy(page: Page, text: string): Promise<void> {
	const ids = ((await field(page).getAttribute('aria-describedby')) ?? '').split(/\s+/).filter(Boolean);
	expect(ids.length, '칸에 aria-describedby').toBeGreaterThan(0);
	const texts = await Promise.all(
		ids.map((id) => page.evaluate((i) => document.getElementById(i)?.textContent ?? '', id))
	);
	expect(texts.some((t) => t.includes(text)), texts.join(' | ')).toBe(true);
}

test.describe('taken name', () => {
	test('taken_name_shows_the_error_and_server_suggestion_chips_and_a_chip_only_fills_the_field', async ({
		page
	}) => {
		const api = await openChange(page, { suggestions: [['포근한 눈오리', '졸린 눈오리', '배고픈 별']] });
		await sendChange(page, '눈오리');
		await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
		await expectStayed(page, '눈오리');
		// 409 nickname_taken 뒤 화면이 POST /me/nickname-suggestions를 부른다(닉네임은 본문으로)
		const asked = api.callsTo('POST /me/nickname-suggestions');
		expect(asked).toHaveLength(1);
		expect(asked[0]?.body).toEqual({ nickname: '눈오리' });
		const chips = suggestionGroup(page).getByRole('button');
		await expect(chips).toHaveText(['포근한 눈오리', '졸린 눈오리', '배고픈 별']);
		await chips.nth(1).click();
		await expect(field(page)).toHaveValue('졸린 눈오리');
		await expect(sheet(page)).toHaveCount(0);
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 1, 800);
		await expectDescribedBy(page, COPY.taken);
	});

	test('taken_name_differing_only_by_spacing_is_still_taken', async ({ page }) => {
		await openChange(page);
		await sendChange(page, '눈 오리');
		await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
		await expectStayed(page, '눈 오리');
	});

	test('name_held_by_another_account_looks_the_same_as_a_taken_name', async ({ page }) => {
		await openChange(page, { othersHeld: ['구름'], suggestions: [['포근한 구름', '졸린 구름']] });
		await sendChange(page, '구름');
		await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
		await expect(suggestionGroup(page).getByRole('button')).toHaveCount(2);
	});

	const noChip: [string, (api: FakeApi) => void][] = [
		['zero_suggestions', (api) => void api.on('POST /me/nickname-suggestions', () => ({ status: 200, body: { suggestions: [] } }))],
		[
			'rate_limited',
			(api) =>
				void api.on('POST /me/nickname-suggestions', () => ({
					status: 429,
					body: { error: 'too_many_requests' },
					headers: { 'retry-after': '37' }
				}))
		],
		['failed_503', (api) => void api.on('POST /me/nickname-suggestions', () => ({ status: 503, body: { error: 'unavailable' } }))],
		['network_cut', (api) => void api.on('POST /me/nickname-suggestions', () => ({ status: 0, abort: true }))]
	];
	for (const [id, arrange] of noChip) {
		test(`taken_name_with_${id}_shows_the_no_suggestion_line_and_no_chips`, async ({ page }) => {
			const api = await openChange(page);
			arrange(api);
			await sendChange(page, '눈오리');
			await expect(alertWith(page)).toHaveText(exactly(COPY.takenNoSuggestion));
			await expectStayed(page, '눈오리');
			await expect(suggestionGroup(page)).toHaveCount(0);
			await expectNoMoreCalls(page, api, 'PUT /me/nickname', 1, 500);
		});
	}

	test('picked_suggestion_taken_in_the_meantime_shows_the_error_and_new_suggestions', async ({ page }) => {
		const api = await openChange(page, {
			suggestions: [
				['포근한 눈오리', '졸린 눈오리'],
				['엉뚱한 눈오리', '반짝이는 별']
			]
		});
		await sendChange(page, '눈오리');
		await suggestionGroup(page).getByRole('button', { name: '포근한 눈오리', exact: true }).click();
		// 그 사이 다른 사람이 가져갔다
		api.others.push('포근한 눈오리');
		await submit(page).click();
		await expect(sheet(page)).toBeVisible();
		await sheetConfirm(page).click();
		await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
		await expect(suggestionGroup(page).getByRole('button')).toHaveText(['엉뚱한 눈오리', '반짝이는 별']);
		expect(api.callsTo('POST /me/nickname-suggestions')).toHaveLength(2);
		expect(api.callsTo('POST /me/nickname-suggestions')[1]?.body).toEqual({ nickname: '포근한 눈오리' });
	});
});

test.describe('locked', () => {
	test('locked_with_a_name_someone_else_uses_shows_the_wait_tag_without_chips_or_time', async ({ page }) => {
		const api = await openChange(page, LOCKED);
		await sendChange(page, '눈오리');
		const tag = statusWith(page, COPY.tooSoon);
		await expect(tag).toBeVisible();
		await expect(tag).toHaveText(exactly(COPY.tooSoon));
		await expectStayed(page, '눈오리');
		// 빨간 오류(alert)가 아니고 겹침 문구도 없다(검사 5가 6보다 먼저)
		await expect(page.getByRole('alert').filter({ hasText: COPY.tooSoon })).toHaveCount(0);
		await expect(page.getByText(/이미 있는 닉네임/)).toHaveCount(0);
		await expect(suggestionGroup(page)).toHaveCount(0);
		expect(api.callsTo('POST /me/nickname-suggestions')).toHaveLength(0);
		// {때}는 제목 아래 한 줄에만 한 번
		await expect(textOnPage(page, LOCKED_LINE)).toBeVisible();
		const text = await visibleText(page);
		expect(text.split('1월 9일').length - 1, '{때}는 한 번만').toBe(1);
		await expectDescribedBy(page, COPY.tooSoon);
	});

	test('opened_as_open_then_locked_from_another_device_shows_the_wait_tag_and_the_locked_line', async ({
		page
	}) => {
		const api = await openChange(page);
		await expect(textOnPage(page, COPY.lineOpen)).toBeVisible();
		await field(page).fill('구름');
		await submit(page).click();
		await expect(sheet(page)).toBeVisible();
		// 시트를 연 사이 다른 기기에서 센 바꾸기(이 기기는 모른다)
		api.lockFromAnotherDevice();
		const profileCalls = api.callsTo('GET /me/profile').length;
		await sheetConfirm(page).click();
		await expect(statusWith(page, COPY.tooSoon)).toBeVisible();
		await expectStayed(page, '구름');
		// 409 본문에 시각이 없어 GET /me/profile을 다시 받는다 → 제목 아래 한 줄이 잠김 문장으로
		await expect.poll(() => api.callsTo('GET /me/profile').length).toBeGreaterThan(profileCalls);
		await expect(page.getByText(/^\d+월 \d+일 오[전후] \d+시부터 다른 닉네임으로 바꿀 수 있어요\.$/)).toBeVisible();
		await expect(textOnPage(page, COPY.lineOpen)).toHaveCount(0);
	});
});

test.describe('blocked name', () => {
	test('blocked_name_shows_the_error_under_the_field_and_stays', async ({ page }) => {
		await openChange(page);
		await sendChange(page, '운영자');
		await expect(alertWith(page)).toHaveText(exactly(COPY.invalid));
		await expectStayed(page, '운영자');
		await expect(suggestionGroup(page)).toHaveCount(0);
		await expectDescribedBy(page, COPY.invalid);
	});

	test('stored_name_that_became_blocked_cannot_take_a_spacing_fix_and_keeps_the_name', async ({ page }) => {
		// 12-06 N16: 저장된 뒤 막는 이름이 된 이름. 띄어쓰기만 고쳐도 400(검사 2가 3보다 먼저)
		const api = await openChange(page, { nickname: '관리자 털실' });
		await sendChange(page, '관리자털실');
		await expect(alertWith(page)).toHaveText(exactly(COPY.invalid));
		await expectStayed(page, '관리자털실');
		expect(api.nickname).toBe('관리자 털실');
	});
});

test.describe('other responses', () => {
	test('profile_required_opens_nickname_naming_and_naming_returns_to_more', async ({ page }) => {
		const api = await openChange(page);
		api.on('PUT /me/nickname', (_c, a) => {
			a.nickname = null;
			a.icon = null;
			return { status: 409, body: { error: 'profile_required' } };
		});
		await sendChange(page, '보리');
		await expect(page.getByRole('heading', { name: NAMING_TITLE, exact: true })).toBeVisible();
		const start = page.getByRole('button', { name: START_WITH_NAME, exact: true });
		await expect(start).toBeVisible();
		await field(page).fill('보리');
		await start.click();
		await expect.poll(() => api.callsTo('POST /me/profile').length).toBe(1);
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria('보리'));
	});

	test('session_ended_401_goes_to_the_first_address', async ({ page }) => {
		const api = await openChange(page);
		api.on('PUT /me/nickname', (_c, a) => {
			a.loggedIn = false;
			return undefined;
		});
		await sendChange(page, '보리');
		await expect.poll(() => pathname(page)).toBe('/');
	});

	for (const [id, reply] of [
		['unavailable_503', { status: 503, body: { error: 'unavailable' } }],
		['network_cut', { status: 0, abort: true }]
	] as const) {
		test(`send_failure_${id}_shows_a_toast_with_retry_keeps_the_value_and_does_not_retry_by_itself`, async ({
			page
		}) => {
			const api = await openChange(page);
			api.on('PUT /me/nickname', () => ({ ...reply }));
			await sendChange(page, '보리');
			await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible();
			await expect(retryButton(page)).toBeVisible();
			await expectStayed(page, '보리');
			await expectNoMoreCalls(page, api, 'PUT /me/nickname', 1, 2000);
			expect(api.nickname).toBe(ME);
		});
	}

	test('pressing_the_main_button_again_after_a_cut_goes_through_the_sheet_again', async ({ page }) => {
		const api = await openChange(page);
		api.on('PUT /me/nickname', () => ({ status: 0, abort: true }));
		await sendChange(page, '보리');
		await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible();
		// 200이 아니면 시트가 닫힌다(12-more.md 화면 순서 "200이 아닌 응답"). 닫히는 움직임이 끝나기 전에는
		// 시트의 "바꾸기"도 화면에 남아 주 버튼과 이름이 같다(#367). 시트가 사라진 뒤에 주 버튼을 누른다.
		await expect(sheet(page)).toHaveCount(0);
		api.off('PUT /me/nickname');
		await submit(page).click();
		await expect(sheet(page)).toBeVisible();
		await expectNoMoreCalls(page, api, 'PUT /me/nickname', 1, 500);
		await sheetConfirm(page).click();
		await expect.poll(() => pathname(page)).toBe(MORE_PATH);
		expect(api.sentNicknames()).toEqual(['보리', '보리']);
	});
});
