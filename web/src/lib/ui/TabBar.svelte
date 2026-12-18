<!--
  아래 탭 바(web-client-ui.md 2-3, system.md 8-4). 색 테마의 색. 지금 탭은 aria-current="page"와 굵은 밑줄(색만으로 알리지 않음).
  탭마다 단색 도트 아이콘 + 글자(#489, design/current/azit-room-1216.md "탭 아이콘"). 아이콘은 장식이다(aria-hidden, 접근 이름은 글자 그대로).
  도트 모양은 부르는 쪽(routes/app-tabs.ts)이 준다: 줄마다 한 줄 글자, "K"인 칸이 점이다.
  키보드가 열리면(watchKeyboard가 <html data-kb>를 단다) 숨긴다.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';

	/** href는 앱 경로(기본 경로 없이)다. ui는 앱의 경로 표를 몰라 string으로 받는다. icon: 도트 그림(줄마다 한 줄, "K"가 점) */
	type Tab = { href: string; label: string; icon?: readonly string[] };
	/** onsame: 지금 탭을 다시 눌렀다(#543: 아지트 탭은 목록 영역을 맨 위로). 이동은 그대로 일어난다 */
	let { items, current, onsame }: { items: Tab[]; current: string; onsame?: () => void } = $props();

	/**
	 * 기본 경로를 붙인다(SvelteKit resolve). 경로가 경로 표에 있는지는 쓰는 쪽(routes)이 맞춘다.
	 * ?·# 없는 Path로 받는다: 경로 표가 커지자(#30·#171 병합) PathnameWithSearchOrHash 전체로는 resolve 인자 풀이가 깨졌다.
	 */
	const link = (href: string) => resolve(href as Path);

	/** 도트 그림을 사각형 목록으로(viewBox는 한 칸 여백) */
	function dots(icon: readonly string[]): { x: number; y: number }[] {
		const out: { x: number; y: number }[] = [];
		icon.forEach((row, y) => {
			for (let x = 0; x < row.length; x += 1) if (row[x] === 'K') out.push({ x, y });
		});
		return out;
	}
</script>

<nav class="tabbar" aria-label="아래 탭">
	{#each items as item (item.href)}
		<a
			href={link(item.href)}
			aria-current={item.href === current ? 'page' : undefined}
			onclick={() => item.href === current && onsame?.()}
		>
			{#if item.icon}
				<svg
					width="24"
					height="24"
					viewBox="-1 -1 {(item.icon[0]?.length ?? 0) + 2} {item.icon.length + 2}"
					shape-rendering="crispEdges"
					aria-hidden="true"
					focusable="false"
				>
					{#each dots(item.icon) as d, n (n)}<rect x={d.x} y={d.y} width="1" height="1" fill="currentColor" />{/each}
				</svg>
			{/if}
			<span>{item.label}</span>
		</a>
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
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-width: 48px;
		min-height: var(--tab-h);
		font: var(--t-meta-strong);
		color: var(--tab-ink);
		text-decoration: none;
	}
	svg {
		display: block;
	}
	a[aria-current='page'] {
		color: var(--tab-on);
	}
	/* 지금 탭의 굵은 밑줄은 글자에만 긋는다(아이콘 밑이 아니라) */
	a[aria-current='page'] span {
		text-decoration: underline;
		text-decoration-thickness: 3px;
		text-underline-offset: 6px;
	}
</style>
