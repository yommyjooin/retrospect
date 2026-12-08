// features/auth: 다른 기능과 routes가 쓰는 이름만 여기서 내보낸다(web-client.md 2-1).
export { startSession } from './session';
export {
	auth,
	checkSession,
	recheckSession,
	markLoggedOut,
	markAccountDeleted,
	logout,
	watchSessionChanges
} from './state.svelte';
export type { AuthStatus, LoginMethod } from './state.svelte';
export { onLogin, onLogout } from './events';
export { default as LoginSheet } from './LoginSheet.svelte';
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
	takeKakaoHandoff
} from './kakao';
export type { KakaoAction, KakaoLoginOutcome, KakaoParams, KakaoReturnInfo } from './kakao';
