// 흐름 01-C 웹 첫 주소 화면을 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름·명세의 입력 속성과 화면에 보이는 글자만 쓴다
// (README "구현이 맞춰야 할 공개 이름"). data-testid·클래스 이름은 쓰지 않는다.
import { expect, type Locator, type Page } from '@playwright/test';
import { CODE, type FakeApi } from './fake-api';

export const YARD_PATH = `/i/${CODE}`;
/** 없는 코드의 초대 링크(링크 오류 화면 1-4) */
export const BROKEN_LINK = '/i/ZZZZ-ZZZZ';
export const PHONE_DIGITS = '01012345678';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 문구 ---
/** 로그인 토스트(design/current/flow-01c-landing.md 4 토스트) */
export const LOGGED_IN_TOAST = '로그인했어요';
/** 틀린 코드(flow-01-entry.md "문구" 16) */
export const WRONG_CODE = '초대 코드를 다시 확인해 주세요.';
/** 만들기용 로그인 시트의 한 줄(12-06 8차 11) */
export const LOGIN_LINE_FOR_CREATE = '만든 시즌을 다시 찾고 관리하려면 로그인이 필요해요.';
/** 시즌 만들기 1단계 제목(flows 10 단계 표) */
export const STEP1 = '무엇을 돌아볼까요?';
/** 카카오 실패 문장(12-10 대표 재확정, kakao-login-copy.md 3-D). 시안과 로그인 시트가 같은 문장이다 */
export const KAKAO_FAILED = /^\s*카카오 로그인이 실패했어요\. 다시 시도해 주세요\.\s*$/;
/** 두 계정 안내 한 줄(12-10 대표 재확정, kakao-login-copy.md 1-D). 시안과 로그인 시트가 같은 문장이다 */
export const ONE_METHOD = /^\s*처음 로그인한 방법으로 다시 들어와야 내 답이 보여요\.\s*$/;
/** 끊김 27·그 밖 28(흐름 01 로그인 단계 문구) */
export const NO_RESPONSE_LINE = '와이파이나 데이터를 확인하고 다시 시도해 주세요.';
/** 연결 끊김 화면(1-3) 제목(12-10 #219, flows 0 "마당을 불러오지 못했어요") */
export const DISCONNECTED_TITLE = '마당을 불러오지 못했어요';
/** 웹 첫 주소 화면 제목·한 줄(12-10 대표 확정, flow-01c-landing.md "문구" 1·2·6) */
export const LANDING_TITLE = '잠시 멈춰서 돌아보면, 무엇이 떠오르나요?';
/** 이어진 문장(대표 12-30 #120 벌 1). 그림이 있으면 읽기 프로그램만 읽는다 */
export const LANDING_LINE = '같은 질문을 받고 저마다 답을 적어서 우체통에 넣어 두면, 정해진 날 같이 열어봐요.';
/** 앞 설명 문장(12-10, #120이 대신함) */
export const OLD_LANDING_LINE = '질문에 답을 적어 남기면, 정해진 날 함께한 사람들의 답을 같이 볼 수 있어요.';
/** 세션 확인 중 스크린리더 글(flow-01c-landing.md 3) */
export const LOADING_LABEL = '불러오는 중';

// --- 웹 첫 주소 화면 ---
export const phoneLogin = (p: Page | Locator) =>
	p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
/**
 * 카카오 버튼. 시안 이름은 "카카오로 로그인", 카카오 디자인 가이드 레이블(web-client.md 3-3)은 "카카오 로그인"이다.
 * 둘 다 받는다(README 모호한 점 1).
 */
export const KAKAO_NAME = /^\s*카카오(로)? 로그인\s*$/;
export const kakaoLogin = (p: Page | Locator) =>
	p.getByRole('button', { name: KAKAO_NAME }).or(p.getByRole('link', { name: KAKAO_NAME }));
/** 보조 글자 링크 "코드로 들어가기"(링크나 버튼) */
export const codeLink = (p: Page | Locator) =>
	p
		.getByRole('link', { name: '코드로 들어가기', exact: true })
		.or(p.getByRole('button', { name: '코드로 들어가기', exact: true }));
export const oneMethodNotice = (p: Page) => p.getByText(ONE_METHOD);
export const kakaoFailedAlert = (p: Page) => p.getByRole('alert').filter({ hasText: KAKAO_FAILED });

/**
 * 시즌 탭의 코드 버튼(링크나 버튼). 12-17 대표 결정(#489, 원문 "초대 코드로 들어가기, 새 시즌 만들기 로 맞추고"): "초대 코드로 들어가기".
 * 웹 첫 주소 화면·링크 오류 화면의 "코드로 들어가기"(codeLink)와 다른 글자다(acceptance-change #489).
 */
export const seasonTabCodeButton = (p: Page | Locator) =>
	p
		.getByRole('link', { name: '초대 코드로 들어가기', exact: true })
		.or(p.getByRole('button', { name: '초대 코드로 들어가기', exact: true }));

// --- 코드로 들어가기 화면 ---
export const codeField = (p: Page) => p.getByLabel('초대 코드', { exact: true });
export const enterButton = (p: Page) => p.getByRole('button', { name: '들어가기', exact: true });
export const newSeason = (p: Page) =>
	p.getByRole('button', { name: '새 시즌 만들기' }).or(p.getByRole('link', { name: '새 시즌 만들기' }));
export const backButton = (p: Page) =>
	p.getByRole('button', { name: '뒤로', exact: true }).or(p.getByRole('link', { name: '뒤로', exact: true }));

// --- 마당 ---
export const tree = (p: Page) => p.getByRole('button', { name: '트리: 질문 보기' });

// --- 로그인 시트 ---
export const dialog = (p: Page) => p.getByRole('dialog');
export const sheetClose = (p: Page | Locator) => p.getByRole('button', { name: '닫기', exact: true });
export const phoneField = (p: Page | Locator) => p.getByLabel('휴대폰 번호', { exact: true });
export const requestCode = (p: Page | Locator) => p.getByRole('button', { name: /^인증번호 받기/ });
export const otpField = (p: Page | Locator) => p.locator('input[autocomplete="one-time-code"]');
export const nicknameField = (p: Page | Locator) => p.getByLabel('닉네임', { exact: true });
export const startWithName = (p: Page | Locator) =>
	p.getByRole('button', { name: '이 이름으로 시작하기', exact: true });
export const leaveWithName = (p: Page | Locator) =>
	p.getByRole('button', { name: '이 이름으로 남기기', exact: true });

// --- 시즌 만들기 ---
export const stepHeading = (p: Page, name: string) => p.getByRole('heading', { name, exact: true });
/** 1단계 × "시즌 만들기 그만두기"(flows 10 헤더) */
export const quitCreate = (p: Page) =>
	p.getByRole('button', { name: /그만두기/ }).or(p.getByRole('link', { name: /그만두기/ }));

// --- 상태 ---
export const statusWith = (p: Page, text: string | RegExp) => p.getByRole('status').filter({ hasText: text });
export const anyStatusText = (p: Page) => p.getByRole('status').filter({ hasText: /\S/ });
export const anyAlertText = (p: Page) => p.getByRole('alert').filter({ hasText: /\S/ });

export const pathOf = (page: Page) => new URL(page.url()).pathname;

export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

/** 웹 첫 주소 화면이 보인다: 로그인 버튼 둘·두 계정 안내·코드 링크, 코드 칸·"새 시즌 만들기" 없음 */
export async function expectLanding(page: Page): Promise<void> {
	await expect(phoneLogin(page)).toBeVisible();
	await expect(kakaoLogin(page)).toBeVisible();
	await expect(oneMethodNotice(page)).toBeVisible();
	await expect(codeLink(page)).toBeVisible();
	await expect(codeField(page)).toHaveCount(0);
	await expect(newSeason(page)).toHaveCount(0);
	expect(pathOf(page)).toBe('/');
}

// --- 시즌 탭(#260, flow-14 README "구현이 맞춰야 할 공개 이름") ---
/** 시즌 탭 주소(#260 PM 정리) */
export const SEASON_TAB_PATH = '/seasons';
/** 시즌 탭 빈 상태 문장(#260 PM 정리 8, 문구 #285). 이 폴더의 가짜 API는 빈 목록을 준다 */
export const SEASON_TAB_EMPTY_LINE = '답을 남기거나 만든 시즌이 여기에 모여요.';
/** 시즌 탭 탭 제목(#260 PM 정리 10) */
export const SEASON_TAB_TITLE = '시즌 · Retrospect';
export const seasonTabEmptyLine = (p: Page) => p.getByText(SEASON_TAB_EMPTY_LINE, { exact: true });

/**
 * 로그인한 사람이 닿는 시즌 탭(#261 PM 정리 1·2): 주소 `/seasons`, 빈 상태 문장, 위 두 버튼("새 시즌 만들기"·"초대 코드로 들어가기", #489 12-17 대표).
 * 웹 첫 주소 화면의 로그인 버튼·두 계정 안내와 코드 칸은 없다.
 */
export async function expectSeasonTab(page: Page): Promise<void> {
	await expect.poll(() => pathOf(page)).toBe(SEASON_TAB_PATH);
	await expect(seasonTabEmptyLine(page)).toBeVisible();
	await expect(newSeason(page)).toBeVisible();
	await expect(seasonTabCodeButton(page)).toBeVisible();
	await expect(codeField(page)).toHaveCount(0);
	await expect(phoneLogin(page)).toHaveCount(0);
	await expect(kakaoLogin(page)).toHaveCount(0);
	await expect(oneMethodNotice(page)).toHaveCount(0);
}

/** 처음 온 사람의 코드로 들어가기 화면: 코드 칸·"들어가기"·←, "새 시즌 만들기"·로그인 버튼 없음 */
export async function expectGuestCodeScreen(page: Page): Promise<void> {
	await expect(codeField(page)).toBeVisible();
	await expect(enterButton(page)).toBeVisible();
	await expect(backButton(page)).toBeVisible();
	await expect(newSeason(page)).toHaveCount(0);
	await expect(phoneLogin(page)).toHaveCount(0);
	expect(pathOf(page)).toBe('/');
}

/**
 * 세션 확인 중: 바탕만. 버튼·링크·입력이 없고, 보이는 글이 없다(스크린리더용 "불러오는 중"만 허용).
 */
export async function expectBackdropOnly(page: Page): Promise<void> {
	await expect(page.getByRole('button')).toHaveCount(0);
	await expect(page.getByRole('link')).toHaveCount(0);
	await expect(page.getByRole('textbox')).toHaveCount(0);
	const text = (await visibleText(page)).replace(/불러오는 중/g, '').trim();
	expect(text).toBe('');
}

/** 웹 첫 주소에서 "휴대폰 번호로 로그인" → 번호 → 인증번호 6자리 */
export async function phoneLoginFromLanding(page: Page, api: FakeApi): Promise<void> {
	await phoneLogin(page).click();
	await expect(phoneField(page)).toBeVisible();
	await phoneField(page).pressSequentially(PHONE_DIGITS);
	await requestCode(page).click();
	await expect(otpField(page)).toBeVisible();
	await otpField(page).pressSequentially(api.otp);
}

/**
 * 페이지보다 먼저 심는 감시: 대화 상자 밖에 웹 첫 주소 화면의 로그인 버튼("휴대폰 번호로 로그인", 카카오)이나
 * 두 계정 안내가 DOM에 한 번이라도 생기면 적는다(MutationObserver). 보이지 않게 숨긴 것도 센다.
 */
export const LANDING_WATCH = `(() => {
	const seen = [];
	Object.defineProperty(window, '__landingSeen', { value: seen });
	const names = [/^휴대폰 번호로 로그인$/, /^카카오(로)? 로그인$/];
	const notice = /^처음 로그인한 방법으로/;
	const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
	const scan = () => {
		for (const el of document.querySelectorAll('button, a, [role="button"], [role="link"]')) {
			if (el.closest('[role="dialog"], dialog')) continue;
			const n = norm(el.getAttribute('aria-label') || el.textContent);
			if (names.some((r) => r.test(n))) seen.push(n);
		}
		for (const el of document.querySelectorAll('body *')) {
			if (el.children.length > 0 || el.closest('[role="dialog"], dialog')) continue;
			const t = norm(el.textContent);
			if (notice.test(t)) seen.push(t);
		}
	};
	new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
	document.addEventListener('DOMContentLoaded', scan);
})();`;

export async function landingSeen(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as unknown as { __landingSeen: string[] }).__landingSeen.slice());
}

/**
 * 페이지보다 먼저 심는 감시: 대화 상자 밖에 코드로 들어가기 화면(7-1)의 칸("초대 코드" 라벨·aria-label)이나
 * 주 버튼 "들어가기"가 DOM에 한 번이라도 생기면 적는다(MutationObserver). 보이지 않게 숨긴 것도 센다.
 * 시즌 탭의 "코드로 들어가기" 버튼은 세지 않는다(이름이 "들어가기"와 정확히 같지 않다).
 */
export const CODE_SCREEN_WATCH = `(() => {
	const seen = [];
	Object.defineProperty(window, '__codeScreenSeen', { value: seen });
	const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
	const scan = () => {
		for (const el of document.querySelectorAll('input, textarea, label')) {
			if (el.closest('[role="dialog"], dialog')) continue;
			const n = el.tagName === 'LABEL' ? norm(el.textContent) : norm(el.getAttribute('aria-label'));
			if (n === '초대 코드') seen.push('field:' + n);
		}
		for (const el of document.querySelectorAll('button, [role="button"]')) {
			if (el.closest('[role="dialog"], dialog')) continue;
			const n = norm(el.getAttribute('aria-label') || el.textContent);
			if (n === '들어가기') seen.push('button:' + n);
		}
	};
	new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
	document.addEventListener('DOMContentLoaded', scan);
})();`;

export async function codeScreenSeen(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as unknown as { __codeScreenSeen: string[] }).__codeScreenSeen.slice());
}

/**
 * 화면을 떠나는 순간을 흉내 낸다(클라이언트 보고를 내보내게). client-reports/helpers.ts `hide`와 같은 방법.
 */
export async function hide(page: Page): Promise<void> {
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
		window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
	});
}
