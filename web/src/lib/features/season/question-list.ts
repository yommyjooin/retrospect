// 질문 목록(`QuestionList`)이 그리는 줄과, 참여자 화면이 그 줄을 만드는 규칙(flows 10 "참여자 보기").
// 시즌 주인 목록도 같은 줄 모양을 쓴다: 줄의 종류만 다르게 만들어 넘긴다.
import type { QuestionMeta } from './contribute';
import { contributeMessages } from './contribute-messages';
import type { SeasonQuestion } from './invite';
import type { ZoneWire } from './manage-wire';

/** 줄 하나가 할 수 있는 동작: 지우기(확인 시트) · 빼기(바로, 만들기) · 보관하기(바로, 관리) */
export type RowAction = 'delete' | 'remove' | 'archive';

export type ListRow = {
	id: string;
	text: string;
	zone: ZoneWire;
	/** 보탠 사람 줄("{닉네임}이 보탠 질문"). 없으면 줄이 없다 */
	note: string | null;
	/**
	 * plain: 단추가 아니다. mine: 참여자가 눌러 열고 밀어 지운다. locked: 잠긴 내 줄(답이 있어 고칠 수 없다).
	 * owner: 시즌 주인 줄. 아래 능력 필드를 따른다(없으면 모두 꺼짐)
	 */
	kind: 'plain' | 'mine' | 'locked' | 'owner';
	/** owner: 글을 고칠 수 있나 */
	textEditable?: boolean;
	/** owner: 구역을 고를 수 있나 */
	zoneEditable?: boolean;
	/** owner: 글이 잠긴 까닭 한 줄(열린 줄 안) */
	lockReason?: string | null;
	/** owner: 밀기 단추와 열린 줄 단추가 하는 일 */
	action?: RowAction | null;
	/** owner: 열린 줄 안 동작 단추들(없으면 `action` 하나). 관리는 보관하기·지우기 둘 */
	actions?: readonly RowAction[];
	/** owner: 열린 줄의 보관 설명 한 줄("보관하기"가 있을 때) */
	archiveNote?: string | null;
	/** owner: 지우기 확인 시트의 설명 한 줄 */
	deleteLine?: string | null;
	/** owner: 열린 줄 안 "위로·아래로 옮기기"(길게 눌러 끌기도 이 줄만) */
	movable?: boolean;
};

/** 줄이 하는 일(참여자 줄은 `open`(보태기 열림)을 따르고, 주인 줄은 필드를 따른다) */
export interface RowAbilities {
	openable: boolean;
	text: boolean;
	zone: boolean;
	action: RowAction | null;
	/** 열린 줄 안 동작 단추들 */
	actions: readonly RowAction[];
	movable: boolean;
}

export function abilitiesOf(r: ListRow, open: boolean): RowAbilities {
	if (r.kind === 'owner')
		return {
			openable: true,
			text: r.textEditable === true,
			zone: r.zoneEditable === true,
			action: r.action ?? null,
			actions: r.actions ?? (r.action ? [r.action] : []),
			movable: r.movable === true
		};
	if (r.kind === 'mine') return { openable: open, text: open, zone: open, action: open ? 'delete' : null, actions: open ? ['delete'] : [], movable: false };
	return { openable: false, text: false, zone: false, action: null, actions: [], movable: false };
}

/** 참여자가 보는 줄: 보이는 공개 전 질문만, 시즌 주인이 정한 차례 그대로. 내 줄은 닉네임 줄 대신 아무것도 없다(내 이름을 내게 보일 까닭이 없다) */
export function participantRows(questions: readonly SeasonQuestion[], meta: ReadonlyMap<string, QuestionMeta>): ListRow[] {
	return questions
		.filter((q) => q.phase === 'before_reveal')
		.sort((a, b) => a.position - b.position)
		.map((q): ListRow => {
			const m = meta.get(q.id);
			const mine = m?.addedByMe === true;
			return {
				id: q.id,
				text: q.text,
				zone: q.zone ?? 'present',
				note: !mine && m?.addedBy ? contributeMessages.by(m.addedBy) : null,
				kind: !mine ? 'plain' : m?.locked === true ? 'locked' : 'mine'
			};
		});
}

/** 열린 줄·쓴 칸의 글. 목록을 닫아도(브라우저 뒤로) 남도록 부르는 쪽이 `$state`로 들고 있는다 */
export interface ListDraft {
	openId: string | null;
	draftText: string;
	draftZone: ZoneWire;
	addZone: ZoneWire | null;
	addText: string;
	/** 보내는 요청의 표 번호(한 번에 하나, 원시값: `$state` 프록시와 `!==`로 비교하려고). 응답이 왔을 때 지금 표가 그것일 때만 응답을 받아들인다. null이면 보내는 중이 아니다 */
	sending: number | null;
}

export const createListDraft = (): ListDraft => ({ openId: null, draftText: '', draftZone: 'present', addZone: null, addText: '', sending: null });

/** 앞 사람의 글이 남지 않게 비운다(로그아웃·계정 바뀜·다른 시즌) */
let ticketSeq = 0;
/** 새 요청 표 번호 */
export const nextTicket = (): number => ++ticketSeq;

/** 더하기 칸이나 고치는 줄에 아직 보내지 않은 글(바꾼 값)이 있는가 */
export function hasTypedText(d: ListDraft, rows: readonly ListRow[]): boolean {
	if (d.addZone !== null && d.addText.trim() !== '') return true;
	const row = d.openId === null ? undefined : rows.find((r) => r.id === d.openId);
	return row !== undefined && (d.draftText.trim() !== row.text || d.draftZone !== row.zone);
}

export function resetListDraft(d: ListDraft): void {
	Object.assign(d, createListDraft());
}

/** 길게 눌러 든 줄을 들기까지 누르고 있는 시간(ms). 이 시간 동안 움직이면 스크롤이다(제스처 문턱이지 상태를 짐작하는 타이머가 아니다) */
export const LONG_PRESS_MS = 400;
/** 이만큼 움직이면 누르기가 아니다(px) */
export const MOVE_SLOP = 8;

/**
 * 길게 눌러 끈 줄이 놓일 같은 구역 안 자리(0부터). `mids`는 구역 줄들의 세로 가운데(화면 좌표), `from`은 든 줄의 자리, `dy`는 끈 거리.
 * 든 줄이 아닌 줄 중 가운데가 든 줄의 지금 가운데보다 위인 줄의 수가 새 자리다.
 */
export function dropIndex(mids: readonly number[], from: number, dy: number): number {
	const own = mids[from] ?? 0;
	return mids.filter((mid, k) => k !== from && mid < own + dy).length;
}

/** 마우스를 쓰는 컴퓨터인가. 안내 글만 고른다(몸짓은 누른 것의 `pointerType`으로 가른다, flows 10 "마우스") */
export const finePointer = (): boolean => typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

/**
 * 응답을 기다리는 동안 보이는 차례(낙관적 갱신): 줄 `id`를 같은 구역 안 `to`번(0부터)으로 옮긴 목록.
 * 옮길 수 없으면(없는 줄·같은 자리) 그대로다. 구역 밖 줄의 자리는 바꾸지 않는다.
 */
export function applyMove<T extends { id: string; zone: string }>(rows: readonly T[], move: { id: string; to: number } | null): readonly T[] {
	if (move === null) return rows;
	const moving = rows.find((r) => r.id === move.id);
	if (!moving) return rows;
	const rest = rows.filter((r) => r.zone === moving.zone && r.id !== move.id);
	rest.splice(Math.max(0, Math.min(move.to, rest.length)), 0, moving);
	let n = 0;
	return rows.map((r) => (r.zone === moving.zone ? (rest[n++] as T) : r));
}
