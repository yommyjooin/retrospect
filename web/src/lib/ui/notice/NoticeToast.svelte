<!-- 화면을 옮긴 뒤 토스트(notice.svelte.ts). +layout.svelte가 한 번 그린다. -->
<script lang="ts">
	import Toast from '../Toast.svelte';
	import { notice } from './notice.svelte';
</script>

<Toast text={notice.text} key={notice.key} onhide={() => (notice.text = null)} />
