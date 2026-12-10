<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { screenViewed } from '#lib/features/auth/index.js';
	import '#lib/ui/global.css';
	import { watchKeyboard } from '#lib/ui/viewport.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// 키보드 높이 --kb를 <html>에 적는다(web-client-ui.md 2-2). 앱 시작 때 한 번.
	$effect(() => watchKeyboard());

	// 화면 보기(#193, web-client-auth.md 6절): 경로 틀만, 한 화면에 한 번. 시트(shallow 기록)·replaceState는 새 화면이 아니다
	// (afterNavigate가 돌지 않는다). 실제 주소·쿼리·해시는 보내지 않는다.
	afterNavigate(({ to }) => {
		if (to !== null) screenViewed(to.route.id, to.url.pathname);
	});
</script>

{@render children()}
