// 전체 화면 위 화면(넘겨보기·연출 끝 장면)이 열린 동안 뒤 화면을 inert로 둔다. ui/sheet/Sheet.svelte와 같은 방식이다.
// 돌려주는 함수를 부르면 되돌리고, 열기 전에 포커스가 있던 요소가 아직 있으면 포커스를 돌려준다.
export function inertBehind(root: HTMLElement): () => void {
	const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	const inerted: HTMLElement[] = [];
	for (let node: HTMLElement | null = root; node && node !== document.body; node = node.parentElement) {
		const parent: HTMLElement | null = node.parentElement;
		if (!parent) break;
		for (const sibling of parent.children) {
			if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
				sibling.inert = true;
				inerted.push(sibling);
			}
		}
	}
	return () => {
		for (const el of inerted) el.inert = false;
		if (opener?.isConnected) opener.focus();
	};
}
