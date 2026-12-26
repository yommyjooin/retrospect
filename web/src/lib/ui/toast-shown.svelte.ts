// 지금 보이는 토스트가 있는가(#454). 토스트 자리는 화면에 하나뿐이라, 늦게 온 글(`ui/notice`)은 제 토스트가 보이는 동안 기다리고 끝난 뒤 보인다.
// `Toast`·`ActionToast`가 글이 있는 동안 올리고 내린다. 시간을 재거나 되풀이해 묻지 않는다: 값이 바뀌면 보는 쪽이 다시 그려진다.
export const shown = $state({ n: 0 });

/** 보이는 토스트 하나를 올리고, 내리는 함수를 돌려준다(`$effect`가 읽지 않게 `untrack`으로 쓴다) */
export function markShown(): () => void {
	shown.n += 1;
	return () => {
		shown.n -= 1;
	};
}
