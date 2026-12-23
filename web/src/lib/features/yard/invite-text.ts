// 초대 말풍선 글(#717 Q1-717a, 01 화면 순서 2 "본문" 표). 말하는 이 줄 + 본문 두 줄.
// 공개 전·후는 마당 그림을 고르는 값(`revealed`) 하나에서 온다: 그림과 본문이 따로 계산돼 어긋나지 않게 부르는 쪽이 같은 값을 넘긴다.
import { messages } from './messages';

export type InviteText = { readonly speaker: string; readonly lines: readonly string[] };

export function inviteText(
	season: { ownerNickname: string | null; closed: boolean },
	revealed: boolean,
	day: string
): InviteText {
	const speaker = season.ownerNickname ? messages.inviteFrom(season.ownerNickname) : messages.inviteOwnerless;
	if (season.closed) return { speaker, lines: messages.inviteBubbleClosed };
	return { speaker, lines: revealed ? messages.inviteBubbleAfterReveal : messages.inviteBubble(day) };
}
