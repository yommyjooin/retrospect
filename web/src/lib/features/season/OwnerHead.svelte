<!--
  시즌 주인 마당 머리(flows 10 "만든 뒤 마당의 머리", 0-14, flow-04-season.md D-1–D-4).
  ← | 시즌 이름(두 줄까지, 넘으면 "…") | 공유 | "관리". 혼자 시즌은 공유 없음(정함 12-06 13차).
  이름이 줄었을 때만 이름이 버튼이고, 누르면 머리 아래 말풍선에 전체 이름(D-3, 12-06 11차 Q10-15). 다시 누르거나 빈 곳을 누르면 닫힌다.
  features/yard Yard의 head 자리에 끼운다(마당 그림은 흐름 02 몫). Yard 머리 줄(.top) 안에 놓여 공개일 칩이 그 아래로 내려간다.
  .top이 누름을 통과시키므로(pointer-events: none) 버튼만 누름을 받는다.
-->
<script lang="ts">
	import { headMessages as m } from './owner-messages';

	type Props = {
		title: string;
		/** 링크 시즌이면 공유(초대 시트) */
		canShare: boolean;
		onback: () => void;
		onshare: () => void;
		onmanage: () => void;
	};

	let { title, canShare, onback, onshare, onmanage }: Props = $props();

	let nameEl = $state<HTMLElement>();
	let clipped = $state(false);
	let showFull = $state(false);

	$effect(() => {
		const el = nameEl;
		if (!el) return;
		void title;
		const measure = () => (clipped = el.scrollHeight > el.clientHeight + 1);
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	});

	$effect(() => {
		if (!showFull) return;
		const close = (e: Event) => {
			if (e.target instanceof Node && nameEl?.parentElement?.contains(e.target)) return;
			showFull = false;
		};
		window.addEventListener('pointerdown', close, true);
		return () => window.removeEventListener('pointerdown', close, true);
	});
</script>

<header class="ohead">
	<button type="button" class="icon" aria-label={m.back} onclick={onback}>
		<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"
			><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" /></svg
		>
	</button>
	<div class="namewrap">
		{#if clipped}
			<button
				type="button"
				class="tname"
				aria-label={m.fullName(title)}
				aria-expanded={showFull}
				onclick={() => (showFull = !showFull)}
			>
				<span class="name" bind:this={nameEl}>{title}</span>
			</button>
		{:else}
			<h1 class="name" bind:this={nameEl}>{title}</h1>
		{/if}
		{#if showFull && clipped}
			<p class="ntag surface-paper" role="status">{title}</p>
		{/if}
	</div>
	{#if canShare}
		<button type="button" class="icon" aria-label={m.share} onclick={onshare}>
			<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"
				><path
					d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7"
					fill="none"
					stroke="currentColor"
					stroke-width="2.5"
					stroke-linejoin="round"
				/></svg
			>
		</button>
	{/if}
	<button type="button" class="tbtn" onclick={onmanage}>{m.manage}</button>
</header>

<style>
	.ohead {
		position: relative;
		align-self: stretch;
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 4px 8px;
		z-index: 2;
	}
	.icon,
	.tbtn {
		flex: none;
		min-width: 48px;
		min-height: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--tx);
		filter: drop-shadow(1px 1px 0 var(--ink));
		cursor: pointer;
		pointer-events: auto;
	}
	.tbtn {
		padding: 0 10px;
		font: var(--t-button-s);
		text-shadow: var(--title-shadow);
		filter: none;
	}
	.namewrap {
		position: relative;
		flex: 1;
		min-width: 0;
	}
	.name {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font: var(--t-scene);
		color: var(--tx);
		text-shadow: var(--title-shadow);
		text-align: left;
		overflow-wrap: anywhere;
	}
	.tname {
		display: block;
		width: 100%;
		min-height: 48px;
		border: 0;
		background: none;
		cursor: pointer;
		pointer-events: auto;
	}
	.ntag {
		position: absolute;
		left: 0;
		top: calc(100% + 12px);
		max-width: min(320px, 90vw);
		padding: 10px 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
		font: var(--t-body);
		box-shadow: 0 3px 0 var(--ink);
		z-index: 3;
	}
	.ntag::before {
		content: '';
		position: absolute;
		left: 18px;
		top: -8px;
		width: 12px;
		height: 12px;
		background: var(--paper);
		border-left: 2px solid var(--line);
		border-top: 2px solid var(--line);
		transform: rotate(45deg);
	}
</style>
