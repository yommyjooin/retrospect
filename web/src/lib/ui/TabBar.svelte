<!--
  아래 탭 바(web-client-ui.md 2-3, system.md 8-4). 색 테마의 색. 지금 탭은 aria-current="page"와 굵은 밑줄(색만으로 알리지 않음).
  키보드가 열리면(watchKeyboard가 <html data-kb>를 단다) 숨긴다.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';

	/** href는 앱 경로(기본 경로 없이)다. ui는 앱의 경로 표를 몰라 string으로 받는다. */
	type Tab = { href: string; label: string };
	let { items, current }: { items: Tab[]; current: string } = $props();

	/**
	 * 기본 경로를 붙인다(SvelteKit resolve). 경로가 경로 표에 있는지는 쓰는 쪽(routes)이 맞춘다.
	 * ?·# 없는 Path로 받는다: 경로 표가 커지자(#30·#171 병합) PathnameWithSearchOrHash 전체로는 resolve 인자 풀이가 깨졌다.
	 */
	const link = (href: string) => resolve(href as Path);
</script>

<nav class="tabbar" aria-label="아래 탭">
	{#each items as item (item.href)}
		<a href={link(item.href)} aria-current={item.href === current ? 'page' : undefined}>{item.label}</a>
	{/each}
</nav>

<style>
	.tabbar {
		position: fixed;
		left: var(--col-x);
		width: var(--col-w);
		bottom: 0;
		display: flex;
		padding-bottom: env(safe-area-inset-bottom, 0px);
		background: var(--tab-bg);
		z-index: 4;
	}
	:global(html[data-kb]) .tabbar {
		display: none;
	}
	a {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 48px;
		min-height: var(--tab-h);
		font: var(--t-meta-strong);
		color: var(--tab-ink);
		text-decoration: none;
	}
	a[aria-current='page'] {
		color: var(--tab-on);
		text-decoration: underline;
		text-decoration-thickness: 3px;
		text-underline-offset: 6px;
	}
</style>
