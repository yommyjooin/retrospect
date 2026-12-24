// 질문 목록(`QuestionList`)이 그리는 줄과, 참여자 화면이 그 줄을 만드는 규칙(flows 10 "참여자 보기").
// 시즌 주인 목록도 같은 줄 모양을 쓴다: 줄의 종류만 다르게 만들어 넘긴다.
import type { QuestionMeta } from './contribute';
import { contributeMessages } from './contribute-messages';
import type { SeasonQuestion } from './invite';
import type { ZoneWire } from './manage-wire';

export type ListRow = {
	id: string;
	text: string;
	zone: ZoneWire;
	/** 보탠 사람 줄("{닉네임}이 보탠 질문"). 없으면 줄이 없다 */
	note: string | null;
	/** plain: 단추가 아니다. mine: 눌러 열고 밀어 지운다. locked: 잠긴 내 줄(답이 있어 고칠 수 없다) */
	kind: 'plain' | 'mine' | 'locked';
};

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

export function resetListDraft(d: ListDraft): void {
	Object.assign(d, createListDraft());
}
