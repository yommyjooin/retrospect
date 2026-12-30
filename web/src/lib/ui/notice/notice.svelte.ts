// 화면을 옮긴 뒤 띄우는 토스트(web-client-ui.md, system.md 10절). 기능을 모른다: 글과 다시 띄우기 열쇠만 둔다.
// 예: 시즌을 닫으면 관리 → 마당으로 옮긴 뒤 "시즌을 닫았어요", 계정을 지우면 웹 첫 주소에서 토스트(#171).
// 옮겨 간 화면이 그린다: 웹 첫 주소는 NoticeToast, 토스트가 따로 있는 화면(마당·다이어리)은 lendNotice()로 빌려 제 토스트에 띄운다.
// 알림 자리(role=status)를 화면마다 하나만 두려고 레이아웃에 두지 않는다.
//
// 늦게 온 응답의 토스트(#454)도 이 길 하나다: 온 차례로 담고, 자리 있는 화면이 하나씩 보인다. 다음 글은 앞 토스트가 스스로 사라지는 끝남 신호(`hideNotice`,
// 받아 가는 화면은 자기 토스트가 비는 때)에 이어서 띄운다. 따로 시간을 재지 않는다. 기기에 저장하지 않는다.
// 로그인이 바뀌면 그 전에 담은 글은 버린다: 글마다 담을 때의 로그인 표를 기억하고, 지금 표와 다르면 버린다(`discardStaleNotices`).
// 바뀐 뒤에 담은 글(로그아웃·계정이 바뀌어 처리하지 못했다는 글)은 표가 지금과 같아 남는다.
/** `from`: 옮겨 갈 화면에서 보일 글이다(떠나는 화면의 주소). 그 주소의 화면은 이 글을 띄우지 않는다 */
type Item = { readonly text: string; readonly ticket: string; readonly from?: string };
const here = (): string => globalThis.location?.pathname ?? '';
const waitsForNext = (i: { from?: string } | null): boolean => i?.from !== undefined && i.from === here();

let ticketNow: () => string = () => '';
/** 앞 문서가 이어 준 글의 표: 새 문서는 아직 누구의 로그인인지 모르는 때 받으므로 로그인이 확인돼도 버리지 않는다(앞 문서가 바뀐 뒤의 글만 맡겼다) */
const CARRIED = '*';
const valid = (i: Item, now: string): boolean => i.ticket === now || i.ticket === CARRIED;

/** 지금 로그인 표를 알려 주는 함수를 건다(레이아웃이 한 번). 이 모듈은 기능을 모른다 */
export function bindNoticeLogin(fn: () => string): void {
	ticketNow = fn;
}

class NoticeState {
	/** 지금 보일(또는 받아 갈) 글 */
	text = $state<string | null>(null);
	key = $state(0);
	ticket = '';
	from: string | undefined = undefined;
	rest: Item[] = [];
}

export const notice = new NoticeState();

function setCurrent(item: Item | null): void {
	notice.text = item?.text ?? null;
	notice.ticket = item?.ticket ?? '';
	notice.from = item?.from;
	if (item) notice.key += 1;
}

/** 다음 글을 올린다. 로그인이 바뀌기 전에 담은 글은 건너뛴다 */
function advance(): void {
	const now = ticketNow();
	let next: Item | undefined;
	while ((next = notice.rest.shift()) !== undefined) if (valid(next, now)) break;
	setCurrent(next !== undefined && valid(next, now) ? next : null);
}

/**
 * 토스트를 띄운다(다음 화면에서도 보인다). 앞 글이 아직 있으면 그 뒤에 담는다.
 * `next`: 곧 옮겨 갈 화면에서 보일 글이다(로그아웃·계정 삭제·시즌 닫기): 떠나는 화면은 띄우지 않는다(화면을 옮긴 뒤 한 번만 보이게)
 */
export function showNotice(text: string, opts?: { next?: boolean }): void {
	const item: Item = { text, ticket: ticketNow(), from: opts?.next ? here() : undefined };
	if (notice.text === null) setCurrent(item);
	else if (!opts?.next && waitsForNext(notice)) {
		// 앞 글은 옮겨 갈 화면의 것이라 이 화면에서는 보이지 않는다: 이 화면의 글을 막지 않게 먼저 올린다(#755)
		notice.rest.unshift({ text: notice.text, ticket: notice.ticket, from: notice.from });
		setCurrent(item);
	} else notice.rest.push(item);
}

/** 앞 문서가 이어 준 글을 담는다(`showNotice`와 같되 로그인이 확인돼도 버리지 않는다) */
export function showCarriedNotice(text: string): void {
	const item: Item = { text, ticket: CARRIED };
	if (notice.text === null) setCurrent(item);
	else notice.rest.push(item);
}

/** 보이던 글이 사라졌다(토스트의 끝남 신호): 다음 글을 올린다 */
export function hideNotice(): void {
	advance();
}

/** 지금 글은 옮겨 갈 화면에서 보일 글이라 이 화면은 띄우지 않는다 */
export function heldForNext(): boolean {
	return notice.text !== null && waitsForNext(notice);
}

/**
 * 제 토스트가 있는 화면이 지금 글을 빌린다(목록에서 내리지 않는다). 글은 그 토스트가 다 보인 뒤 `finishNotice`로 내린다:
 * 다 보기 전에 화면을 옮기면 글이 남아 옮겨 간 화면이 이어 보이고, 다 보인 글은 다시 나오지 않는다(`NoticeToast`와 같은 규칙).
 * 옮겨 갈 화면의 글이라 이 화면은 띄우지 않을 때, 비었을 때는 `null`
 */
export function lendNotice(): { text: string; lent: number } | null {
	if (notice.text === null) return null;
	if (notice.ticket !== ticketNow() && notice.ticket !== CARRIED) {
		advance();
		return lendNotice();
	}
	if (waitsForNext(notice)) return null;
	return { text: notice.text, lent: notice.key };
}

/** 빌린 글이 다 보였다: 목록에서 내리고 다음 글을 올린다. 그사이 로그인이 바뀌어 이미 내려갔으면 아무것도 하지 않는다 */
export function finishNotice(lent: number): void {
	if (notice.text !== null && notice.key === lent) advance();
}

/** 로그인이 바뀌었다: 그 전에 담은 글을 버린다. 바뀐 뒤에 담은 글은 남는다 */
export function discardStaleNotices(): void {
	const now = ticketNow();
	notice.rest = notice.rest.filter((i) => valid(i, now));
	if (notice.text !== null && notice.ticket !== now && notice.ticket !== CARRIED) advance();
}

/** 기다리는 글 모두(보이는 글 먼저, 온 차례). 문서를 새로 여는 이동이 이어 가져간다. 로그인이 바뀌기 전에 담은 글은 뺀다 */
export function pendingNotices(): string[] {
	const now = ticketNow();
	const out: string[] = [];
	if (notice.text !== null && (notice.ticket === now || notice.ticket === CARRIED)) out.push(notice.text);
	for (const i of notice.rest) if (valid(i, now)) out.push(i.text);
	return out;
}
