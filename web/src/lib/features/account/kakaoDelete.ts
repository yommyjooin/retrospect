// 카카오 계정의 계정 삭제 다시 확인(#30). 계약 accounts-delete "POST /me/delete/kakao", 화면 flows 12절 "카카오 계정의 다시 확인".
// 떠나기: features/auth goKakao({kind:'account_delete'}) → POST /auth/kakao/start {"purpose":"account_delete"} → 카카오.
// 돌아오기: 돌아온 주소(features/auth KAKAO_RETURN_PATH)에서 finishKakaoDelete가 POST /me/delete/kakao를 한 번 보낸다.
// 웹은 state를 저장하거나 비교하지 않는다. 카카오 토큰은 웹에 오지 않는다.
import { AccountBinding, send, type CurrentUserWire, type KakaoDeleteRequestWire } from '#lib/api/index.js';
import {
	clearKakaoReturn,
	kakaoParamsVerdict,
	markSessionEnded,
	markKakaoSent,
	markLoggedOut,
	recheckSession,
	startSession,
	type KakaoParams,
	type KakaoReturnInfo
} from '#lib/features/auth/index.js';

export type KakaoDeleteResult =
	| { kind: 'deleted' }
	| { kind: 'mismatch' }
	| { kind: 'unauthorized' }
	/** 거절(409 account_changed)돼 로그인한 계정이 바뀐 것을 알았다(#755). 지워진 것이 없다. 화면은 이미 시즌 탭으로 가는 중이다 */
	| { kind: 'switched' }
	/** 응답을 못 받았다(끊김, 새로고침이 요청을 끊음): 지워졌는지 모른다 */
	| { kind: 'lost' }
	| { kind: 'failed' };

/** POST /me/delete/kakao. 응답이 10초쯤 걸릴 수 있다(카카오 확인 + 삭제 + 연결 끊기). 화면은 기다림을 보인다 */
export async function deleteWithKakao(body: KakaoDeleteRequestWire, account: string, beforeSend: () => Promise<void>): Promise<KakaoDeleteResult> {
	const api = await startSession();
	// 카카오로 떠나기 전 계정에 묶는다(#755). 돌아온 페이지가 읽는 계정이 아니다
	const res = await send(api, 'POST', '/me/delete/kakao', { body, account: new AccountBinding(account), beforeSend });
	if (res.ok) return { kind: 'deleted' };
	if (res.status === 401) return { kind: 'unauthorized' };
	if (res.error === 'stale_session') return { kind: 'switched' };
	if (res.error === 'kakao_mismatch') return { kind: 'mismatch' };
	if (res.error === 'network') return { kind: 'lost' };
	return { kind: 'failed' };
}

/** 돌아온 주소 처리(계정 삭제)의 결과. to는 시작한 곳(미리 보기) */
export type KakaoDeleteOutcome =
	/** 204: 지워졌다. 로그아웃 상태로 웹 첫 주소 + 끝 토스트(기존 삭제 완료 흐름) */
	| { kind: 'deleted'; to: '/' }
	/**
	 * 401·세션 없음: 이미 지워졌거나 세션이 끝났다 → 웹 첫 주소.
	 * afterSent: 돌아왔을 때 이미 "보냄" 표시가 있었다(보낸 뒤 끊겨 결과를 못 받음 → 새로고침).
	 * 그때만 끝 토스트를 띄운다(flows 12 "보낸 뒤 끊겨 결과를 못 받음", PM 12-09). 보내기 전에 세션이 없던 401은 토스트 없음
	 */
	| { kind: 'gone'; to: '/'; afterSent: boolean }
	/** 미리 보기로 돌아간다. line: 보일 한 문장(없으면 문장 없음: 취소, 새로고침) */
	| { kind: 'back'; to: string; line: 'mismatch' | 'failed' | null }
	/** 로그인한 계정이 바뀌었다(#755): 두 계정 모두 지워지지 않았다. 미리 보기를 열지 않고 시즌 탭으로 간다. 토스트는 거절 처리가 이미 띄웠다 */
	| { kind: 'switched'; to: '/seasons' };

/**
 * 돌아온 주소 처리(동작이 계정 삭제 다시 확인, flows 4절 화면 순서 5-1 → 12절 화면 순서 4).
 * - error=access_denied: 미리 보기, 문장 없음. 그 밖의 error·값이 빠짐: 미리 보기 + "아직 아무것도 지워지지 않았어요."
 * - 이미 한 번 보냈다(새로고침·다시 열기): 다시 보내지 않는다. GET /auth/me로 가른다(flows 12 "보낸 뒤 끊겨 결과를 못 받음"):
 *   세션이 있으면 미리 보기(문장 없음), 401이면 이미 지워짐 → 웹 첫 주소 + 끝 토스트(afterSent),
 *   끊김·503·그 밖은 알 수 없다 → 미리 보기 + "아직 아무것도 지워지지 않았어요."(토스트 없음).
 * - 보내기 직전 탭 저장소에 "보냄"을 둔다.
 */
export async function finishKakaoDelete(params: KakaoParams, info: KakaoReturnInfo): Promise<KakaoDeleteOutcome> {
	const from = info.from;
	if (info.sent) {
		// checkSession은 끝을 돌려주지 않으므로(401·확인 실패·중단, #609) 여기서는 상태 코드를 직접 본다
		const me = await send<CurrentUserWire>(await startSession(), 'GET', '/auth/me');
		await clearKakaoReturn();
		if (me.status === 401) {
			markLoggedOut();
			return { kind: 'gone', to: '/', afterSent: true };
		}
		// 앱 시작의 확인이 끊김·503으로 실패했을 수 있다(상태는 모름 그대로, #609). 미리 보기가 쓸 상태를 다시 묻는다
		// (그래도 실패하면 미리 보기는 자기 "불러오지 못함" 줄과 다시 시도하기를 보인다. 토스트는 없다)
		await recheckSession();
		return { kind: 'back', to: from, line: me.ok ? null : 'failed' };
	}
	const verdict = kakaoParamsVerdict(params);
	if (verdict !== 'send' || !params.code || !params.state) {
		await clearKakaoReturn();
		return { kind: 'back', to: from, line: verdict === 'cancel' ? null : 'failed' };
	}
	// 떠나기 전 화면을 연 계정이 없으면 보내지 않는다(#755): 돌아온 페이지가 읽는 계정을 실으면 다른 계정이 지워질 수 있다
	if (info.account === null) {
		await clearKakaoReturn();
		return { kind: 'back', to: from, line: 'failed' };
	}
	// "보냄"은 로그인 확인이 끝나 보내기로 정해진 뒤, 요청이 나가기 바로 앞에서만 적는다(#755)
	const res = await deleteWithKakao({ code: params.code, state: params.state }, info.account, markKakaoSent);
	// 응답을 못 받았으면 "보냄" 기록을 남긴다: 새로고침이 요청을 끊어도 새 문서가 `/auth/me`로 결과를 가린다(flows 12 "보낸 뒤 끊겨 결과를 못 받음")
	if (res.kind !== 'lost') await clearKakaoReturn();
	if (res.kind === 'switched') return { kind: 'switched', to: '/seasons' };
	if (res.kind === 'deleted') {
		await markSessionEnded();
		return { kind: 'deleted', to: '/' };
	}
	if (res.kind === 'unauthorized') {
		markLoggedOut();
		return { kind: 'gone', to: '/', afterSent: false };
	}
	return { kind: 'back', to: from, line: res.kind === 'mismatch' ? 'mismatch' : 'failed' };
}

// --- 미리 보기로 넘기기(같은 탭 메모리). 미리 보기 화면이 한 번 꺼내 쓴다 ---
let handoff: KakaoDeleteOutcome | null = null;

export function setDeleteHandoff(o: KakaoDeleteOutcome): void {
	handoff = o;
}

export function takeDeleteHandoff(): KakaoDeleteOutcome | null {
	const o = handoff;
	handoff = null;
	return o;
}
