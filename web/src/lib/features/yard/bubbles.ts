// 마당에 들어올 때 말풍선 하나(flows 1-A·2절 "첫 진입 안내", flow-01-entry.md 2-1·2-2, 12-04 Q1-2, 선택지 4-A).
// - 초대 말풍선: 이 시즌을 함께하지 않은 사람에게 이 기기에서 처음 한 번. 누를 때까지 떠 있다.
// - 첫 진입 안내: 초대 말풍선이 없는 진입에서, 내 답이 없으면 매번, 있으면 처음 한 번. 2.5초.
// - 한 진입에 말풍선 하나(flows ❓Q0-8 추천, flow-01 "첫 진입에는 초대 말풍선 하나만").
// 기억은 기기 저장(seen:*, web-client.md 3-5 추천). 로그인한 사람의 "안내 봄"을 서버에 두는 것은 계약 전이라 기기에 둔다.
import { getPlatform, type SeenKey } from '#lib/platform/index.js';

export type EntryBubble = 'invite' | 'hint' | null;

const inviteKey = (code: string): SeenKey => `seen:invite-${code}`;
const hintKey = (code: string): SeenKey => `seen:hint-${code}`;

async function seen(key: SeenKey): Promise<boolean> {
	try {
		return (await (await getPlatform()).storage.get(key)) !== null;
	} catch {
		return false;
	}
}

async function mark(key: SeenKey): Promise<void> {
	try {
		await (await getPlatform()).storage.set(key, { v: 1, seenAt: new Date().toISOString() });
	} catch {
		// 저장하지 못하면 다음 진입에 다시 뜬다.
	}
}

/** 이번 진입에 띄울 말풍선. 첫 진입 안내를 고르면 "봄"을 바로 적는다 */
export async function entryBubble(
	code: string,
	who: { isParticipant: boolean; hasAnswer: boolean }
): Promise<EntryBubble> {
	if (!who.isParticipant && !(await seen(inviteKey(code)))) return 'invite';
	if (who.hasAnswer && (await seen(hintKey(code)))) return null;
	await mark(hintKey(code));
	return 'hint';
}

/** 초대 말풍선을 눌러 닫았다: 이 기기에서 다시 띄우지 않는다 */
export function inviteBubbleSeen(code: string): Promise<void> {
	return mark(inviteKey(code));
}
