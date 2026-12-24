<!--
  마당 위 머리와 칩(flows 2 "마당 구성", flow-02-before.md 1-4, flow-03-reveal.md 2-5·2-6). 공개 전(Yard)과 공개 후(RevealedYard)가 같이 쓴다(#201에서 Yard에서 뺐다).
  - 머리: 로그인한 사람에게만 ←("시즌 목록으로")와 공유(초대) 버튼("초대장 보내기"). 로그인 전에는 이름만(flows 0-15).
    시즌 이름은 두 줄까지, 넘으면 둘째 줄 끝 "…"(h1 글은 전체라 스크린리더가 다 읽는다).
  - 시즌 주인(#171): head 자리에 머리를 바꿔 끼운다(features/season OwnerHead). 칩은 그 아래에 그대로.
  - 칩: 머리 아래 4px. 글은 쓰는 쪽이 준다(공개 전 "12월 25일 공개 예정", 공개 후 "공개 완료").
  - 전체가 누름을 통과시키고(pointer-events: none) 버튼만 받는다.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { messages } from './messages';

	type Props = {
		title: string;
		loggedIn: boolean;
		chip: string;
		head?: Snippet;
		onback: () => void;
		/** ←의 읽는 이름. 없으면 "시즌 목록으로"(#544) */
		backLabel?: string;
		oninvite: () => void;
		/** 머리의 "초대장 보내기" 입구를 둔다. 혼자 시즌은 없다(#737) */
		canInvite?: boolean;
	};

	let { title, loggedIn, chip, head, onback, backLabel, oninvite, canInvite = true }: Props = $props();
</script>

<div class="top">
	{#if head}
		{@render head()}
	{:else}
		<header class="head" class:signed={loggedIn}>
			{#if loggedIn}
				<button type="button" class="ibtn" aria-label={backLabel ?? messages.back} onclick={onback}>
					<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
						<path d="M1 4h7v1H1zM2 3h1v1H2zM3 2h1v1H3zM4 1h1v1H4zM2 5h1v1H2zM3 6h1v1H3zM4 7h1v1H4z" fill="currentColor" />
					</svg>
				</button>
			{/if}
			<h1>{title}</h1>
			{#if loggedIn && canInvite}
				<button type="button" class="ibtn" aria-label={messages.invite} onclick={oninvite}>
					<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
						<path
							d="M4 1h1v5H4zM3 2h1v1H3zM2 3h1v1H2zM5 2h1v1H5zM6 3h1v1H6zM1 5h1v3H1zM7 5h1v3H7zM2 7h5v1H2z"
							fill="currentColor"
						/>
					</svg>
				</button>
			{/if}
		</header>
	{/if}
	<!-- data-living-block: 살아 있는 마당의 움직임이 지나가지 않는 자리(#714) -->
<p class="chip" data-living-block>{chip}</p>
</div>

<style>
	/* 머리와 칩은 장면 위에 떠 있다. 머리가 두 줄로 늘면 하늘을 덮고 칩만 내려간다(시안 "디자이너가 판단한 것") */
	.top {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		pointer-events: none;
	}
	.head {
		align-self: stretch;
		min-height: 56px;
		display: flex;
		align-items: center;
		padding: 0 18px;
	}
	.head.signed {
		gap: 2px;
		padding: 4px 4px 0;
	}
	h1 {
		flex: 1;
		min-width: 0;
		font: var(--t-scene);
		color: var(--tx);
		text-shadow: var(--title-shadow);
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		word-break: keep-all;
		overflow-wrap: anywhere;
	}
	.ibtn {
		flex: none;
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx);
		filter: drop-shadow(2px 2px 0 var(--ink));
		cursor: pointer;
		pointer-events: auto;
	}
	.ibtn:focus-visible {
		outline: 3px dotted #fff1a8;
		outline-offset: -3px;
	}
	.chip {
		margin: 4px 0 0 12px;
		padding: 8px 12px 7px;
		border: 1.5px solid var(--ink);
		border-radius: 999px;
		background: #fff;
		color: var(--ink);
		font: var(--t-pixel);
	}
</style>
