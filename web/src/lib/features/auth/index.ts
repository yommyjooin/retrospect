// features/auth: 다른 기능과 routes가 쓰는 이름만 여기서 내보낸다(web-client.md 2-1).
export { startSession } from './session';
export { messages as authMessages } from './messages';
export { screenViewed } from './screen-view';
// 방문 분석 비콘(#671, #787): 허용 목록 밖으로 클라이언트 이동하지 않게 하는 훅(루트 레이아웃이 beforeNavigate에 건다)과 웹 첫 주소의 신호.
export {
	beaconLoaded,
	carryNoticeToNewDocument,
	guardNavigation,
	leaveToNewDocument,
	noteNavigation,
	signalFirstAddressShown,
	willOpenNewDocument,
	takeCarriedNotice
} from '#lib/platform/analytics.js';
export {
	auth,
	checkSession,
	recheckSession,
	awaitRunningCheck,
	isCheckRunning,
	settleSession,
	markLoggedOut,
	sessionEpoch,
	authGeneration,
	loginTicket,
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
export { followLeftLogout, followRequestLogout, leavingForFirstAddress, markScreen, needsLogin, noteScreenChange, setYardLogout } from './after-logout';
export { authMethods, loadAuthMethods } from './auth-methods.svelte';
export { accountMoved, bindAccount, fillAccount, followAccount, knownAccount, settleKnownAccount, leavingForAccount, releaseDeferredToast, setLeavingForAccount } from './account-changed';
export { onLogin, onLogout } from './events';
export type { LoginFrom } from './events';
export { FacePicker } from './faces';
export type { FaceView } from './faces';
export { fetchIconCandidates } from './login';
export type { IconCandidatesResult } from './login';
export { default as LoginSheet } from './LoginSheet.svelte';
export { default as Landing } from './Landing.svelte';
export { loginNoticeText, showLoginNotice } from './landing';
export { readLoginMark } from './login-mark';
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
