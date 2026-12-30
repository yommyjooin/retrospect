<!-- 공개 후 마당에서 남긴 뒤 내 얼굴 장식이 한 번 반짝인다(#871 10-10). 그림만이다. CSS 한 번 돌고 사라진다(타이머 없음) -->
<div class="sparkle" aria-hidden="true"><i></i><i></i><i></i><i></i></div>

<style>
	.sparkle {
		position: absolute;
		inset: -6px;
		pointer-events: none;
		animation: gone 1.5s steps(1, end) forwards;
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
	@keyframes gone {
		to {
			visibility: hidden;
		}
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
