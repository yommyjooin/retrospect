// 늦은 세션 확인(#583) 인수 테스트의 손잡이.
// 계약: docs/architecture/web-client-auth.md 2-2 "늦은 세션 확인" 1–5, 2-4 탭 여러 개, flows 01-entry 1-C 분기표(`/`).
//
// 가짜 API는 ../flow-04/fake-api.ts의 FakeApi(계약 모양 응답)를 그대로 쓰고 고치지 않는다.
// 다른 점은 하나다: 탭 여러 개가 한 서버 세션을 나눠 쓰도록 page가 아니라 BrowserContext에 길을 건다(쿠키는 모든 탭이 나눠 쓴다, 2-4).
// 세션이 끝나면(api.loggedIn = false) 그 뒤에 도착한 GET /auth/me와 모든 로그인 엔드포인트가 401이다(auth.md "웹 세션", #579 결정).
// 경쟁은 GET /auth/me·GET /me/profile의 응답을 붙잡아 두는 것(holdNext)으로만 만든다.
// 붙잡은 요청의 응답은 도착한 때의 세션으로 정한다(서버가 이미 답했고 응답이 오는 길이 늦다).
import { expect, type BrowserContext, type Page, type Request, type Route } from '@playwright/test';
import { startClockAt } from '../clock';
import {
	API_ORIGIN,
	FakeApi,
	NOW,
	routeKey,
	type Call,
	type FakeApiOptions,
	type Reply
} from '../flow-04/fake-api';
import { markTourSeen } from '../tour-seen';
import { refuseOtherAccount } from '../x-account';

export { NOW, OWNER_NICKNAME } from '../flow-04/fake-api';

export const pathname = (p: Page) => new URL(p.url()).pathname;

// --- 정한 이름(flows 01-entry 1-C, 12-more, 기존 인수 테스트와 같은 셀렉터) ---
/** 로그인 전 웹 첫 주소의 주 로그인 버튼(flows 1-C, #211) */
export const phoneLogin = (p: Page) => p.getByRole('button', { name: '휴대폰 번호로 로그인', exact: true });
export const phoneField = (p: Page) => p.getByLabel('휴대폰 번호', { exact: true });
export const requestCode = (p: Page) => p.getByRole('button', { name: /^인증번호 받기/ });
export const otpField = (p: Page) => p.locator('input[autocomplete="one-time-code"]');
/** 계정 삭제 미리 보기의 카카오 버튼(flows 12 "카카오 계정의 다시 확인") */
export const kakaoConfirm = (p: Page) => p.getByRole('button', { name: '카카오로 확인하기', exact: true });
/** 더보기 "로그아웃" 줄과 확인 시트(more-logout README "구현이 맞춰야 할 공개 이름") */
export const logoutRow = (p: Page) =>
	p.getByRole('button', { name: /^로그아웃(\s*›)?$/ }).or(p.getByRole('link', { name: /^로그아웃(\s*›)?$/ }));
export const logoutSheetConfirm = (p: Page) =>
	p.getByRole('dialog').filter({ hasText: '로그아웃할까요?' }).getByRole('button', { name: '로그아웃', exact: true });
/** 아래 탭(시즌 탭·더보기, flows 14·12) */
export const tab = (p: Page, name: '시즌' | '다이어리' | '더보기') =>
	p.getByRole('link', { name, exact: true }).or(p.getByRole('tab', { name, exact: true })).last();

// --- 가짜 API ---

function cors(req: Request): Record<string, string> {
	const origin = req.headers()['origin'];
	return {
		'access-control-allow-origin': origin ?? '*',
		...(origin ? { 'access-control-allow-credentials': 'true' } : {}),
		'access-control-expose-headers': 'Retry-After, X-Request-Id',
		vary: 'Origin',
		'cache-control': 'no-store'
	};
}

/**
 * 한 브라우저(context)의 모든 탭이 나눠 쓰는 가짜 서버. 응답 모양은 FakeApi(flow-04) 그대로다.
 * 모든 탭의 시계를 가짜 서버의 지금(NOW)에 둔다. 시간과 타이머는 그대로 흐른다(진짜 시계를 쓰면 가짜 시즌의 공개일이 지난 날부터 공개 후 마당이 나온다).
 * 시계를 손으로 흘리는 시험은 `clock.install({ time: NOW })`로 부른다. 시각 없이 부르면 진짜 지금으로 돌아간다.
 * kakao: GET /auth/me의 계정을 카카오 계정(phone null, login_method kakao)으로 준다.
 */
export async function installSharedApi(
	context: BrowserContext,
	options: FakeApiOptions & { kakao?: boolean } = {}
): Promise<FakeApi> {
	await startClockAt(context, NOW);
	const api = new FakeApi(options);
	await markTourSeen(context);
	if (options.kakao) {
		api.on('GET /auth/me', (_c, a) =>
			a.loggedIn ? { status: 200, body: { user: { id: a.userId, phone: null, login_method: 'kakao' } } } : undefined
		);
	} else {
		api.on('GET /auth/me', (_c, a) =>
			a.loggedIn
				? { status: 200, body: { user: { id: a.userId, phone: '+8210****5678', login_method: 'phone' } } }
				: undefined
		);
	}
	// 카카오 시작: authorize_url은 같은 출처의 돌아온 주소다(카카오가 302로 돌려보내는 것과 같다, kakao-delete.e2e.ts와 같은 방법)
	api.on('POST /auth/kakao/start', (call) => {
		const u = new URL('/auth/kakao', call.headers['origin']);
		u.searchParams.set('code', 'c-583');
		u.searchParams.set('state', 'state-583');
		return { status: 200, body: { authorize_url: u.toString() } };
	});
	await context.route(`${API_ORIGIN}/**`, async (route: Route) => {
		const req = route.request();
		const headers = cors(req);
		if (req.method() === 'OPTIONS') {
			await route.fulfill({
				status: 204,
				headers: {
					...headers,
					'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
					'access-control-allow-headers': req.headers()['access-control-request-headers'] ?? '*',
					'access-control-max-age': '600'
				}
			});
			return;
		}
		const url = new URL(req.url());
		let body: unknown = null;
		const raw = req.postData();
		if (raw !== null && raw !== '') {
			try {
				body = JSON.parse(raw);
			} catch {
				body = raw;
			}
		}
		const call: Call = { method: req.method(), path: url.pathname, url: req.url(), body, headers: req.headers() };
		api.calls.push(call);
		const override = api.overrides.get(routeKey(call.method, call.path));
		const reply =
			refuseOtherAccount(call, api) ?? (override ? await override(call, api) : undefined) ?? api.defaultReply(call);
		const key = routeKey(call.method, call.path);
		const list = holds.get(api) ?? [];
		const hold = list.find((h) => h.key === key && (h.page === undefined || h.page === req.frame().page()));
		if (hold) {
			list.splice(list.indexOf(hold), 1);
			hold.onArrive?.();
			hold.arrive(reply);
			await hold.gate;
		}
		await route.fulfill({
			status: reply.status,
			headers: {
				...headers,
				...(reply.body === undefined ? {} : { 'content-type': 'application/json' }),
				...(reply.headers ?? {})
			},
			body: reply.body === undefined ? '' : JSON.stringify(reply.body)
		});
	});
	return api;
}

export interface Held {
	/** 붙잡은 요청이 서버에 도착했다(응답은 그때의 세션으로 정해졌다) */
	arrived: Promise<Reply>;
	/** 붙잡은 응답을 보낸다 */
	release: () => void;
}

interface Hold {
	key: string;
	page: Page | undefined;
	arrive: (r: Reply) => void;
	gate: Promise<void>;
	onArrive: (() => void) | undefined;
}
const holds = new WeakMap<FakeApi, Hold[]>();

/**
 * 다음에 도착하는 `key` 요청 하나의 응답을 붙잡는다(page를 주면 그 탭이 보낸 것만). 응답 내용은 도착한 때의 서버 상태로 정한다.
 * onArrive는 응답을 정한 바로 뒤에(다른 요청이 닿기 전에) 부른다. 예: 서버가 200을 답한 직후 세션이 끝난다.
 * 그 뒤의 같은 요청은 붙잡지 않는다.
 */
export function holdNext(
	api: FakeApi,
	key:
		| 'GET /auth/me'
		| 'GET /me/profile'
		| 'PUT /me/nickname'
		| 'PUT /me/icon'
		| 'POST /me/profile'
		| 'POST /invites/{code}/answers'
		| 'GET /seasons'
		| 'GET /me/diary',
	o: { page?: Page; onArrive?: () => void } = {}
): Held {
	let release!: () => void;
	const gate = new Promise<void>((r) => (release = r));
	let arrive!: (r: Reply) => void;
	const arrived = new Promise<Reply>((r) => (arrive = r));
	const list = holds.get(api) ?? [];
	list.push({ key, page: o.page, arrive, gate, onArrive: o.onArrive });
	holds.set(api, list);
	return { arrived, release };
}

/** 세션이 서버에서 끝난다(30일 만료, 다른 기기에서 계정 삭제). 그 뒤 도착하는 요청은 401이다 */
export function endSession(api: FakeApi): void {
	api.loggedIn = false;
}

/**
 * 이 탭의 API 요청(응답을 기다리는 것)을 센다. 늦은 응답이 화면에 다 반영됐는지 볼 때 쓴다.
 * 클라이언트 보고(`POST /client-reports`)는 세지 않는다: 화면을 떠날 때 keepalive fetch로 보내는데(web-client-auth.md 6절),
 * Playwright는 그 요청에 response만 내고 requestfinished·requestfailed를 내지 않는다(2026-12-20 측정). 화면 상태와 상관없는 보고다.
 */
export function trackApi(page: Page): { inFlight: () => number; navigations: string[] } {
	const pending = new Set<Request>();
	const navigations: string[] = [];
	page.on('request', (r) => {
		const url = new URL(r.url());
		if (url.origin !== API_ORIGIN || r.method() === 'OPTIONS') return;
		if (r.method() === 'POST' && url.pathname === '/client-reports') return;
		pending.add(r);
	});
	const done = (r: Request) => pending.delete(r);
	page.on('requestfinished', done);
	page.on('requestfailed', done);
	page.on('framenavigated', (f) => {
		if (f === page.mainFrame()) navigations.push(new URL(f.url()).pathname);
	});
	return { inFlight: () => pending.size, navigations };
}

/**
 * 두 번 그리기를 기다린다(상태가 바뀐 뒤 화면·이동이 시작될 틈). 시간 기다림이 아니라 그리기 차례다.
 * 기다리는 사이 문서가 바뀌면(이동) 그 evaluate는 "Execution context was destroyed"로 끝난다. 그때는 false를 돌려주고
 * 부르는 쪽이 새 문서가 뜬 뒤 다시 기다린다.
 */
async function twoFrames(page: Page): Promise<boolean> {
	try {
		await page.evaluate(
			() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
		);
		return true;
	} catch (error) {
		if (error instanceof Error && /Execution context was destroyed|navigation/i.test(error.message)) return false;
		throw error;
	}
}

/**
 * 붙잡은 응답을 보내고, 그 응답이 탭에 도착한 뒤, 그것이 일으킨 API 요청(예: 이어지는 GET /me/profile)과 화면 이동이
 * 모두 끝날 때까지 기다린다. 늦은 응답이 끝나기 전에 단언이 끝나 통과하는 일을 막는다(#579 400ms 사례).
 */
export async function releaseAndSettle(
	page: Page,
	held: Held,
	path: '/auth/me' | '/me/profile' | '/me/nickname' | '/me/icon',
	tracker: { inFlight: () => number },
	method: 'GET' | 'PUT' | 'POST' = 'GET'
): Promise<void> {
	await page.bringToFront();
	const response = page.waitForResponse((r) => r.url() === `${API_ORIGIN}${path}` && r.request().method() === method);
	held.release();
	await (await response).finished();
	await settle(page, tracker);
}

/** API 요청이 비고 두 번 그린 뒤에도 비어 있으며 문서 이동이 끝날 때까지 */
export async function settle(page: Page, tracker: { inFlight: () => number }): Promise<void> {
	for (let quiet = 0; quiet < 3; ) {
		await page.waitForLoadState('load');
		if (!(await twoFrames(page))) {
			quiet = 0;
			continue;
		}
		if (tracker.inFlight() === 0) quiet += 1;
		else {
			quiet = 0;
			await expect.poll(() => tracker.inFlight()).toBe(0);
		}
	}
}

/** 화면 전체 글(보이는 글 + 글을 담는 속성 + 입력칸 값 + 문서 제목). 닉네임이 어디에도 없는지 볼 때 쓴다 */
export async function wholeText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const parts: string[] = [document.body.innerText, document.title];
		for (const el of Array.from(document.body.querySelectorAll('*'))) {
			for (const a of Array.from(el.attributes)) {
				if (a.name.startsWith('aria-') || ['title', 'alt', 'value', 'placeholder', 'content', 'label'].includes(a.name)) {
					parts.push(a.value);
				}
			}
		}
		for (const el of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'))) {
			parts.push(el.value);
		}
		return parts.join('\n');
	});
}

/**
 * 새로고침 없이 같은 탭의 다른 화면으로 간다: 앱 안에 같은 출처 링크를 하나 두고 누른다.
 * SvelteKit은 같은 출처 `<a>` 누르기를 가로채 문서를 다시 불러오지 않고 옮긴다. 그 화면이 다른 곳으로 보내도 된다(로그인 전 더보기 등).
 * 그 주소로 한 번 옮겨 갔는지, 문서가 그대로인지(창 표시가 남는지) 확인하고, 이어진 요청·이동이 끝날 때까지 기다린다.
 * 앱이 스스로 옮겨 가는 중이면(불러오기 `<main aria-busy>`가 있으면) 끝나기를 먼저 본다.
 * 링크 붙이기·누르기·떼기는 한 번의 evaluate 안에서 한다. 그 사이에 앱이 `<main>`을 바꿔 링크가 사라지는 틈이 없다(#631).
 */
export async function clientNavigate(
	page: Page,
	to: string,
	tracker: { inFlight: () => number; navigations: string[] }
): Promise<void> {
	await page.bringToFront();
	await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
	const mark = tracker.navigations.length;
	await page.evaluate((href) => {
		(window as unknown as { __sameDoc583?: boolean }).__sameDoc583 = true;
		const host = document.querySelector('main') ?? document.body.firstElementChild ?? document.body;
		const a = document.createElement('a');
		a.href = href;
		a.textContent = 'go-583';
		a.id = 'go-583';
		host.appendChild(a);
		a.click();
		a.remove();
	}, to);
	await expect.poll(() => tracker.navigations.slice(mark)).toContain(to);
	await settle(page, tracker);
	expect(await page.evaluate(() => (window as unknown as { __sameDoc583?: boolean }).__sameDoc583)).toBe(true);
}

/** 웹 첫 주소의 "휴대폰 번호로 로그인" → 번호 → 인증번호(흐름 01 4절). 닉네임이 있는 계정이면 시즌 탭으로 간다(flows 1-C 화면 순서 3) */
export async function loginByPhone(page: Page): Promise<void> {
	await page.bringToFront();
	await phoneLogin(page).click();
	await phoneField(page).fill('01012345678');
	await requestCode(page).click();
	await otpField(page).fill('123456');
	await expect.poll(() => pathname(page)).toBe('/seasons');
}

/** 더보기에서 로그아웃(확인 시트 → POST /auth/logout 204 → 웹 첫 주소). 서버 세션이 끝나고 다른 탭에 logout을 알린다(2-4) */
export async function logoutFromMore(page: Page): Promise<void> {
	await page.bringToFront();
	if (pathname(page) !== '/more') await tab(page, '더보기').click();
	await logoutRow(page).click();
	await logoutSheetConfirm(page).click();
	await expect.poll(() => pathname(page)).toBe('/');
}

/** 이 경로에 온 뒤의 이동 기록(뒤에 다른 곳으로 갔는지 본다) */
export function navigationsAfter(navigations: string[], mark: number): string[] {
	return navigations.slice(mark);
}
