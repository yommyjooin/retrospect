// 더보기 "연결된 로그인"·"로그아웃" 줄(이슈 #338)을 따라가는 손잡이와 정한 문구. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 ../nickname-change/fake-api.ts를 그대로 쓰고(고치지 않는다), GET /auth/me만 계약 모양(auth.md "계정 모양")으로 덮는다.
import { expect, type Page } from '@playwright/test';
import { installApi, type FakeApi, type FakeApiOptions } from '../nickname-change/fake-api';
import { MORE_PATH, nicknameRow, pathname } from '../nickname-change/helpers';

export { accountDeleteLink, MORE_PATH, nicknameRow, pathname, visibleText } from '../nickname-change/helpers';
export { ME } from '../nickname-change/fake-api';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 정한 문구 ---
export const COPY = {
	/** flows 12 항목 이름, 시안 diary-more.md 150줄 */
	loginRowLabel: '연결된 로그인',
	/** 번호 계정 값 뒤 꼬리(flows 12 "010-••••-5678 · 나에게만 보여요") */
	onlyMe: '나에게만 보여요',
	/** 카카오 계정 값(flows 12, 12-10 정함, 시안 8-2) */
	kakaoValue: '카카오 계정',
	/** flows 12 항목 이름 */
	logoutRow: '로그아웃',
	/** docs/content/logout-sheet-copy.md 1절 */
	sheetTitle: '로그아웃할까요?',
	sheetLine: '이 기기에 쓰던 글은 지워져요.',
	sheetConfirm: '로그아웃',
	sheetKeep: '그대로 두기',
	/** docs/content/solo-season-logout-copy.md 4절(마침표 없음) */
	toastDone: '로그아웃했어요',
	/** docs/content/logout-sheet-copy.md 2절 */
	deleteBackAria: '계정 삭제 그만두기'
} as const;

/** 서버의 가린 번호(mask_phone: 앞 5자 + **** + 끝 4자리)를 흐름 글자 모양으로: "+8210****5678" → "010-••••-5678" */
export function shownMasked(serverPhone: string): string {
	const m = /^\+8210\*{4}(\d{4})$/.exec(serverPhone);
	if (!m) throw new Error(`010 번호의 가린 값이 아니다: ${serverPhone}`);
	return `010-••••-${m[1]}`;
}

/** 번호 계정 줄 값 전체(flows 12 글자): "010-••••-5678 · 나에게만 보여요". 가운데 점 둘레 띄어쓰기는 하나 이상 */
export const phoneValueRe = (serverPhone: string) =>
	new RegExp(`${escapeRe(shownMasked(serverPhone))}\\s+·\\s+${escapeRe(COPY.onlyMe)}`);

export type LoginMethod = 'phone' | 'kakao';

export interface MoreOptions extends FakeApiOptions {
	/** 계정의 로그인 방법. 기본 phone */
	loginMethod?: LoginMethod;
	/** 번호 계정의 user.phone(계약: mask_phone(e164)). 기본 "+8210****5678" */
	maskedPhone?: string;
}

/** 계약 모양 GET /auth/me(auth.md 107·119–122줄): 키는 id, phone, login_method 셋. 카카오 계정 phone은 null */
export async function installMoreApi(page: Page, o: MoreOptions = {}): Promise<FakeApi> {
	const api = await installApi(page, o);
	const method = o.loginMethod ?? 'phone';
	const phone = method === 'kakao' ? null : (o.maskedPhone ?? '+8210****5678');
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn
			? {
					status: 200,
					body: { user: { id: a.userId, phone, login_method: method } }
				}
			: undefined
	);
	return api;
}

/** 더보기를 열고 닉네임 줄과 "연결된 로그인" 글이 보일 때까지 */
export async function openMoreScreen(page: Page, o: MoreOptions = {}): Promise<FakeApi> {
	const api = await installMoreApi(page, o);
	await page.goto(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
	await expect(loginRowLabel(page)).toBeVisible();
	return api;
}

/** "연결된 로그인" 글(줄의 라벨) */
export const loginRowLabel = (p: Page) => p.getByText(COPY.loginRowLabel, { exact: true });

/** 더보기 "로그아웃" 줄: 이름이 "로그아웃"으로 시작하는 button·link(›는 이름에 들어도 된다). 시트가 열리기 전에만 쓴다 */
export const logoutRow = (p: Page) =>
	p.getByRole('button', { name: /^로그아웃(\s*›)?$/ }).or(p.getByRole('link', { name: /^로그아웃(\s*›)?$/ }));

/** 로그아웃 확인 시트 */
export const logoutSheet = (p: Page) => p.getByRole('dialog').filter({ hasText: COPY.sheetTitle });
export const sheetConfirm = (p: Page) => logoutSheet(p).getByRole('button', { name: COPY.sheetConfirm, exact: true });
export const sheetKeep = (p: Page) => logoutSheet(p).getByRole('button', { name: COPY.sheetKeep, exact: true });

/** 글이 정확히 이것인 role=status(토스트) */
export const toast = (p: Page, text: string) => p.getByRole('status').filter({ hasText: exactly(text) });

/** 로그인 전 웹 첫 주소의 로그인 버튼(flows 1-C, #211) */
export const phoneLoginButton = (p: Page) => p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });

/** 더보기 → 로그아웃 줄 → 확인 시트가 보일 때까지 */
export async function openLogoutSheet(page: Page): Promise<void> {
	await logoutRow(page).click();
	await expect(logoutSheet(page)).toBeVisible();
}

/** 쓰던 글 키(web-client.md 3-2 "draft:{초대 코드}:{questionId}") */
export const DRAFT_KEY = 'draft:7K3MQ9TD:0b8f3c2e-6a1d-4f5e-9c7b-2d4e6f8a0b1c';

/**
 * 이 기기에 쓰던 글 하나를 둔다(web-client-parts.md 2-2 Draft 모양, 지금 계정의 글). 둔 뒤 다시 불러와 앱이 시작할 때 본 상태로 만든다.
 * updatedAt은 브라우저 "지금"이라 30일 지난 글 지우기에 걸리지 않는다.
 */
export async function seedDraft(page: Page, api: FakeApi): Promise<void> {
	await page.evaluate(
		([key, owner]) => {
			const draft = {
				v: 1,
				body: '올해는 뜨개질을 배웠다',
				updatedAt: new Date().toISOString(),
				ownerUserId: owner,
				baseAnswerId: null
			};
			localStorage.setItem(key, JSON.stringify(draft));
		},
		[DRAFT_KEY, api.userId] as const
	);
	await page.reload();
	await expect(nicknameRow(page)).toBeVisible();
	expect(await draftKeys(page)).toEqual([DRAFT_KEY]);
}

/** localStorage의 draft:* 키 */
export async function draftKeys(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const out: string[] = [];
		for (let i = 0; i < localStorage.length; i += 1) {
			const k = localStorage.key(i);
			if (k?.startsWith('draft:')) out.push(k);
		}
		return out;
	});
}

/**
 * 화면 전체 글: 보이는 글 + 글을 담는 속성 값(aria-*(id를 가리키는 것 빼고), title, alt, href, value, placeholder, content, label) + 입력칸 값 + 문서 제목.
 * class·style·id·svg 그림 좌표처럼 글이 아닌 속성은 넣지 않는다(빌드 해시·만든 id의 숫자가 걸리지 않게).
 */
export async function wholeDomText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const textAttrs = new Set(['title', 'alt', 'href', 'value', 'placeholder', 'content', 'label']);
		const parts: string[] = [document.body.innerText];
		for (const el of Array.from(document.body.querySelectorAll('*'))) {
			for (const a of Array.from(el.attributes)) {
				const idRef = /^aria-(labelledby|describedby|controls|owns|activedescendant|details|errormessage|flowto)$/.test(
					a.name
				);
				if ((a.name.startsWith('aria-') && !idRef) || textAttrs.has(a.name)) parts.push(a.value);
			}
		}
		for (const el of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'))) {
			parts.push(el.value);
		}
		parts.push(document.title);
		return parts.join('\n');
	});
}

/** 더보기에 머물러 있다 */
export async function expectStillOnMore(page: Page): Promise<void> {
	expect(pathname(page)).toBe(MORE_PATH);
	await expect(nicknameRow(page)).toBeVisible();
}
