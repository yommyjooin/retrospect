// 질문 추가 마감 정하기(시즌 주인, 만들기 4단계·관리, flows 10 "질문 보태기 마감 정하기", 계약 seasons "보태기 마감 정하기 (#737)").
// 순수 함수만 둔다. 화면 말에는 "마감"을 쓰지 않는다(날짜와 "까지"). 서버가 주는 값은 `SeasonDetail.contribute_closes_at`(정하지 않았으면 공개 시각과 같다).
import { dayLabel, timeLabel } from './when';

/** 줄 값: 마감이 공개 시각과 같으면 "공개될 때까지", 아니면 "12월 24일 목요일 · 저녁 7시까지"(공개일 줄과 같은 날짜 규칙) */
export function deadlineValueText(closesMs: number, revealMs: number, nowMs: number): string {
	if (closesMs === revealMs) return '공개될 때까지';
	return `${dayLabel(closesMs, nowMs)} · ${timeLabel(closesMs)}까지`;
}

/**
 * 정한 값(없으면 null = 공개될 때까지). 서버 값이 공개 시각과 같거나 더 늦으면 null이다.
 * 이것이 서버가 "정하지 않음"을 돌려주는 모양이다(같은 시각이면 null로 저장한다, 계약).
 */
export function chosenDeadline(closesMs: number, revealMs: number): number | null {
	return closesMs < revealMs ? closesMs : null;
}

/** 고를 수 있는 때: 지금보다 뒤, 공개 시각까지(같아도 된다). 서버도 400 invalid_contribute_closes_at */
export function deadlineInRange(atMs: number, nowMs: number, revealMs: number): boolean {
	return Number.isFinite(atMs) && atMs > nowMs && atMs <= revealMs;
}

/** 만들기 초안: 공개일을 정한 때보다 이르게 바꾸면 "공개될 때까지"로 돌아간다(flows 10 경계) */
export function clampDeadlineToReveal(chosen: number | null, revealMs: number): number | null {
	return chosen !== null && chosen < revealMs ? chosen : null;
}

/** 요청 본문의 값: null = 공개될 때까지. 공개 시각과 같은 때도 null이다(뜻이 같고 서버도 같게 저장한다) */
export function deadlineRequestValue(chosen: number | null, revealMs: number): string | null {
	return chosen === null || chosen >= revealMs ? null : new Date(chosen).toISOString();
}
