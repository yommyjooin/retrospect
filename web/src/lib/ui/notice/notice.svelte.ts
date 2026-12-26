// 화면을 옮긴 뒤 띄우는 토스트(web-client-ui.md, system.md 10절). 기능을 모른다: 글 하나와 다시 띄우기 열쇠만 둔다.
// 예: 시즌을 닫으면 관리 → 마당으로 옮긴 뒤 "시즌을 닫았어요", 계정을 지우면 웹 첫 주소에서 토스트(#171).
// 옮겨 간 화면이 그린다: 웹 첫 주소는 NoticeToast, 토스트가 따로 있는 화면(마당)은 takeNotice()로 받아 제 토스트에 띄운다.
// 알림 자리(role=status)를 화면마다 하나만 두려고 레이아웃에 두지 않는다.
class NoticeState {
	text = $state<string | null>(null);
	key = $state(0);
}

export const notice = new NoticeState();

/** 다음 화면에서도 보이는 토스트를 띄운다 */
export function showNotice(text: string): void {
	notice.text = text;
	notice.key += 1;
}

/** 기다리는 글을 꺼낸다(꺼내면 비운다). 제 토스트가 있는 화면이 쓴다 */
export function takeNotice(): string | null {
	const t = notice.text;
	notice.text = null;
	return t;
}

/**
 * 늦게 온 응답의 토스트(#454): 응답이 온 때 있는 화면에 한 번 보이고 쌓아 두지 않는다. 화면을 옮겨 가는 `showNotice`와 다른 길이다
 * (옮겨 간 화면이 받아 가는 글이 아니라, 지금 화면 위에 바로 뜬다). 레이아웃이 그린다
 */
export const late = new NoticeState();

export function tellNow(text: string): void {
	late.text = text;
	late.key += 1;
}
