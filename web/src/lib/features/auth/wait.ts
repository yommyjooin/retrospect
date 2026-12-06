// 429 Retry-After로 기다림 종류 고르기(web-client-ui.md 3-3, flow-01-entry.md "429를 화면에 나누는 규칙").
// 계약을 바꾸지 않고 길이로 짐작한다(12-05 결정).

export type WaitKind = 'short' | 'hour' | 'day' | 'locked';

/** "메서드 경로" 문자열. 받기(보내기) 요청과 확인 요청을 나눈다. */
export type WaitEndpoint =
	| 'POST /auth/otp/request'
	| 'POST /me/delete/otp'
	| 'POST /auth/otp/verify'
	| 'POST /me/delete';

const CONFIRM: readonly WaitEndpoint[] = ['POST /auth/otp/verify', 'POST /me/delete'];

/** 헤더를 못 읽었을 때 짧은 기다림으로 보는 길이(다시 받기 간격과 같다, web-client-ui.md 3-3 추천). */
export const FALLBACK_WAIT_SEC = 60;

/**
 * @param retryAfterSeconds `Retry-After` 초. 헤더가 없거나 숫자가 아니면 null·NaN.
 */
export function waitKind(endpoint: WaitEndpoint, retryAfterSeconds: number | null): WaitKind {
	if (CONFIRM.includes(endpoint)) return 'locked';
	if (retryAfterSeconds === null || !Number.isFinite(retryAfterSeconds)) return 'short';
	if (retryAfterSeconds <= 60) return 'short';
	if (retryAfterSeconds <= 3600) return 'hour';
	return 'day';
}
