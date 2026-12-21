// 키보드 높이 --kb(web-client-ui.md 2-2). 기능을 모른다.
// --kb = max(0, innerHeight − (visualViewport.height + visualViewport.offsetTop)).
// 레이아웃이 키보드와 함께 줄어드는 곳(Android Chrome + interactive-widget, Capacitor)에서는 0이다.
// --vv-top = 키보드가 있을 때 visualViewport.offsetTop(보이는 영역 위끝). 시트 위끝이 화면 밖으로 밀리지 않게(#640).
// <html>에 --kb, --vv-top과 data-kb(키보드가 있을 때만)를 적는다. CSS는 var(--kb, 0px), 숨김은 html[data-kb].

function write(px: number, top = 0): void {
	const html = document.documentElement;
	html.style.setProperty('--vv-top', `${top}px`);
	html.style.setProperty('--kb', `${px}px`);
	if (px > 0) html.dataset.kb = '';
	else delete html.dataset.kb;
}

/** 키보드 높이를 따라 적기 시작한다. 돌려준 함수를 부르면 멈춘다. 앱 시작 때 한 번 부른다. */
export function watchKeyboard(): () => void {
	const vv = window.visualViewport;
	const update = () => {
		const v = window.visualViewport;
		if (!v) return write(0);
		const kb = Math.max(0, Math.round(window.innerHeight - (v.height + v.offsetTop)));
		// iOS는 키보드가 있을 때 보이는 영역(visualViewport)을 아래로 밀 수 있다. position: fixed는 안 밀리므로 민 만큼을 --vv-top으로 알린다.
		write(kb, kb > 0 ? Math.max(0, Math.round(v.offsetTop)) : 0);
	};
	update();
	if (!vv) return () => {};
	vv.addEventListener('resize', update);
	vv.addEventListener('scroll', update);
	window.addEventListener('resize', update);
	return () => {
		vv.removeEventListener('resize', update);
		vv.removeEventListener('scroll', update);
		window.removeEventListener('resize', update);
	};
}

/** 가운데 한 칸의 너비(global.css `--col-w`와 같은 식, system.md 10-1). 장면 상자를 아직 못 잰 첫 순간의 값으로만 쓴다. 잰 뒤에는 상자의 clientWidth를 본다. */
export function columnWidth(windowWidth: number): number {
	return windowWidth >= 900 ? 480 : Math.min(windowWidth, 440);
}
