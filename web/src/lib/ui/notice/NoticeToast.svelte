<!-- 화면을 옮긴 뒤·늦게 온 응답의 토스트(notice.svelte.ts). 제 토스트가 보이는 동안은 기다리고 끝난 뒤 보인다(같은 자리라 겹치지 않게). 알림 자리는 늘 있다. -->
<script lang="ts">
	import Toast from '../Toast.svelte';
	import { shown } from '../toast-shown.svelte';
	import { hideNotice, heldForNext, notice } from './notice.svelte';
</script>

<Toast text={shown.n > 0 || heldForNext() ? null : notice.text} key={notice.key} quiet onhide={hideNotice} />
