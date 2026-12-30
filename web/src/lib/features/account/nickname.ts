// 닉네임 바꾸기 요청(계약 answers.md: PUT /me/nickname, POST /me/nickname-suggestions). 프로필 읽기는 profile.ts.
// 화면이 고르기 쉬운 결과로 바꾼다. 같은 글자(200, 바뀐 것 없음)·변경권 없음·겹침은 서버가 가른다(검사 순서 계약 answers).
import {
	send,
	type ApiResult,
	type NicknameSuggestionsWire,
	type SavedNicknameWire,
	type AccountBinding
} from '#lib/api/index.js';
import { authGeneration, startSession } from '#lib/features/auth/index.js';

export type ChangeResult =
	| { kind: 'ok'; nickname: string; changeable: boolean; sentAt: number }
	/** 400: 막는 글자·이름(이유를 구분하지 않는다) */
	| { kind: 'invalid' }
	/** 409 nickname_taken: 다른 사람이 쓰거나 잡아 둔 이름 */
	| { kind: 'taken' }
	/** 409 nickname_change_unavailable: 변경권이 없다(다른 기기에서 이미 바꿈, #487 12-17) */
	| { kind: 'unavailable' }
	/** 409 profile_required: 닉네임 짓기 전 */
	| { kind: 'profile_required' }
	| { kind: 'unauthorized' }
	/** 503·시간 초과·끊김·그 밖 */
	| { kind: 'failed' };

/** PUT /me/nickname. 닉네임은 칸 값 그대로 보낸다(정리는 서버가 한다) */
export async function changeNickname(nickname: string, account: AccountBinding): Promise<ChangeResult> {
	const api = await startSession();
	const sentAt = authGeneration();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 20_000);
	try {
		const res = await send<SavedNicknameWire>(api, 'PUT', '/me/nickname', {
			body: { nickname },
			signal: controller.signal,
			account
		});
		return toChangeResult(res, sentAt);
	} catch (error) {
		if (controller.signal.aborted) return { kind: 'failed' };
		throw error;
	} finally {
		clearTimeout(timer);
	}
}

function toChangeResult(res: ApiResult<SavedNicknameWire>, sentAt: number): ChangeResult {
	if (res.ok) return { kind: 'ok', nickname: res.data.nickname, changeable: res.data.nickname_changeable, sentAt };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 400) return { kind: 'invalid' };
	if (res.status === 409) {
		if (res.error === 'nickname_taken') return { kind: 'taken' };
		if (res.error === 'nickname_change_unavailable') return { kind: 'unavailable' };
		if (res.error === 'profile_required') return { kind: 'profile_required' };
	}
	return { kind: 'failed' };
}

/** POST /me/nickname-suggestions: 겹친 이름의 제안. 0개·429·실패는 모두 빈 목록(칩 자리 없음, 4-B) */
export async function suggestNicknames(nickname: string, account: AccountBinding): Promise<string[]> {
	const api = await startSession();
	const res = await send<NicknameSuggestionsWire>(api, 'POST', '/me/nickname-suggestions', {
		body: { nickname },
		account
	});
	return res.ok ? res.data.suggestions : [];
}
