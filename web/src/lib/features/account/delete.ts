// 계정 삭제 요청(계약 accounts-delete.md: GET /me/delete/preview, POST /me/delete/otp, POST /me/delete).
// 화면이 고르기 쉬운 결과로 바꾼다. 인증번호는 요청 본문으로만 보낸다(web-client-auth.md 2-6).
// 미리 보기의 answer_count는 화면 모델에 넣지 않는다(정함 12-06 6차: 내 답의 개수를 숫자로 보이지 않는다).
import {
	send,
	type CurrentUserWire,
	type DeleteCodeSentWire,
	type DeletePreviewWire,
	type AccountBinding
} from '#lib/api/index.js';
import { formatMaskedPhone } from './maskedPhone';
import { FALLBACK_WAIT_SEC, startSession, waitKind, type WaitKind } from '#lib/features/auth/index.js';

export interface DeletePreview {
	readonly seasonsToDelete: readonly { id: string; title: string }[];
	readonly seasonsToKeep: readonly { id: string; title: string }[];
	/** 로그인 방법(GET /auth/me user.login_method). 카카오 계정은 문자 인증 대신 카카오로 다시 확인한다(flows 12절, #30) */
	readonly loginMethod: 'phone' | 'kakao';
	/** 가린 번호(GET /auth/me user.phone). 인증번호 화면 상황 문구에만 쓴다. 카카오 계정은 null */
	readonly maskedPhone: string | null;
}

export type PreviewResult =
	| { kind: 'ok'; value: DeletePreview }
	| { kind: 'unauthorized' }
	| { kind: 'failed'; offline: boolean };

export async function loadPreview(): Promise<PreviewResult> {
	const api = await startSession();
	const [res, me] = await Promise.all([
		send<DeletePreviewWire>(api, 'GET', '/me/delete/preview'),
		send<CurrentUserWire>(api, 'GET', '/auth/me')
	]);
	if (res.status === 401 || me.status === 401) return { kind: 'unauthorized' };
	if (!res.ok || !me.ok) return { kind: 'failed', offline: res.status === 0 || me.status === 0 };
	return {
		kind: 'ok',
		value: {
			seasonsToDelete: res.data.seasons_to_delete.map((s) => ({ id: s.id, title: s.title })),
			seasonsToKeep: res.data.seasons_to_keep.map((s) => ({ id: s.id, title: s.title })),
			// 값이 없으면(옛 응답) 번호 계정으로 본다
			loginMethod: me.data.user.login_method === 'kakao' ? 'kakao' : 'phone',
			// 서버 값(+8210****5678)을 화면 모양(010-****-5678)으로. 모양이 다르면 null(번호가 든 문장을 보이지 않는다, #399)
			maskedPhone: formatMaskedPhone(me.data.user.phone, '*')
		}
	};
}

export type Wait = { kind: WaitKind; seconds: number };

export type CodeResult =
	| { kind: 'sent'; expiresIn: number; resendAfter: number }
	/** 503: 문자를 보내지 못했을 수 있다. 그래도 인증번호 화면으로(12-06 12차). 화면이 3:00·60초를 센다 */
	| { kind: 'unsent' }
	| { kind: 'wait'; wait: Wait }
	| { kind: 'unauthorized' }
	| { kind: 'offline' }
	| { kind: 'failed' };

/** 503일 때 화면이 세는 길이(계약 auth와 같은 180초). 다시 받기 간격 60초는 화면이 쓰지 않는다(12-11 #290) */
export const CODE_EXPIRES_SEC = 180;

export async function requestDeleteCode(account: AccountBinding): Promise<CodeResult> {
	const api = await startSession();
	const res = await send<DeleteCodeSentWire>(api, 'POST', '/me/delete/otp', { account });
	if (res.ok) return { kind: 'sent', expiresIn: res.data.expires_in, resendAfter: res.data.resend_after };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 429) {
		return {
			kind: 'wait',
			wait: { kind: waitKind('POST /me/delete/otp', res.retryAfter), seconds: res.retryAfter ?? FALLBACK_WAIT_SEC }
		};
	}
	if (res.status === 503) return { kind: 'unsent' };
	return { kind: 'failed' };
}

export type ConfirmResult =
	/** 204, 또는 이미 지워져 401(다시 확인 때, flows 12 분기표) */
	| { kind: 'deleted' }
	/** 거절(409 account_changed) 뒤 세션 확인이 401이다(#755). 지워진 것이 아니다: 웹 첫 주소, 토스트 없음 */
	| { kind: 'unauthorized' }
	| { kind: 'invalid_code' }
	| { kind: 'wait'; wait: Wait }
	/** 503: 아무것도 지워지지 않았다. "다시 확인"(12-07) */
	| { kind: 'unavailable' }
	| { kind: 'offline' }
	| { kind: 'failed' };

export async function confirmDelete(code: string, account: AccountBinding): Promise<ConfirmResult> {
	const api = await startSession();
	const res = await send(api, 'POST', '/me/delete', { body: { code }, account });
	if (!res.ok && res.status === 401 && res.error === 'account_changed') return { kind: 'unauthorized' };
	if (res.ok || res.status === 401) return { kind: 'deleted' };
	if (res.status === 0) return { kind: 'offline' };
	if (res.status === 429) {
		return {
			kind: 'wait',
			wait: { kind: waitKind('POST /me/delete', res.retryAfter), seconds: res.retryAfter ?? FALLBACK_WAIT_SEC }
		};
	}
	if (res.error === 'invalid_code') return { kind: 'invalid_code' };
	if (res.status === 503) return { kind: 'unavailable' };
	return { kind: 'failed' };
}
