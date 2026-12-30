// 연출 본 기록(계약 answers POST /invites/{code}/reveal-seen, #76 3덩어리 #181, #190).
// 연출을 연 순간 한 번 보낸다. 연출 다시 보기는 보내지 않는다(흐름 03 화면이 부른다).
import type { AccountBinding } from './account';
import type { ApiClient } from './client';
import { send } from './result';
import type { RevealSeenResultWire } from './wire';

export type RevealSeenResult =
	/** 기록됨. 처음(201)이든 이미 있었든(200) 같다. 시각은 처음 기록한 값(UTC ISO) */
	| { readonly ok: true; readonly seenAt: string }
	| {
			readonly ok: false;
			/**
			 * - `not_revealed`: 공개 전(409)
			 * - `not_participant`: 볼 수 있는 계정이 아님(403 not_participant)
			 * - `unauthorized`: 로그인 필요(401)
			 * - `not_found`: 모르는 초대 코드(404)
			 * - `failed`: 끊김, 서버 오류, 그 밖의 거절(CSRF 403 forbidden 등)
			 */
			readonly reason: 'not_revealed' | 'not_participant' | 'unauthorized' | 'not_found' | 'failed';
	  };

/** POST /invites/{code}/reveal-seen. 던지지 않는다. 요청 본문은 보내지 않는다(계약: 서버가 보지 않음) */
export async function recordRevealSeen(client: ApiClient, code: string, account: AccountBinding): Promise<RevealSeenResult> {
	const res = await send<RevealSeenResultWire>(client, 'POST', '/invites/{code}/reveal-seen', { params: { code }, quietRefusal: true, account });
	if (res.ok) return { ok: true, seenAt: res.data.reveal_seen_at };
	if (res.status === 409 && res.error === 'not_revealed') return { ok: false, reason: 'not_revealed' };
	if (res.status === 403 && res.error === 'not_participant') return { ok: false, reason: 'not_participant' };
	if (res.status === 401) return { ok: false, reason: 'unauthorized' };
	if (res.status === 404) return { ok: false, reason: 'not_found' };
	return { ok: false, reason: 'failed' };
}
