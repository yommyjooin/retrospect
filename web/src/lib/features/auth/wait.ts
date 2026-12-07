// 429 Retry-After로 기다림 종류 고르기(web-client-ui.md 3-3, flow-01-entry.md "429를 화면에 나누는 규칙").
// 계약을 바꾸지 않고 길이로 짐작한다(12-05 결정). 길이 말은 12-06 8차·9차(시안 waitLen).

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

/** 짧은 기다림의 끝(이 초 이하면 남은 시간을 버튼에 세고, 넘으면 길이 말 문장). 받기 17/18, 얼굴 후보 47/48 */
export const SHORT_WAIT_MAX_SEC = 60;

/**
 * @param retryAfterSeconds `Retry-After` 초. 헤더가 없거나 숫자가 아니면 null·NaN.
 */
export function waitKind(endpoint: WaitEndpoint, retryAfterSeconds: number | null): WaitKind {
	if (CONFIRM.includes(endpoint)) return 'locked';
	if (retryAfterSeconds === null || !Number.isFinite(retryAfterSeconds)) return 'short';
	if (retryAfterSeconds <= SHORT_WAIT_MAX_SEC) return 'short';
	if (retryAfterSeconds <= 3600) return 'hour';
	return 'day';
}

/**
 * 기다림 길이 말(시안 waitLen, 12-06 8차 18·9차 19·20). 시각은 쓰지 않는다.
 * - 잠금이 아니고 3601초 이상: 시간 단위로 올려 "{N}시간쯤"(2–24).
 * - 그 밖(받기 61–3600초, 잠금): 5분 단위로 올려 "{N}분쯤"(5–60). 올린 값이 60분이면 "1시간쯤".
 */
export function waitLength(seconds: number, locked: boolean): string {
	const sec = Math.max(1, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
	if (!locked && sec > 3600) return `${Math.min(24, Math.max(2, Math.ceil(sec / 3600)))}시간쯤`;
	const m = Math.min(60, Math.max(5, Math.ceil(sec / 300) * 5));
	return m === 60 ? '1시간쯤' : `${m}분쯤`;
}
