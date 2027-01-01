// 다이어리 요청(계약 diary.md GET /me/diary, answers.md PATCH·DELETE /answers/{id}). 새 엔드포인트는 없다.
import { type AccountBinding, send, withTimeLimit, type DiaryPageWire, type AnswerResultWire, type AnswerPatchWire } from '#lib/api/index.js';
import { startSession } from '#lib/features/auth/index.js';
import type { LoadFailure } from '#lib/ui/messages.js';
import { REFUSALS, toDiarySeason, type DiarySeason, type Refusal } from './model';

export type PageResult =
	| { kind: 'ok'; seasons: DiarySeason[]; nextCursor: string | null }
	| { kind: 'login' }
	| { kind: 'failed'; reason: LoadFailure };

/** 묶음 한 쪽. cursor가 없으면 처음부터. limit이 없으면 서버 기본 20묶음(계약 limit 1–50) */
export async function loadDiaryPage(cursor: string | null, limit?: number): Promise<PageResult> {
	const api = await startSession();
	const res = await send<DiaryPageWire>(api, 'GET', '/me/diary', { query: { cursor: cursor ?? undefined, limit } });
	if (res.ok) return { kind: 'ok', seasons: res.data.seasons.map(toDiarySeason), nextCursor: res.data.next_cursor };
	if (res.status === 401) return { kind: 'login' };
	return { kind: 'failed', reason: res.status === 0 ? 'no_response' : 'server' };
}

export type ActionResult =
	| { kind: 'done'; body: string; isPrivate: boolean }
	/** `checked`: 계정 거절 뒤 세션 확인이 401로 끝났다(#755). 확인이 이미 이 탭을 로그인 전으로 바꿨다 */
	| { kind: 'login'; checked?: true }
	/** 서버가 받지 않는 요청(다른 기기·시즌 상태 변화): 토스트 + 다시 불러오기 */
	| { kind: 'refused'; code: Refusal }
	/** 하지 못했다(끊김, 서버 오류, 그 밖): 그 자리에 머문다 */
	| { kind: 'failed'; unsure: boolean };

function refusalOf(status: number, error: string): Refusal | null {
	if (status !== 404 && status !== 409) return null;
	return (REFUSALS as readonly string[]).includes(error) ? (error as Refusal) : null;
}

/** 답 고치기·나만 보기·다시 남기기(PATCH). 두 키 밖의 키는 싣지 않는다 */
export async function patchDiaryAnswer(
	answerId: string,
	patch: AnswerPatchWire,
	previousBody: string,
	account: AccountBinding,
	onRefusal?: () => void
): Promise<ActionResult> {
	const api = await startSession();
	const res = await withTimeLimit((signal) =>
		send<AnswerResultWire>(api, 'PATCH', '/answers/{answer_id}', {
			params: { answer_id: answerId },
			body: patch,
			signal,
			account,
			onRefusal
		})
	);
	if (res.ok) {
		const a = res.data.answer;
		return { kind: 'done', body: a.body ?? previousBody, isPrivate: a.is_private === true };
	}
	if (res.status === 401) return res.error === 'account_changed' || res.endedSession ? { kind: 'login', checked: true } : { kind: 'login' };
	const code = refusalOf(res.status, res.error);
	return code ? { kind: 'refused', code } : { kind: 'failed', unsure: res.status === 0 };
}

/** 답 지우기(DELETE, 완전히 지운다) */
export async function deleteDiaryAnswer(answerId: string, account: AccountBinding, onRefusal?: () => void): Promise<ActionResult> {
	const api = await startSession();
	const res = await withTimeLimit((signal) =>
		send<unknown>(api, 'DELETE', '/answers/{answer_id}', { params: { answer_id: answerId }, signal, account, onRefusal })
	);
	if (res.ok) return { kind: 'done', body: '', isPrivate: false };
	if (res.status === 401) return res.error === 'account_changed' || res.endedSession ? { kind: 'login', checked: true } : { kind: 'login' };
	const code = refusalOf(res.status, res.error);
	return code ? { kind: 'refused', code } : { kind: 'failed', unsure: res.status === 0 };
}
