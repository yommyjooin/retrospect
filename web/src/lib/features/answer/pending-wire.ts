// 서버 계약에 아직 없는 이름을 이 파일 한 곳에 모은다(이슈 #168 PM 결정 12-07 "임시 이름"). 서버 계약(#76)이 다르게 나오면
// 이 파일만 고친다. 생성 타입(lib/api wire.ts)에 없는 필드를 여기서 덧붙인다.
// - 나만 보기(C-168a): AnswerItem.is_private: bool(보는 계정의 자기 답에서만 true).
//   PATCH /answers/{answer_id} 요청 {"body"?: str, "private"?: bool}. 성공 200 {"answer": AnswerItem}.
//   나만 보기 = {"private": true}, 나만 보는 답 저장 = {"body"}(나만 보는 채로), 다시 남기기 = {"body", "private": false}.
// - 새 답 반짝임(C-168b): GET /invites/{code}/summary 응답 summary.has_new_answers: bool(숫자 없음).
import type { AnswerItemWire, SummaryResultWire } from '#lib/api/index.js';

/** 생성 타입 AnswerItem + 임시 이름 is_private */
export type PendingAnswerItem = AnswerItemWire & { readonly is_private?: unknown };

/** 나만 보는 내 답인가. 남의 행은 늘 false(남의 화면에는 그 답이 없을 뿐이다, flows 3 "나만 보기와 다시 남기기") */
export function isPrivateAnswer(item: AnswerItemWire): boolean {
	return item.is_mine && (item as PendingAnswerItem).is_private === true;
}

/** PATCH /answers/{answer_id} 요청 본문(임시 이름) */
export type AnswerPatchBody =
	| { readonly body: string }
	| { readonly private: true }
	| { readonly body: string; readonly private: false };

export const answerPatch = {
	/** 고쳐 남기기, 나만 보는 답 "저장"(나만 보는 채로): 본문만 */
	body: (body: string): AnswerPatchBody => ({ body }),
	/** 나만 보기(4-3). 고치던 글은 보내지 않는다(❓Q3-12, #168 frontend-dev: 고치던 글은 기기에 남는다) */
	makePrivate: (): AnswerPatchBody => ({ private: true }),
	/** 다시 남기기(4-7): 지금 글과 함께 남에게 보이게 */
	leaveAgain: (body: string): AnswerPatchBody => ({ body, private: false })
} as const;

type Summary = SummaryResultWire['summary'];

/** 시즌 요약의 새 답 여부(임시 이름). 요약이 없거나(함께하지 않은 사람) 값이 bool true가 아니면 false */
export function summaryHasNewAnswers(summary: Summary): boolean {
	if (summary === null) return false;
	return (summary as NonNullable<Summary> & { readonly has_new_answers?: unknown }).has_new_answers === true;
}
