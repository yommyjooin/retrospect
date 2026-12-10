// features/auth: 다른 기능과 routes가 쓰는 이름만 여기서 내보낸다(web-client.md 2-1).
export { startSession } from './session';
export { screenViewed } from './screen-view';
export {
	auth,
	checkSession,
	recheckSession,
	markLoggedOut,
	markSessionEnded,
	logout,
	watchSessionChanges
} from './state.svelte';
export type { AuthStatus, LoginMethod } from './state.svelte';
export { onLogin, onLogout } from './events';
export { default as LoginSheet } from './LoginSheet.svelte';
export { waitKind, waitLength, FALLBACK_WAIT_SEC, SHORT_WAIT_MAX_SEC } from './wait';
export type { WaitKind } from './wait';
export { otpDigits, OTP_LENGTH } from './otp';
export {
	KAKAO_RETURN_PATH,
	clearKakaoReturn,
	finishKakaoLogin,
	goKakao,
	kakaoParamsVerdict,
	markKakaoSent,
	peekKakaoReturn,
	readKakaoParams,
	setKakaoHandoff,
	takeKakaoCreateHandoff,
	takeKakaoHandoff
} from './kakao';
export type { KakaoAction, KakaoLoginOutcome, KakaoParams, KakaoReturnInfo } from './kakao';
