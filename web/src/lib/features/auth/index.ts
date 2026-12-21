// features/auth: 다른 기능과 routes가 쓰는 이름만 여기서 내보낸다(web-client.md 2-1).
export { startSession } from './session';
export { messages as authMessages } from './messages';
export { screenViewed } from './screen-view';
export {
	auth,
	checkSession,
	recheckSession,
	settleSession,
	markLoggedOut,
	sessionEpoch,
	authGeneration,
	markNickname,
	markIcon,
	markIconChangeable,
	markNicknameChangeable,
	refreshProfile,
	markSessionEnded,
	logout,
	watchSessionChanges,
	SESSION_CHECK_TIMEOUT_MS
} from './state.svelte';
export type { AuthStatus, LoginMethod } from './state.svelte';
export { authMethods, loadAuthMethods } from './auth-methods.svelte';
export { onLogin, onLogout } from './events';
export { FacePicker } from './faces';
export type { FaceView } from './faces';
export { fetchIconCandidates } from './login';
export type { IconCandidatesResult } from './login';
export { default as LoginSheet } from './LoginSheet.svelte';
export { default as Landing } from './Landing.svelte';
export { showLoginNotice } from './landing';
export { waitKind, waitLength, FALLBACK_WAIT_SEC, SHORT_WAIT_MAX_SEC } from './wait';
export type { WaitKind } from './wait';
export { clampNickname, NICKNAME_MAX } from './nickname';
export { canAutoVerify, expiredLine, otpDigits, OTP_LENGTH } from './otp';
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
	takeKakaoRootHandoff,
	takeKakaoHandoff,
	hasKakaoLeaveHandoff,
	hasKakaoLoginDone,
	takeKakaoLoginHandoff
} from './kakao';
export type { KakaoAction, KakaoLoginOutcome, KakaoParams, KakaoReturnInfo } from './kakao';
