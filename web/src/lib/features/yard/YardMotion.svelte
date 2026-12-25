<!--
	마당의 살아 있는 움직임(#714, #765): 살아 있는 마당 층과 "정지"·"재생" 단추. 공개 후·공개 전 마당이 같이 쓴다.
	상태는 부르는 쪽이 `createYardMotion`으로 만들어 넘긴다(`Scene`의 paused·snow도 같은 값에서 읽는다).
	움직임 줄이기에서는 단추가 없다(움직이는 것이 없다).
-->
<script lang="ts">
	import { LivingYard } from '#lib/scene/index.js';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { messages } from './messages';
	import type { YardMotionState } from './yard-motion.svelte';

	let { motion }: { motion: YardMotionState } = $props();
</script>

<LivingYard paused={motion.held} bind:drops={motion.drops} />
{#if !motion.reduced}
	<button
		type="button"
		class="stop"
		aria-label={motion.stopped ? messages.moveResume : messages.moveStop}
		onclick={() => (motion.stopped = !motion.stopped)}
	>
		<PixelIcon glyph={motion.stopped ? 'play' : 'pause'} shadow />
	</button>
{/if}

<style>
	/* 마당 멈춤 단추(#714): 머리 오른쪽 아래, 48px. 머리 단추·칩과 겹치지 않는다 */
	.stop {
		position: absolute;
		right: 12px;
		top: 62px;
		z-index: 3;
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx);
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.stop:focus-visible {
		outline: 3px dotted #fff1a8;
		outline-offset: -3px;
	}
</style>
