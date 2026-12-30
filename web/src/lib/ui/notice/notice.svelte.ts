// 화면을 옮긴 뒤 띄우는 토스트(web-client-ui.md, system.md 10절). 기능을 모른다: 글 하나와 다시 띄우기 열쇠만 둔다.
// 예: 시즌을 닫으면 관리 → 마당으로 옮긴 뒤 "시즌을 닫았어요", 계정을 지우면 웹 첫 주소에서 토스트(#171).
// 옮겨 간 화면이 그린다: 웹 첫 주소는 NoticeToast, 토스트가 따로 있는 화면(마당)은 takeNotice()로 받아 제 토스트에 띄운다.
// 알림 자리(role=status)를 화면마다 하나만 두려고 레이아웃에 두지 않는다.
class NoticeState {
	text = $state<string | null>(null);
	key = $state(0);
	/** 옮겨 갈 화면에서 보일 글이면 떠나는 화면의 주소 */
	from: string | undefined = undefined;
}

export const notice = new NoticeState();

const here = (): string => globalThis.location?.pathname ?? '';

/**
 * 다음 화면에서도 보이는 토스트를 띄운다.
 * `next`: 곧 옮겨 갈 화면에서 보일 글이다(로그아웃·계정 삭제·시즌 닫기와 지우기): 떠나는 화면은 띄우지 않는다(화면을 옮긴 뒤 한 번만 보이게)
 */
export function showNotice(text: string, opts?: { next?: boolean }): void {
	notice.from = opts?.next ? here() : undefined;
	notice.text = text;
	notice.key += 1;
}

/** 지금 글은 옮겨 갈 화면에서 보일 글이라 이 화면은 띄우지 않는다 */
export function heldForNext(): boolean {
	return notice.text !== null && notice.from !== undefined && notice.from === here();
}

/** 기다리는 글을 꺼낸다(꺼내면 비운다). 제 토스트가 있는 화면이 쓴다 */
export function takeNotice(): string | null {
	if (heldForNext()) return null;
	const t = notice.text;
	notice.text = null;
	return t;
}
