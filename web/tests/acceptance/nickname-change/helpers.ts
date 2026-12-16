// 닉네임 바꾸기 화면을 따라가는 손잡이와 정한 문구. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 문구는 docs/content/nickname-change-copy.md(확정 2026-12-12, 커밋 9164ddf) 글자 그대로다.
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi, type FakeApi, type FakeApiOptions } from './fake-api';

export const MORE_PATH = '/more';
export const CHANGE_PATH = '/more/nickname';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 정한 문구(nickname-change-copy.md) ---
export const COPY = {
	rowLabel: '닉네임', // 1
	rowUnset: '정하기', // 1
	// #487(12-16 대표 #483 ② + ㉠): 더보기 프로필의 이름 링크 이름. 앞 판(copy 1)은 `닉네임 ${n}, 바꾸기`였다
	rowAria: (n: string) => `닉네임 바꾸기, 지금 이름 ${n}`, // face-change-copy.md 4절
	rowAriaUnset: '닉네임, 정하기', // 1
	title: '닉네임 바꾸기', // 2
	fieldLabel: '닉네임', // 2
	submit: '바꾸기', // 2
	closeAria: '닫기, 더보기로 돌아가기', // 2
	lineOpen: '다른 닉네임으로 바꾸면 30일 동안 또 바꿀 수 없고, 예전 닉네임으로는 돌아갈 수 있어요.', // 3-B
	lineLocked: (when: string) => `${when}부터 다른 닉네임으로 바꿀 수 있어요.`, // 3-D
	sheetTitle: '닉네임을 바꿀까요?', // 4
	sheetNamesAria: (from: string, to: string) => `지금 닉네임 ${from}, 바꿀 닉네임 ${to}`, // 4
	sheetLock: '다른 닉네임으로 바꾸면 30일 동안 또 바꿀 수 없어요.', // 4
	sheetConfirm: '바꾸기', // 4
	sheetCancel: '취소', // 4
	sheetCloseAria: '닫기', // 4
	empty: '닉네임을 적어 주세요.', // 5
	invalid: '쓸 수 없는 닉네임이라, 다른 닉네임을 지어 주세요.', // 5
	taken: '이미 있는 닉네임이라, 아래에서 고르거나 다른 닉네임을 지어 주세요.', // 5
	takenNoSuggestion: '이미 있는 닉네임이라, 다른 닉네임을 지어 주세요.', // 5
	suggestionsGroup: '닉네임 제안', // 5
	tooSoon: '지금은 다른 닉네임으로 바꿀 수 없어요.', // 5
	toastChanged: '닉네임을 바꿨어요', // 6
	toastUndo: '되돌리기', // 6
	toastUndone: '닉네임을 되돌렸어요', // 6
	toastUndoBlocked: '그 닉네임으로는 돌아갈 수 없어요', // 6
	toastUndoFailed: '되돌리지 못했어요', // 6
	toastChangeFailed: '닉네임을 바꾸지 못했어요', // 6
	toastLoadFailed: '닉네임을 불러오지 못했어요', // 6
	retry: '다시 시도하기' // 6, commonMessages.retry
} as const;

/** 닉네임 짓기(4-B) 화면 제목(flows 04-login.md 4절 4, 12-06 9차)과 주 버튼 */
export const NAMING_TITLE = '닉네임을 지어 주세요';
export const START_WITH_NAME = '이 이름으로 시작하기';

/** 되돌린 토스트가 잠김이 풀린 것처럼 읽히는 말(copy 6 "쓰지 않았다") */
export const UNLOCK_WORDS = /다시 바꿀 수 있어요|처음으로|풀렸어요|돌아왔어요/;

// --- 손잡이 ---
const buttonOrLink = (scope: Page | Locator, name: string | RegExp, exact = true) =>
	scope
		.getByRole('button', typeof name === 'string' ? { name, exact } : { name })
		.or(scope.getByRole('link', typeof name === 'string' ? { name, exact } : { name }));

/** 더보기 "닉네임" 줄(줄 전체가 누르는 곳). 이름이 "닉네임"으로 시작한다 */
export const nicknameRow = (p: Page) => buttonOrLink(p, /^닉네임/);
/** 더보기 맨 아래 "계정 삭제" 링크 */
export const accountDeleteLink = (p: Page) => p.getByRole('link', { name: '계정 삭제', exact: true });

export const changeTitle = (p: Page) => p.getByRole('heading', { name: COPY.title, exact: true });
export const field = (p: Page) => p.getByLabel(COPY.fieldLabel, { exact: true });
/** 화면의 주 버튼. 시트가 떠 있을 때는 sheetConfirm을 쓴다 */
export const submit = (p: Page) => p.getByRole('button', { name: COPY.submit, exact: true });
export const closeScreen = (p: Page) => buttonOrLink(p, COPY.closeAria);

export const sheet = (p: Page) => p.getByRole('dialog');
export const sheetConfirm = (p: Page) => sheet(p).getByRole('button', { name: COPY.sheetConfirm, exact: true });
export const sheetCancel = (p: Page) => sheet(p).getByRole('button', { name: COPY.sheetCancel, exact: true });
export const sheetClose = (p: Page) => sheet(p).getByRole('button', { name: COPY.sheetCloseAria, exact: true });

/** 시트 바깥(가림막)을 누른다: 화면 위쪽 가운데(머리의 닫기 버튼을 피한다) */
export async function tapOutside(p: Page): Promise<void> {
	const w = p.viewportSize()?.width ?? 390;
	await p.mouse.click(Math.round(w / 2), 40);
}

export const alertWith = (p: Page) => p.getByRole('alert').filter({ hasText: /\S/ });
export const statusWith = (p: Page, text: string | RegExp) => p.getByRole('status').filter({ hasText: text });
export const suggestionGroup = (p: Page) => p.getByRole('group', { name: COPY.suggestionsGroup });

export const undoButton = (p: Page) => p.getByRole('button', { name: COPY.toastUndo, exact: true });
export const retryButton = (p: Page) => p.getByRole('button', { name: COPY.retry, exact: true });
export const textOnPage = (p: Page, t: string) => p.getByText(t, { exact: true });

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

export const pathname = (p: Page) => new URL(p.url()).pathname;

/** 더보기를 연다(닉네임 줄이 보일 때까지) */
export async function openMore(page: Page, o: FakeApiOptions = {}): Promise<FakeApi> {
	const api = await installApi(page, o);
	await page.goto(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	return api;
}

/** 더보기 → 닉네임 줄 → 바꾸기 화면(칸이 지금 닉네임으로 켜질 때까지) */
export async function openChange(page: Page, o: FakeApiOptions = {}): Promise<FakeApi> {
	const api = await openMore(page, o);
	await nicknameRow(page).click();
	await expect(changeTitle(page)).toBeVisible();
	await expect(field(page)).toBeEnabled();
	return api;
}

/** 칸에 새 값을 적는다(지금 값을 지우고) */
export async function typeName(page: Page, value: string): Promise<void> {
	await field(page).fill(value);
	await expect(field(page)).toHaveValue(value);
}

/** 칸에 적고 주 버튼 → 시트가 뜬다 */
export async function toSheet(page: Page, value: string): Promise<void> {
	await typeName(page, value);
	await submit(page).click();
	await expect(sheet(page)).toBeVisible();
}

/** 칸에 적고 시트의 "바꾸기"까지 누른다 */
export async function sendChange(page: Page, value: string): Promise<void> {
	await toSheet(page, value);
	await sheetConfirm(page).click();
}

/** 바꾸기를 끝내고 더보기의 되돌리기 토스트가 보일 때까지 */
export async function changeAndSeeToast(page: Page, value: string): Promise<void> {
	await sendChange(page, value);
	await expect.poll(() => pathname(page)).toBe(MORE_PATH);
	await expect(undoButton(page)).toBeVisible();
}

/** 조금 기다려도 요청 수가 그대로인지 본다(자동으로 보내지 않음) */
/**
 * 브라우저 시계를 지금에서 멈춘다(그 뒤로는 runFor로만 흐른다). 시계는 fake-api가 NOW로 install해 두었고 실제 시간만큼 흐른다.
 * 지금을 읽은 뒤 pauseAt이 닿기까지도 시계가 흘러서, 읽은 값이 이미 지난 때가 될 수 있다(#367, "Cannot fast-forward to the past").
 * pauseAt은 먼저 멈춘 뒤 앞으로 감는다. 그래서 그 오류가 나면 시계는 이미 멈춰 있다. 멈춘 지금을 다시 읽어 그 자리에 둔다(0ms 감기).
 */
export async function pauseClock(page: Page): Promise<void> {
	const t = await page.evaluate(() => Date.now());
	try {
		await page.clock.pauseAt(t + 1);
	} catch (e) {
		if (!String(e).includes('Cannot fast-forward to the past')) throw e;
		const paused = await page.evaluate(() => Date.now());
		await page.clock.pauseAt(paused);
	}
}

export async function expectNoMoreCalls(page: Page, api: FakeApi, key: string, n: number, ms = 1500): Promise<void> {
	await page.waitForTimeout(ms);
	expect(api.callsTo(key), `${key} 요청 수`).toHaveLength(n);
}

/**
 * 이 뒤로 대화 상자([role=dialog], <dialog>)가 보이게 된 횟수를 적는다(순간 떴다 사라져도 잡는다).
 * 지금 이미 보이는 것은 세지 않는다. 돌려준 함수가 지금까지 센 수를 준다.
 */
export async function watchDialogs(page: Page): Promise<() => Promise<number>> {
	await page.evaluate(() => {
		const w = window as unknown as { __nickDialogs: number; __nickObs?: MutationObserver };
		w.__nickObs?.disconnect();
		w.__nickDialogs = 0;
		const shown = (el: Element) => {
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
		};
		const all = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog')];
		const visible = new Set<Element>(all().filter(shown));
		const scan = () => {
			for (const el of all()) {
				if (shown(el)) {
					if (!visible.has(el)) {
						visible.add(el);
						w.__nickDialogs += 1;
					}
				} else visible.delete(el);
			}
		};
		w.__nickObs = new MutationObserver(scan);
		w.__nickObs.observe(document.body, { childList: true, subtree: true, attributes: true });
	});
	return () => page.evaluate(() => (window as unknown as { __nickDialogs: number }).__nickDialogs);
}
