// 서버 계약에 아직 없는 이름을 이 파일 한 곳에 모은다(이슈 #168 PM 결정 12-07 "임시 이름"). 서버 계약이 다르게 나오면
// 이 파일만 고친다. 생성 타입(lib/api wire.ts)에 없는 필드를 여기서 덧붙인다.
// - 새 답 반짝임(C-168b): GET /invites/{code}/summary 응답 summary.has_new_answers: bool(숫자 없음).
// - 얼굴 장식 명단(C-201a, 대표 12-09 A, #76에 남김): summary.ornament_roster: [{nickname, icon, is_me}] | null.
//   공개 뒤에만 배열(공개 전에 만든 보이는 답이 있는 사람, 지금 나만 보는 답이어도), 공개 전 null. 순서는 정해지지 않았다.
// 나만 보기(AnswerItem.is_private, PATCH {"body"?, "is_private"?})는 계약이 생겨(#76 3덩어리, #181) 생성 타입을 쓴다(hang.ts, #190).
import type { IconWire, SummaryResultWire } from '#lib/api/index.js';
import { isPersonIcon } from '#lib/scene/index.js';

type Summary = SummaryResultWire['summary'];

/** 시즌 요약의 새 답 여부(임시 이름). 요약이 없거나(함께하지 않은 사람) 값이 bool true가 아니면 false */
export function summaryHasNewAnswers(summary: Summary): boolean {
	if (summary === null) return false;
	return (summary as NonNullable<Summary> & { readonly has_new_answers?: unknown }).has_new_answers === true;
}

/** 얼굴 장식 하나(임시 이름 ornament_roster의 항목) */
export interface OrnamentPerson {
	readonly nickname: string;
	readonly icon: IconWire;
	readonly isMe: boolean;
}

/**
 * 시즌 요약의 얼굴 장식 명단(임시 이름). 요약이 없거나(함께하지 않은 사람) 값이 배열이 아니면(공개 전) null.
 * 모양이 맞지 않는 항목(닉네임·아이콘·is_me가 틀림)은 버린다. 같은 닉네임은 하나만 둔다. 순서는 받은 그대로다(화면이 정한다)
 */
export function summaryOrnamentRoster(summary: Summary): OrnamentPerson[] | null {
	if (summary === null) return null;
	const raw = (summary as NonNullable<Summary> & { readonly ornament_roster?: unknown }).ornament_roster;
	if (!Array.isArray(raw)) return null;
	const out: OrnamentPerson[] = [];
	for (const item of raw as unknown[]) {
		if (item === null || typeof item !== 'object') continue;
		const o = item as Record<string, unknown>;
		const nickname = o['nickname'];
		const icon = o['icon'];
		const isMe = o['is_me'];
		if (typeof nickname !== 'string' || nickname === '' || typeof isMe !== 'boolean' || !isPersonIcon(icon)) continue;
		if (out.some((p) => p.nickname === nickname)) continue;
		out.push({ nickname, icon, isMe });
	}
	return out;
}
