<script lang="ts">
	import '#lib/ui/global.css';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import { watchKeyboard } from '#lib/ui/viewport.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// 키보드 높이 --kb를 <html>에 적는다(web-client-ui.md 2-2). 앱 시작 때 한 번.
	$effect(() => watchKeyboard());
</script>

{@render children()}
<NoticeToast />
