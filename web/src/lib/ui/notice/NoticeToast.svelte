<!-- 화면을 옮긴 뒤·늦게 온 응답의 토스트(notice.svelte.ts). 제 토스트가 보이는 동안은 기다리고 끝난 뒤 보인다(같은 자리라 겹치지 않게). 알림 자리는 늘 있다.
  띄운 순간 그 글은 기다리는 목록에서 나간다: 이 화면이 사라져도 옮겨 간 화면이 같은 글을 다시 띄우지 않는다. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import Toast from '../Toast.svelte';
	import { shown } from '../toast-shown.svelte';
	import { notice, takeNotice } from './notice.svelte';

	let current = $state<{ text: string; key: number } | null>(null);
	let seq = 0;
	$effect(() => {
		// 다음 글을 가져온다: 지금 띄운 글이 없고, 다른 토스트가 보이지 않고, 기다리는 글이 있을 때
		if (current !== null || shown.n > 0 || notice.text === null) return;
		untrack(() => {
			const text = takeNotice();
			if (text !== null) current = { text, key: (seq += 1) };
		});
	});
</script>

<Toast text={current?.text ?? null} key={current?.key} quiet onhide={() => (current = null)} />
