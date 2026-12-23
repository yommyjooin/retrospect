// 요청 하나의 결과를 화면이 고르기 쉬운 모양으로(#89). 오류 코드는 서버의 {"error": "<코드>"}, 끊김은 status 0.
// 응답 본문을 로그에 남기지 않는다(web-client-auth.md 2-6).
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
 * 요청을 보내고 결과를 돌려준다. 던지지 않는다(취소 신호로 멈춘 요청만 던진다).
 * 성공 본문의 모양은 부르는 쪽이 생성 타입(wire.ts)으로 정한다.
 */
export async function send<T>(
	client: ApiClient,
	method: ApiMethod,
	path: ApiPath,
	options: RequestOptions = {}
): Promise<ApiResult<T>> {
	// 보낸 뒤 새 세션이 생겼으면(로그아웃 뒤 다시 로그인) 그 401은 옛 세션 것이다(계약 15)
	const epoch = currentSessionEpoch();
	// 목록을 바꿀 수 있는 요청은 보내기 전과 응답 뒤에 목록 캐시를 비운다(list-cache.ts)
	const mutates = changesLists(method, path);
	if (mutates) clearLists();
	try {
		const res = await client.request(method, path, options);
		if (mutates) clearLists();
		// 세션이 끝났다: 받아 둔 목록을 비운다
		if (res.status === 401) clearLists();
		if (res.status === 401 && epoch !== currentSessionEpoch()) {
			// 상태도 화면도 바꾸지 않게 로그아웃으로 이어지는 401로 돌려주지 않는다: 끊긴 요청과 같은 모양
			return { ok: false, status: 0, error: 'stale_session', retryAfter: null };
		}
		// 5xx는 오류 보고로 모은다: 서버 경로 틀·상태·X-Request-Id만(web-client-auth.md 7-1 1). 4xx는 정상 흐름이다
		if (res.status >= 500) reportApiFailure(path, res.status, res.headers.get('X-Request-Id'));
		if (res.ok) return { ok: true, status: res.status, data: res.data as T };
		return { ok: false, status: res.status, error: errorCode(res.data), retryAfter: retryAfterOf(res.headers) };
	} catch (e) {
		if (mutates) clearLists();
		if (e instanceof DOMException && e.name === 'AbortError') throw e;
		// 끊김(status 0)도 오류 보고로 모은다. 취소(AbortError)는 보고하지 않는다
		reportApiFailure(path, 0, null);
		return { ok: false, status: 0, error: 'network', retryAfter: null };
	}
}
