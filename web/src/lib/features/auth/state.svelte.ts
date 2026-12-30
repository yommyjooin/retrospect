// 로그인 상태(web-client-auth.md 2-2). 메모리에만 둔다. 기기 저장소에 쓰지 않는다.
// 앱이 시작할 때 GET /auth/me: 200이면 로그인, 401이면 로그인 전, 끊김·5xx·20초는 세션 확인 실패(모름 그대로, `auth.checkFailed`, #609). 로그인했으면 GET /me/profile로 닉네임·아이콘을 안다
// (둘 다 null이면 닉네임 짓기 전, 계약 answers #76 2a).
// 웹은 토큰을 읽지도 저장하지도 않는다(세션은 API 쿠키). 로그인 응답 본문의 token도 읽지 않는다.
import { clearLists, send, type AuthUserWire, type CurrentUserWire, type IconWire, type MyProfileWire } from '#lib/api/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { emitLogin, emitLogout, type LoginFrom } from './events';
import { startSession } from './session';

/** 세션 확인이 이 시간 안에 끝나지 않으면 웹 첫 주소가 처음 온 사람으로 본다(flows 1-C, Q1-10과 같은 20초) */
export const SESSION_CHECK_TIMEOUT_MS = 20_000;

export type AuthStatus = 'unknown' | 'out' | 'in';

class AuthState {
	status = $state<AuthStatus>('unknown');
	/** 로그인한 계정 id. 쓰던 글의 주인(ownerUserId)에만 쓴다. 화면에 보이지 않는다 */
	userId = $state<string | null>(null);
	/** 내 닉네임. null이면 닉네임 짓기 전(또는 로그인 전) */
	nickname = $state<string | null>(null);
	/** 내 사람 아이콘(서버 값). 닉네임과 함께 있거나 함께 없다 */
	icon = $state<IconWire | null>(null);
	/** 얼굴 바꾸기를 할 수 있나(`GET /me/profile`의 icon_changeable, #487). null이면 모름(받기 전·실패): 연필 배지를 보이지 않는다 */
	iconChangeable = $state<boolean | null>(null);
	/** 닉네임 바꾸기를 할 수 있나(`GET /me/profile`의 nickname_changeable, #487 12-17). null이면 모름 */
	nicknameChangeable = $state<boolean | null>(null);
	/** 로그인 방법(#30, 계약 auth "계정 모양"). 계정 삭제 다시 확인과 더보기 "연결된 로그인"이 쓴다. 메모리만 */
	loginMethod = $state<LoginMethod | null>(null);
	/** 서버가 준 가린 번호(번호 계정만, 카카오 계정은 null). 더보기 "연결된 로그인"에만. 메모리만 */
	maskedPhone = $state<string | null>(null);
	/** 다른 탭의 로그인을 따라가 로그인 상태가 된 횟수(#211). 웹 첫 주소가 열린 로그인 시트를 닫는 데 쓴다 */
	tabLogins = $state(0);
	/** 다른 탭의 로그아웃·계정 삭제를 따라가 로그인 전이 된 횟수(#598). 로그인이 필요한 화면이 웹 첫 주소로 가는 데 쓴다 */
	tabLogouts = $state(0);
	/** 로그인을 끈 것이 사람이 누른 일이다(그 쓰기의 401, 그 쓰기가 기다리는 계정 확인, 쓰기에 앞선 판정 읽기의 401)(#755). 참이면 화면은 그 일을 한 쪽이 옮긴다 */
	outByAction = $state(false);
	/**
	 * 세션 확인 실패(#609, web-client-auth.md 2-2 12): 응답 없음·5xx·20초. 로그인했는지 모른다(`status`는 `unknown` 그대로).
	 * 화면이 "확인 중"(`unknown` + false)과 "확인 실패"(`unknown` + true)를 가른다. 401·로그인으로 `status`가 정해지면 false로 돌아간다
	 */
	checkFailed = $state(false);
}

export type LoginMethod = AuthUserWire['login_method'];

/** 화면이 읽는 로그인 상태 */
export const auth = new AuthState();


/**
 * 세션 세대: 새 세션이 생길 때만 오른다(`markLoggedIn`, `check()`가 다른 user id로 로그인을 확인할 때). 로그아웃(`setOut`)에서는 오르지 않는다.
 * 요청을 보낼 때의 값과 401이 올 때의 값이 다르면 그 401은 옛 세션 것이다. 읽는 곳: 한마디 `CardComments`.
 */
let epoch = 0;
export const sessionEpoch = (): number => epoch;

/**
 * 로그인 표(#754, flows `login-change-754.md` "이 절의 이름"): 로그인했는지 + 계정 id + 세션 세대를 한 값으로. 로그인 전·세션 확인 중은 모두 'anon'이다.
 * 요청을 보낼 때와 응답이 올 때 표가 다르면 그 응답은 앞 계정 것이다. 로그아웃 뒤 같은 계정으로 다시 로그인해도 세대가 올라 다른 표다.
 * `auth`는 `$state`라 `$derived`·`$effect` 안에서 부르면 로그인·로그아웃·계정 바뀜이 추적된다
 */
export function loginTicket(): string {
	return auth.status === 'in' && auth.userId !== null ? `${epoch}|${auth.userId}` : 'anon';
}

/**
 * 상태 세대(#583, web-client-auth.md 2-2 "늦은 세션 확인"): 로그아웃·로그인·새 세션 확인이 시작될 때 오른다.
 * 세션 확인과 프로필 읽기는 보낼 때의 값을 기억했다가, 응답이 올 때 값이 다르면 상태를 바꾸지 않는다.
 * `sessionEpoch()`와 다른 값이다.
 */
let stateGen = 0;
/** 로그아웃으로만 오르는 세대. 밀린 로그인이 "로그아웃 때문"인지 "새 확인 때문"인지 가른다(계약 6) */
let logoutGen = 0;
/** 로그아웃·로그인에서 오르는 세대(새 확인은 올리지 않는다). 닉네임·얼굴을 바꾸는 응답이 늦었는지 가린다(계약 9·10) */
let identityGen = 0;
/** 요청을 보낼 때 이 값을 잡았다가 응답을 받은 뒤 `markProfile`·`markNickname`·`markIcon`에 넘긴다 */
export const authGeneration = (): number => identityGen;
/** 로그인 기다림이 20초를 넘겨 알림 없이 끝난 계정. 그 확인이 늦게 끝나면 그때 알린다(계약 7) */
let unannounced: string | null = null;

let writeConfirming: () => boolean = () => false;
/** `startSession()`이 `lib/api`의 것을 건다 */
export function setWriteConfirmingReader(fn: () => boolean): void {
	writeConfirming = fn;
}

/** 지금 로그인이 꺼져 있는가. 반응 값이 아니다: 컴포넌트가 사라지며 부르는 곳(teardown)에서는 `auth.status`가 바뀌기 전 값으로 읽힌다 */
let outNow = false;
export const isOutNow = (): boolean => outNow;

function setOut(): void {
	outNow = true;
	auth.status = 'out';
	auth.outByAction = false;
	auth.checkFailed = false;
	auth.userId = null;
	auth.nickname = null;
	auth.icon = null;
	auth.iconChangeable = null;
	auth.nicknameChangeable = null;
	auth.loginMethod = null;
	auth.maskedPhone = null;
}

function setUser(user: AuthUserWire): void {
	auth.userId = user.id;
	auth.loginMethod = user.login_method;
	auth.maskedPhone = user.login_method === 'phone' ? user.phone : null;
}

/**
 * 프로필 읽기의 끝: 'applied' 응답을 상태에 적용함(401은 로그아웃으로 적용), 'stale' 늦은 응답·취소된 조회라 바꾸지 않음,
 * 'failed' 끊김·5xx라 닉네임·아이콘을 모름(상태는 건드리지 않고 변경권만 모름으로 둔다)
 */
type ReadEnd = 'applied' | 'stale' | 'failed';
async function readProfile(signal?: AbortSignal): Promise<ReadEnd> {
	const sent = stateGen;
	const api = await startSession();
	const res = await send<MyProfileWire>(api, 'GET', '/me/profile', { signal });
	if (signal?.aborted || sent !== stateGen) return 'stale';
	if (res.ok) {
		// 닉네임과 아이콘은 함께 있거나 함께 없다. 하나만 오면 짓기 전으로 본다
		const both = res.data.nickname !== null && res.data.icon !== null;
		auth.nickname = both ? res.data.nickname : null;
		auth.icon = both ? res.data.icon : null;
		// 키가 없으면 false로 본다(링크·배지 없음). 서버는 늘 두 키를 준다(계약 answers)
		auth.iconChangeable = both ? res.data.icon_changeable === true : null;
		auth.nicknameChangeable = both ? res.data.nickname_changeable === true : null;
	} else if (res.status === 401) markLoggedOut();
	else {
		auth.iconChangeable = null;
		auth.nicknameChangeable = null;
		return 'failed';
	}
	return 'applied';
}

/** 닉네임·아이콘을 서버에서 다시 읽는다. 취소된 조회는 메모리 상태에 반영하지 않는다. */
export async function refreshProfile(signal?: AbortSignal): Promise<void> {
	try {
		await readProfile(signal);
	} catch (error) {
		if (!signal?.aborted) throw error;
	}
}

let checking: Promise<void> | null = null;

/** 문서가 내려가는 중이다(pagehide). 이때 끊긴 확인은 중단이다: 실패로도 보지 않는다(계약 12 "중단") */
let leavingPage = false;
if (typeof window !== 'undefined') {
	window.addEventListener('pagehide', () => (leavingPage = true));
	window.addEventListener('pageshow', () => (leavingPage = false));
}

/**
 * 확인 하나의 표시. `screen`: 화면이 기다린 확인이거나 `recheckSession`으로 시작한 확인(그 실패는 늘 화면이 받는다).
 * false면 앱이 시작할 때 아무 화면도 기다리지 않고 보낸 첫 확인이다(그 실패는 아직 어떤 화면도 받지 않았다).
 * `failed`: 이 확인의 실패를 이미 올렸다(같은 확인의 실패가 두 번 와도 받은 것을 되돌리지 않는다)
 */
interface CheckMark {
	/** 이 확인이 로그인을 알면 알림에 싣는 길(다른 탭 로그인 알림을 따라 한 확인이면 'other-tab') */
	from?: LoginFrom;
	screen: boolean;
	failed: boolean;
	/** 이 확인이 실패로 끝났다(상태가 `unknown`이 아니어도 적는다. `awaitRunningCheck`가 읽는다, #626) */
	lost: boolean;
}
let current: CheckMark = { screen: false, failed: false, lost: false };

/** 실패한 확인의 결과를 어느 화면이 받았나. 받지 않은 실패는 늦게 붙은 첫 화면이 그대로 받는다(새 확인으로 덮지 않는다) */
let failureSeen = false;

/** 세션 확인이 실패로 끝났다(응답 없음·5xx·20초). 로그인했는지 모르니 `status`는 그대로 두고 화면이 가를 표시만 올린다(계약 12) */
function failCheck(mark: CheckMark): void {
	mark.lost = true;
	if (auth.status !== 'unknown') return;
	auth.checkFailed = true;
	if (!mark.failed) failureSeen = mark.screen;
	else if (mark.screen) failureSeen = true;
	mark.failed = true;
}

async function runCheck(sent: number, mark: CheckMark): Promise<void> {
	try {
		const api = await startSession();
		const res = await send<CurrentUserWire>(api, 'GET', '/auth/me');
		// 보낸 뒤 로그아웃·로그인·새 확인이 있었다: 이 응답은 늦은 것이다
		if (sent !== stateGen) return;
		if (!res.ok) {
			// 401만 로그아웃이다(계약 12, 8): 그 전에 보낸 다른 응답의 늦은 도착을 버리게 세대를 올린다
			if (res.status === 401) markLoggedOut();
			// 끊김·5xx는 확인 실패다. 문서가 내려가는 중의 끊김은 중단이라 아무것도 하지 않는다
			else if (!leavingPage) failCheck(mark);
			return;
		}
		const before = auth.userId;
		const wasIn = auth.status === 'in';
		// 이 탭이 로그인한 줄 알던 계정과 다른 계정이다: "계정이 바뀌었다"는 `GET /auth/me`만으로 정해진다(#755 QA 1).
		// 계정이 바뀌는 것과 알림(#754 14)이 한 번에 일어난다. 프로필 읽기는 그 뒤의 일이라 실패해도 알림은 이미 갔고, 읽는 동안에도 앞 계정의 닉네임·얼굴이 새 계정 것처럼 남지 않는다
		const replaced = wasIn && before !== null && before !== res.data.user.id;
		if (before !== res.data.user.id) {
			epoch += 1;
			clearLists();
			// 다른 계정을 확인했다: 다른 탭 로그아웃 알림을 놓쳤어도 앞 계정이 보낸 늦은 응답이 들어오지 않게 한다(계약 10)
			identityGen += 1;
		}
		setUser(res.data.user);
		if (replaced) {
			auth.nickname = null;
			auth.icon = null;
			auth.iconChangeable = null;
			auth.nicknameChangeable = null;
			emitLogin(res.data.user.id, mark.from ?? 'check', { replaced: true });
		}
		const read = await readProfile();
		if (read === 'stale') return;
		if (read === 'failed') {
			// 프로필 읽기 실패도 확인 실패다. 로그인이 아직 확인되지 않았으면 방금 받은 계정 값도 비운다
			if (auth.status !== 'in') {
				auth.userId = null;
				auth.loginMethod = null;
				auth.maskedPhone = null;
			}
			if (!leavingPage) failCheck(mark);
			return;
		}
		if (auth.userId !== null) {
			outNow = false;
			auth.status = 'in';
			auth.checkFailed = false;
		}
		if (!replaced && (before !== auth.userId || unannounced === auth.userId) && auth.userId !== null) {
			emitLogin(auth.userId, mark.from ?? 'check');
		}
		unannounced = null;
	} catch (error) {
		// 취소된 요청(AbortError)은 중단이다: 상태를 바꾸지 않는다
		if (error instanceof DOMException && error.name === 'AbortError') return;
		throw error;
	}
}

/** 화면이 기다리는 쪽: 확인(`checking`)이 끝나거나 20초가 지나면 풀린다. 로그인 기다림(`markLoggedIn`)은 확인 자체를 기다린다(계약 6·7) */
const screenWait = new WeakMap<Promise<void>, Promise<void>>();

/**
 * 세션 확인(`GET /auth/me` → `GET /me/profile`). 끝은 셋이다(계약 12): 401 = `markLoggedOut`, 확인 실패 = `auth.checkFailed`, 중단 = 아무것도 안 함.
 * 20초 안에 끝나지 않으면 실패로 보고 화면의 기다림을 놓아 준다(`screenWait`). 확인 자체는 계속 돌아, 응답이 늦게 와도 세대가 같으면 상태에 적용한다.
 * 20초 시계는 `setTimeout`이다(`AbortSignal.timeout` 금지: 시험이 `page.clock`으로 시계를 흘린다).
 */
function check(screen: boolean, from?: LoginFrom): Promise<void> {
	const sent = ++stateGen;
	const mark: CheckMark = { screen, failed: false, lost: false, ...(from !== undefined && { from }) };
	current = mark;
	const work = runCheck(sent, mark);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<void>((resolve) => {
		timer = setTimeout(() => {
			if (sent === stateGen) failCheck(mark);
			resolve();
		}, SESSION_CHECK_TIMEOUT_MS);
	});
	screenWait.set(work, Promise.race([work, deadline]));
	const stop = () => clearTimeout(timer);
	work.then(stop, stop);
	// 도는 확인을 가장 새 것 하나만 기억한다(`awaitRunningCheck`가 새 요청 없이 기다린다, #626)
	running = work;
	const done = () => {
		if (running === work) running = null;
	};
	work.then(done, done);
	return work;
}

/** 지금 도는 가장 새 세션 확인. 없으면 null */
let running: Promise<void> | null = null;
const runningCheck = (): Promise<void> | null => running;

/** GET /auth/me로 세션을 확인한다. 한 번만 보낸다(다시 보려면 recheckSession) */
export function checkSession(): Promise<void> {
	checking ??= check(false);
	return screenWait.get(checking) ?? checking;
}

/**
 * 로그인이 필요한 화면이 열릴 때 부른다(#609). 앞 확인이 실패로 끝났으면 그 결과를 다시 쓰지 않고 새로 확인한다.
 * `await`를 더하지 않는 함수다(화면이 기다림을 직접 한다, `routes/session-here.ts`).
 */
export function settleSession(): Promise<void> {
	if (auth.status === 'unknown' && auth.checkFailed && !failureSeen) {
		// 예외 하나: 앱이 시작할 때 보낸 첫 확인의 실패를 아직 어떤 화면도 받지 않았다. 그대로 받는다
		failureSeen = true;
		return checkSession();
	}
	if (auth.status === 'unknown' && auth.checkFailed) return recheckSession();
	// 아직 도는 확인을 기다린다: 이 확인의 실패는 이 화면이 받는다
	if (auth.status === 'unknown') current.screen = true;
	return checkSession();
}

/** 세션 확인이 지금 도는 중인가(#626). 로그인 전 모습에서 다른 탭 로그인 알림의 다시 확인도 센다 */
export const isCheckRunning = (): boolean => running !== null;

/**
 * 로그인이 필요한 동작이 세션 확인 중(`unknown`, 실패 아님)이거나 다른 탭 로그인의 다시 확인이 도는 중에 눌렸다(#626, flows 01-entry 1-C "세션 확인 중 × 로그인이 필요한 동작").
 * 도는 확인이 있으면 새 `GET /auth/me`를 보내지 않고 그 확인(다른 탭 로그인이 시작한 새 확인까지)이 끝나기를 기다린다. 도는 확인이 없으면 새로 확인한다.
 * `untilEnd`: 로그인함으로 보여도 도는 확인이 끝날 때까지 기다린다(#755 저장 거절: 도는 확인이 계정이 바뀐 것을 알리는 중일 수 있다).
 * 기다림에 새 20초 시계를 걸지 않는다: 기다린 확인의 20초(`screenWait`)가 끝이다. 끝: 로그인함 `in`, 401 `out`, 확인 실패 `failed`(그 동작의 끊김 규칙, 다시 확인하지 않는다).
 */
export async function awaitRunningCheck(untilEnd = false): Promise<'in' | 'out' | 'failed'> {
	if (!runningCheck()) await recheckSession();
	else {
		// 이 확인의 실패는 이 동작이 받는다(`settleSession`과 같다)
		current.screen = true;
		for (let waiting = runningCheck(); waiting && (untilEnd || auth.status !== 'in'); waiting = runningCheck()) {
			await (screenWait.get(waiting) ?? waiting);
			if (runningCheck() === waiting) break;
		}
	}
	// 기다린 확인이 실패로 끝났다: 로그인함이던 탭도 `failed`다(`untilEnd`: 계정을 확인하려던 호출이 읽는다, #755)
	if (untilEnd && current.lost) return 'failed';
	if (auth.status === 'in') return 'in';
	// 실패 먼저: 실패로 끝난 확인을 로그인 전으로 읽지 않는다(`unknown`인데 정하지 못한 중단도 실패 갈래)
	if (current.lost || auth.checkFailed || auth.status === 'unknown') return 'failed';
	return 'out';
}

/** 다른 탭의 로그인·로그아웃 알림을 받으면 다시 확인한다(web-client-auth.md 2-4) */
export function recheckSession(): Promise<void> {
	checking = check(true);
	return screenWait.get(checking) ?? checking;
}

/** 로그인 성공 뒤(인증번호 확인·카카오, 서버가 쿠키를 줬다). 닉네임·아이콘을 다시 읽는다 */
export async function markLoggedIn(user: AuthUserWire): Promise<void> {
	const userId = user.id;
	epoch += 1;
	clearLists();
	stateGen += 1;
	identityGen += 1;
	unannounced = null;
	setUser(user);
	auth.nickname = null;
	auth.icon = null;
	auth.iconChangeable = null;
	auth.nicknameChangeable = null;
	checking = Promise.resolve();
	const loggedOutAt = logoutGen;
	if ((await readProfile()) === 'stale') {
		// 로그아웃 때문에 버려졌다: 상태를 바꾸지 않고 끝난다
		if (loggedOutAt !== logoutGen) return;
		// 새 세션 확인 때문에 버려졌다(계약 6): 그 확인을 기다린 뒤 끝난다. 확인이 또 밀리면 새 확인을 기다린다
		// 기다림은 20초까지다. 확인이 다시 밀려도 시계를 새로 시작하지 않는다(계약 7)
		let timer: ReturnType<typeof setTimeout> | undefined;
		const deadline = new Promise<'timeout'>((resolve) => {
			timer = setTimeout(() => resolve('timeout'), SESSION_CHECK_TIMEOUT_MS);
		});
		let waited: Promise<void>;
		let outcome: 'done' | 'timeout';
		try {
			do {
				waited = checking ?? Promise.resolve();
				outcome = await Promise.race([waited.then(() => 'done' as const), deadline]);
			} while (outcome === 'done' && waited !== checking && loggedOutAt === logoutGen);
		} finally {
			clearTimeout(timer);
		}
		if (outcome === 'timeout') {
			// 실패로 끝난다. 알림은 없다. 그 확인이 늦게 끝나 로그인 상태가 되면 그때 알린다
			if (loggedOutAt === logoutGen && auth.status !== 'in') unannounced = userId;
			return;
		}
		if (loggedOutAt !== logoutGen || auth.status !== 'in' || auth.userId === null) return;
		// 같은 계정이면 확인은 알림을 보내지 않는다: 이 로그인이 한 번 보낸다. 다른 계정이면 확인이 이미 보냈다
		if (auth.userId === userId) emitLogin(userId, 'this-tab');
		(await getPlatform()).session.notify('login');
		return;
	}
	if (auth.userId === null) return;
	outNow = false;
	auth.status = 'in';
	auth.checkFailed = false;
	emitLogin(userId, 'this-tab');
	(await getPlatform()).session.notify('login');
}

/** 401을 받았다: 메모리 상태를 끈다. 쓰던 글은 남는다(web-client-auth.md 2-3) */
export function markLoggedOut(byAction = false): void {
	// 이미 로그인 전이다(#755): 다시 적지 않는다. 같은 일을 또 적으면 상태 세대가 올라 도는 확인(다른 탭 로그인을 따라가는 확인)의 응답이 늦은 것으로 버려진다
	if (auth.status === 'out') return;
	// 받아 둔 목록(시즌 탭·다이어리·내 아지트)은 앞 계정 것이다(list-cache.ts)
	clearLists();
	stateGen += 1;
	logoutGen += 1;
	identityGen += 1;
	unannounced = null;
	setOut();
	auth.outByAction = byAction || writeConfirming();
	checking = Promise.resolve();
}

/** 처음 짓기를 저장했다(POST /me/profile 201·200) */
export function markProfile(nickname: string, icon: IconWire, sentAt?: number): void {
	if (sentAt !== undefined && sentAt !== identityGen) return;
	auth.nickname = nickname;
	auth.icon = icon;
	// 변경권은 응답에 없다: 더보기가 `GET /me/profile`로 맞춘다
	auth.iconChangeable = null;
	auth.nicknameChangeable = null;
}

/** 얼굴을 바꿨다(PUT /me/icon 200, #487): 응답의 아이콘과 바꿀 수 있나로 맞춘다 */
export function markIcon(icon: IconWire, changeable: boolean, sentAt?: number): void {
	if (sentAt !== undefined && sentAt !== identityGen) return;
	auth.icon = icon;
	auth.iconChangeable = changeable;
}

/** 얼굴 바꾸기를 할 수 있나만 맞춘다(다른 기기에서 이미 바꿈 409 등, #487). null은 모름 */
export function markIconChangeable(changeable: boolean | null): void {
	auth.iconChangeable = changeable;
}

/** 닉네임을 바꿨다(PUT /me/nickname 200, #283·#487): 아이콘은 그대로 두고 닉네임만 응답 값으로. 바꿀 수 있나를 주면 함께 맞춘다 */
export function markNickname(nickname: string, changeable?: boolean, sentAt?: number): void {
	if (sentAt !== undefined && sentAt !== identityGen) return;
	auth.nickname = nickname;
	if (changeable !== undefined) auth.nicknameChangeable = changeable;
}

/** 닉네임 바꾸기를 할 수 있나만 맞춘다(다른 기기에서 이미 바꿈 409 등). null은 모름 */
export function markNicknameChangeable(changeable: boolean | null, sentAt?: number): void {
	if (sentAt !== undefined && sentAt !== identityGen) return;
	auth.nicknameChangeable = changeable;
}

/** 로그아웃 요청 시간 제한(다른 요청과 같은 20초, frontend.md "서버 오류·20초 시간 초과") */
export const LOGOUT_TIMEOUT_MS = 20_000;

/**
 * 로그아웃(#338): 서버 세션을 끝내고(`POST /auth/logout`) 이 기기의 쓰던 글을 지운다(D-8).
 * 204와 401(이미 끝난 세션)은 끝난 것으로 본다. 끊김은 'offline', 5xx·20초 시간 초과·그 밖은 'failed': 쿠키가 남을 수 있어 로컬 상태를 지우지 않는다.
 */
export async function logout(): Promise<'done' | 'offline' | 'failed'> {
	// 20초 타이머는 startSession() 뒤에 시작해도 된다(#414): startSession()은 클라이언트 객체만 만들고 네트워크 요청이 없다.
	// 20초가 재는 것은 POST /auth/logout 응답 기다림이다(flows 12-more "응답이 오지 않음").
	const api = await startSession();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), LOGOUT_TIMEOUT_MS);
	let res: Awaited<ReturnType<typeof send>>;
	try {
		res = await send(api, 'POST', '/auth/logout', { signal: controller.signal });
	} catch (error) {
		// 시간 초과는 5xx와 같다(#399): 시트에 머물고 로컬 상태를 지우지 않는다
		if (controller.signal.aborted) return 'failed';
		throw error;
	} finally {
		clearTimeout(timer);
	}
	if (!res.ok && res.status !== 401) return res.status === 0 ? 'offline' : 'failed';
	await markSessionEnded();
	return 'done';
}

/**
 * 서버가 세션을 끝냈다(계정 삭제 204, #171): 로그아웃과 같게 메모리 상태를 끄고 쓰던 글을 지우고 다른 탭에 알린다.
 * POST /auth/logout은 보내지 않는다(세션이 이미 없다).
 */
export async function markSessionEnded(): Promise<void> {
	markLoggedOut();
	emitLogout();
	(await getPlatform()).session.notify('logout');
}

let watching = false;

/** 다른 탭의 로그인·로그아웃을 따라간다. 앱 시작 때 한 번 */
export async function watchSessionChanges(): Promise<void> {
	if (watching) return;
	watching = true;
	const platform = await getPlatform();
	platform.session.onChange((change) => {
		if (change === 'logout') {
			markLoggedOut();
			emitLogout();
			auth.tabLogouts += 1;
		} else {
			// 확인 자체를 기다린다(20초 뒤 늦게 끝나도 로그인을 따라간다). 화면용 20초 기다림은 쓰지 않는다. 다시 확인이라 그 실패는 늘 받은 것으로 본다(계약 12)
			checking = check(true, 'other-tab');
			void checking.then(() => {
				if (auth.status === 'in') auth.tabLogins += 1;
			});
		}
	});
}
