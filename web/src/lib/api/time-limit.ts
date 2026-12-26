// 답 요청의 시간 제한(20초, #454, 명세 03-answer.md "시간 제한 (20초)").
// 로그인 쪽 제한(`SESSION_CHECK_TIMEOUT_MS`·`LOGOUT_TIMEOUT_MS`)과 같은 방식이다: `setTimeout`으로 세고 `AbortController`로 요청을 끊는다.
// `AbortSignal.timeout`은 쓰지 않는다(시험의 가짜 시계를 따르지 않는다). 시계는 요청을 보내는 순간에 시작한다.
import type { ApiResult } from './result';

export const REQUEST_TIME_LIMIT_MS = 20_000;

/** 시간 제한에 닿아 웹이 요청을 끊었다. 서버가 받았는지 웹은 모른다 */
export const TIME_LIMIT_ERROR = 'timeout';

/** 요청 하나를 보낸다. 20초 안에 응답이 없으면 요청을 끊고 끊김(`status` 0, `error` 'timeout')으로 돌려준다 */
export async function withTimeLimit<T>(run: (signal: AbortSignal) => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
	const controller = new AbortController();
	let limited = false;
	const timer = setTimeout(() => {
		limited = true;
		controller.abort();
	}, REQUEST_TIME_LIMIT_MS);
	try {
		return await run(controller.signal);
	} catch (e) {
		if (limited) return { ok: false, status: 0, error: TIME_LIMIT_ERROR, retryAfter: null };
		throw e;
	} finally {
		clearTimeout(timer);
	}
}
