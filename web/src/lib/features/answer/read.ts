// 공개 후 읽기(흐름 03 ①, #201): 답 목록을 모두 받아 읽기 시트·넘겨보기 자리에 준다.
// 계약 answers GET /invites/{code}/answers(answer_list_scope): 볼 수 있는 계정에게 공개 후 내 답 모두 + 남의 나만 보는 답이 아닌 답.
// 함께하지 않은 사람은 이 요청을 보내지 않는다(여는 쪽이 정한다). 받은 남의 행도 아래 규칙으로 한 번 더 거른다:
// - 본문이 없는 남의 행(공개 전 모양)은 버린다(toAnswerViews).
// - 남의 행에 is_private true가 오면 버린다(계약상 오지 않는다. 남의 나만 보는 답은 어디에도 그리지 않는다).
import { send, toAnswerViews, type AnswerPageWire, type OpenAnswer } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import { isPrivateAnswer, type OwnAnswer } from './hang';

/** 읽기 시트가 그리는 답 하나: 내 답(나만 보기 상태 포함) 또는 공개된 남의 답 */
export type ReadAnswer = OwnAnswer | (OpenAnswer & { readonly isPrivate: false });

export interface SeasonAnswers {
	/** 내 답(나만 보는 답 포함) */
	readonly mine: OwnAnswer[];
	/** 내 답 + 남의 공개된 답 */
	readonly all: ReadAnswer[];
}

/** 한 번에 받는 행 수(계약 limit 1–100)와 따라가는 페이지 수 한도 */
const PAGE_LIMIT = 100;
const MAX_PAGES = 50;

/** 공개 후 이 시즌의 읽을 수 있는 답을 next_cursor를 따라 끝까지 받는다. 한 페이지라도 못 받으면 null */
export async function loadSeasonAnswers(code: string, onUnauthorized?: () => void): Promise<SeasonAnswers | null> {
	const api = await startSession();
	const mine: OwnAnswer[] = [];
	const all: ReadAnswer[] = [];
	const seen = new Set<string>();
	let cursor: string | undefined;
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const res = await send<AnswerPageWire>(api, 'GET', '/invites/{code}/answers', {
			params: { code },
			query: { limit: PAGE_LIMIT, cursor }
		});
		if (!res.ok) {
			if (res.status === 401) onUnauthorized?.();
			return null;
		}
		const items = res.data.answers.filter((item) => item.is_mine || item.is_private !== true);
		for (const view of toAnswerViews(items, { revealed: true })) {
			if (seen.has(view.id)) continue;
			seen.add(view.id);
			if (view.kind === 'mine') {
				const item = items.find((x) => x.id === view.id);
				const own: OwnAnswer = {
					...view,
					isPrivate: item ? isPrivateAnswer(item) : false
				};
				mine.push(own);
				all.push(own);
			} else if (view.kind === 'open') all.push({ ...view, isPrivate: false });
		}
		if (res.data.next_cursor === null) break;
		cursor = res.data.next_cursor;
	}
	return { mine, all };
}

/** 읽는 순서(11-18, flows 7): 내 답 맨 위 → 나머지 닉네임 가나다순. 같은 사람이면 먼저 남긴 답이 앞 */
export function readingOrder<
	T extends {
		readonly isMine: boolean;
		readonly authorNickname: string;
		readonly createdAt: string;
	}
>(list: readonly T[]): T[] {
	return [...list].sort(
		(a, b) =>
			Number(b.isMine) - Number(a.isMine) ||
			a.authorNickname.localeCompare(b.authorNickname, 'ko') ||
			Date.parse(a.createdAt) - Date.parse(b.createdAt)
	);
}

/** 사람 목록 순서(3-5): 나 맨 위 → 나머지 가나다순 */
export function peopleOrder<T extends { readonly isMe: boolean; readonly nickname: string }>(list: readonly T[]): T[] {
	return [...list].sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.nickname.localeCompare(b.nickname, 'ko'));
}
