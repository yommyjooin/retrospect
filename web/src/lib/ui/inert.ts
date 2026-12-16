// 전체 화면 위 화면(넘겨보기·연출 끝 장면·종이 글쓰기)이 열린 동안 뒤 화면을 inert로 둔다. ui/sheet/Sheet.svelte와 같은 방식이다.
// 돌려주는 함수를 부르면 되돌리고, 열기 전에 포커스가 있던 요소가 아직 있으면 포커스를 돌려준다.
// keep: 이 선택자에 맞는 요소(토스트 영역)는 inert 밖에 둔다. 스크린리더가 읽어야 하는 알림이다(#437).
// keep을 품은 형제는 통째로 막지 않고 그 안에서 keep이 아닌 것만 막는다.
export function inertBehind(root: HTMLElement, options: { keep?: string } = {}): () => void {
	const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	const inerted: HTMLElement[] = [];
	const keep = options.keep;
	const holdsKeep = (el: HTMLElement) => keep !== undefined && (el.matches(keep) || el.querySelector(keep) !== null);
	const block = (parent: HTMLElement, except: HTMLElement | null) => {
		for (const child of parent.children) {
			if (child === except || !(child instanceof HTMLElement) || child.inert) continue;
			if (!holdsKeep(child)) {
				child.inert = true;
				inerted.push(child);
			} else if (!child.matches(keep ?? '')) block(child, null);
		}
	};
	for (let node: HTMLElement | null = root; node && node !== document.body; node = node.parentElement) {
		const parent: HTMLElement | null = node.parentElement;
		if (!parent) break;
		block(parent, node);
	}
	return () => {
		for (const el of inerted) el.inert = false;
		if (opener?.isConnected) opener.focus();
	};
}
