<!--
  둘러보기 말풍선(#462, flows 02 "둘러보기 말풍선", system.md 9-5, 시안 flow-02-before.html T-1~T-3S, flow-03-reveal.html T-1·T-2).
  마당의 누를 수 있는 것을 말풍선 하나씩 차례로 가리킨다(장면 overlay 안에 둔다). 누를 때까지 떠 있다. 숫자·점·진행 막대·어두운 덮개 없음.
  - 마지막이 아닌 말풍선: 덮개 아닌 투명한 받이가 장면 위를 덮어 누름을 받고(→ 다음), 아래(트리·사람)로 지나가지 않는다.
    머리 버튼(YardTop은 받이 위)은 누르면 둘러보기가 끝나고 그 버튼의 동작이 일어난다.
  - 마지막 말풍선: 받이가 없다. 장면의 누름은 pointerdown에서 둘러보기를 끝내고 그대로 지나간다(트리 → 질문 시트).
  - 버튼: "다음"(포커스 자리) · "건너뛰기"(마지막 말풍선에는 없음) · 마지막은 "알겠어요". 끝나면 포커스는 트리(onend focusTree).
  - Esc는 끝낸다. Tab으로 말풍선 밖에 나가면 끝난다(가두지 않는다).
  - 가리키는 자리(system.md 9-5): 트리 = 트리 왼쪽 하늘(꼬리 오른쪽), 사람·얼굴 = 머리 위 14px(꼬리 아래), 칩 = 칩 아래 18px(꼬리 위).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { messages } from './messages';
	import type { TourStep } from './tour';

	type Props = {
		steps: readonly TourStep[];
		/** 장면 폭(CSS px) */
		width: number;
		/** 끝났다. focusTree: 포커스를 트리로 돌린다(건너뛰기·알겠어요·Esc), 아니면 누른 곳·Tab이 간 곳에 둔다 */
		onend: (focusTree: boolean) => void;
	};

	let { steps, width, onend }: Props = $props();

	const t = messages.tour;
	const EDGE = 12;
	/** 말풍선 최소 폭(system.md 5-1 "폭과 줄 규칙"): 건너뛰기 글자 + 틈 6 + 다음 면 + 안쪽 좌우 28 + 테두리 4 */
	const BUBBLE_FLOOR = 148;
	/** 말풍선 오른쪽 끝에서 꼬리 끝까지, 그리고 꼬리 끝과 트리 가운데 사이의 최소 틈 */
	const TAIL = 8;
	const CENTER_GAP = 12;

	let index = $state(0);
	const at = $derived(Math.min(index, steps.length - 1));
	const step = $derived(steps[at]);
	const last = $derived(at >= steps.length - 1);

	let group = $state<HTMLElement>();
	let primary = $state<HTMLButtonElement>();
	let bw = $state(0);
	let bh = $state(0);

	function next() {
		if (last) onend(true);
		else index = at + 1;
	}

	// 새 말풍선이 뜨면 포커스는 넘기기 버튼으로
	$effect(() => {
		void at;
		void tick().then(() => primary?.focus({ preventScroll: true }));
	});

	// 말풍선 밖의 누름과 키(둘러보기가 떠 있는 동안만)
	$effect(() => {
		const down = (e: PointerEvent) => {
			const target = e.target instanceof Node ? e.target : null;
			if (target instanceof Element && target.hasAttribute('data-tour-catch')) return;
			if (target && group?.contains(target)) {
				// 마지막 말풍선의 글·여백을 누르면 끝내고 누름은 그 아래로 지나간다(버튼은 스스로 처리)
				if (last && !(target instanceof Element && target.closest('button'))) onend(false);
				return;
			}
			onend(false);
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onend(true);
			} else if (e.key === 'Tab' && group?.contains(document.activeElement)) {
				// 포커스가 말풍선 밖으로 나갔으면 끝낸다(가두지 않는다). WebKit은 버튼을 Tab 순서에 두지 않아 포커스가 body로 가고 늦게 옮겨진다
				// 늦게 끝내는 까닭: 포커스가 옮겨진 것을 확인한 뒤(키 처리가 끝난 뒤)에 말풍선을 치운다
				setTimeout(() => {
					if (group && !group.contains(document.activeElement)) onend(false);
				}, 150);
			}
		};
		window.addEventListener('pointerdown', down, true);
		window.addEventListener('keydown', key, true);
		return () => {
			window.removeEventListener('pointerdown', down, true);
			window.removeEventListener('keydown', key, true);
		};
	});

	/** 자리와 꼬리 */
	const place = $derived.by(() => {
		const s = step;
		if (!s) return null;
		const a = s.anchor;
		if (a.kind === 'tree') {
			const cx = a.box.left + a.box.width / 2;
			const value = cx - 34 - EDGE;
			// 바닥 폭을 지키면 트리 가운데를 덮는 좁은 화면은 한 줄을 포기하고 두 줄로 내린다(폭은 전 규칙)
			const two = !last && EDGE + BUBBLE_FLOOR + TAIL + CENTER_GAP > cx;
			const maxW = two ? Math.max(120, value) : Math.max(BUBBLE_FLOOR, Math.min(176, value));
			return { dir: 'right' as const, left: EDGE, top: a.box.top + 6, maxW, shift: 0, x: 0, two };
		}
		if (a.kind === 'chip') {
			return { dir: 'up' as const, left: EDGE, top: a.bottom + 18, maxW: 240, shift: 0, x: Math.max(12, Math.min(bw - 24, a.cx - EDGE - 6)), two: false };
		}
		// 사람·얼굴: 가운데를 사람에 맞추되 화면 안 12px
		const half = bw / 2;
		const left = Math.max(EDGE + half, Math.min(width - EDGE - half, a.cx));
		return { dir: 'down' as const, left, top: Math.max(96, a.top - 14 - bh), maxW: 240, shift: a.cx - left, x: 0, two: false };
	});
</script>

{#snippet skipButton()}
	<button type="button" class="skip" onclick={() => onend(true)}><span>{t.skip}</span></button>
{/snippet}

{#if step && place}
	{#if !last}
		<div class="catch" data-tour-catch aria-hidden="true" onclick={next}></div>
	{/if}
	<!-- 글·여백을 누른 것은 받이를 누른 것과 같다. 키보드는 버튼이 받는다 -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div
		bind:this={group}
		onclick={(e) => {
			// 마지막이 아닌 말풍선의 글·여백: 화면 어디를 누른 것과 같다(다음)
			if (!last && !(e.target instanceof Element && e.target.closest('button'))) next();
		}}
		class="tbub surface-paper {place.dir}"
		role="group"
		aria-label={t.name}
		bind:clientWidth={bw}
		bind:clientHeight={bh}
		style:left="{place.left}px"
		style:top="{place.top}px"
		style:max-width="{place.maxW}px"
		style:--tail="{place.dir === 'down' ? place.shift : place.x}px"
		class:center={place.dir === 'down'}
		class:pass={last}
			class:two={place.two}
	>
		<p class="text" aria-live="polite">{step.text}</p>
		<!-- 문서 순서 = 화면 순서: 한 줄이면 건너뛰기 → 다음, 두 줄이면 다음 → 건너뛰기 -->
		<div class="foot">
			{#if !last && !place.two}{@render skipButton()}{/if}
			<button bind:this={primary} type="button" class="go" onclick={next}><span>{last ? t.gotIt : t.next}</span></button>
			{#if !last && place.two}{@render skipButton()}{/if}
		</div>
	</div>
{/if}

<style>
	.catch {
		position: absolute;
		inset: 0;
		cursor: pointer;
	}
	.tbub {
		position: absolute;
		box-sizing: border-box;
		width: max-content;
		padding: 12px 14px 10px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
		font: var(--t-body);
		box-shadow: 0 3px 0 var(--ink);
	}
	@media (prefers-reduced-motion: no-preference) {
		.tbub {
			animation: rise 180ms ease-out;
		}
		.tbub.center {
			animation-name: rise-center;
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	@keyframes rise-center {
		from {
			opacity: 0;
			transform: translate(-50%, 4px);
		}
	}
	.tbub.center {
		transform: translateX(-50%);
	}
	/* 마지막 말풍선: 글·여백의 누름은 아래(트리·사람)로 지나간다. 버튼만 받는다 */
	.tbub.pass {
		pointer-events: none;
	}
	.tbub.pass .go {
		pointer-events: auto;
	}
	.text {
		margin: 0;
		overflow-wrap: break-word;
		word-break: keep-all;
	}
	/* 말풍선 안 버튼(system.md 5-1, #476): 줄 높이 32, 버튼 요소는 48이라 위아래로 8씩 넘친다. 보이는 모양은 안쪽 span */
	.foot {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		justify-content: space-between;
		column-gap: 6px;
		height: 32px;
		margin-top: 6px;
	}
	/* 두 줄(좁은 화면): 위 줄 오른쪽 다음, 아래 줄 왼쪽 건너뛰기. 각 줄은 요소 높이 48로 쌓는다 */
	.two .foot {
		flex-direction: column;
		align-items: stretch;
		height: auto;
		margin-top: -2px;
	}
	.two .go {
		align-self: flex-end;
	}
	.two .skip {
		align-self: flex-start;
	}
	.go,
	.skip {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		min-width: 48px;
		height: 48px;
		white-space: nowrap;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.go {
		margin-left: auto;
	}
	.go span {
		display: flex;
		align-items: center;
		height: 32px;
		padding: 0 14px;
		border-radius: var(--r);
		background: var(--paper2);
		color: var(--ink);
		font: var(--t-label);
	}
	.skip {
		padding: 0 0 0 8px;
		margin-left: -8px;
	}
	.skip span {
		color: var(--meta);
		font: var(--t-label);
		font-weight: 400;
		text-decoration: underline;
	}
	.go:focus-visible,
	.skip:focus-visible {
		outline: none;
	}
	.go:focus-visible span,
	.skip:focus-visible span {
		outline: 3px dotted var(--ink);
		outline-offset: 2px;
	}
	/* 꼬리: 12px 사각을 45도 돌린 것 */
	.tbub::after {
		content: '';
		position: absolute;
		width: 12px;
		height: 12px;
		background: var(--paper);
		transform: rotate(45deg);
	}
	.tbub.down::after {
		left: calc(50% + var(--tail, 0px));
		bottom: -8px;
		margin-left: -6px;
		border-right: 2px solid var(--line);
		border-bottom: 2px solid var(--line);
	}
	.tbub.up::after {
		left: var(--tail, 24px);
		top: -8px;
		border-left: 2px solid var(--line);
		border-top: 2px solid var(--line);
	}
	.tbub.right::after {
		right: -8px;
		top: 24px;
		border-right: 2px solid var(--line);
		border-top: 2px solid var(--line);
	}
</style>
