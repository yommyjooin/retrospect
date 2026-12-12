// 닉네임 바꾸기 요청(계약 answers.md: GET /me/profile, PUT /me/nickname, POST /me/nickname-suggestions).
// 화면이 고르기 쉬운 결과로 바꾼다. 화면은 보내기 전에 세 종류(모양만 바꾸기·되돌리기·센 바꾸기)를 가르지 않는다. 서버가 가른다.
import {
	send,
	type ApiResult,
	type MyProfileWire,
	type NicknameSuggestionsWire,
	type SavedNicknameWire
} from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';

export type ProfileResult =
	| {
			kind: 'ok';
			/** 짓기 전이면 null */
			nickname: string | null;
			/** 바꾸기 잠김이 끝나는 시각(ISO). 바꿀 수 있으면 null */
			changeableAt: string | null;
	  }
	| { kind: 'unauthorized' }
	| { kind: 'failed' };

/** GET /me/profile. 열 때와 바꾼 뒤 상태를 맞출 때 부른다 */
export async function loadProfile(): Promise<ProfileResult> {
	const api = await startSession();
	const res = await send<MyProfileWire>(api, 'GET', '/me/profile');
	if (res.ok) {
		const named = res.data.nickname !== null && res.data.icon !== null;
		return {
			kind: 'ok',
			nickname: named ? res.data.nickname : null,
			changeableAt: res.data.nickname_changeable_at
		};
	}
	if (res.status === 401) return { kind: 'unauthorized' };
	return { kind: 'failed' };
}

export type ChangeResult =
	| { kind: 'ok'; nickname: string }
	/** 400: 막는 글자·이름(이유를 구분하지 않는다) */
	| { kind: 'invalid' }
	/** 409 nickname_taken: 다른 사람이 쓰거나 잡아 둔 이름 */
	| { kind: 'taken' }
	/** 409 nickname_change_too_soon */
	| { kind: 'too_soon' }
	/** 409 profile_required: 닉네임 짓기 전 */
	| { kind: 'profile_required' }
	| { kind: 'unauthorized' }
	/** 503·시간 초과·끊김·그 밖 */
	| { kind: 'failed' };

/** PUT /me/nickname. 닉네임은 칸 값 그대로 보낸다(정리는 서버가 한다) */
export async function changeNickname(nickname: string): Promise<ChangeResult> {
	const api = await startSession();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 20_000);
	try {
		const res = await send<SavedNicknameWire>(api, 'PUT', '/me/nickname', {
			body: { nickname },
			signal: controller.signal
		});
		return toChangeResult(res);
	} catch (error) {
		if (controller.signal.aborted) return { kind: 'failed' };
		throw error;
	} finally {
		clearTimeout(timer);
	}
}

function toChangeResult(res: ApiResult<SavedNicknameWire>): ChangeResult {
	if (res.ok) return { kind: 'ok', nickname: res.data.nickname };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.status === 400) return { kind: 'invalid' };
	if (res.status === 409) {
		if (res.error === 'nickname_taken') return { kind: 'taken' };
		if (res.error === 'nickname_change_too_soon') return { kind: 'too_soon' };
		if (res.error === 'profile_required') return { kind: 'profile_required' };
	}
	return { kind: 'failed' };
}

/** POST /me/nickname-suggestions: 겹친 이름의 제안. 0개·429·실패는 모두 빈 목록(칩 자리 없음, 4-B) */
export async function suggestNicknames(nickname: string): Promise<string[]> {
	const api = await startSession();
	const res = await send<NicknameSuggestionsWire>(api, 'POST', '/me/nickname-suggestions', {
		body: { nickname }
	});
	return res.ok ? res.data.suggestions : [];
}

/**
 * 잠김 한 줄의 {때}(flows 12 "제목 아래 한 줄", PM 12-12): 기기 시간대로 "1월 9일 오후 4시".
 * 정시에서 1초(밀리초)라도 넘으면 다음 정시로 올린다. 자정은 "오전 12시", 정오는 "오후 12시". 해는 보이지 않는다.
 */
export function formatWhen(iso: string): string {
	const d = new Date(iso);
	if (d.getMinutes() !== 0 || d.getSeconds() !== 0 || d.getMilliseconds() !== 0) {
		d.setMinutes(0, 0, 0);
		d.setHours(d.getHours() + 1);
	}
	const h = d.getHours();
	const hour12 = h % 12 === 0 ? 12 : h % 12;
	return `${d.getMonth() + 1}월 ${d.getDate()}일 ${h < 12 ? '오전' : '오후'} ${hour12}시`;
}
