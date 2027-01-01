// 요청 하나의 결과를 화면이 고르기 쉬운 모양으로(#89). 오류 코드는 서버의 {"error": "<코드>"}, 끊김은 status 0.
// 응답 본문을 로그에 남기지 않는다(web-client-auth.md 2-6).
import {
	accountChangedHandler,
	unauthorizedHandler,
	screenMark,
	whileConfirming,
	carriesAccount,
	currentAccount,
	settleAccount,
	type AccountBinding,
	type AccountRefusal
} from './account';
import type { ApiClient, ApiMethod, ApiPath, RequestOptions } from './client';
import { changesLists, clearLists } from './list-cache';
import { reportApiFailure } from './report';
import { currentSessionEpoch } from './session-epoch';

export type ApiResult<T> =
	| { readonly ok: true; readonly status: number; readonly data: T }
	| {
			readonly ok: false;
			/** 0이면 연결 끊김(fetch가 던짐) */
			readonly status: number;
			/** 서버 오류 코드. 끊김은 'network', 본문에 코드가 없으면 'unknown' */
			readonly error: string;
			/** Retry-After 초. 없거나 숫자가 아니면 null */
			readonly retryAfter: number | null;
			/** 이 401이 로그인 상태를 껐다(#755). 부르는 쪽은 자기 요청 때문에 로그인 표가 바뀐 것으로 안다 */
			readonly endedSession?: true;
	  };

function errorCode(data: unknown): string {
	if (typeof data === 'object' && data !== null && 'error' in data) {
		const e = data.error;
		if (typeof e === 'string' && e !== '') return e;
	}
	return 'unknown';
}

function retryAfterOf(headers: Headers): number | null {
	const raw = headers.get('Retry-After');
	if (raw === null || raw.trim() === '') return null;
	const n = Number(raw);
	return Number.isFinite(n) ? n : null;
}

/**
 * 거절 뒤 확인 결과를 결과 모양으로(#755). 호출부가 새 코드를 몰라도 되게 이미 있는 갈래로 보낸다.
 * - 다른 계정: 화면은 이미 바뀌는 중이다. 옛 세션의 늦은 응답과 같은 모양(`stale_session`)이라 실패 줄·토스트를 띄우지 않는 길을 그대로 탄다
 * - 같은 계정·확인 실패: 서버가 거절해 저장되지 않은 것이 확실한 5xx 갈래(그 화면의 서버 오류 줄). 오류 보고로 모으지 않는다(서버 오류가 아니다)
 * - 401: 그 화면의 401 줄. 오류 이름은 `account_changed`로 둔다: 거절 뒤 확인이 로그인 전으로 끝났다는 표시다(`YardData.write`의 `checkedOut`)
 */
function refused(outcome: AccountRefusal): ApiResult<never> {
	switch (outcome) {
		case 'other':
			return { ok: false, status: 0, error: 'stale_session', retryAfter: null };
		case 'out':
			clearLists();
			return { ok: false, status: 401, error: 'account_changed', retryAfter: null };
		default:
			return { ok: false, status: 503, error: 'account_changed', retryAfter: null };
	}
}

/** 누른 쓰기의 거절. 확인이 로그인 전으로 끝났는데 보낸 화면이 떠났으면 지금 화면의 규칙을 따르게 알린다 */
function refusedPress(outcome: AccountRefusal, quiet: boolean, stayed: () => boolean): ApiResult<never> {
	if (outcome === 'out' && !quiet && !stayed()) unauthorizedHandler()?.(true);
	return refused(outcome);
}

/** `quietRefusal`: 저장을 누르지 않은 요청(연출 본 기록 등). 묶음이 어긋나 거절돼도 토스트를 띄우지 않는다(#755) */
export interface SendOptions extends Omit<RequestOptions, 'account'> {
	readonly quietRefusal?: boolean;
	/** 보내기로 정해진 뒤, 요청이 나가기 바로 앞에 한 번 부른다. 보내지 않기로 정해지면 부르지 않는다 */
	readonly beforeSend?: () => Promise<void>;
	/** 계정이 어긋난 것을 안 순간 한 번 부른다. 그 뒤 세션 확인을 기다리는 동안에는 "보내는 중"이 아니다(#454): 서버가 답을 이미 줬거나 보내지 않았다 */
	readonly onRefusal?: () => void;
}

/** 쓰기는 연 때의 계정(`AccountBinding`)을 꼭 싣는다(#755). 빠뜨리면 컴파일이 안 된다 */
export type WriteOptions = SendOptions & { readonly account: AccountBinding };

type WriteMethod = Exclude<ApiMethod, 'GET'>;
/** 계정이 없는 요청: 로그인 전·로그인 자체의 요청. 이 이름 목록이 예외의 전부다 */
export type AccountlessPath = Extract<ApiPath, `/auth/${string}`>;

/**
 * 묶인 계정과 지금 계정을 견준다(#755). 맞으면 보낼 계정 id를, 아니면 보내지 않고 이미 있는 갈래의 결과를 돌려준다.
 * - 지금 계정을 모르면(`now` 없음) 확인을 한 번 거친다: 로그아웃이 확인된 때만 401, 확인이 실패하면 보통의 서버 오류 줄이다(글은 그대로)
 * - 묶음이 비어 있으면 지금 계정으로 채운다(로그인이 확인된 때 한 번)
 * - 다르면 거절 처리(토스트·이동)를 부르고 `stale_session`(다른 계정) 또는 그 확인 결과로 끝낸다
 */
async function bound(
	binding: AccountBinding,
	quiet: boolean,
	stayed: () => boolean,
	onRefusal?: () => void
): Promise<string | ApiResult<never>> {
	let now = currentAccount();
	if (now === null) {
		onRefusal?.();
		const settled = await (quiet ? settleAccount() : whileConfirming(settleAccount, stayed));
		if (settled.kind === 'out') return refusedPress('out', quiet, stayed);
		if (settled.kind === 'failed') return refused('failed');
		now = settled.id;
	}
	binding.fill(now);
	const sent = binding.id;
	if (sent === null || sent === now) return now;
	const handle = accountChangedHandler();
	if (handle === null) return refused('other');
	onRefusal?.();
	const confirm = () => handle(sent, quiet);
	return refusedPress(await (quiet ? confirm() : whileConfirming(confirm, stayed)), quiet, stayed);
}

/**
 * 요청을 보내고 결과를 돌려준다. 던지지 않는다(취소 신호로 멈춘 요청만 던진다).
 * 성공 본문의 모양은 부르는 쪽이 생성 타입(wire.ts)으로 정한다.
 * 쓰기는 `account`(화면·시트를 연 계정)를 꼭 받는다. 지금 계정과 다르면 요청을 보내지 않는다.
 */
export function send<T>(client: ApiClient, method: 'GET', path: ApiPath, options?: SendOptions): Promise<ApiResult<T>>;
export function send<T>(client: ApiClient, method: WriteMethod, path: AccountlessPath, options?: SendOptions): Promise<ApiResult<T>>;
export function send<T>(client: ApiClient, method: WriteMethod, path: ApiPath, options: WriteOptions): Promise<ApiResult<T>>;
export async function send<T>(
	client: ApiClient,
	method: ApiMethod,
	path: ApiPath,
	sendOptions: SendOptions & { readonly account?: AccountBinding } = {}
): Promise<ApiResult<T>> {
	const { quietRefusal = false, beforeSend, onRefusal, account: binding, ...rest } = sendOptions;
	let options: RequestOptions = rest;
	let account: string | null = null;
	// 누른 때의 화면. 응답이 올 때 이 화면을 떠났으면 보낸 쪽은 화면을 옮길 수 없다(계약 15)
	const stayed = screenMark();
	if (binding !== undefined && carriesAccount(method, path)) {
		const verdict = await bound(binding, quietRefusal, stayed, onRefusal);
		if (typeof verdict !== 'string') return verdict;
		account = verdict;
		options = { ...options, account };
	}
	if (beforeSend !== undefined) await beforeSend();
	// 보낸 뒤 새 세션이 생겼으면(로그아웃 뒤 다시 로그인) 그 401은 옛 세션 것이다(계약 15)
	const epoch = currentSessionEpoch();
	// 목록을 바꿀 수 있는 요청은 보내기 전과 응답 뒤에 목록 캐시를 비운다(list-cache.ts)
	const mutates = changesLists(method, path);
	if (mutates) clearLists();
	try {
		const res = await client.request(method, path, options);
		if (mutates) clearLists();
		// 계정이 바뀐 줄 모르고 보낸 쓰기가 거절됐다(#755): 한 곳에서 확인하고 결과를 부르는 쪽이 이미 아는 모양으로 바꿔 돌려준다. 다시 보내지 않는다
		if (res.status === 409 && errorCode(res.data) === 'account_changed' && typeof account === 'string') {
			const handle = accountChangedHandler();
			if (handle !== null) {
				onRefusal?.();
				const sent = account;
				const confirm = () => handle(sent, quietRefusal);
				return refusedPress(await (quietRefusal ? confirm() : whileConfirming(confirm, stayed)), quietRefusal, stayed);
			}
		}
		// 세션이 끝났다: 받아 둔 목록을 비운다
		if (res.status === 401) clearLists();
		if (res.status === 401 && epoch !== currentSessionEpoch()) {
			// 상태도 화면도 바꾸지 않게 로그아웃으로 이어지는 401로 돌려주지 않는다: 끊긴 요청과 같은 모양
			return { ok: false, status: 0, error: 'stale_session', retryAfter: null };
		}
		// 로그인이 필요한 쓰기의 401: 로그인이 끝났다. 화면마다 끄지 않고 여기 한 곳에서 알린다(#755, web-client-auth.md 2-3 "401").
		// 옛 세션의 늦은 401은 위에서 빠졌다. 누르지 않은 쓰기(연출 본 기록)는 상태를 바꾸지 않는다: 연출은 그대로 끝까지다(flows 06-reveal)
		const endedSession = res.status === 401 && account !== null && !quietRefusal && unauthorizedHandler()?.(!stayed()) === true;
		// 5xx는 오류 보고로 모은다: 서버 경로 틀·상태·X-Request-Id만(web-client-auth.md 7-1 1). 4xx는 정상 흐름이다
		if (res.status >= 500) reportApiFailure(path, res.status, res.headers.get('X-Request-Id'));
		if (res.ok) return { ok: true, status: res.status, data: res.data as T };
		const failed = { ok: false, status: res.status, error: errorCode(res.data), retryAfter: retryAfterOf(res.headers) } as const;
		return endedSession ? { ...failed, endedSession: true } : failed;
	} catch (e) {
		if (mutates) clearLists();
		if (e instanceof DOMException && e.name === 'AbortError') throw e;
		// 끊김(status 0)도 오류 보고로 모은다. 취소(AbortError)는 보고하지 않는다
		reportApiFailure(path, 0, null);
		return { ok: false, status: 0, error: 'network', retryAfter: null };
	}
}
