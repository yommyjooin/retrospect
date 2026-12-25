// 시즌 탭 목록(#260, 계약 seasons "GET /seasons", 흐름 14).
// 참여 중 = stage가 before_reveal·revealed인 시즌(내가 주인인 시즌 + 내가 답한 시즌). 지난 시즌 = stage가 past인 시즌(#293 조각 1, 서버 stage로만 나눈다. 14일을 웹이 세지 않는다).
// 정렬: 참여 중은 |reveal_at − 지금| 오름차순, 지난 시즌은 공개일이 늦은 것이 위. 같으면 받은 순서(PM 정리 4). 숫자(남은 날·사람 수·답 수·시즌 수)는 모델에 없다.
import { keepList, listTicket, readList, send, type SeasonPageWire } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { dayLabel } from '#lib/ui/day.js';
import { pastChipText } from './invite';

export interface SeasonCard {
	/** 초대 코드 XXXX-XXXX(마당 경로 /i/{code}) */
	readonly code: string;
	readonly title: string;
	readonly revealAt: string;
	readonly revealed: boolean;
	/** 지난 시즌(서버 stage `past`, #293). 칩 "{날짜} 공개", "답 받기 멈춤" 칩 없음 */
	readonly past: boolean;
	readonly owner: boolean;
	/** 닫힌 시즌(#360, `JoinedSeasonItem.closed`·`OwnedSeasonItem.closed`). 카드에 "닫힘" 칩, 순서·목록에는 영향이 없다 */
	readonly closed: boolean;
}

export type SeasonListResult =
	| { kind: 'ok'; cards: SeasonCard[] }
	| { kind: 'unauthorized' }
	| { kind: 'failed'; reason: 'no_response' | 'server' };

const PAGE_LIMIT = 50;
/** next_cursor가 끝나지 않을 때의 안전 한도(50 × 40 = 2000개) */
const MAX_PAGES = 40;

/** 공개 칩 글자: 공개 완료 / "M월 D일 공개 예정"(한국 시간 날짜) */
export function chipText(card: Pick<SeasonCard, 'revealed' | 'revealAt'> & { past?: boolean }): string {
	if (card.past) return pastChipText(card.revealAt);
	return card.revealed ? '공개 완료' : `${dayLabel(card.revealAt)} 공개 예정`;
}

export const OWNER_CHIP = '내가 만듦';
export const CLOSED_CHIP = '답 받기 멈춤';

/** 카드 링크의 접근 이름: "{시즌 이름}, {공개 칩}[, 닫힘][, 내가 만듦]" */
export function cardLabel(card: SeasonCard): string {
	return `${card.title}, ${chipText(card)}${card.closed && !card.past ? `, ${CLOSED_CHIP}` : ''}${card.owner ? `, ${OWNER_CHIP}` : ''}`;
}

/** 공개일 가까운 순. 같으면 받은 순서(Array.sort는 안정 정렬) */
export function sortByNearest(cards: readonly SeasonCard[], nowMs: number): SeasonCard[] {
	return [...cards].sort((a, b) => Math.abs(Date.parse(a.revealAt) - nowMs) - Math.abs(Date.parse(b.revealAt) - nowMs));
}

/** 지난 시즌: 공개일이 늦은 것이 위. 같으면 받은 순서 */
export function sortPast(cards: readonly SeasonCard[]): SeasonCard[] {
	return [...cards].sort((a, b) => Date.parse(b.revealAt) - Date.parse(a.revealAt));
}

/** 첫 페이지부터 next_cursor가 null이 될 때까지 받아, 한 번에 정렬한다. 한 페이지라도 실패하면 받은 것을 버린다(PM 정리 13) */
export async function loadSeasonList(nowMs: number = Date.now()): Promise<SeasonListResult> {
	const ticket = listTicket();
	const api = await startSession();
	const all: SeasonCard[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const res = await send<SeasonPageWire>(api, 'GET', '/seasons', { query: { limit: PAGE_LIMIT, cursor } });
		if (!res.ok) {
			if (res.status === 401) return { kind: 'unauthorized' };
			return { kind: 'failed', reason: res.status === 0 ? 'no_response' : 'server' };
		}
		for (const s of res.data.seasons) {
			all.push({
				code: s.invite_code,
				title: s.title,
				revealAt: s.reveal_at,
				revealed: s.stage === 'revealed',
				past: s.stage === 'past',
				owner: s.is_owner === true,
				closed: s.closed === true
			});
		}
		if (res.data.next_cursor === null) break;
		cursor = res.data.next_cursor;
	}
	// 참여 중이 앞, 지난 시즌이 뒤(화면이 `past`로 구역을 나눈다)
	const cards = [...sortByNearest(all.filter((c) => !c.past), nowMs), ...sortPast(all.filter((c) => c.past))];
	// 목록 캐시(api/list-cache.ts): 보낸 뒤 비워졌거나 세션이 바뀌었으면 두지 않는다
	keepList('seasons', cards, ticket);
	return { kind: 'ok', cards };
}

/** 받아 둔 시즌 탭 목록(목록 캐시). 없으면 undefined */
export const cachedSeasonList = (): SeasonCard[] | undefined => readList<SeasonCard[]>('seasons');
