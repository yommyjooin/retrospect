<!--
  시즌 안 화면 머리와 띠(G2 안 3, #567·#543·#568). 남의 아지트 `SeasonView`와 다이어리 `SeasonPage`가 같이 쓴다(flows 11 "시즌 안 화면 공통" "두 화면이 다른 곳").
  ← 줄(56, 위에 고정)과 꽉 찬 띠(`--bg`, 칸 폭, 카드 아님)가 한 덩어리다. 띠: 기념품 그림 64 + `<h1>` 시즌 이름 + (남의 아지트) 주인 줄 + 공개일 줄(끝에 꼬리표).
  내린 뒤 상태(`<h1>` 아래 끝 ≤ ← 줄 아래 끝 56): ← 줄 가운데에 시즌 이름(`aria-hidden`, 한 줄 …)과 아래 2 먹 선. 올리면 사라진다(움직임 없음).
  받는 중(`title`이 null): 띠 자리(키 `bandMin`)를 바탕색으로만 그린다(글·그림·링크 없음).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import BackButton from '#lib/ui/BackButton.svelte';
	import KeepsakeArt from './KeepsakeArt.svelte';

	type Props = {
		backLabel: string;
		onback: () => void;
		/** 시즌 이름. 받는 중이면 null */
		title: string | null;
		/** 공개일 줄 글 */
		day: string;
		/** 공개일 줄 끝 꼬리표 칩("닫힘", "지운 시즌"). 칩은 부르는 쪽이 `status-chip`으로 그린다 */
		tags?: Snippet;
		/** 공개일 줄 맨 오른쪽(다이어리 "마당 보기", #544). 없으면 빈 자리도 없다 */
		dayEnd?: Snippet;
		/** 이름 아래 주인 줄(남의 아지트) */
		owner?: Snippet;
		/** ← 줄 오른쪽(남의 아지트 "마당 보기") */
		end?: Snippet;
		/** 띠 최소 높이(주인 줄이 있으면 118, 없으면 90) */
		bandMin?: number;
	};
	let { backLabel, onback, title, day, tags, dayEnd, owner, end, bandMin = 118 }: Props = $props();

	// 내린 뒤 상태: <h1> 아래 끝이 ← 줄 아래 끝(56) 위로 지나갔다(스크롤할 것이 없으면 늘 맨 위 상태)
	const BAR_H = 56;
	let titleEl = $state<HTMLElement>();
	let scrolled = $state(false);
	$effect(() => {
		const el = titleEl;
		if (!el) {
			scrolled = false;
			return;
		}
		const update = () => (scrolled = el.getBoundingClientRect().bottom <= BAR_H);
		update();
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		const ro = new ResizeObserver(update);
		ro.observe(el);
		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
			ro.disconnect();
		};
	});
</script>

<header class="bar surface-theme" class:scrolled>
	<BackButton label={backLabel} onclick={onback} />
	{#if scrolled && title}<span class="bt" aria-hidden="true">{title}</span>{:else}<span class="bt gap"></span>{/if}
	{#if title !== null && end}{@render end()}{/if}
</header>
<section class="band surface-theme" style:min-height="{bandMin}px">
	{#if title !== null}
		<KeepsakeArt size={64} />
		<div class="bx">
			<h1 bind:this={titleEl}>{title}</h1>
			{#if owner}{@render owner()}{/if}
			<p class="day">{day}{#if tags}{@render tags()}{/if}{#if dayEnd}<span class="dend">{@render dayEnd()}</span>{/if}</p>
		</div>
	{/if}
</section>

<style>
	/* ← 줄: 높이 56, 위에 고정. 줄 안 시즌 이름은 남는 폭만 쓰고 오른쪽 링크를 밀어내지 않는다 */
	.bar {
		position: sticky;
		top: 0;
		z-index: 4;
		display: flex;
		align-items: center;
		gap: 4px;
		height: 56px;
		padding: 0 var(--pad);
		background: var(--bg);
		color: var(--on-bg);
	}
	/* 내린 뒤 상태의 아래 선: 줄 높이를 바꾸지 않으려고 그림자로 긋는다 */
	.bar.scrolled {
		box-shadow: 0 2px 0 var(--ink);
	}
	.bt {
		flex: 1;
		min-width: 0;
		font: var(--t-scene);
		color: var(--on-bg);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* 띠: 칸 폭을 꽉 채운다(카드 아님). 받는 중에도 같은 키 */
	.band {
		display: flex;
		align-items: flex-start;
		gap: 16px;
		padding: 4px var(--pad) 20px;
		background: var(--bg);
		color: var(--on-bg);
		border-bottom: 2px solid var(--ink);
	}
	.bx {
		flex: 1;
		min-width: 0;
	}
	h1 {
		font: 24px / 1.25 var(--f-title);
		color: var(--on-bg);
		overflow-wrap: anywhere;
	}
	.dend {
		margin-left: auto;
	}
	.day {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin-top: 2px;
		font: var(--t-meta);
		color: var(--on-bg-sub);
	}
</style>
