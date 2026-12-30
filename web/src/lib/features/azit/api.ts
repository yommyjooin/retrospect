// 남의 아지트 요청(계약 azits.md GET /azits/{nickname}, answers.md GET /invites/{code}/answers의 author_nickname, GET /invites/{code}/summary).
// 새 엔드포인트는 없다. 응답은 던지지 않고 결과 모양으로 돌려준다.
import { type AccountBinding, keepList, listTicket, readList, send, type AnswerPageWire, type AzitWire, type BubblesWire, type MyAzitWire, type SummaryResultWire } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import type { LoadFailure } from '#lib/ui/messages.js';

type Failed = { kind: 'failed'; reason: LoadFailure };
const failedOf = (status: number): Failed => ({ kind: 'failed', reason: status === 0 ? 'no_response' : 'server' });

export type AzitResult =
	| { kind: 'ok'; azit: AzitWire }
	/** 방문 불가: 모든 404가 같다(이유를 알 길이 없다, 계약 "방문 불가") */
	| { kind: 'hidden' }
	| { kind: 'login' }
	| Failed;

/** 한 번에 받는 시즌 수(flows 11 "더 불러오기": `limit` 50) */
const AZIT_PAGE = 50;

/** 방 한 쪽(`limit` 50). cursor가 없으면 처음부터. 받은 기념품은 쪽과 상관없이 늘 전부다 */
export async function loadAzit(nickname: string, cursor: string | null): Promise<AzitResult> {
	const api = await startSession();
	const res = await send<AzitWire>(api, 'GET', '/azits/{nickname}', {
		params: { nickname },
		query: { limit: AZIT_PAGE, cursor: cursor ?? undefined }
	});
	if (res.ok) return { kind: 'ok', azit: res.data };
	if (res.status === 401) return { kind: 'login' };
	if (res.status === 404) return { kind: 'hidden' };
	return failedOf(res.status);
}

/** 받아 둔 내 아지트(목록 캐시). 없으면 undefined */
export const cachedMyAzit = (): MyAzitWire | undefined => readList<MyAzitWire>('azit');

export type MyAzitResult = { kind: 'ok'; azit: MyAzitWire } | { kind: 'login' } | Failed;

/** 내 아지트(계약 azits.md `GET /me/azit`): 내 닉네임·아이콘과 기념품. 화면은 셈하지 않고 서버가 준 순서 그대로 쓴다 */
export async function loadMyAzit(): Promise<MyAzitResult> {
	const ticket = listTicket();
	const api = await startSession();
	const res = await send<MyAzitWire>(api, 'GET', '/me/azit');
	if (res.ok) {
		// 목록 캐시(api/list-cache.ts): 보낸 뒤 비워졌거나 세션이 바뀌었으면 두지 않는다
		keepList('azit', res.data, ticket);
		return { kind: 'ok', azit: res.data };
	}
	if (res.status === 401) return { kind: 'login' };
	return failedOf(res.status);
}

export type AnswersResult ={ kind: 'ok'; page: AnswerPageWire } | { kind: 'login' } | { kind: 'missing' } | Failed;

/** 그 시즌에서 그 사람의 답 한 쪽(서버가 거른다). 답 본문은 서버가 이미 볼 수 있는 것만 준다 */
export async function loadOwnerAnswers(code: string, nickname: string, cursor: string | null): Promise<AnswersResult> {
	const api = await startSession();
	const res = await send<AnswerPageWire>(api, 'GET', '/invites/{code}/answers', {
		params: { code },
		query: { author_nickname: nickname, cursor: cursor ?? undefined }
	});
	if (res.ok) return { kind: 'ok', page: res.data };
	if (res.status === 401) return { kind: 'login' };
	if (res.status === 404) return { kind: 'missing' };
	return failedOf(res.status);
}

export type SummaryResult = { kind: 'ok'; summary: SummaryResultWire } | { kind: 'login' } | { kind: 'missing' } | Failed;

/** 질문 순서를 받으려고 시즌 요약을 받는다 */
export async function loadSummary(code: string): Promise<SummaryResult> {
	const api = await startSession();
	const res = await send<SummaryResultWire>(api, 'GET', '/invites/{code}/summary', { params: { code } });
	if (res.ok) return { kind: 'ok', summary: res.data };
	if (res.status === 401) return { kind: 'login' };
	if (res.status === 404) return { kind: 'missing' };
	return failedOf(res.status);
}

export type SaveBubblesResult =
	| { kind: 'ok'; bubbles: string[] }
	/** 400 invalid_bubble: 글 규칙에 걸림(어느 글인지 알려 주지 않는다) */
	| { kind: 'invalid_bubble' }
	/** 409 nickname_required: 닉네임 짓기 전 */
	| { kind: 'nickname_required' }
	| { kind: 'login' }
	/** 503·끊김·403·400 invalid_body·그 밖 */
	| { kind: 'failed' };

/** 내 아지트 말풍선 목록 통째로 바꾸기(계약 azits.md `PUT /me/azit/bubbles`). 요청에 닉네임·계정을 넣지 않는다 */
export async function saveBubbles(bubbles: string[], account: AccountBinding): Promise<SaveBubblesResult> {
	const api = await startSession();
	const res = await send<BubblesWire>(api, 'PUT', '/me/azit/bubbles', { body: { bubbles }, account });
	if (res.ok) return { kind: 'ok', bubbles: res.data.bubbles };
	if (res.status === 401) return { kind: 'login' };
	if (res.status === 409 && res.error === 'nickname_required') return { kind: 'nickname_required' };
	if (res.status === 400 && res.error === 'invalid_bubble') return { kind: 'invalid_bubble' };
	return { kind: 'failed' };
}
