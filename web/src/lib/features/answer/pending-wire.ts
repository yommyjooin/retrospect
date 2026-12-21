// 서버 계약에 아직 없는 이름을 이 파일 한 곳에 모은다(이슈 #168 PM 결정 12-07 "임시 이름"). 서버 계약이 다르게 나오면
// 이 파일만 고친다. 생성 타입(lib/api wire.ts)에 없는 필드를 여기서 덧붙인다.
// - 새 답 반짝임(C-168b): GET /invites/{code}/summary 응답 summary.has_new_answers: bool(숫자 없음).
// 나만 보기(AnswerItem.is_private, PATCH {"body"?, "is_private"?})는 계약이 생겨(#76 3덩어리, #181) 생성 타입을 쓴다(hang.ts, #190).
import type { SummaryResultWire } from '#lib/api/index.js';

type Summary = SummaryResultWire['summary'];

/** 시즌 요약의 새 답 여부(임시 이름). 요약이 없거나(함께하지 않은 사람) 값이 bool true가 아니면 false */
export function summaryHasNewAnswers(summary: Summary): boolean {
	if (summary === null) return false;
	return (summary as NonNullable<Summary> & { readonly has_new_answers?: unknown }).has_new_answers === true;
}
