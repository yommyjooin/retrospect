// 컴퓨터 달력·시각 목록의 팝오버 자리와 닫는 길(#461, system.md 8-3, flows 10 달력 7–9).
// 맨 위 층(popover="manual")에 그려 시트 가장자리에 잘리지 않는다. 눌린 줄 아래 6px, 모자라면 위 6px.
// 바깥 누름은 팝오버만 닫고 아래로 지나가지 않는다. 창 크기가 바뀌면 닫는다(PM 12-16: 뒤집기를 다시 판단하지 않는다).
const GAP = 6;

export type PopoverOptions = {
	/** 줄 묶음: 폭과 자리의 기준. 이 안의 누름은 줄 쪽이 처리한다 */
	anchor: HTMLElement;
	onclose: () => void;
};

export function popover(node: HTMLElement, options: PopoverOptions) {
	let { anchor, onclose } = options;
	let above: boolean | null = null;

	function place() {
		const r = anchor.getBoundingClientRect();
		const width = r.width;
		const left = Math.min(Math.max(r.left, 0), Math.max(0, window.innerWidth - width));
		node.style.width = `${width}px`;
		node.style.left = `${left}px`;
		if (above === null) {
			const height = node.offsetHeight;
			const room = window.innerHeight - r.bottom - GAP;
			above = room < height && r.top - GAP >= height;
		}
		if (above) {
			node.style.top = 'auto';
			node.style.bottom = `${window.innerHeight - r.top + GAP}px`;
		} else {
			node.style.bottom = 'auto';
			node.style.top = `${r.bottom + GAP}px`;
		}
	}

	function inside(target: EventTarget | null): boolean {
		return target instanceof Node && (node.contains(target) || anchor.contains(target));
	}

	function onmousedown(e: MouseEvent) {
		// 포커스가 아래 칸으로 옮겨 가지 않게
		if (!inside(e.target)) e.preventDefault();
	}
	function onclick(e: MouseEvent) {
		if (inside(e.target)) return;
		e.preventDefault();
		e.stopPropagation();
		onclose();
	}
	function onscroll(e: Event) {
		if (!node.contains(e.target as Node)) place();
	}

	node.showPopover();
	place();
	window.addEventListener('mousedown', onmousedown, true);
	window.addEventListener('click', onclick, true);
	window.addEventListener('scroll', onscroll, true);
	window.addEventListener('resize', onclose);

	return {
		update(next: PopoverOptions) {
			({ anchor, onclose } = next);
		},
		destroy() {
			window.removeEventListener('mousedown', onmousedown, true);
			window.removeEventListener('click', onclick, true);
			window.removeEventListener('scroll', onscroll, true);
			window.removeEventListener('resize', onclose);
			if (node.matches(':popover-open')) node.hidePopover();
		}
	};
}
