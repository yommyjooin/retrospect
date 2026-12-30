// 카카오 로그인(웹, #30). 계약 auth "카카오 로그인", 화면 흐름 flows 4절 "카카오 로그인 [12/25]".
// 1. 떠나기 전: 이 탭 저장소(platform.tab)에 돌아갈 곳(동작·대상·시작한 곳)만 둔다. state·번호·글 본문은 두지 않는다.
// 2. POST /auth/kakao/start → authorize_url로 전체 페이지 이동. start가 실패하면 옮기지 않고 둔 것을 지운다.
// 3. 돌아온 주소(KAKAO_RETURN_PATH)에서 code·state·error를 읽고 POST /auth/kakao/login(로그인) 하거나 보내지 않는다.
//    계정 삭제 다시 확인(account_delete)은 features/account가 POST /me/delete/kakao로 보낸다.
// 웹은 state를 저장하거나 비교하지 않는다(서버가 __Host-kakao_state 쿠키로 묶는다). 카카오 토큰은 웹에 오지 않는다.
import { send, type AuthUserWire, type KakaoCallbackRequestWire, type KakaoStartedWire, type KakaoStartRequestWire, type WebLoginResultWire } from '#lib/api/index.js';
import { getPlatform, type KakaoReturn } from '#lib/platform/index.js';
import { pickUser } from './login';
import { startSession } from './session';
import { auth, checkSession, markLoggedIn, SESSION_CHECK_TIMEOUT_MS, type AuthStatus } from './state.svelte';

/** 카카오가 돌려보내는 웹 경로(KAKAO_REDIRECT_URI = https://retro.dogu.im/auth/kakao). 로그인과 계정 삭제가 같은 주소다 */
export const KAKAO_RETURN_PATH = '/auth/kakao';

/** 로그인을 연 동작(flows 4절 "돌아갈 곳" 표). 12/25에 화면이 있는 것은 남기기, 시즌 만들기, 계정 삭제다 */
export type KakaoAction =
	| { kind: 'hang'; code: string; questionId: string }
	| { kind: 'login' }
	/** 웹 첫 주소 "새 시즌 만들기"(#171). 돌아오면 (닉네임 짓기 →) /seasons/new. 쓰던 시즌 값은 시즌 만들기가 기기에 둔 그대로 */
	| { kind: 'create' }
	| { kind: 'account_delete' };

/** 돌아온 주소의 값. 주소에서 바로 읽고 기록에는 남기지 않는다 */
export type KakaoParams = { code: string | null; state: string | null; error: string | null };

export function readKakaoParams(url: { readonly searchParams: { get(name: string): string | null } }): KakaoParams {
	const q = url.searchParams;
	return { code: q.get('code'), state: q.get('state'), error: q.get('error') };
}

function toRecord(action: KakaoAction, from: string): KakaoReturn {
	if (action.kind === 'hang') return { v: 1, action: 'hang', from, code: action.code, questionId: action.questionId };
	// 계정 삭제는 떠나기 전 화면을 연 계정을 함께 둔다(#755): 돌아와 새로 열린 페이지는 앞 계정을 모른다
	if (action.kind === 'account_delete' && auth.status === 'in' && auth.userId !== null)
		return { v: 1, action: 'account_delete', from, account: auth.userId };
	return { v: 1, action: action.kind, from };
}

function toAction(r: KakaoReturn): KakaoAction {
	if (r.action === 'hang' && r.code !== undefined && r.questionId !== undefined)
		return { kind: 'hang', code: r.code, questionId: r.questionId };
	if (r.action === 'account_delete') return { kind: 'account_delete' };
	if (r.action === 'create') return { kind: 'create' };
	return { kind: 'login' };
}

/** 카카오 인가 주소로만 옮긴다: https 또는 같은 출처(개발 모의 API) */
function safeAuthorizeUrl(raw: unknown, here: string): string | null {
	if (typeof raw !== 'string') return null;
	try {
		const u = new URL(raw, here);
		if (u.protocol === 'https:' || u.origin === new URL(here).origin) return u.toString();
	} catch {
		// 아래
	}
	return null;
}

export type KakaoLeaveDeps = {
	/** 전체 페이지 이동(기본 location.assign) */
	leave?: (url: string) => void;
	/** 지금 주소(기본 location.href) */
	here?: string;
	/** 누른 화면이 떠났다: 늦은 응답으로 옮기지 않는다(#120) */
	signal?: AbortSignal;
};

/**
 * 카카오로 떠난다. 성공이면 페이지가 옮겨지므로 'left'(화면은 기다림 그대로).
 * start가 실패하면(503·403·끊김·모양이 다름·20초) 옮기지 않고 둔 것을 지우고 'failed'(flows 4절 분기표 "start 실패").
 * 누른 화면이 먼저 떠났으면(`deps.signal`) 옮기지 않고 'dropped'.
 */
export async function goKakao(action: KakaoAction, from: string, deps: KakaoLeaveDeps = {}): Promise<'left' | 'failed' | 'dropped'> {
	const platform = await getPlatform();
	await platform.tab.set('kakaoReturn', toRecord(action, from));
	const api = await startSession();
	const body: KakaoStartRequestWire = { purpose: action.kind === 'account_delete' ? 'account_delete' : 'login' };
	// 요청의 시간 제한(세션 확인과 같은 20초). `AbortSignal.timeout`은 시험의 시계로 흐르지 않는다
	const request = new AbortController();
	const timer = setTimeout(() => request.abort(), SESSION_CHECK_TIMEOUT_MS);
	const drop = () => request.abort();
	deps.signal?.addEventListener('abort', drop);
	if (deps.signal?.aborted) drop();
	let url: string | null = null;
	try {
		const res = await send<KakaoStartedWire>(api, 'POST', '/auth/kakao/start', { body, signal: request.signal });
		url = res.ok ? safeAuthorizeUrl(res.data.authorize_url, deps.here ?? location.href) : null;
	} catch (error) {
		if (!request.signal.aborted) throw error;
	} finally {
		clearTimeout(timer);
		deps.signal?.removeEventListener('abort', drop);
	}
	if (deps.signal?.aborted || url === null) {
		await platform.tab.remove('kakaoReturn');
		return deps.signal?.aborted ? 'dropped' : 'failed';
	}
	(deps.leave ?? ((u: string) => location.assign(u)))(url);
	return 'left';
}

/** 돌아온 주소에서 읽은 돌아갈 곳. 없으면(다른 탭·브라우저로 돌아옴) 그냥 로그인 + 웹 첫 주소 */
export type KakaoReturnInfo = { action: KakaoAction; from: string; sent: boolean; account: string | null };

export async function peekKakaoReturn(): Promise<KakaoReturnInfo> {
	const r = await (await getPlatform()).tab.get('kakaoReturn');
	if (r === null) return { action: { kind: 'login' }, from: '/', sent: false, account: null };
	return { action: toAction(r), from: r.from, sent: r.sent === true, account: r.account ?? null };
}

/** 계정 삭제: 서버에 보내기 직전 "보냄"을 둔다(새로고침에 다시 보내지 않는다). 계정 id는 이때 지운다(#755, 보내는 값은 이미 손에 있다) */
export async function markKakaoSent(): Promise<void> {
	const platform = await getPlatform();
	const r = await platform.tab.get('kakaoReturn');
	if (r !== null) {
		await platform.tab.set('kakaoReturn', { v: r.v, action: r.action, from: r.from, code: r.code, questionId: r.questionId, sent: true });
	}
}

/** 다 썼다(flows 4절 화면 순서 8) */
export async function clearKakaoReturn(): Promise<void> {
	await (await getPlatform()).tab.remove('kakaoReturn');
}

/**
 * 카카오에서 돌아온 값으로 보낼지 고른다(로그인·삭제 공통, flows 4절 화면 순서 5-2).
 * cancel: error=access_denied(문장 없음). failed: 그 밖의 error, code·state가 빠짐(서버에 보내지 않음, 카카오 실패 문장).
 */
export function kakaoParamsVerdict(p: KakaoParams): 'send' | 'cancel' | 'failed' {
	if (p.error !== null) return p.error === 'access_denied' ? 'cancel' : 'failed';
	if (!p.code || !p.state) return 'failed';
	return 'send';
}

/** 돌아온 주소 처리(로그인)의 결과. to는 시작한 곳(없으면 웹 첫 주소) */
export type KakaoLoginOutcome =
	/** 카카오 화면에서 취소: 시작한 곳 + 로그인 시트, 문장 없음 */
	| { kind: 'cancelled'; to: string; action: KakaoAction }
	/** 카카오 실패 문장(카카오 쪽 실패, invalid_state, invalid_code, 403, 503, 끊김, 응답 전 새로고침) */
	| { kind: 'failed'; to: string; action: KakaoAction }
	/** 이미 로그인돼 있음: 오류 문장 없이 시작한 곳, 하던 동작은 하지 않는다 */
	| { kind: 'already'; to: string; action: KakaoAction }
	/** 로그인했다. nickname이 false면 닉네임 짓기부터(새 계정·짓기 전) */
	| { kind: 'in'; to: string; action: KakaoAction; nickname: boolean };

export type KakaoLoginResult =
	| { kind: 'ok'; user: AuthUserWire; isNewUser: boolean }
	| { kind: 'invalid_state' }
	| { kind: 'invalid_code' }
	| { kind: 'offline' }
	| { kind: 'failed' };

/** POST /auth/kakao/login. 웹 요청이라 본문에 token이 없고 세션은 쿠키다(계약 auth "카카오 로그인") */
export async function kakaoLogin(body: KakaoCallbackRequestWire): Promise<KakaoLoginResult> {
	const api = await startSession();
	const res = await send<WebLoginResultWire>(api, 'POST', '/auth/kakao/login', { body });
	if (res.ok) return { kind: 'ok', user: pickUser(res.data.user), isNewUser: res.data.is_new_user };
	if (res.status === 0) return { kind: 'offline' };
	if (res.error === 'invalid_state') return { kind: 'invalid_state' };
	if (res.error === 'invalid_code') return { kind: 'invalid_code' };
	return { kind: 'failed' };
}

/**
 * 돌아온 주소 처리(로그인 동작). 주소는 이미 바꿨다고 본다(code·state가 기록에 남지 않게, 화면은 routes가 바꾼다).
 * 계정 삭제 동작이면 부르지 않는다(features/account).
 */
export async function finishKakaoLogin(params: KakaoParams, info: KakaoReturnInfo): Promise<KakaoLoginOutcome> {
	const { action, from } = info;
	const done = async (o: KakaoLoginOutcome) => {
		await clearKakaoReturn();
		return o;
	};
	await checkSession();
	if (auth.status === 'in') return done({ kind: 'already', to: from, action });
	const verdict = kakaoParamsVerdict(params);
	if (verdict === 'cancel') return done({ kind: 'cancelled', to: from, action });
	if (verdict === 'failed' || !params.code || !params.state)
		return done({ kind: 'failed', to: from, action });
	const res = await kakaoLogin({ code: params.code, state: params.state });
	if (res.kind !== 'ok') return done({ kind: 'failed', to: from, action });
	await markLoggedIn(res.user);
	// markLoggedIn이 GET /me/profile 401을 받으면 로그인 전으로 돌아간다
	if ((auth.status as AuthStatus) !== 'in') return done({ kind: 'failed', to: from, action });
	return done({ kind: 'in', to: from, action, nickname: auth.nickname !== null });
}

// --- 시작한 곳으로 넘기기(같은 탭 메모리). 시작한 곳 화면이 한 번 꺼내 쓴다 ---
let handoff: KakaoLoginOutcome | null = null;

export function setKakaoHandoff(o: KakaoLoginOutcome): void {
	handoff = o;
}

/** 시작한 곳 화면이 부른다. 남기기 동작이면 그 초대 코드일 때만 꺼낸다 */
export function takeKakaoHandoff(code: string): Exclude<KakaoLoginOutcome, { kind: 'already' }> | null {
	const o = handoff;
	if (o === null || o.kind === 'already') return null;
	if (o.action.kind !== 'hang' || o.action.code !== code) return null;
	handoff = null;
	return o;
}

/** 이 초대 코드의 남기기 동작이 카카오에서 돌아와 기다리나(꺼내지 않고 본다, #430) */
export function hasKakaoLeaveHandoff(code: string): boolean {
	const o = handoff;
	return o !== null && o.kind !== 'already' && o.action.kind === 'hang' && o.action.code === code;
}

/** 이 마당에서 시작한 그냥 로그인이 로그인을 마치고 돌아와 기다리나(꺼내지 않고 본다, #440) */
export function hasKakaoLoginDone(to: string): boolean {
	const o = handoff;
	return o !== null && o.action.kind === 'login' && o.to === to && o.kind === 'in';
}

/**
 * 웹 첫 주소가 부른다(#211): 그냥 로그인·시즌 만들기 동작의 결과를 모두 꺼낸다. 다른 브라우저로 돌아와 시작한 곳 기록이 없으면
 * 동작은 그냥 로그인이다. 이미 로그인돼 있었으면(already) 할 일은 없지만 비우려고 돌려준다. 남기기·계정 삭제 동작은 남겨 둔다.
 */
export function takeKakaoRootHandoff(): KakaoLoginOutcome | null {
	const o = handoff;
	if (o === null || (o.action.kind !== 'login' && o.action.kind !== 'create')) return null;
	// 마당에서 시작한 그냥 로그인(#262)은 그 마당이 꺼낸다
	if (o.action.kind === 'login' && o.to.startsWith('/i/')) return null;
	handoff = null;
	return o;
}

/**
 * 마당이 부른다(#262): 공개 후 읽기 시트의 "이미 답을 남겼다면 로그인"에서 시작한 그냥 로그인 결과. 시작한 곳이 그 초대 코드의 마당일 때만 꺼낸다.
 * 이미 로그인돼 있었으면(already) 할 일은 없지만 비우려고 돌려준다.
 */
export function takeKakaoLoginHandoff(to: string): KakaoLoginOutcome | null {
	const o = handoff;
	if (o === null || o.action.kind !== 'login' || o.to !== to) return null;
	handoff = null;
	return o;
}
