// 마당 위에 쌓인 기록의 층(#744). 층의 목록(`page.state.stack`)이 원본이다: 층 하나가 브라우저 기록 한 칸이다.
// 깊이와 되돌아갈 칸 수는 이 파일의 함수만 센다(화면 코드에서 층을 더하며 세지 않는다).
// 층: sheet 시트, contribute 질문 목록, flip 넘겨보기, writer 글쓰기, edit 고치기(읽기 기록 위 하나 더), login 로그인 시트, confirm 확인 창, reveal 연출.
// SvelteKit의 비공개 기록 정보는 읽지 않는다(#500). 목록은 `goto(..., { shallow, state, persistState })`의 기록 상태에 실려 새로고침 뒤에도 남는다.

export type Layer = NonNullable<App.PageState['stack']>[number];

/** 옛 기록을 목록으로 읽는 데 필요한 칸만 */
type StateLike = Pick<App.PageState, 'stack' | 'sheet' | 'contribute' | 'flip' | 'writer' | 'login' | 'confirm' | 'reveal'>;

/**
 * 목록이 없는 옛 기록(이 목록을 넣기 전에 쌓인 것)을 한 번 목록으로 읽는다. 순서는 쌓는 순서의 짐작이다.
 * 한 릴리스 뒤 지운다(#744). 그 뒤로는 `stack`만 쓴다
 */
export function fromLegacy(s: StateLike): Layer[] {
	const out: Layer[] = [];
	if (s.sheet !== undefined) out.push('sheet');
	if (s.contribute !== undefined) out.push('contribute');
	if (s.flip !== undefined) out.push('flip');
	if (s.writer !== undefined) {
		out.push('writer');
		// 고치기는 읽기 기록 위에 하나 더 쌓였다. 새로고침이 고치기를 읽기로 바꿔도 `depth`가 칸 수를 알려 준다(옛 `writer.depth`)
		if (s.writer.view === 'edit' || s.writer.depth === 2) out.push('edit');
	}
	if (s.login !== undefined) out.push('login');
	if (s.confirm !== undefined) out.push('confirm');
	if (s.reveal !== undefined) out.push('reveal');
	return out;
}

/** 이 기록의 층 목록 */
export function stackOf(s: StateLike): Layer[] {
	return s.stack !== undefined ? [...s.stack] : fromLegacy(s);
}

/** 층 하나를 쌓는다(기록 한 칸) */
export function pushed(stack: readonly Layer[], layer: Layer): Layer[] {
	return [...stack, layer];
}

/** 맨 위 층을 다른 층으로 바꾼다(기록을 바꿔 넣을 때). 비어 있으면 쌓는다 */
export function swapTop(stack: readonly Layer[], layer: Layer): Layer[] {
	return stack.length === 0 ? [layer] : [...stack.slice(0, -1), layer];
}

/** 마당만 보이려면 돌아갈 칸 수 */
export function popsToYard(stack: readonly Layer[]): number {
	return stack.length;
}

/** `layer` 위에 쌓인 칸 수(그 층은 남는다). 그 층이 없으면 null */
export function popsAbove(stack: readonly Layer[], layer: Layer): number | null {
	const i = stack.lastIndexOf(layer);
	return i < 0 ? null : stack.length - 1 - i;
}

/** `layer`와 그 위에 쌓인 칸 수(그 층도 닫힌다). 그 층이 없으면 null */
export function popsBelow(stack: readonly Layer[], layer: Layer): number | null {
	const i = stack.lastIndexOf(layer);
	return i < 0 ? null : stack.length - i;
}

/** 새로고침 뒤 다시 그리는 층: 질문 시트·글쓰기·로그인 시트(03 "글쓰기·로그인 중 새로고침"). 그 밖의 층(확인 창·넘겨보기·질문 목록·연출)은 닫힌 채 다시 연다 */
const REDRAWN: ReadonlySet<Layer> = new Set<Layer>(['sheet', 'writer', 'edit', 'login']);

/** 새로고침으로 되살아난 목록에서 남길 앞쪽 칸 수. 다시 그리지 않는 층이 나오면 거기서부터 돌아간다 */
export function redrawnLength(stack: readonly Layer[]): number {
	const i = stack.findIndex((l) => !REDRAWN.has(l));
	return i < 0 ? stack.length : i;
}
