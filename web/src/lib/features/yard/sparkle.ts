// 마당 반짝임 판정(flows 2 "새 답 반짝임", flow-02-before.md 2-5·3-3·4-2·4-6B·4-7). 그리기는 Yard.svelte가 한다.
// 숫자를 세지 않는다: 새 답은 서버가 준 참·거짓 하나(#168 임시 이름 summary.has_new_answers)만 본다.

/** 글쓰기·확인 시트에서 끝낸 일(마당으로 돌아오며 토스트를 띄운 일). 값은 features/answer AnswerAction.kind와 같다 */
export type AnswerOutcome = 'leave' | 'edit' | 'make_private' | 'save_private' | 'leave_again';

/**
 * 마당으로 돌아올 때 내 사람이 반짝이나.
 * 반짝임은 "남겼다"는 표시다: 처음 남김(3-3)·고쳐 남김(4-2)·다시 남김(4-7)만.
 * 나만 보는 답 저장(4-6B)과 나만 보기(4-4)는 남긴 것이 아니라 반짝이지 않는다(시안 "디자이너가 판단한 것").
 */
export function sparklesMe(outcome: AnswerOutcome): boolean {
	return outcome === 'leave' || outcome === 'edit' || outcome === 'leave_again';
}

/**
 * 들어올 때 트리 아래 새 답 반짝임 한 번을 띄우나(flows 2 "새 답 반짝임" 사람 표).
 * 로그인한 사람에게만. 처음 들어온 사람·남이 저장·나만 보기로 바꾼 일 등 무엇을 셀지는 서버가 정해 참·거짓으로 준다.
 */
export function showsNewAnswerSparkle(v: { loggedIn: boolean; hasNewAnswers: boolean }): boolean {
	return v.loggedIn && v.hasNewAnswers;
}

/** 사람을 누른 뒤 말풍선(2-5·1-2·1-3B): 같은 사람을 다시 누르면 닫힌다. 누름 직전에 닫힌 사람과 같으면 다시 열지 않는다 */
export function nextPick(justClosed: number | null, pressed: number): number | null {
	return justClosed === pressed ? null : pressed;
}

/** 반짝임이 보이는 시간(flows 2 "1.5초 반짝") */
export const SPARKLE_MS = 1500;
