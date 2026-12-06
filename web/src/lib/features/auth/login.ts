// 문자 인증번호 로그인과 닉네임 저장 요청(계약 auth, answers "닉네임"). 화면이 고르기 쉬운 결과로 바꾼다.
// 번호·인증번호는 요청 본문으로만 보낸다. 주소·콘솔·기기 저장소에 남기지 않는다(web-client-auth.md 2-6).
import { send, type LoginCodeSentWire, type LoginResultWire, type SavedNicknameWire } from '#lib/api/index.js';
import { startSession } from './session';
import { FALLBACK_WAIT_SEC, waitKind, type WaitKind } from './wait';

export type Wait = { kind: WaitKind; seconds: number };

export type RequestCodeResult =
	| { kind: 'sent'; expiresIn: number; resendAfter: number }
	| { kind: 'invalid_phone' }
	| { kind: 'wait'; wait: Wait }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type VerifyCodeResult =
	| { kind: 'ok'; userId: string; isNewUser: boolean }
	| { kind: 'invalid_code' }
	| { kind: 'invalid_phone' }
	| { kind: 'wait'; wait: Wait }
	| { kind: 'offline' }
	| { kind: 'failed' };

export type SaveNicknameResult =
	| { kind: 'ok'; nickname: string }
	| { kind: 'invalid' }
	| { kind: 'taken' }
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

/** PUT /me/nickname */
export async function saveNickname(nickname: string): Promise<SaveNicknameResult> {
	const api = await startSession();
	const res = await send<SavedNicknameWire>(api, 'PUT', '/me/nickname', { body: { nickname } });
	if (res.ok) return { kind: 'ok', nickname: res.data.nickname };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.error === 'nickname_taken') return { kind: 'taken' };
	if (res.error === 'invalid_nickname' || res.error === 'invalid_body') return { kind: 'invalid' };
	return { kind: 'failed' };
}

/** 화면의 상황 문구용 가린 번호: 010-****-5678(frontend.md 3절 예외). 숫자만 받는다 */
export function maskPhone(digits: string): string {
	if (digits.length < 7) return '';
	return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}
