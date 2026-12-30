// 문서 제목(이슈 #219): 화면마다 <title>이 있고, 화면 이동 알림이 "untitled page"가 아니라 화면 이름을 읽는다.
// 명세: 이슈 #219(기본 제목은 app.html, 화면마다 svelte:head), 시즌 이름은 제목에 넣지 않는다(PM 기본 결정, 개인정보·공유 화면 노출),
// 화면 이름은 docs/domain/glossary.md(마당, 계정 삭제)·flows 1(링크 오류 화면 1-4)·10(시즌 만들기, 시즌 관리)의 이름.
// 서비스 이름은 미정(roadmap 5)이라 제목의 서비스 이름 부분은 보지 않는다. README "정한 약속".
// 예외: `/`의 세 상태(웹 첫 주소 화면, 코드 화면, 세션 확인 중)는 제목 전체를 본다(flows 1-C "웹 첫 주소 화면의 탭 제목", C-234c 12-10).
// 로그인한 사람의 `/`는 시즌 탭 `/seasons`로 바뀐다(#261 PM 정리 1). 시즌 탭 제목은 정확히 "시즌 · Retrospect"(#260 PM 정리 10).
import { expect, test, type Page } from '@playwright/test';
import { installApi as installEntryApi } from '../flow-01/fake-api';
import { installApi as installSeasonApi } from '../flow-04/fake-api';
import { installApi as installLandingApi } from '../flow-01c/fake-api';
import { codeField, enterButton, enterByCode, tree } from '../flow-01b/helpers';
import { codeLink, phoneLogin } from '../flow-01c/helpers';
import { newSeasonEntry } from '../flow-04/helpers';
import { seedLoginMark } from '../login-mark';

test.use({ timezoneId: 'Asia/Seoul', locale: 'ko-KR' });

/** 화면 이름(제목에 들어야 하는 글). 명세에 제목 문구가 없어 test-designer가 용어집·흐름 명세의 화면 이름으로 정함(content-writer 확인 전) */
const SCREEN = {
	codeScreen: '코드로 들어가기',
	yardFailed: '마당을 불러오지 못했어요',
	yard: '마당',
	linkError: '이 링크로는 마당을 찾지 못했어요',
	seasonNew: '시즌 만들기',
	manage: '시즌 관리',
	accountDelete: '계정 삭제'
} as const;

/** `/`의 제목 전체(C-234c 12-10: 웹 첫 주소 화면 "로그인", 코드 화면(7-1) "코드로 들어가기", 세션 확인 중 서비스 이름만) */
const ROOT_TITLE = {
	landing: '로그인 · Retrospect',
	codeScreen: '코드로 들어가기 · Retrospect',
	sessionCheck: 'Retrospect'
} as const;

/** 시즌 탭(`/seasons`)의 제목 전체(#260 PM 정리 10) */
const SEASON_TAB_TITLE = '시즌 · Retrospect';

const pathOf = (page: Page) => new URL(page.url()).pathname;

/** 흐름 01·04 가짜 API의 시즌 이름. 제목 어디에도 없어야 한다 */
const SEASON_TITLE = '우리들의 크리스마스';
/** 계정 삭제 미리 보기의 시즌 이름. 제목 어디에도 없어야 한다 */
const PREVIEW = {
	answer_count: 3,
	seasons_to_delete: [{ id: '3f6a9a7e-0c1b-4d1e-9a51-6a1f3c2b9e10', title: '눈사람 비밀 모임' }],
	seasons_to_keep: [{ id: '8b2e4d61-7f3a-4c0e-b1d2-5e9a0c7f6a21', title: SEASON_TITLE }]
};

/** SvelteKit이 화면 이동 뒤 document.title을 적는 알림 자리(@sveltejs/kit root.svelte, aria-live="assertive") */
const announcer = (p: Page) => p.locator('#svelte-announcer');

/** 제목이 정해질 때까지 기다려 읽는다: 비어 있지 않고 "untitled"가 아니다 */
async function settledTitle(page: Page): Promise<string> {
	await expect.poll(async () => (await page.title()).trim(), '문서 제목이 비어 있다').not.toBe('');
	const title = (await page.title()).trim();
	expect(title.toLowerCase(), title).not.toContain('untitled');
	expect(title, '주소를 제목으로 쓰지 않는다').not.toMatch(/^https?:|^\//);
	return title;
}

/** 제목이 기본 규칙을 지키고 이 화면 이름이 들어 있다. 시즌 이름은 없다 */
async function expectScreenTitle(page: Page, screen: string): Promise<string> {
	await expect.poll(async () => page.title(), `제목에 "${screen}"`).toContain(screen);
	const title = await settledTitle(page);
	expect(title).not.toContain(SEASON_TITLE);
	return title;
}

test.describe('every screen has a document title', () => {
	test('app_shell_html_has_a_non_empty_title_before_any_script_runs', async ({ request }) => {
		for (const path of ['/', '/i/7K3M-Q9TD', '/seasons/new', '/more/delete', '/no-such-page']) {
			const res = await request.get(path);
			expect(res.status() < 500, path).toBe(true); // 모르는 경로는 preview가 껍데기를 404로 준다
			const html = await res.text();
			const m = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
			expect(m, `${path}: <title> 없음`).not.toBeNull();
			const text = (m?.[1] ?? '').trim();
			expect(text, path).not.toBe('');
			expect(text.toLowerCase(), path).not.toContain('untitled');
		}
	});

	test('first_address_has_a_title', async ({ page }) => {
		await installLandingApi(page);
		await page.goto('/');
		await expect(phoneLogin(page)).toBeVisible();
		await expect.poll(async () => (await page.title()).trim()).toBe(ROOT_TITLE.landing);
		await settledTitle(page);
	});

	test('code_screen_opened_from_the_first_address_has_the_code_title', async ({ page }) => {
		await installLandingApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
		await expect.poll(async () => (await page.title()).trim()).toBe(ROOT_TITLE.codeScreen);
	});

	// #261 PM 정리 1: 로그인한 `/` → 시즌 탭
	test('logged_in_root_ends_with_the_season_tab_title', async ({ page }) => {
		await installLandingApi(page, { loggedIn: true });
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(async () => (await page.title()).trim()).toBe(SEASON_TAB_TITLE);
		await expect(codeField(page)).toHaveCount(0);
	});

	test('root_title_is_only_the_service_name_while_the_session_check_is_pending', async ({ page }) => {
		const api = await installLandingApi(page);
		// 로그인 표시가 있을 때만 기다린다(#120)
		await seedLoginMark(page);
		const gate = api.hold('GET /auth/me');
		await page.goto('/');
		await expect.poll(() => gate.held).toBeGreaterThan(0);
		await page.waitForTimeout(500);
		expect((await page.title()).trim()).toBe(ROOT_TITLE.sessionCheck);
		gate.release();
		await expect(phoneLogin(page)).toBeVisible();
		await expect.poll(async () => (await page.title()).trim()).toBe(ROOT_TITLE.landing);
	});

	test('yard_title_names_the_yard_and_not_the_season_title', async ({ page }) => {
		await installEntryApi(page);
		await page.goto('/i/7K3M-Q9TD');
		await expect(tree(page)).toBeVisible();
		await expectScreenTitle(page, SCREEN.yard);
	});

	for (const [id, path] of [
		['unknown_path', '/no-such-page'],
		['unknown_invite_code', '/i/ZZZZ-ZZZZ']
	] as const) {
		test(`link_error_screen_title_names_the_link_error_for_${id}`, async ({ page }) => {
			await installEntryApi(page);
			await page.goto(path);
			await expect(enterByCode(page)).toBeVisible();
			await expectScreenTitle(page, SCREEN.linkError);
		});
	}

	test('first_load_failure_screen_has_a_title', async ({ page }) => {
		const api = await installEntryApi(page);
		api.on('GET /invites/{code}', () => ({ status: 503, body: { error: 'unavailable' } }));
		await page.goto('/i/7K3M-Q9TD');
		await expect(page.getByRole('button', { name: '다시 시도하기' })).toBeVisible();
		await expectScreenTitle(page, SCREEN.yardFailed);
	});

	test('season_create_title_names_season_create', async ({ page }) => {
		await installSeasonApi(page, { loggedIn: true });
		await page.goto('/seasons/new');
		await expect(page.getByRole('heading', { name: '무엇을 돌아볼까요?', exact: true })).toBeVisible();
		await expectScreenTitle(page, SCREEN.seasonNew);
	});

	test('season_manage_title_names_season_manage_and_not_the_season_title', async ({ page }) => {
		const api = await installSeasonApi(page, { loggedIn: true, seasons: [{ title: SEASON_TITLE }] });
		await page.goto(`/i/${api.season.invite_code}/manage`);
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		await expectScreenTitle(page, SCREEN.manage);
	});

	test('account_delete_title_names_account_delete_and_no_season_title', async ({ page }) => {
		await installSeasonApi(page, { loggedIn: true, deletePreview: PREVIEW }, { clock: false });
		await page.goto('/more/delete');
		await expect(page.getByRole('button', { name: /^인증번호 받기/ })).toBeVisible();
		const title = await expectScreenTitle(page, SCREEN.accountDelete);
		for (const s of [...PREVIEW.seasons_to_delete, ...PREVIEW.seasons_to_keep]) {
			expect(title).not.toContain(s.title);
		}
	});

	test('each_screen_has_its_own_title', async ({ page }) => {
		const titles = new Map<string, string>();
		await installSeasonApi(page, { loggedIn: true, seasons: [{ title: SEASON_TITLE }], deletePreview: PREVIEW });
		await page.goto('/i/7K3M-Q9TD');
		await expect(page.getByRole('button', { name: '트리: 질문 보기' })).toBeVisible();
		titles.set('yard', await settledTitle(page));
		await page.goto('/seasons/new');
		await expect(page.getByRole('heading', { name: '무엇을 돌아볼까요?', exact: true })).toBeVisible();
		titles.set('seasonNew', await settledTitle(page));
		await page.goto('/i/7K3M-Q9TD/manage');
		await expect(page.getByRole('heading', { name: '시즌 관리' })).toBeVisible();
		titles.set('manage', await settledTitle(page));
		await page.goto('/more/delete');
		await expect(page.getByRole('button', { name: /^인증번호 받기/ })).toBeVisible();
		titles.set('accountDelete', await settledTitle(page));
		await page.goto('/no-such-page');
		await expect(enterByCode(page)).toBeVisible();
		titles.set('linkError', await settledTitle(page));
		const values = [...titles.values()];
		expect(new Set(values).size, JSON.stringify(Object.fromEntries(titles))).toBe(values.length);
	});
});

test.describe('navigation announces the new screen title', () => {
	/** 화면 이동 뒤: 제목이 바뀌었고, 알림 자리가 새 제목을 읽는다("untitled page"가 아니다) */
	async function expectAnnounced(page: Page, before: string, screen?: string): Promise<void> {
		await expect.poll(async () => (await page.title()).trim(), '화면 이동 뒤 제목이 바뀐다').not.toBe(before);
		const after = screen === undefined ? await settledTitle(page) : await expectScreenTitle(page, screen);
		await expect(announcer(page)).toHaveText(after);
		await expect(announcer(page)).not.toContainText('untitled');
	}

	test('entering_a_code_on_the_first_address_announces_the_yard_title', async ({ page }) => {
		await installLandingApi(page);
		await page.goto('/');
		await codeLink(page).click();
		await expect(codeField(page)).toBeVisible();
		await expect.poll(async () => (await page.title()).trim()).toBe(ROOT_TITLE.codeScreen);
		const before = await settledTitle(page);
		await codeField(page).pressSequentially('7K3MQ9TD');
		await enterButton(page).click();
		await expect(tree(page)).toBeVisible();
		await expectAnnounced(page, before, SCREEN.yard);
	});

	// 링크 오류 화면 "코드로 들어가기" → 웹 첫 주소 화면 없이 코드 화면(flows 1-C 분기표, 12-10 #211)
	test('enter_by_code_on_the_link_error_screen_announces_the_code_title', async ({ page }) => {
		await installEntryApi(page);
		await page.goto('/no-such-page');
		await expect(enterByCode(page)).toBeVisible();
		const before = await settledTitle(page);
		await enterByCode(page).click();
		await expect(codeField(page)).toBeVisible();
		await expectAnnounced(page, before, SCREEN.codeScreen);
	});

	// #261 PM 정리 1·3: "새 시즌 만들기"는 시즌 탭에만 있다. 로그인한 `/`가 시즌 탭으로 바뀐 뒤 누른다
	test('new_season_on_the_season_tab_reached_from_root_announces_the_season_create_title', async ({ page }) => {
		await installSeasonApi(page, { loggedIn: true });
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect(newSeasonEntry(page)).toBeVisible();
		await expect.poll(async () => (await page.title()).trim()).toBe(SEASON_TAB_TITLE);
		const before = await settledTitle(page);
		await newSeasonEntry(page).click();
		await expect(page.getByRole('heading', { name: '무엇을 돌아볼까요?', exact: true })).toBeVisible();
		await expectAnnounced(page, before, SCREEN.seasonNew);
	});

	// 로그인한 사람의 `/`는 시즌 탭(#261). 시즌 카드 → 마당 → 뒤로면 시즌 탭 제목을 다시 읽는다(`/`가 아니라 `/seasons`로 돌아온다)
	test('going_back_announces_the_previous_screen_title_again', async ({ page }) => {
		const api = await installSeasonApi(page, { loggedIn: true, seasons: [{ title: SEASON_TITLE }] });
		await page.goto('/');
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(async () => (await page.title()).trim()).toBe(SEASON_TAB_TITLE);
		const first = await settledTitle(page);
		const yardPath = `/i/${api.season.invite_code}`;
		// 카드는 링크 하나로 `/i/{코드}`(#260 PM 정리 5)
		await page.locator('a[href*="/i/"]').first().click();
		await expect.poll(() => pathOf(page)).toBe(yardPath);
		const yard = await expectScreenTitle(page, SCREEN.yard);
		await page.goBack();
		await expect.poll(() => pathOf(page)).toBe('/seasons');
		await expect.poll(async () => (await page.title()).trim()).toBe(first);
		await expect(announcer(page)).toHaveText(first);
		expect(first).not.toBe(yard);
	});
});
