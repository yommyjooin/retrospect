// 닉네임 바꾸기 화면 → 더보기로 넘기는 한 번짜리 알림(#283). 화면이 바뀌면 컴포넌트가 사라지므로 기록 하나를 모듈에 잠깐 둔다.
// 더보기가 열릴 때 한 번 꺼낸다(꺼내면 비운다). 더보기를 떠나면 토스트도 함께 사라진다.
export type MoreHandoff =
	/** 바꿨다: 되돌리기 토스트 + 더보기가 `GET /me/profile`을 다시 받는다. previous는 보내기 전 닉네임 */
	| { kind: 'changed'; previous: string }
	/** 바꾸기 화면이 `GET /me/profile`을 못 받았다: 토스트 + 다시 시도 */
	| { kind: 'load-failed' }
	/** 짓기 전이다(409 profile_required): 더보기가 닉네임 짓기(4-B)를 연다 */
	| { kind: 'naming' }
	/** 얼굴을 바꿨다(#487): 토스트(되돌리기 없음) + `GET /me/profile` 다시. 아이콘·바꿀 수 있나는 응답으로 이미 맞췄다 */
	| { kind: 'face-changed' }
	/** 이미 바꿨다(다른 기기에서 먼저, 주소를 바로 엶): 토스트 "이미 얼굴을 바꿨어요" + `GET /me/profile` 다시 */
	| { kind: 'face-already' }
	/** 얼굴 바꾸기 화면이 `GET /me/profile`을 못 받았다: 토스트 + 다시 시도(화면을 다시 연다) */
	| { kind: 'face-load-failed' };

let pending: MoreHandoff | null = null;

export function setMoreHandoff(handoff: MoreHandoff): void {
	pending = handoff;
}

export function takeMoreHandoff(): MoreHandoff | null {
	const h = pending;
	pending = null;
	return h;
}
