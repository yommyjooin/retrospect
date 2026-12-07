// 화면을 옮긴 뒤 띄우는 토스트(web-client-ui.md, system.md 10절). 기능을 모른다: 글 하나와 다시 띄우기 열쇠만 둔다.
// 예: 시즌을 닫으면 관리 → 마당으로 옮긴 뒤 "시즌을 닫았어요", 계정을 지우면 웹 첫 주소에서 토스트(#171).
// 그리는 것은 routes/+layout.svelte의 NoticeToast 하나다.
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
