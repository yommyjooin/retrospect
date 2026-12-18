<!--
  방 화면의 목록 칸(flows 11 "방 화면 공통 배치", #543): 목록 칸 머리 + 스크롤되는 목록 영역 하나. 내 아지트(기념품)와 남의 아지트(함께한 시즌)가 같이 쓴다.
  - 목록 영역: `role="list"` + `tabindex="0"`(키보드로 스크롤), 접근 이름 = 칸 머리 글자(aria-labelledby). 부르는 쪽이 항목을 `role="listitem"` 안에 둔다.
    칸 머리 아래부터 아래 탭 위까지 남는 높이를 다 쓰고, 목록 넘침일 때만 이 영역 안에서 스크롤된다(문서는 스크롤되지 않는다).
  - 더 있다는 표시: 목록 넘침일 때만. 맨 아래가 아니면 아래 가장자리, 맨 위가 아니면 위 가장자리에 옅은 그림자(검정 0→55%, 30px). 장식이라 화면 읽기에 읽히지 않는다(가상 요소).
  - `topSignal`: 값이 바뀔 때마다 목록 영역을 맨 위로(같은 탭을 다시 눌렀을 때, 방은 그대로).
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	let { title, topSignal = 0, children }: { title: string; topSignal?: number; children: Snippet } = $props();

	const uid = $props.id();
	const labelId = `${uid}-label`;

	let area = $state<HTMLElement>();
	let fadeTop = $state(false);
	let fadeBottom = $state(false);

	/** 넘침·스크롤 자리를 다시 본다 */
	function measure() {
		const el = area;
		if (!el) return;
		const over = el.scrollHeight > el.clientHeight + 1;
		fadeTop = over && el.scrollTop > 1;
		fadeBottom = over && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
	}

	// 칸 크기나 항목이 바뀌어도 넘침이 달라질 수 있다
	$effect(() => {
		const el = area;
		if (!el) return;
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		for (const child of Array.from(el.children)) ro.observe(child);
		const mo = new MutationObserver(() => {
			for (const child of Array.from(el.children)) ro.observe(child);
			measure();
		});
		mo.observe(el, { childList: true });
		measure();
		return () => {
			ro.disconnect();
			mo.disconnect();
		};
	});

	$effect(() => {
		void topSignal;
		untrack(() => area?.scrollTo({ top: 0 }));
	});
</script>

<h2 class="lh" id={labelId}>{title}</h2>
<div class="wrap" class:fade-t={fadeTop} class:fade-b={fadeBottom}>
	<!-- 키보드로 스크롤하려면 목록 영역에 초점이 닿아야 한다(flows 11 "목록 영역 접근성") -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="area" role="list" tabindex="0" aria-labelledby={labelId} bind:this={area} onscroll={measure}>
		{@render children()}
	</div>
</div>

<style>
	.lh {
		flex: none;
		padding: 14px var(--pad) 6px;
		font: var(--t-label);
		color: var(--on-bg-sub);
	}
	.wrap {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.area {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 0 var(--pad) 12px;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--on-bg-sub) transparent;
	}
	.area::-webkit-scrollbar {
		width: 4px;
	}
	.area::-webkit-scrollbar-thumb {
		background: var(--on-bg-sub);
		border-radius: 2px;
	}
	.area:focus-visible {
		outline: 2px solid var(--on-bg);
		outline-offset: -4px;
	}
	.area > :global(*) {
		flex: none;
	}
	.wrap::before,
	.wrap::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 30px;
		pointer-events: none;
		z-index: 1;
		opacity: 0;
	}
	.wrap::before {
		top: 0;
		background: linear-gradient(0deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.55));
	}
	.wrap::after {
		bottom: 0;
		background: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.55));
	}
	.wrap.fade-t::before,
	.wrap.fade-b::after {
		opacity: 1;
	}
</style>
