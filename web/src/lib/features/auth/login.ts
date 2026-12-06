// 문자 인증번호 로그인과 처음 짓기 요청(계약 auth, answers "사람 아이콘"·POST /me/icon-candidates·POST /me/profile).
// 화면이 고르기 쉬운 결과로 바꾼다. 처음 짓기에 PUT /me/nickname을 쓰지 않는다(닉네임 없는 계정에는 409 profile_required).
// 번호·인증번호는 요청 본문으로만 보낸다. 주소·콘솔·기기 저장소에 남기지 않는다(web-client-auth.md 2-6).
import {
	send,
	type IconCandidatesWire,
	type IconWire,
	type LoginCodeSentWire,
	type LoginResultWire,
	type SavedProfileWire
} from '#lib/api/index.js';
import { isPersonIcon } from '#lib/scene/index.js';
import { startSession } from './session';
import { FALLBACK_WAIT_SEC, waitKind, type WaitKind } from './wait';

export type Wait = { kind: WaitKind; seconds: number };

export type RequestCodeResult =
	| { kind: 'sent'; expiresIn: number; resendAfter: number }
	| { kind: 'invalid_phone' }
	| { kind: 'wait'; wait: Wait }
	/** 503 unavailable: 문자를 보내지 못했다(12-06 8차 21, 화면 흐름은 #117) */
	| { kind: 'unavailable' }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type VerifyCodeResult =
	| { kind: 'ok'; userId: string; isNewUser: boolean }
	| { kind: 'invalid_code' }
	| { kind: 'invalid_phone' }
	| { kind: 'wait'; wait: Wait }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type IconCandidatesResult =
	/** 서버가 뽑은 후보(최대 8개, 0개일 수 있다) */
	| { kind: 'ok'; candidates: IconWire[] }
	/** 429: Retry-After 초 동안 쉰다(헤더가 없으면 60초) */
	| { kind: 'wait'; seconds: number }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type SaveProfileResult =
	/** 201(처음 지음) 또는 200(같은 값으로 이미 지음). 응답 값이 계정의 값이다 */
	| { kind: 'ok'; nickname: string; icon: IconWire }
	/** 400 invalid_nickname·invalid_body */
	| { kind: 'invalid' }
	/** 409 nickname_taken: 얼굴은 그대로 */
	| { kind: 'taken' }
	/** 409 icon_taken: 그 얼굴을 다른 사람이 먼저 가져갔다. 닉네임도 저장되지 않았다 */
	| { kind: 'icon_taken' }
	/** 400 invalid_icon: 웹 잘못. 임시 저장을 지우고 후보를 다시 받는다 */
	| { kind: 'invalid_icon' }
	/** 409 profile_exists: 다른 기기에서 이미 지었다 */
	| { kind: 'exists' }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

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

/** POST /auth/otp/verify. 성공하면 서버가 세션 쿠키를 준다. 본문의 token은 읽지 않는다 */
export async function verifyCode(phone: string, code: string): Promise<VerifyCodeResult> {
	const api = await startSession();
	const res = await send<LoginResultWire>(api, 'POST', '/auth/otp/verify', { body: { phone, code } });
	if (res.ok) return { kind: 'ok', userId: res.data.user.id, isNewUser: res.data.is_new_user };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 429) return { kind: 'wait', wait: waitOf('POST /auth/otp/verify', res.retryAfter) };
	if (res.error === 'invalid_code') return { kind: 'invalid_code' };
	if (res.error === 'invalid_phone') return { kind: 'invalid_phone' };
	return { kind: 'failed' };
}

/** POST /me/icon-candidates: 서버가 안 쓰인 얼굴에서 뽑은 후보. 웹은 아이콘을 뽑지 않는다(web-client-scene.md 3-3) */
export async function fetchIconCandidates(): Promise<IconCandidatesResult> {
	const api = await startSession();
	const res = await send<IconCandidatesWire>(api, 'POST', '/me/icon-candidates');
	if (res.ok) {
		const list: unknown[] = Array.isArray(res.data.candidates) ? res.data.candidates : [];
		return { kind: 'ok', candidates: list.filter(isPersonIcon).map((c) => ({ ...c })) };
	}
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 429) return { kind: 'wait', seconds: Math.max(1, Math.ceil(res.retryAfter ?? FALLBACK_WAIT_SEC)) };
	return { kind: 'failed' };
}

/** POST /me/profile: 처음 짓기. 닉네임과 보인 얼굴(서버가 준 9개 값 그대로)을 한 요청으로 */
export async function saveProfile(nickname: string, icon: IconWire): Promise<SaveProfileResult> {
	const api = await startSession();
	const res = await send<SavedProfileWire>(api, 'POST', '/me/profile', { body: { nickname, icon } });
	if (res.ok) return { kind: 'ok', nickname: res.data.nickname, icon: res.data.icon };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	switch (res.error) {
		case 'nickname_taken':
			return { kind: 'taken' };
		case 'icon_taken':
			return { kind: 'icon_taken' };
		case 'invalid_icon':
			return { kind: 'invalid_icon' };
		case 'profile_exists':
			return { kind: 'exists' };
		case 'invalid_nickname':
		case 'invalid_body':
			return { kind: 'invalid' };
		default:
			return { kind: 'failed' };
	}
}

/** 화면의 상황 문구용 가린 번호: 010-****-5678(frontend.md 3절 예외). 숫자만 받는다 */
export function maskPhone(digits: string): string {
	if (digits.length < 7) return '';
	return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}
