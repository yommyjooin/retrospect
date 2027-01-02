<!-- 공개 후 마당에서 남긴 뒤 내 얼굴 장식이 한 번 반짝인다(#871 10-10). 그림만이다.
     공개 전 마당(Yard.svelte)처럼 정한 시간(SPARKLE_MS) 뒤에 걷는다. 움직임 줄이기는 모든 애니메이션을 끄므로(global.css) CSS로는 사라지지 않는다 -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { SPARKLE_MS } from './sparkle';

	let shown = $state(true);
	onMount(() => {
		const id = setTimeout(() => (shown = false), SPARKLE_MS);
		return () => clearTimeout(id);
	});
</script>

{#if shown}
	<div class="sparkle" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
{/if}

<style>
	.sparkle {
		position: absolute;
		inset: -6px;
		pointer-events: none;
	}
	i {
		position: absolute;
		width: 6px;
		height: 6px;
		background: #fff1a8;
		box-shadow: 0 0 0 2px var(--ink);
		animation: twinkle 500ms steps(2, jump-none) infinite;
	}
	i:nth-child(1) {
		left: 2px;
		top: 4px;
	}
	i:nth-child(2) {
		right: 2px;
		top: 0;
		animation-delay: 125ms;
	}
	i:nth-child(3) {
		left: 8px;
		bottom: 2px;
		animation-delay: 250ms;
	}
	i:nth-child(4) {
		right: 6px;
		bottom: 8px;
		animation-delay: 375ms;
	}
	@keyframes twinkle {
		to {
			opacity: 0.2;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		i {
			animation: none;
		}
	}
</style>
