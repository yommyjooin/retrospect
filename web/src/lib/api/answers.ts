// 답 응답 → 화면 모델(web-client-rules.md 1-1). 남의 본문을 그리는 부품은 OpenAnswer만 받는다.
// 서버가 공개 전 남의 본문을 주지 않는 것이 먼저다(AGENTS.md). 이 변환은 "들어와도 그리지 않는다"를 더한다.

import type { components } from './schema';
import type { IconWire } from './wire';

/**
 * 답 한 행의 응답 모양(계약 answers.md "답 (AnswerItem)").
 * 서버 OpenAPI의 `AnswerItem` 스키마에서 생성한 타입이다(#86). 손으로 고치지 않는다.
 * 생성 타입은 lib/api 밖에서 import하지 않으므로(lint) 밖에는 이 이름으로 내보낸다.
 */
export type AnswerItemWire = components['schemas']['AnswerItem'];

interface AnswerBase {
	readonly id: string;
	readonly questionId: string;
	readonly authorNickname: string;
	/** 쓴 계정의 지금 아이콘(계약 answers.md AnswerItem.author_icon) */
	readonly authorIcon: IconWire;
	readonly createdAt: string;
}
export interface MyAnswer extends AnswerBase {
	readonly kind: 'mine';
	readonly isMine: true;
	readonly body: string;
}
/** 공개 전 남의 답. 본문 칸은 늘 null이다. */
export interface SealedAnswer extends AnswerBase {
	readonly kind: 'sealed';
	readonly isMine: false;
	readonly body: null;
}
/** 공개 뒤 남의 답. 응답 body가 null이 아닐 때만 만들어진다. */
export interface OpenAnswer extends AnswerBase {
	readonly kind: 'open';
	readonly isMine: false;
	readonly body: string;
}
export type AnswerView = MyAnswer | SealedAnswer | OpenAnswer;

export interface AnswerViewOptions {
	/** 시즌이 공개되었는가. 서버 응답(시즌 공개 상태)이 정한다. */
	readonly revealed: boolean;
}

/** 응답 한 행을 화면 모델로 바꾼다. 공개 전 남의 행은 본문이 와도 버린다. */
export function toAnswerView(item: AnswerItemWire, { revealed }: AnswerViewOptions): AnswerView {
	const base = {
		id: item.id,
		questionId: item.question_id,
		authorNickname: item.author_nickname,
		authorIcon: item.author_icon,
		createdAt: item.created_at
	};
	if (item.is_mine) {
		return { ...base, kind: 'mine', isMine: true, body: item.body ?? '' };
	}
	if (revealed && item.body !== null) {
		return { ...base, kind: 'open', isMine: false, body: item.body };
	}
	return { ...base, kind: 'sealed', isMine: false, body: null };
}

/**
 * 답 목록 → 화면 모델. 공개 전에는 내 행만 남긴다(web-client.md 3-1, 12-04 Q2-5).
 * 남의 행은 세지도 그리지도 않는다. 서버가 남의 행을 숨기기(#76) 전까지의 방어다.
 */
export function toAnswerViews(
	items: readonly AnswerItemWire[],
	options: AnswerViewOptions
): AnswerView[] {
	const kept = options.revealed ? items : items.filter((item) => item.is_mine);
	return kept.map((item) => toAnswerView(item, options));
}
