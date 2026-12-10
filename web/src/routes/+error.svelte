<!-- 모르는 경로는 "링크를 열 수 없음"(web-client.md 1-2). 초대 코드 404와 같은 화면이다(SPA라 응답 상태는 200). -->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { LinkError } from '#lib/features/season/index.js';
</script>

<svelte:head>
	<title>{pageTitle(screenNames.linkError)}</title>
</svelte:head>

<LinkError />
