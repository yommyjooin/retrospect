// 문자 인증번호 로그인과 처음 닉네임 짓기 요청(계약 auth, answers "사람 아이콘"·`/me/profile`·`/me/icon-candidates`, #76 2a).
// 화면이 고르기 쉬운 결과로 바꾼다. 처음 짓기는 POST /me/profile(닉네임 + 아이콘 한 요청)이다. PUT /me/nickname은 쓰지 않는다
// (닉네임 없는 계정에는 409 profile_required, 바꾸기 전용).
// 번호·인증번호는 요청 본문으로만 보낸다. 주소·콘솔·기기 저장소에 남기지 않는다(web-client-auth.md 2-6).
import {
	send,
	type AuthUserWire,
	type IconCandidatesWire,
	type IconWire,
	type LoginCodeSentWire,
	type SavedProfileWire,
	type WebLoginResultWire,
	type AccountBinding
} from '#lib/api/index.js';
import { isPersonIcon } from '#lib/scene/index.js';
import { authGeneration } from './state.svelte';
import { startSession } from './session';
import { FALLBACK_WAIT_SEC, waitKind, type WaitKind } from './wait';

export type Wait = { kind: WaitKind; seconds: number };

export type RequestCodeResult =
	| { kind: 'sent'; expiresIn: number; resendAfter: number }
	| { kind: 'invalid_phone' }
	| { kind: 'wait'; wait: Wait }
	/** 503 unavailable: 문자를 보내지 못했다(12-06 12차 21: 인증번호 화면으로 넘어간다, #188) */
	| { kind: 'unavailable' }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type VerifyCodeResult =
	| { kind: 'ok'; user: AuthUserWire; isNewUser: boolean }
	| { kind: 'invalid_code' }
	| { kind: 'invalid_phone' }
	| { kind: 'wait'; wait: Wait }
	/** 503 unavailable: 인증번호를 확인하지 못했다(12-07 1차 50, "다시 확인", #188) */
	| { kind: 'unavailable' }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type SaveProfileResult =
	| { kind: 'ok'; nickname: string; icon: IconWire; sentAt: number }
	/** 닉네임 칸 오류: 빈 값·막힌 이름(400 invalid_nickname·invalid_body) */
	| { kind: 'invalid' }
	/** 409 nickname_taken: 닉네임 칸 오류, 얼굴은 그대로 */
	| { kind: 'taken' }
	/** 409 icon_taken: 그 얼굴을 다른 사람이 먼저 가져감. 아무것도 저장되지 않았다 */
	| { kind: 'icon_taken' }
	/** 400 invalid_icon: 웹이 보낸 아이콘이 계약 밖(후보를 다시 받는다) */
	| { kind: 'invalid_icon' }
	/** 409 profile_exists: 다른 기기에서 이미 지었다 */
	| { kind: 'exists' }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type IconCandidatesResult =
	| { kind: 'ok'; candidates: IconWire[] }
	/** 429: 다른 얼굴을 쉰다. seconds는 Retry-After(없으면 기본값) */
	| { kind: 'wait'; seconds: number }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

/** 계정 모양 세 칸만 옮긴다(본문의 다른 값, 예: token은 싣지 않는다) */
export function pickUser(u: AuthUserWire): AuthUserWire {
	return { id: u.id, phone: u.phone, login_method: u.login_method };
}

const waitOf = (endpoint: 'POST /auth/otp/request' | 'POST /auth/otp/verify', retryAfter: number | null): Wait => ({
	kind: waitKind(endpoint, retryAfter),
	seconds: retryAfter ?? FALLBACK_WAIT_SEC
});

/** POST /auth/otp/request. phone은 숫자만(phoneToSend) */
export async function requestCode(phone: string): Promise<RequestCodeResult> {
	const api = await startSession();
	const res = await send<LoginCodeSentWire>(api, 'POST', '/auth/otp/request', { body: { phone } });
	if (res.ok) return { kind: 'sent', expiresIn: res.data.expires_in, resendAfter: res.data.resend_after };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 429) return { kind: 'wait', wait: waitOf('POST /auth/otp/request', res.retryAfter) };
	if (res.error === 'invalid_phone') return { kind: 'invalid_phone' };
	if (res.status === 503) return { kind: 'unavailable' };
	return { kind: 'failed' };
}

/**
 * POST /auth/otp/verify. 웹 요청(X-Client: web)이라 서버는 본문에 token 없이(WebLoginResult) __Host-session 쿠키를 준다
 * (계약 auth "웹 세션"). 웹은 token을 기대하지도 읽지도 저장하지도 않는다. 본문에서 user.id·is_new_user만 쓴다.
 * 예정: 앱(Bearer, LoginResult의 token을 platform.session에 넣기)은 앱 플랫폼 작업(로드맵 9)이 더한다.
 */
export async function verifyCode(phone: string, code: string): Promise<VerifyCodeResult> {
	const api = await startSession();
	const res = await send<WebLoginResultWire>(api, 'POST', '/auth/otp/verify', { body: { phone, code } });
	if (res.ok) return { kind: 'ok', user: pickUser(res.data.user), isNewUser: res.data.is_new_user };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 429) return { kind: 'wait', wait: waitOf('POST /auth/otp/verify', res.retryAfter) };
	if (res.error === 'invalid_code') return { kind: 'invalid_code' };
	if (res.error === 'invalid_phone') return { kind: 'invalid_phone' };
	if (res.status === 503) return { kind: 'unavailable' };
	return { kind: 'failed' };
}

/** POST /me/icon-candidates: 서버가 안 쓰인 아이콘 최대 8개를 준다(웹은 뽑지 않는다, 12-06) */
export async function fetchIconCandidates(account: AccountBinding): Promise<IconCandidatesResult> {
	const api = await startSession();
	const res = await send<IconCandidatesWire>(api, 'POST', '/me/icon-candidates', { account });
	if (res.ok) {
		// 계약 밖 값(9개 키·범위)은 버린다. 남는 것이 없으면 빈 목록(처음 실패와 같다)
		const list: unknown[] = Array.isArray(res.data.candidates) ? res.data.candidates : [];
		return { kind: 'ok', candidates: list.filter(isPersonIcon).map((c) => ({ ...c })) };
	}
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 429) return { kind: 'wait', seconds: res.retryAfter ?? FALLBACK_WAIT_SEC };
	return { kind: 'failed' };
}

/** POST /me/profile: 처음 짓기. 닉네임과 보던 얼굴(9개 키 그대로)을 한 요청으로. 201·200이 성공 */
export async function saveProfile(nickname: string, icon: IconWire, account: AccountBinding): Promise<SaveProfileResult> {
	const api = await startSession();
	const body = {
		nickname,
		icon: {
			skin: icon.skin,
			hair_style: icon.hair_style,
			hair_color: icon.hair_color,
			headwear: icon.headwear,
			headwear_color: icon.headwear_color,
			accessory: icon.accessory,
			accessory_color: icon.accessory_color,
			outfit_color: icon.outfit_color,
			scarf_color: icon.scarf_color
		}
	};
	const sentAt = authGeneration();
	const res = await send<SavedProfileWire>(api, 'POST', '/me/profile', { body, account });
	if (res.ok) return { kind: 'ok', nickname: res.data.nickname, icon: res.data.icon, sentAt };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	switch (res.error) {
		case 'nickname_taken':
			return { kind: 'taken' };
		case 'invalid_nickname':
		case 'invalid_body':
			return { kind: 'invalid' };
		case 'icon_taken':
			return { kind: 'icon_taken' };
		case 'invalid_icon':
			return { kind: 'invalid_icon' };
		case 'profile_exists':
			return { kind: 'exists' };
		default:
			return { kind: 'failed' };
	}
}

/** 화면의 상황 문구용 가린 번호: 010-****-5678(frontend.md 3절 예외). 숫자만 받는다 */
export function maskPhone(digits: string): string {
	if (digits.length < 7) return '';
	return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}
