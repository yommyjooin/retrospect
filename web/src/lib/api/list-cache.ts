// 목록 캐시(stale-while-revalidate, #714 1b R4): 시즌 탭·다이어리·내 아지트가 다른 탭에 갔다 돌아오면 받아 둔 목록을 바로 보이고,
// 뒤에서 같은 API를 한 번 다시 부른다. 메모리에만 둔다(기기 저장소·쿠키·Cache Storage에 목록을 남기지 않는다: 개인정보). 새로 고침에는 없다.
//
// 믿을 수 있는 때만 보인다(옛 값이 한 프레임도 보이지 않게):
//  - 세션이 바뀌면(`clearLists`: 로그아웃·401·계정 삭제·새 세션, `features/auth`가 부른다) 모두 비운다.
//  - 목록을 바꿀 수 있는 요청(GET이 아닌 요청)은 `send`가 보내기 전과 응답 뒤에 모두 비운다(`clearLists`). 시즌 만들기·이름 바꾸기·지우기·관리,
//    답 쓰기·고치기, 말풍선 저장, 닉네임·얼굴 바꾸기가 그렇다. 목록을 바꾸지 않는 요청은 `LIST_SAFE`로 거른다.
//  - 받는 쪽은 요청을 보낼 때 `listTicket()`을 잡았다가 `keepList`로 넣는다. 그 사이 비워졌거나 세션이 바뀌었으면(다른 계정의 늦은 응답, 받는 중에 고친 것) 넣지 않는다.
// 상태를 짐작하는 타이머는 없다. 이 모듈은 어느 화면·기능도 모른다(frontend.md 1절).
import { currentSessionEpoch } from './session-epoch';

export type ListKey = 'seasons' | 'azit';

/** 요청을 보낼 때의 세션 세대와 비움 횟수 */
export interface ListTicket {
	readonly epoch: number;
	readonly version: number;
}

const entries = new Map<ListKey, unknown>();
let version = 0;

/** 요청을 보내기 직전에 잡는다 */
export const listTicket = (): ListTicket => ({ epoch: currentSessionEpoch(), version });

/** 그 뒤로 비워지지도 세션이 바뀌지도 않았다 */
export const listTicketValid = (t: ListTicket): boolean => t.epoch === currentSessionEpoch() && t.version === version;

/** 받아 둔 목록. 없으면 undefined */
export function readList<T>(key: ListKey): T | undefined {
	return entries.get(key) as T | undefined;
}

/** 받은 목록을 둔다. 보낸 뒤 비워졌거나 세션이 바뀌었으면 두지 않고 false */
export function keepList<T>(key: ListKey, value: T, ticket: ListTicket): boolean {
	if (!listTicketValid(ticket)) return false;
	entries.set(key, value);
	return true;
}

/** 모두 비운다. 그 전에 보낸 요청의 응답은 두지 못한다 */
export function clearLists(): void {
	version += 1;
	entries.clear();
}

/** 목록을 바꾸지 않는 GET 아닌 요청(인증번호 요청, 후보 받기, 연출 본 기록, 오류 보고) */
const LIST_SAFE: ReadonlySet<string> = new Set([
	'/auth/otp/request',
	'/me/nickname-suggestions',
	'/me/icon-candidates',
	'/invites/{code}/reveal-seen',
	'/client-reports'
]);

/** 이 요청이 목록을 바꿀 수 있다 */
export const changesLists = (method: string, path: string): boolean => method !== 'GET' && !LIST_SAFE.has(path);
