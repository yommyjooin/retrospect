<!-- 화면을 옮긴 뒤 토스트(notice.svelte.ts). 제 토스트가 없는 화면(웹 첫 주소)이 그린다. -->
<script lang="ts">
	import Toast from '../Toast.svelte';
	import { heldForNext, notice } from './notice.svelte';
</script>

<Toast text={heldForNext() ? null : notice.text} key={notice.key} onhide={() => (notice.text = null)} />
