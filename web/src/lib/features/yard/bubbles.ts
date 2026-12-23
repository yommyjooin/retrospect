// 마당에 들어올 때 말풍선 하나(flows 1-A·2절 "첫 진입 안내", flow-01-entry.md 2-1·2-2, 12-04 Q1-2, 선택지 4-A).
// - 초대 말풍선: 이 시즌을 함께하지 않은 사람에게 이 기기에서 처음 한 번. 누를 때까지 떠 있다.
// - 첫 진입 안내: 초대 말풍선이 없는 진입에서, 내 답이 없으면 매번, 있으면 처음 한 번. 2.5초.
// - 한 진입에 말풍선 하나(flows ❓Q0-8 추천, flow-01 "첫 진입에는 초대 말풍선 하나만").
// 기억은 기기 저장(seen:*, web-client.md 3-5 추천). 로그인한 사람의 "안내 봄"을 서버에 두는 것은 계약 전이라 기기에 둔다.
import { getPlatform, type SeenKey } from '#lib/platform/index.js';

export type EntryBubble = 'invite' | 'hint' | null;
/** 진입 때 정한 것: 말풍선 하나, 또는 'tour'(이번 진입에 둘러보기를 띄울 수 있다. 시작은 마당 위 시트가 닫힌 뒤, `startTour`가 표시를 적을 때) */
export type EntryChoice = EntryBubble | 'tour';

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

/**
 * 초대 말풍선을 이 진입에 띄우나: 함께한 사람이 아니고 내 답도 하나 없고(나만 보는 답만 있는 사람은 이미 남겨 본 사람, #420 P8)
 * 이 시즌의 말풍선을 이 기기에서 본 적이 없다. "처음 한 번"은 시즌마다 하나다(공개 전에 닫았으면 공개 후에도 다시 뜨지 않는다, #717).
 */
export async function inviteDue(code: string, who: { isParticipant: boolean; hasAnswer: boolean }): Promise<boolean> {
	return !who.isParticipant && !who.hasAnswer && !(await seen(inviteKey(code)));
}

/** 이번 진입에 띄울 말풍선. 첫 진입 안내를 고르면 "봄"을 바로 적는다 */
export async function entryBubble(
	code: string,
	who: { isParticipant: boolean; hasAnswer: boolean; closed?: boolean }
): Promise<EntryChoice> {
	if (await inviteDue(code, who)) return 'invite';
	// 둘러보기(#462): 초대 말풍선이 없는 진입에서 이 기기에 공개 전 판 표시가 없고 닫힌 시즌이 아니면. 첫 진입 안내 자리에 든다
	if (who.closed !== true && (await tourPending('before'))) return 'tour';
	if (who.hasAnswer && (await seen(hintKey(code)))) return null;
	await mark(hintKey(code));
	return 'hint';
}

/** 초대 말풍선을 눌러 닫았다: 이 기기에서 다시 띄우지 않는다 */
export function inviteBubbleSeen(code: string): Promise<void> {
	return mark(inviteKey(code));
}

/**
 * 공개 후 첫 진입 안내(flows 7 "마당 구성" Q7-18, #201). 초대 말풍선이 뜨는 진입(`inviteDue`)에는 띄우지 않는다(#717).
 * - read: 읽는 사람 중 내 답이 있는 사람. 공개 후 이 기기에서 처음 한 번.
 * - owner: 내 답이 없는 시즌 주인. 들어올 때마다.
 * - outsider: 함께하지 않은 사람(로그인 전 포함). 들어올 때마다("남기면 읽는다").
 */
export type RevealedHint = 'read' | 'owner' | 'outsider';

/** 공개 후 마당 가운데 말풍선: 첫 진입 안내 셋 또는 공개일 질문 말풍선(2-7, 읽기 시트를 처음 닫을 때 한 번) */
export type CenterBubble = RevealedHint | 'reveal_question' | 'invite';

const revealedHintKey = (code: string): SeenKey => `seen:hint-revealed-${code}`;

/** 둘러보기 봄 표시(#462, web-client.md 5절): 판마다 하나, 시즌 코드 없음 */
export type TourKind = 'before' | 'after';
const tourKey = (kind: TourKind): SeenKey => `seen:tour-${kind}`;

/** 이 기기에서 이 판의 둘러보기를 아직 보지 않았다. 저장소를 읽지 못하면 본 것으로 본다(표시를 못 남기면 새로고침마다 뜬다) */
export async function tourPending(kind: TourKind): Promise<boolean> {
	try {
		return (await (await getPlatform()).storage.get(tourKey(kind))) === null;
	} catch {
		return false;
	}
}

/**
 * 둘러보기를 시작한다: 첫 말풍선이 뜰 때 표시를 적는다. 적지 못하면 false(띄우지 않는다).
 * 그 시즌의 첫 진입 안내를 본 것으로 센다(둘러보기가 뜨는 진입에는 첫 진입 안내가 없다).
 */
export async function startTour(kind: TourKind, code: string): Promise<boolean> {
	try {
		const storage = (await getPlatform()).storage;
		await storage.set(tourKey(kind), { v: 1, seenAt: new Date().toISOString() });
		await mark(kind === 'before' ? hintKey(code) : revealedHintKey(code));
		return true;
	} catch {
		return false;
	}
}

export async function revealedEntryBubble(
	code: string,
	who: { canRead: boolean; hasAnswer: boolean }
): Promise<RevealedHint | null> {
	if (!who.canRead) return 'outsider';
	if (!who.hasAnswer) return 'owner';
	if (await seen(revealedHintKey(code))) return null;
	await mark(revealedHintKey(code));
	return 'read';
}
