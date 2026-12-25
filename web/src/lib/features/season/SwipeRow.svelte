<!--
  왼쪽으로 밀어 동작 단추 하나를 드러내는 줄(질문 목록, flows 10 "질문 목록" 밀기). 기능을 모른다.
  - 표준 포인터 이벤트만 쓴다(타이머 없음). `touch-action: pan-y`라 세로 움직임은 브라우저가 목록 스크롤로 가져가고(pointercancel),
    처음 움직인 방향이 가로(왼쪽)일 때만 밀기가 된다. 오른쪽으로 미는 동작은 없다.
  - 마우스는 밀지 않는다(컴퓨터는 열린 줄의 "지우기"를 쓴다). 터치·펜만.
  - 단추 폭만큼 밀고 놓으면 단추가 드러난 채 머문다(`revealed`). 줄 폭의 절반을 넘겨 밀고 놓으면 단추를 누른 것과 같다(`onaction`).
  - 드러난 줄 밖을 누르거나 다른 줄을 밀면 제자리로 돌아온다: 드러남은 부르는 쪽이 한 줄만 두고(`revealed`, `onreveal`) 닫는다.
  - 밀기가 끝난 뒤 따라오는 click은 삼킨다(줄이 열리지 않게). 단추는 드러났을 때만 누를 수 있다(inert).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		/** 밀 수 있나. false면 그냥 줄이다 */
		enabled: boolean;
		/** 드러난 상태(부르는 쪽이 한 줄만 둔다) */
		revealed: boolean;
		/** 드러내라(true)·닫으라(false) */
		onreveal: (on: boolean) => void;
		/** 단추를 눌렀다(누르기 또는 절반 넘게 밀고 놓음) */
		onaction: () => void;
		actionLabel: string;
		/** 읽는 이름("{글} 지우기") */
		actionName: string;
		children: Snippet;
	};

	let { enabled, revealed, onreveal, onaction, actionLabel, actionName, children }: Props = $props();

	/** 드러난 단추 폭 */
	const ACTION_W = 88;
	/** 이만큼 움직이기 전에는 방향을 정하지 않는다(누르기와 구분) */
	const SLOP = 8;

	let root = $state<HTMLElement>();
	/** 밀리는 중의 오프셋(음수). null이면 밀지 않는다 */
	let dragging = $state<number | null>(null);
	let swallowClick = false;

	const offset = $derived(dragging ?? (revealed ? -ACTION_W : 0));

	function down(e: PointerEvent) {
		// 앞 밀기 뒤에 click이 오지 않았어도(손가락 끌기는 click이 없다) 다음 누름은 삼키지 않는다
		swallowClick = false;
		if (!enabled || e.pointerType === 'mouse' || e.button !== 0) return;
		if (e.target instanceof Element && e.target.closest('.act')) return;
		const startX = e.clientX;
		const startY = e.clientY;
		const base = revealed ? -ACTION_W : 0;
		const id = e.pointerId;
		let mode: 'wait' | 'swipe' | 'scroll' = 'wait';
		const el = root;
		if (!el) return;

		const move = (m: PointerEvent) => {
			if (m.pointerId !== id || mode === 'scroll') return;
			const dx = m.clientX - startX;
			const dy = m.clientY - startY;
			if (mode === 'wait') {
				if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
				// 처음 움직인 방향으로 가른다. 세로나 오른쪽(드러나지 않은 줄에서)은 밀기가 아니다
				if (Math.abs(dy) > Math.abs(dx) || (dx > 0 && base === 0)) {
					mode = 'scroll';
					return;
				}
				mode = 'swipe';
				el.setPointerCapture(id);
			}
			const width = el.clientWidth;
			dragging = Math.max(-width, Math.min(0, base + dx));
		};
		const end = (u: PointerEvent) => {
			if (u.pointerId !== id) return;
			cleanup();
			if (mode !== 'swipe') return;
			swallowClick = true;
			const at = dragging ?? 0;
			dragging = null;
			const width = el.clientWidth;
			if (at <= -width / 2) {
				onreveal(false);
				onaction();
			} else if (at <= -ACTION_W / 2) onreveal(true);
			else onreveal(false);
		};
		const cancel = (c: PointerEvent) => {
			if (c.pointerId !== id) return;
			cleanup();
			dragging = null;
		};
		const cleanup = () => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', end);
			el.removeEventListener('pointercancel', cancel);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', end);
		el.addEventListener('pointercancel', cancel);
	}

	/** 밀기 뒤에 따라오는 click은 줄을 여는 일로 세지 않는다. 드러난 줄을 누르면 닫기만 한다 */
	function clickCapture(e: MouseEvent) {
		if (swallowClick) {
			swallowClick = false;
			e.preventDefault();
			e.stopPropagation();
			return;
		}
		if (revealed && !(e.target instanceof Element && e.target.closest('.act'))) {
			e.preventDefault();
			e.stopPropagation();
			onreveal(false);
		}
	}
</script>

<!-- 밀기는 손가락 몸짓이라 이 덮개에 포인터 이벤트를 둔다. 누르는 동작은 안의 단추가 하나씩 갖는다 -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="swipe" class:on={enabled} bind:this={root} onpointerdown={down} onclickcapture={clickCapture}>
	{#if enabled}
		<div class="act" inert={!revealed && dragging === null} aria-hidden={!revealed && dragging === null ? 'true' : undefined} style:width="{ACTION_W}px">
			<button type="button" aria-label={actionName} tabindex={revealed ? 0 : -1} onclick={onaction}>{actionLabel}</button>
		</div>
	{/if}
	<div class="slide" class:drag={dragging !== null} style:transform="translateX({offset}px)">
		{@render children()}
	</div>
</div>

<style>
	.swipe {
		position: relative;
		overflow: hidden;
		border-radius: 12px;
	}
	.swipe.on {
		touch-action: pan-y;
	}
	.act {
		position: absolute;
		inset: 0 0 0 auto;
		display: flex;
	}
	.act button {
		flex: 1;
		border: 0;
		background: var(--err);
		color: #fff;
		font: var(--t-button-s);
		cursor: pointer;
	}
	.slide {
		position: relative;
		transition: transform 160ms ease-out;
		background: var(--paper);
	}
	.slide.drag {
		transition: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.slide {
			transition: none;
		}
	}
</style>
