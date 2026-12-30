// 로그인 방법 켜짐(#649) 인수 테스트의 손잡이. 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 계약: docs/architecture/web-client-auth.md 2-7 "로그인 방법 켜짐", contracts/auth.md "`GET /auth/methods`".
//
// 가짜 API는 ../flow-01c/fake-api.ts(context.route, 웹 첫 주소·로그인 시트·계정 삭제를 아는 가짜)를 그대로 쓰고,
// `GET /auth/methods`만 덮어쓰기(api.on, api.hold)로 더한다. 그 폴더의 파일은 고치지 않는다.
import { expect, type Locator, type Page } from '@playwright/test';
import { installApi, type FakeApi, type FakeApiOptions, type Gate, type Reply } from '../flow-01c/fake-api';
import {
	LANDING_TITLE,
	LOGIN_LINE_FOR_CREATE,
	codeLink,
	dialog,
	exactly,
	kakaoLogin,
	pathOf,
	phoneField,
	phoneLogin,
	requestCode
} from '../flow-01c/helpers';

export { LANDING_TITLE, LOGIN_LINE_FOR_CREATE, codeLink, dialog, exactly, kakaoLogin, pathOf, phoneLogin };

/** 경로 틀(fake-api routeKey와 같은 모양) */
export const METHODS = 'GET /auth/methods';

/** 2-7 2: 둘 다 꺼졌을 때 버튼 대신 그리는 한 줄(대표 12-21) */
export const NO_LOGIN_LINE = '지금은 로그인할 수 없어요.';
/** 두 계정 안내 한 줄(C-30a, kakao-login-copy.md 1-D) */
export const ONE_METHOD_LINE = '처음 로그인한 방법으로 다시 들어와야 내 답이 보여요.';

export interface Methods {
	phone: boolean;
	kakao: boolean;
}

/** 네 조합. id는 시험 이름에 쓴다(ASCII) */
export const COMBOS: readonly { id: string; m: Methods }[] = [
	{ id: 'both_on', m: { phone: true, kakao: true } },
	{ id: 'phone_only', m: { phone: true, kakao: false } },
	{ id: 'kakao_only', m: { phone: false, kakao: true } },
	{ id: 'both_off', m: { phone: false, kakao: false } }
];

export const BOTH_ON: Methods = { phone: true, kakao: true };
export const BOTH_OFF: Methods = { phone: false, kakao: false };

export const ok = (m: Methods): Reply => ({ status: 200, body: { phone: m.phone, kakao: m.kakao } });

/**
 * 2-7 4 "결과를 받지 못함". 모양이 다른 본문은 일부러 false 쪽 값을 담는다: 웹이 모양을 보지 않고 값을 쓰면
 * 버튼이 사라져 시험이 잡는다. id는 시험 이름에 쓴다(ASCII).
 */
export const FAILURES: readonly { id: string; reply: Reply }[] = [
	{ id: 'status_500', reply: { status: 500, body: { error: 'internal' } } },
	{ id: 'status_502', reply: { status: 502 } },
	{ id: 'status_503', reply: { status: 503, body: { error: 'unavailable' } } },
	// 200이 아닌 모든 응답(5f2c944, 2-7 4): 4xx와 본문이 맞는 2xx도 결과가 아니다
	{ id: 'status_401', reply: { status: 401, body: { error: 'unauthorized' } } },
	{ id: 'status_404', reply: { status: 404, body: { error: 'not_found' } } },
	{ id: 'status_429', reply: { status: 429, body: { error: 'too_many_requests' } } },
	{ id: 'status_201_with_valid_body', reply: { status: 201, body: { phone: false, kakao: false } } },
	{ id: 'status_203_with_valid_body', reply: { status: 203, body: { phone: false, kakao: false } } },
	{ id: 'network_cut', reply: { status: 0, abort: true } },
	{ id: 'shape_kakao_missing', reply: { status: 200, body: { phone: false } } },
	{ id: 'shape_phone_missing', reply: { status: 200, body: { kakao: false } } },
	{ id: 'shape_string_values', reply: { status: 200, body: { phone: 'false', kakao: 'false' } } },
	{ id: 'shape_empty_string_values', reply: { status: 200, body: { phone: '', kakao: '' } } },
	{ id: 'shape_number_values', reply: { status: 200, body: { phone: 0, kakao: 0 } } },
	{ id: 'shape_null_values', reply: { status: 200, body: { phone: null, kakao: null } } },
	{ id: 'shape_null_body', reply: { status: 200, body: null } },
	{ id: 'shape_array_body', reply: { status: 200, body: [false, false] } },
	{ id: 'shape_empty_object', reply: { status: 200, body: {} } }
];

/** 가짜 API를 깔고 `GET /auth/methods`에 이 응답을 준다. 페이지를 열기 전에 부른다 */
export async function installMethodsApi(
	page: Page,
	reply: Methods | Reply,
	options: FakeApiOptions = {}
): Promise<FakeApi> {
	const api = await installApi(page, options);
	const r: Reply = 'status' in reply ? reply : ok(reply);
	api.on(METHODS, () => r);
	return api;
}

/** 가짜 API를 깔고 `GET /auth/methods`를 붙잡는다(응답 없음). gate.release(ok(...))로 답한다 */
export async function installHeldMethodsApi(
	page: Page,
	options: FakeApiOptions = {}
): Promise<{ api: FakeApi; gate: Gate }> {
	const api = await installApi(page, options);
	const gate = api.hold(METHODS);
	return { api, gate };
}

// --- 로그인 방법을 보이는 부분 ---

/** 대화 상자 밖에 있는 것만(웹 첫 주소 화면) */
const OUTSIDE_DIALOG = ':not([role="dialog"] *):not(dialog *)';
const outside = (page: Page, l: Locator) => l.and(page.locator(OUTSIDE_DIALOG));

/** 시트 처음 단계(flows 04-login 4-1)에는 번호 칸·"인증번호 받기"가 없다(2-7 2, 5f2c944) */
export const phoneStepParts = (p: Page | Locator) => phoneField(p).or(requestCode(p));
export const oneMethodNotice = (p: Page | Locator) => p.getByText(exactly(ONE_METHOD_LINE));
export const noLoginLine = (p: Page | Locator) => p.getByText(exactly(NO_LOGIN_LINE));
const retryAction = (p: Page | Locator) =>
	p.getByRole('button', { name: /다시 시도/ }).or(p.getByRole('link', { name: /다시 시도/ }));

interface Parts {
	phone: Locator;
	kakao: Locator;
	notice: Locator;
	none: Locator;
	retry: Locator;
}

/** 웹 첫 주소 화면(대화 상자 밖)의 로그인 방법 부분 */
export function landingParts(page: Page): Parts {
	return {
		phone: outside(page, phoneLogin(page)),
		kakao: outside(page, kakaoLogin(page)),
		notice: outside(page, oneMethodNotice(page)),
		none: outside(page, noLoginLine(page)),
		retry: outside(page, retryAction(page))
	};
}

/** 로그인 시트(대화 상자 안)의 로그인 방법 부분 */
export function sheetParts(page: Page): Parts {
	const sheet = dialog(page);
	return {
		phone: phoneLogin(sheet),
		kakao: kakaoLogin(sheet),
		notice: oneMethodNotice(sheet),
		none: noLoginLine(sheet),
		retry: retryAction(sheet)
	};
}

/**
 * 이 조합대로다: 켜진 방법의 버튼만, 두 계정 안내는 둘 다 켜졌을 때만, 둘 다 꺼짐이면 한 줄 문장만(다른 동작 없음).
 * 켜진 것이 보인 뒤에 없는 것을 센다.
 */
export async function expectParts(parts: Parts, m: Methods, where: string): Promise<void> {
	if (m.phone) await expect(parts.phone.first(), `${where}: 번호 로그인`).toBeVisible();
	if (m.kakao) await expect(parts.kakao.first(), `${where}: 카카오`).toBeVisible();
	if (m.phone && m.kakao) await expect(parts.notice.first(), `${where}: 두 계정 안내`).toBeVisible();
	if (!m.phone && !m.kakao) await expect(parts.none.first(), `${where}: 한 줄`).toBeVisible();
	if (!m.phone) await expect(parts.phone, `${where}: 번호 로그인 없음`).toHaveCount(0);
	if (!m.kakao) await expect(parts.kakao, `${where}: 카카오 없음`).toHaveCount(0);
	if (!(m.phone && m.kakao)) await expect(parts.notice, `${where}: 두 계정 안내 없음`).toHaveCount(0);
	if (m.phone || m.kakao) await expect(parts.none, `${where}: 한 줄 없음`).toHaveCount(0);
	if (!m.phone && !m.kakao) await expect(parts.retry, `${where}: 다른 동작 없음`).toHaveCount(0);
}

/** 웹 첫 주소 화면이 이 조합대로이고, 화면의 다른 부분(제목, "코드로 들어가기")은 그대로 있다 */
export async function expectLandingFor(page: Page, m: Methods): Promise<void> {
	await expect(page.getByRole('heading', { name: LANDING_TITLE, exact: true })).toBeVisible();
	await expect(codeLink(page)).toBeVisible();
	await expectParts(landingParts(page), m, 'landing');
	expect(pathOf(page)).toBe('/');
}

/** 로그인 시트(만들기용)가 열려 있고 처음 단계가 이 조합대로다 */
export async function expectSheetFor(page: Page, m: Methods): Promise<void> {
	await expect(dialog(page)).toBeVisible();
	await expect(dialog(page).getByText(LOGIN_LINE_FOR_CREATE, { exact: true })).toBeVisible();
	await expectParts(sheetParts(page), m, 'sheet');
	await expect(phoneStepParts(dialog(page)), 'sheet: 처음 단계에 번호 칸 없음').toHaveCount(0);
}

/** 결과를 기다리는 중: 누를 수 있는 카카오 버튼만 있다(2-7 3, 대표 12-30 #120) */
export async function expectOnlyKakaoPart(parts: Parts, where: string): Promise<void> {
	await expect(parts.kakao, `${where}: 카카오`).toHaveCount(1);
	await expect(parts.kakao, `${where}: 카카오`).toBeVisible();
	await expect(parts.kakao, `${where}: 카카오를 누를 수 있다`).toBeEnabled();
	await expect(parts.phone, `${where}: 번호 로그인`).toHaveCount(0);
	await expect(parts.notice, `${where}: 두 계정 안내`).toHaveCount(0);
	await expect(parts.none, `${where}: 한 줄`).toHaveCount(0);
}

// --- 한 번이라도 그려졌는지 감시 ---

/**
 * 페이지보다 먼저 심는 감시(MutationObserver). 로그인 방법 부분이 DOM에 한 번이라도 생기면 적는다. 숨긴 것도 센다.
 * 적는 값: `{where}:{kind}`. where = `page`(대화 상자 밖) | `dialog`. kind = phone | kakao | notice | none.
 * - phone: 이름이 정확히 "휴대폰 번호로 로그인"인 버튼, 이름이 "인증번호 받기"로 시작하는 버튼, 번호 칸(`type="tel"`·`autocomplete="tel"`)
 * - kakao: 이름이 "카카오 로그인"·"카카오로 로그인"인 버튼·링크
 * - notice: 두 계정 안내 글, none: "지금은 로그인할 수 없어요." 글
 */
const METHODS_WATCH = `(() => {
	const seen = new Set();
	Object.defineProperty(window, '__methodsSeen', { value: seen });
	const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
	const where = (el) => (el.closest('[role="dialog"], dialog') ? 'dialog' : 'page');
	const NOTICE = ${JSON.stringify(ONE_METHOD_LINE)};
	const NONE = ${JSON.stringify(NO_LOGIN_LINE)};
	const scan = () => {
		for (const el of document.querySelectorAll('button, a, [role="button"], [role="link"]')) {
			const n = norm(el.getAttribute('aria-label') || el.textContent);
			if (n === '휴대폰 번호로 로그인' || n.startsWith('인증번호 받기')) seen.add(where(el) + ':phone');
			if (/^카카오(로)? 로그인$/.test(n)) seen.add(where(el) + ':kakao');
		}
		for (const el of document.querySelectorAll('input[type="tel"], input[autocomplete="tel"]')) seen.add(where(el) + ':phone');
		for (const el of document.querySelectorAll('body *')) {
			if (el.children.length > 0) continue;
			const t = norm(el.textContent);
			if (t === NOTICE) seen.add(where(el) + ':notice');
			if (t === NONE) seen.add(where(el) + ':none');
		}
	};
	new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
	document.addEventListener('DOMContentLoaded', scan);
})();`;

/** 감시를 심는다. page.goto 전에 부른다 */
export async function watchMethods(page: Page): Promise<void> {
	await page.addInitScript(METHODS_WATCH);
}

/** 지금까지 한 번이라도 그려진 것(where 한 곳의 kind, 정렬) */
export async function seenAt(page: Page, where: 'page' | 'dialog'): Promise<string[]> {
	const all = await page.evaluate(() => [...(window as unknown as { __methodsSeen: Set<string> }).__methodsSeen]);
	return all
		.filter((s) => s.startsWith(where + ':'))
		.map((s) => s.slice(where.length + 1))
		.sort();
}

/** 이 조합에서 그려져도 되는 것(정렬) */
export function allowedKinds(m: Methods): string[] {
	const out: string[] = [];
	if (m.phone) out.push('phone');
	if (m.kakao) out.push('kakao');
	if (m.phone && m.kakao) out.push('notice');
	if (!m.phone && !m.kakao) out.push('none');
	return out.sort();
}

/**
 * 한 번이라도 그려진 것이 이 조합대로다. 카카오 버튼은 결과 전에 늘 보이므로(2-7 3, #120) 꺼진 조합에서도 그려졌을 수 있다.
 * 번호 버튼, 두 계정 안내, 꺼짐 문장은 맞지 않는 조합에서 한 번도 그려지지 않는다(2-7 8).
 */
export async function expectSeenFor(page: Page, where: 'page' | 'dialog', m: Methods): Promise<void> {
	const seen = await seenAt(page, where);
	expect(seen.filter((k) => m.kakao || k !== 'kakao')).toEqual(allowedKinds(m));
}

/** localStorage·sessionStorage 전체를 글로 */
export async function storageText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const parts: string[] = [];
		for (const s of [localStorage, sessionStorage]) {
			for (let i = 0; i < s.length; i += 1) {
				const k = s.key(i);
				if (k !== null) parts.push(`${k}=${s.getItem(k) ?? ''}`);
			}
		}
		return parts.join('\n');
	});
}
