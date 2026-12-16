// 공개 후 읽기 시트의 로그인 링크(이슈 #262) 손잡이. 셀렉터는 역할·접근 가능한 이름·확정 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 흐름 03 ①의 것(../flow-03/fake-api.ts)을 그대로 쓰고, 로그인(번호·카카오)·처음 짓기·닫힌 시즌만 덮어쓰기(api.on)로 더한다.
// 그 폴더의 파일은 고치지 않는다.
import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import {
	CODE_NORMAL,
	installApi,
	type Call,
	type FakeApi,
	type FakeApiOptions,
	type Reply
} from '../flow-03/fake-api';
import { OUTSIDER_LEAD, YARD_PATH, outsiderTree, readSheet } from '../flow-03/helpers';
import { normalizeInviteCode, SAVED_ICON } from '../flow-01/fake-api';

export { OUTSIDER_LEAD, YARD_PATH };

// ----- 확정 문구(docs/content/season-tab-copy.md 6·7·8절, kakao-login-copy.md 1-D, 토스트 Q4-3 12-10 #211) -----

/** 6절 6-B: 링크에 보이는 글자 */
export const LINK_TEXT = '이미 답을 남겼다면 로그인';
/** 8절 8-A: 링크의 스크린리더 이름 */
export const LINK_NAME = '이미 답을 남겼다면 로그인, 로그인 시트 열기';
/** 7절 7-A: "그냥 로그인" 시트 제목 */
export const SHEET_TITLE = '로그인';
/** 7절 7-a: "그냥 로그인" 시트 한 줄 */
export const SHEET_LINE = '로그인하면 내가 남긴 답과 시즌이 이어져요.';
/** 두 계정 안내 한 줄(모든 진입, kakao-login-copy.md 1-D) */
export const ONE_METHOD = '처음 로그인한 방법으로 다시 들어와야 내 답이 보여요.';
/** 남기기에서 연 로그인 시트의 한 줄(이 입구에는 없다, 04-login.md 화면 순서 1) */
export const LEAVE_LINE = '쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.';
/** 카카오 실패 문장(kakao-login-copy.md 3-D, 04-login.md 카카오 분기표). 취소에는 쓰지 않는다 */
export const KAKAO_FAILED = '카카오 로그인이 실패했어요. 다시 시도해 주세요.';
/** 로그인 끝 토스트(04-login.md 화면 순서 5, 12-10 #211) */
export const LOGGED_IN_TOAST = '로그인했어요';

export const PHONE_DIGITS = '01012345678';
export const OTP = '123456';
export const KAKAO_STATE = 'state-from-server-cookie';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// ----- 읽기 시트의 링크 -----

/** 링크: 버튼이든 링크든 이름이 정확히 8-A. 페이지 어디서든 찾는다(시트 밖에 있으면 자리 검사가 잡는다) */
export const loginLink = (p: Page | Locator) =>
	p
		.getByRole('button', { name: LINK_NAME, exact: true })
		.or(p.getByRole('link', { name: LINK_NAME, exact: true }));

/** 12-16 #459: 링크가 아니라 버튼이다. 역할 button, 이름이 정확히 8-A */
export const loginButton = (p: Page | Locator) => p.getByRole('button', { name: LINK_NAME, exact: true });

/** 상자(화면 좌표) */
export interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

/** 요소 상자를 한 프레임에서 잰다 */
export async function boxOf(loc: Locator): Promise<Box> {
	return loc.evaluate(
		(el) =>
			new Promise<Box>((resolve) =>
				requestAnimationFrame(() => {
					const r = el.getBoundingClientRect();
					resolve({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
				})
			)
	);
}

/**
 * 요소가 든 시트(가장 가까운 dialog, 없으면 요소)와 그 조상·자손에 걸린, 끝이 있는 애니메이션·transition 가운데 아직 안 끝난 수.
 * 무한 반복(끝 시각이 Infinity)은 빼고, 멈춘(paused) 것도 센다. Chromium이 부하에서 시작을 미룬 애니메이션(pending)도 센다.
 */
async function pendingAnimations(loc: Locator): Promise<number> {
	return loc.evaluate((el) => {
		const root = el.closest('[role="dialog"]') ?? el;
		return document.getAnimations().filter((a) => {
			const target = (a.effect as KeyframeEffect | null)?.target;
			if (!(target instanceof Element)) return false;
			if (!(root.contains(target) || target.contains(root))) return false;
			const end = Number(a.effect?.getComputedTiming().endTime ?? 0);
			if (!Number.isFinite(end)) return false;
			return a.playState !== 'finished' && a.playState !== 'idle';
		}).length;
	});
}

/**
 * 요소가 든 시트(와 조상·자손)의 끝이 있는 애니메이션·transition(slide-in, top transition 등)이 모두 끝날 때까지 기다린다.
 * 각 애니메이션의 `finished`를 기다리고, 그동안 새로 생긴 것이 없을 때까지 되풀이한다.
 */
export async function animationsSettled(loc: Locator, timeoutMs = 5000): Promise<void> {
	await loc.evaluate(async (el, ms) => {
		const root = el.closest('[role="dialog"]') ?? el;
		const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
		const t0 = performance.now();
		while (performance.now() - t0 < ms) {
			const running = document.getAnimations().filter((a) => {
				const target = (a.effect as KeyframeEffect | null)?.target;
				if (!(target instanceof Element)) return false;
				if (!(root.contains(target) || target.contains(root))) return false;
				const end = Number(a.effect?.getComputedTiming().endTime ?? 0);
				if (!Number.isFinite(end)) return false;
				return a.playState !== 'finished' && a.playState !== 'idle';
			});
			if (running.length === 0) {
				await frame();
				await frame();
				return;
			}
			await Promise.race([
				Promise.allSettled(running.map((a) => a.finished)),
				new Promise((r) => setTimeout(r, 250))
			]);
		}
	}, timeoutMs);
	await expect
		.poll(() => pendingAnimations(loc), { message: '시트 애니메이션이 끝난다', timeout: timeoutMs })
		.toBe(0);
}

/** 읽기 시트가 다 올라왔다(애니메이션·transition 끝) */
export async function sheetSettled(page: Page, timeoutMs = 5000): Promise<void> {
	await expect(readSheet(page)).toBeVisible();
	await animationsSettled(readSheet(page), timeoutMs);
}

/**
 * 멈춘 상자: 먼저 시트 애니메이션이 끝나기를 기다리고, 돌고 있는 애니메이션이 없으며 80ms 간격 두 번 잰 상자가 같을 때.
 * (부하에서 애니메이션 시작이 늦어 translateY(100%)에 머문 두 프레임을 멈춤으로 읽지 않는다, QA 1차 12-16)
 */
export async function settledBox(loc: Locator, timeoutMs = 5000): Promise<Box> {
	await animationsSettled(loc, timeoutMs);
	let last = '';
	let box: Box = { left: Number.NaN, right: Number.NaN, top: Number.NaN, bottom: Number.NaN };
	await expect
		.poll(
			async () => {
				box = await boxOf(loc);
				const idle = (await pendingAnimations(loc)) === 0;
				const key = JSON.stringify(box);
				const still = idle && key === last && Number.isFinite(box.top);
				last = idle ? key : '';
				return still;
			},
			{ message: '상자가 멈춘다', timeout: timeoutMs, intervals: [80] }
		)
		.toBe(true);
	return box;
}

/**
 * 읽기 시트 안에서 지금 세로로 스크롤되는 가장 큰 요소(overflow-y auto/scroll, 내용이 넘침)에 표식을 달고 그 Locator를 준다.
 * 넘치는 요소가 없으면 실패한다(내용을 길게 깔고 부른다).
 */
export async function markSheetScroller(page: Page, sheet: Locator): Promise<Locator> {
	const found = await sheet.evaluate((root) => {
		let best: Element | null = null;
		let bestArea = 0;
		for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
			const s = getComputedStyle(el);
			if (!/(auto|scroll|overlay)/.test(s.overflowY)) continue;
			if (el.scrollHeight <= el.clientHeight + 1) continue;
			const r = el.getBoundingClientRect();
			const area = r.width * r.height;
			if (area > bestArea) {
				best = el;
				bestArea = area;
			}
		}
		document.querySelectorAll('[data-rsl-scroller]').forEach((e) => e.removeAttribute('data-rsl-scroller'));
		if (!best) return false;
		best.setAttribute('data-rsl-scroller', '1');
		return true;
	});
	expect(found, '읽기 시트 안에 세로로 스크롤되는 영역이 있다').toBe(true);
	return page.locator('[data-rsl-scroller="1"]');
}

/** 요소와 그 자손(::before·::after 포함)이 칠한 바탕색들(투명 빼고, rgb 문자열) */
export async function fillsOf(loc: Locator): Promise<string[]> {
	return loc.evaluate((el) => {
		const out = new Set<string>();
		const nodes = [el, ...Array.from(el.querySelectorAll('*'))];
		for (const n of nodes) {
			for (const pseudo of [null, '::before', '::after']) {
				const c = getComputedStyle(n, pseudo).backgroundColor;
				const m = /rgba?\(([^)]+)\)/.exec(c);
				if (!m?.[1]) continue;
				const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
				const alpha = parts.length > 3 ? (parts[3] ?? 1) : 1;
				if (alpha < 0.5) continue;
				out.add(`rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`);
			}
		}
		return [...out];
	});
}

/** rgb 문자열이 주황인가: 색상 15–40°, 채도 0.6 이상, 밝기 0.4–0.75(--cta 주황 #FF8A1F는 약 29°. 노랑 #F5C842는 약 45°라 빠진다) */
export function isOrange(rgb: string): boolean {
	const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(rgb);
	if (!m) return false;
	const [r, g, b] = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	const d = max - min;
	if (d === 0) return false;
	const s = d / (1 - Math.abs(2 * l - 1));
	let h: number;
	if (max === r) h = ((g - b) / d) % 6;
	else if (max === g) h = (b - r) / d + 2;
	else h = (r - g) / d + 4;
	h = (h * 60 + 360) % 360;
	return h >= 15 && h <= 40 && s >= 0.6 && l >= 0.4 && l <= 0.75;
}

/** 링크 글자나 이름이 조금이라도 든 것(없어야 하는 곳에서 센다). 이름·글 둘 다 본다 */
export const anyLoginLinkTrace = (p: Page) =>
	p
		.getByRole('button', { name: /이미 답을 남겼다면/ })
		.or(p.getByRole('link', { name: /이미 답을 남겼다면/ }))
		.or(p.getByText(/이미 답을 남겼다면/));

/** 읽기 시트 맨 위 한 줄(Q7-18, 함께하지 않은 사람 × 열린 시즌) */
export const outsiderLead = (p: Page) => readSheet(p).getByText(OUTSIDER_LEAD, { exact: true });

// ----- 로그인 시트 -----

/** 로그인 시트: 읽기 시트([함께한 사람] 칸이 있는 dialog)가 아닌 dialog */
export const loginSheet = (p: Page) =>
	p.getByRole('dialog').filter({ hasNot: p.getByRole('tab', { name: '함께한 사람', exact: true }) });
export const phoneLogin = (p: Page | Locator) =>
	p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
/** 카카오 버튼(시안 "카카오로 로그인", 카카오 가이드 "카카오 로그인" 둘 다, flow-01c README 모호한 점 1) */
export const KAKAO_NAME = /^\s*카카오(로)? 로그인\s*$/;
export const kakaoLogin = (p: Page | Locator) =>
	p.getByRole('button', { name: KAKAO_NAME }).or(p.getByRole('link', { name: KAKAO_NAME }));
export const sheetCloseIn = (l: Locator) => l.getByRole('button', { name: '닫기', exact: true });
export const phoneField = (p: Page | Locator) => p.getByLabel('휴대폰 번호', { exact: true });
export const requestCode = (p: Page | Locator) => p.getByRole('button', { name: /^인증번호 받기/ });
export const otpField = (p: Page | Locator) => p.locator('input[autocomplete="one-time-code"]');
export const nicknameField = (p: Page | Locator) => p.getByLabel('닉네임', { exact: true });
export const startWithName = (p: Page | Locator) =>
	p.getByRole('button', { name: '이 이름으로 시작하기', exact: true });
export const leaveWithName = (p: Page | Locator) =>
	p.getByRole('button', { name: '이 이름으로 남기기', exact: true });

// ----- 마당·연출 -----

/** 공개일 연출의 건너뛰기(flow-03-reveal helpers와 같은 이름, 정함 11-18) */
export const skipButton = (p: Page) => p.getByRole('button', { name: '건너뛰기', exact: true });
/** 끝 장면 글자 버튼(정함) */
export const laterButton = (p: Page) =>
	p.getByRole('button', { name: '나중에 트리에서 골라 읽을게요', exact: true });
export const loggedInToast = (p: Page) => p.getByRole('status').filter({ hasText: exactly(LOGGED_IN_TOAST) });

export const pathOf = (page: Page) => new URL(page.url()).pathname;

/** 지금 주소가 그 마당(`/i/{code}`, 코드는 정규형으로 같다)인가 */
export function isYardPath(pathname: string): boolean {
	const m = /^\/i\/([^/]+)\/?$/.exec(pathname);
	if (!m?.[1]) return false;
	try {
		return normalizeInviteCode(decodeURIComponent(m[1])) === CODE_NORMAL;
	} catch {
		return false;
	}
}

export async function expectOnYardPath(page: Page): Promise<void> {
	await expect.poll(() => isYardPath(pathOf(page)), `주소가 그 마당이다(지금 ${page.url()})`).toBe(true);
}

/** timeoutMs(실제 시간) 안에 loc이 한 번이라도 보이는가 */
export async function appearsWithin(loc: Locator, timeoutMs: number): Promise<boolean> {
	return loc
		.first()
		.waitFor({ state: 'visible', timeout: timeoutMs })
		.then(
			() => true,
			() => false
		);
}

/** 두 요소의 문서 순서: a가 b보다 앞이면 true */
export async function comesBefore(a: Locator, b: Locator): Promise<boolean> {
	const handle = await b.elementHandle();
	return a.evaluate(
		(x, y) => !!y && (x.compareDocumentPosition(y as Node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
		handle
	);
}

export interface Rect {
	top: number;
	bottom: number;
}

/**
 * 요소들의 위아래 끝(화면 좌표)을 한 프레임에서 함께 잰다. 두 프레임 연속 모든 값이 같을 때(시트 애니메이션이 멈춘 뒤)까지
 * 기다리고 그 값을 준다. timeoutMs 안에 멈추지 않으면 실패한다.
 */
export async function settledRects(page: Page, locs: Locator[], timeoutMs = 5000): Promise<Rect[]> {
	const handles = await Promise.all(locs.map((l) => l.elementHandle()));
	let last = '';
	let result: Rect[] = [];
	await expect
		.poll(
			async () => {
				const rects = await page.evaluate(
					(els) =>
						new Promise<{ top: number; bottom: number }[]>((resolve) => {
							requestAnimationFrame(() =>
								resolve(
									els.map((e) => {
										const r = (e as Element | null)?.getBoundingClientRect();
										return { top: r?.top ?? Number.NaN, bottom: r?.bottom ?? Number.NaN };
									})
								)
							);
						}),
					handles
				);
				const key = JSON.stringify(rects);
				const still = key === last && rects.every((r) => Number.isFinite(r.top));
				last = key;
				result = rects;
				return still;
			},
			{ message: '위치가 멈춘다', timeout: timeoutMs, intervals: [50] }
		)
		.toBe(true);
	return result;
}

/**
 * 페이지보다 먼저 심는 감시: 상태 알림(role=status·alert, aria-live)에 "로그인했어요"가 나타날 때마다 센다.
 * 새로고침·주소 이동을 지나도 센 수가 남는다(테스트 쪽 함수로 보낸다). 돌려준 함수가 지금까지 센 수를 준다.
 */
export async function watchLoginToast(page: Page): Promise<() => number> {
	let seen = 0;
	await page.exposeBinding('__rslLoginToast', () => {
		seen += 1;
	});
	await page.addInitScript((text: string) => {
		const marked = new WeakSet<Element>();
		const scan = () => {
			for (const el of Array.from(document.querySelectorAll('[role="status"], [role="alert"], [aria-live]'))) {
				if (marked.has(el)) continue;
				if ((el.textContent ?? '').includes(text)) {
					marked.add(el);
					(window as unknown as { __rslLoginToast: () => void }).__rslLoginToast();
				}
			}
		};
		new MutationObserver(scan).observe(document, { childList: true, subtree: true, characterData: true });
	}, LOGGED_IN_TOAST);
	return () => seen;
}

// ----- 가짜 API: 로그인·처음 짓기·닫힌 시즌 -----

export interface ReadSheetLoginOptions extends FakeApiOptions {
	/** 로그인 응답의 is_new_user. 기본 false */
	isNewUser?: boolean;
	/** InviteSeason.closed(seasons 계약 #280). 기본 false */
	closed?: boolean;
	/** 카카오가 돌려보낼 때 붙이는 쿼리. 기본 { code: 'kakao-code-1', state: KAKAO_STATE }. 취소는 { error: 'access_denied', … } */
	kakaoBack?: Record<string, string>;
}

/**
 * 흐름 03 가짜 API를 깔고, 로그인을 마치면 그 계정(options의 nickname·viewerIsOwner·seeds·revealSeenAt)이 되게 한다.
 * - `POST /auth/otp/request` → 202, `POST /auth/otp/verify`(OTP) → 200 + 세션(웹 요청: token 없음), is_new_user.
 * - `POST /auth/kakao/start` → authorize_url은 같은 출처 `/auth/kakao?code&state`(카카오가 302로 돌려보낸 것과 같다).
 * - `POST /auth/kakao/login` → 200, 그 계정으로 로그인.
 * - `POST /me/profile`(처음 짓기) → 201, 닉네임이 생긴다.
 * - `GET /auth/me`의 user는 계약대로 키 셋(id, phone, login_method).
 * - closed면 `GET /invites/{code}`·`/summary`의 season에 `closed: true`.
 */
export async function installReadSheetApi(page: Page, o: ReadSheetLoginOptions = {}): Promise<FakeApi> {
	const isNewUser = o.isNewUser ?? false;
	const api = await installApi(page, { loggedIn: false, ...o });
	let method: 'phone' | 'kakao' = 'phone';
	const user = (a: FakeApi) => ({
		id: a.userId,
		phone: method === 'kakao' ? null : '+8210****5678',
		login_method: method
	});
	const session = (a: FakeApi): Reply => ({
		status: 200,
		body: {
			expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
			user: user(a),
			is_new_user: isNewUser
		},
		headers: {
			'set-cookie': `__Host-session=TOKEN-${randomUUID().replaceAll('-', '')}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`
		}
	});
	api.on('GET /auth/me', (_c, a) =>
		a.loggedIn
			? { status: 200, body: { user: user(a) } }
			: { status: 401, body: { error: 'unauthorized' }, headers: { 'www-authenticate': 'Bearer' } }
	);
	api.on('POST /auth/otp/request', () => ({ status: 202, body: { expires_in: 180, resend_after: 60 } }));
	api.on('POST /auth/otp/verify', (c: Call, a) => {
		const b = (c.body ?? {}) as { code?: unknown };
		if (b.code !== OTP) return { status: 400, body: { error: 'invalid_code' } };
		method = 'phone';
		a.loggedIn = true;
		return session(a);
	});
	api.on('POST /auth/kakao/start', (c: Call) => {
		const b = (c.body ?? {}) as { purpose?: unknown };
		if (b.purpose !== 'login' && b.purpose !== 'account_delete') {
			return { status: 400, body: { error: 'invalid_body' } };
		}
		const u = new URL('/auth/kakao', c.headers['origin'] ?? 'http://localhost');
		for (const [k, v] of Object.entries(o.kakaoBack ?? { code: 'kakao-code-1', state: KAKAO_STATE })) {
			u.searchParams.set(k, v);
		}
		return { status: 200, body: { authorize_url: u.toString() } };
	});
	api.on('POST /auth/kakao/login', (c: Call, a) => {
		const b = (c.body ?? {}) as { code?: unknown; state?: unknown };
		if (b.state !== KAKAO_STATE) return { status: 400, body: { error: 'invalid_state' } };
		if (typeof b.code !== 'string' || b.code === '') return { status: 400, body: { error: 'invalid_body' } };
		method = 'kakao';
		a.loggedIn = true;
		return session(a);
	});
	api.on('POST /me/profile', (c: Call, a) => {
		if (!a.loggedIn) return { status: 401, body: { error: 'unauthorized' } };
		const b = (c.body ?? {}) as { nickname?: unknown; icon?: unknown };
		const nickname = typeof b.nickname === 'string' ? b.nickname.trim() : '';
		if (nickname.length < 1 || [...nickname].length > 20) {
			return { status: 400, body: { error: 'invalid_nickname' } };
		}
		if (a.nickname !== null) return { status: 409, body: { error: 'profile_exists' } };
		a.nickname = nickname;
		return { status: 201, body: { nickname, icon: b.icon ?? SAVED_ICON } };
	});
	if (o.closed) {
		const withClosed = (c: Call, a: FakeApi): Reply => {
			const r = a.defaultReply(c);
			const body = r.body as { season?: Record<string, unknown> } | undefined;
			if (r.status !== 200 || !body?.season) return r;
			return { ...r, body: { ...body, season: { ...body.season, closed: true } } };
		};
		api.on('GET /invites/{code}', withClosed);
		api.on('GET /invites/{code}/summary', withClosed);
	}
	return api;
}

// ----- 따라가기 -----

/** 처음 온 사람이 공개 후 초대 링크를 열고 트리를 눌러 질문만 있는 읽기 시트를 연다 */
export async function openGuestReadSheet(page: Page): Promise<void> {
	await page.goto(YARD_PATH);
	await expect(outsiderTree(page)).toBeVisible();
	await outsiderTree(page).click({ force: true });
	await expect(readSheet(page)).toBeVisible();
}

/** 읽기 시트의 링크를 눌러 로그인 시트(4-1)를 연다 */
export async function openLoginFromLink(page: Page): Promise<void> {
	await expect(loginLink(readSheet(page)), '읽기 시트의 로그인 링크').toBeVisible();
	await loginLink(readSheet(page)).click();
	await expect(phoneLogin(loginSheet(page))).toBeVisible();
}

/** 로그인 시트 4-1에서 번호 → 인증번호 6자리 */
export async function phoneLoginInSheet(page: Page): Promise<void> {
	await phoneLogin(loginSheet(page)).click();
	await expect(phoneField(page)).toBeVisible();
	await phoneField(page).pressSequentially(PHONE_DIGITS);
	await requestCode(page).click();
	await expect(otpField(page)).toBeVisible();
	await otpField(page).pressSequentially(OTP);
}

/** 읽기 시트가 열려 있지 않으면 트리를 눌러 연다 */
export async function ensureReadSheet(page: Page, tree: (p: Page) => Locator): Promise<void> {
	if (!(await readSheet(page).isVisible())) {
		await tree(page).click({ force: true });
	}
	await expect(readSheet(page)).toBeVisible();
}
