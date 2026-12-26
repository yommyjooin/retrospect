// 시즌이 내 답에 거는 제한(#293). 닫힌 시즌(#426)과 지난 시즌의 판단이 이 한 곳에 있다. 값은 서버가 준 `closed`·`stage`다(웹이 날짜를 세지 않는다).
//  - 본문 고치기: 닫힌 시즌도 지난 시즌도 안 된다(서버 409 season_closed·season_past).
//  - 나만 보는 답을 다시 보이기: 닫힌 시즌만 안 된다. 지난 시즌은 된다(본문 없이).
//  - 나만 보기·지우기: 둘 다 된다(마지막 보이는 답은 서버가 막는다).
import { messages } from './messages';

export interface SeasonLock {
	readonly closed?: boolean;
	readonly past?: boolean;
}

export const bodyLocked = (s: SeasonLock): boolean => s.closed === true || s.past === true;
export const canShareAgain = (s: Pick<SeasonLock, 'closed'>): boolean => s.closed !== true;
/** 읽기 전용 줄 글자. 지난 시즌이 먼저다(닫힌 시즌이면서 지난 시즌이면 지난 시즌 글자, 시험 `my-answer`) */
export const lockNote = (s: SeasonLock): string | null => (s.past === true ? messages.pastNote : s.closed === true ? messages.closedNote : null);
