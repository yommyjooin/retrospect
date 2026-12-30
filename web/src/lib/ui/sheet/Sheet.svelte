<!--
  시트 틀(web-client-parts.md 1절, proto-yard.md "질문 시트 두 높이", system.md 6절). 기능을 모른다.
  - 두 높이: 기본(공개 전 위끝 max(56px, 100% − 620px), tall이면 15%)과 전체 화면(위끝 0). sizable일 때만 손잡이가 있다.
  - 내용 높이(`size="fit"`, system.md 6절 "높이: 내용 맞춤", 12-22 #691): 위끝을 정하지 않고 내용만큼 아래에서 올라온다. 최대 = 화면 높이 − 56px(넘치면 body 안에서 스크롤). 줄이 생기면 아래 끝은 그대로 위끝만 올라간다. 손잡이·끌기는 없다.
  - 손잡이: 누르기(Enter·Space 포함)로 오가고, 끌면 위끝이 손가락을 따른다. 놓으면 settle()이 고른다.
  - 닫기(Esc·가림막·닫기 버튼·아래로 끌어 닫힘)는 onclose로 알리기만 한다. history는 쓰는 쪽이 다룬다
    (열 때 pushState, 높이 바꾸기 replaceState, 닫기 history.back(), web-client-parts.md 1-3 "뒤로 가기").
  - 시트가 놓이는 곳은 뷰포트다. 아래 끝은 키보드(--kb) 위, 키보드가 있으면 위끝은 보이는 영역 위끝(--vv-top)에서 56px 아래, 시트 바탕은 키보드 뒤 화면 아래끝까지 이어진다(::after, #640).
  - 접근성: role="dialog" aria-modal, 제목으로 이름. 열린 동안 뒤 화면 inert(토스트 알림 자리 `data-live-zone`은 빼서, 시트가 떠 있는 동안 뜬 토스트도 읽히고 눌린다, #644). 열면 닫기 버튼에 포커스(`focusTitle`이면 제목에, #487), 사라지면 연 요소로 돌려준다(WebKit은 누른 버튼에 포커스를 주지 않아 문서 pointerdown 캡처로 마지막 누른 요소를 기록해 쓴다. 전체 화면 글쓰기·읽기 시트 같은 dialog나 아래 시트 안의 버튼도 기록한다. 연 요소는 시트가 열리는 순간 정해진다, #304).
-->
<script lang="ts" module>
	/**
	 * 마지막으로 포인터로 누른 포커스 가능한 요소(#304). Safari(WebKit)는 버튼을 눌러도 포커스를 옮기지 않아
	 * 열 때 document.activeElement가 body다. 키를 누르면 비워서 키보드로 연 경우는 activeElement를 쓴다.
	 */
	let lastPressed: HTMLElement | null = null;
	if (typeof document !== 'undefined') {
		document.addEventListener(
			'pointerdown',
			(e) => {
				const t = e.target instanceof Element ? e.target : null;
				const el = t?.closest<HTMLElement>('button, a[href], [role=button], [tabindex], input, select, textarea, summary');
				lastPressed = el ?? null;
			},
			true
		);
		document.addEventListener('keydown', () => (lastPressed = null), true);
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { settle, type SheetSize } from './settle';

	type Props = {
		title: string;
		size?: SheetSize | 'fit';
		/** 두 높이(손잡이). 한 높이 시트는 false. */
		sizable?: boolean;
		/** 공개 후 기본 높이(위끝 15%). */
		tall?: boolean;
		onclose: () => void;
		/** 닫기 버튼을 끈다(보내는 중, #283). Esc·가림막은 부르는 쪽 onclose가 무시한다 */
		closeDisabled?: boolean;
		/** 열 때 포커스를 닫기 버튼이 아니라 제목에 둔다(프로필 수정 확인 시트 #487: 제목부터 읽는다). 기본은 닫기 버튼 */
		focusTitle?: boolean;
		/** 머리 닫기 ×를 그리지 않는다(나가기 확인 시트 #737 F5: 단추 "이어서 하기"가 같은 일을 한다). Esc·가림막·끌어내림은 그대로 onclose다. 초점은 제목에 둔다 */
		hideClose?: boolean;
		/** 한 시트 안의 단계(#644 얼굴 시트: 고르기 → 확인). 값이 바뀌면 초점이 새 제목으로 간다. 처음 값은 열 때 초점 규칙을 따른다 */
		step?: string;
		/** 값이 바뀌어 시트 안의 눌 것이 없어지는 때를 알린다. 그때 초점이 어디에도 없으면 닫기 버튼으로 둔다(#454: 답을 받지 않게 되면 쓰기 줄이 사라진다) */
		content?: string;
		/** 제목 위 왼쪽 줄(머리 ← 버튼, #290). 없으면 그리지 않는다 */
		lead?: Snippet;
		/** 바닥 영역(스크롤 밖 맨 아래, system.md 6절 "주 버튼은 스크롤 영역 밖 아래 고정", #459). 없으면 그리지 않는다 */
		foot?: Snippet;
		children: Snippet;
	};

	let {
		title,
		size = $bindable('base'),
		sizable = false,
		tall = false,
		onclose,
		closeDisabled = false,
		focusTitle = false,
		content,
		hideClose = false,
		step,
		lead,
		foot,
		children
	}: Props = $props();

	const uid = $props.id();
	const titleId = `${uid}-title`;

	let root: HTMLElement;
	let closeButton = $state<HTMLButtonElement>();
	let titleEl: HTMLElement;

	/** 끄는 동안 위끝(px). null이면 높이(size)대로 놓인다. */
	let dragTop = $state<number | null>(null);
	/** 끄는 동안 가림막 짙기(0–1). */
	let backdropOpacity = $state(1);

	/** CSS의 기본 위끝과 같은 식(아래 style의 --base-top). 끌기 계산에만 쓴다. */
	function baseTopPx(hostHeight: number): number {
		return tall ? hostHeight * 0.15 : Math.max(56, hostHeight - 620);
	}

	// --- 열기·닫기: 포커스와 inert ---
	$effect(() => {
		const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const pressed = lastPressed?.isConnected ? lastPressed : null;
		const opener = active && active !== document.body ? active : pressed ?? active;
		const inerted: HTMLElement[] = [];
		for (let node: HTMLElement | null = root; node && node !== document.body; node = node.parentElement) {
			const parent: HTMLElement | null = node.parentElement;
			if (!parent) break;
			for (const sibling of parent.children) {
				if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert && !sibling.hasAttribute('data-live-zone')) {
					sibling.inert = true;
					inerted.push(sibling);
				}
			}
		}
		// preventScroll: 올라오는 중(slide-in)인 시트에 포커스하면 iOS가 화면을 아래로 민다(#640).
		untrack(() => (focusTitle || hideClose ? titleEl : closeButton)?.focus({ preventScroll: true }));
		return () => {
			for (const el of inerted) el.inert = false;
			if (opener?.isConnected) opener.focus();
		};
	});

	// 내용이 바뀌며 초점이 있던 것이 사라졌거나, 이미 어디에도 없으면(WebKit은 누른 버튼에 초점을 주지 않아 글쓰기를 닫은 뒤가 그렇다) 닫기 버튼으로.
	// 위에 다른 창이 있으면 시트는 inert라 focus()가 아무것도 하지 않는다
	let shownContent = untrack(() => content);
	$effect(() => {
		const now = content;
		if (now === shownContent) return;
		shownContent = now;
		const active = document.activeElement;
		if (active === null || active === document.body) untrack(() => closeButton?.focus({ preventScroll: true }));
	});

	// 단계가 바뀌면 새 제목으로(처음 그릴 때는 위 열기 규칙이 맡는다)
	let shownStep = untrack(() => step);
	$effect(() => {
		const now = step;
		if (now === shownStep) return;
		shownStep = now;
		titleEl.focus({ preventScroll: true });
	});

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && !e.defaultPrevented) {
			e.preventDefault();
			onclose();
		}
	}

	// --- 손잡이: 누르기와 끌기 ---
	type Drag = {
		pointerId: number;
		startY: number;
		startTop: number;
		start: SheetSize;
		hostHeight: number;
		baseTop: number;
		samples: { t: number; y: number }[];
	};
	let drag: Drag | null = null;
	/** 끌기로 끝난 뒤 따라오는 click을 누르기로 세지 않는다. */
	let suppressClick = false;
	/** 이 시간 안의 움직임으로만 속도를 잰다. 멈췄다 놓으면 0이다(1-3 "90ms 멈췄다 놓으면 튕김이 아니다"). */
	const VELOCITY_WINDOW_MS = 90;

	function toggle() {
		size = size === 'full' ? 'base' : 'full';
	}

	function onHandleClick() {
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		toggle();
	}

	function onpointerdown(e: PointerEvent & { currentTarget: HTMLButtonElement }) {
		if (e.button !== 0) return;
		suppressClick = false;
		const hostHeight = window.innerHeight;
		const startTop = e.currentTarget.closest('[role=dialog]')!.getBoundingClientRect().top;
		e.currentTarget.setPointerCapture(e.pointerId);
		drag = {
			pointerId: e.pointerId,
			startY: e.clientY,
			startTop,
			start: size === 'full' ? 'full' : 'base',
			hostHeight,
			baseTop: baseTopPx(hostHeight),
			samples: [{ t: e.timeStamp, y: e.clientY }]
		};
	}

	function topFor(d: Drag, y: number): number {
		return Math.min(d.hostHeight, Math.max(0, d.startTop + (y - d.startY)));
	}

	function onpointermove(e: PointerEvent) {
		const d = drag;
		if (!d || e.pointerId !== d.pointerId) return;
		d.samples.push({ t: e.timeStamp, y: e.clientY });
		if (d.samples.length > 20) d.samples.shift();
		const top = topFor(d, e.clientY);
		dragTop = top;
		const below = Math.max(0, top - d.baseTop);
		backdropOpacity = Math.max(0, 1 - below / Math.max(1, d.hostHeight - d.baseTop));
	}

	function velocity(d: Drag, t: number, y: number): number {
		const recent = d.samples.filter((s) => t - s.t <= VELOCITY_WINDOW_MS);
		const first = recent[0];
		if (!first) return 0;
		const dt = t - first.t;
		if (dt <= 0) return 0;
		return (y - first.y) / dt;
	}

	function onpointerup(e: PointerEvent) {
		const d = drag;
		if (!d || e.pointerId !== d.pointerId) return;
		drag = null;
		const result = settle({
			start: d.start,
			topPx: topFor(d, e.clientY),
			baseTopPx: d.baseTop,
			hostHeightPx: d.hostHeight,
			velocityPxPerMs: velocity(d, e.timeStamp, e.clientY),
			movedPx: Math.abs(e.clientY - d.startY)
		});
		backdropOpacity = 1;
		dragTop = null;
		if (result === 'tap') return; // 뒤따르는 click이 높이를 바꾼다.
		suppressClick = true;
		if (result === 'closed') onclose();
		else size = result;
	}

	function onpointercancel(e: PointerEvent) {
		if (drag && e.pointerId === drag.pointerId) {
			drag = null;
			dragTop = null;
			backdropOpacity = 1;
		}
	}
</script>

<svelte:window {onkeydown} />

<div class="sheet-root" bind:this={root}>
	<!-- 가림막: 누르면 닫기. 키보드 사용자는 Esc·닫기 버튼으로 닫는다. -->
	<div
		class="backdrop"
		aria-hidden="true"
		style:opacity={backdropOpacity}
		onclick={onclose}
	></div>
	<div
		class="sheet surface-paper"
		class:full={size === 'full'}
		class:fit={size === 'fit'}
		class:tall
		class:dragging={dragTop !== null}
		style:--drag-top={dragTop === null ? undefined : `${dragTop}px`}
		role="dialog"
		aria-modal="true"
		aria-labelledby={titleId}
	>
		{#if sizable}
			<button
				type="button"
				class="handle"
				aria-label={size === 'full' ? '원래 크기로' : '크게 보기'}
				onclick={onHandleClick}
				{onpointerdown}
				{onpointermove}
				{onpointerup}
				{onpointercancel}
			>
				<span class="grip" aria-hidden="true"></span>
			</button>
		{:else}
			<div class="grip-space" aria-hidden="true"></div>
		{/if}
		{#if lead}<div class="lead">{@render lead()}</div>{/if}
		<div class="head">
			<h2 id={titleId} bind:this={titleEl} tabindex="-1">{title}</h2>
			{#if !hideClose}
				<button type="button" class="close" bind:this={closeButton} disabled={closeDisabled} onclick={onclose}
					>닫기</button
				>
			{/if}
		</div>
		<div class="body" class:has-foot={foot !== undefined}>
			{@render children()}
		</div>
		{#if foot}<div class="foot">{@render foot()}</div>{/if}
	</div>
</div>

<style>
	.sheet-root {
		position: fixed;
		inset: 0;
		z-index: 20;
	}
	.backdrop {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.45);
		animation: fade-in 200ms ease-out;
	}
	.sheet {
		/* 기본 위끝. baseTopPx()와 같은 식이다. */
		--base-top: max(56px, calc(100dvh - 620px));
		--size-top: var(--base-top);
		/* 시트 안 단추 48(system.md 5-1)은 아래 .body의 최소 높이 48 규칙이 정한다. 이 --btn-h는 같은 값을 토큰으로 적어 둔 것이고 지금 단추 높이를 바꾸지 않는다. 입력칸은 --input-h(56)다 */
		--btn-h: var(--btn-h-in);
		position: fixed;
		left: var(--col-x);
		width: var(--col-w);
		/* 키보드가 있으면 위끝은 보이는 영역 위끝(--vv-top: iOS가 화면을 민 만큼)에서 56px 아래. --kb가 0이면 min(...)이 0이다. */
		top: max(var(--drag-top, var(--size-top)), min(calc(56px + var(--vv-top, 0px)), calc(var(--kb, 0px) * 1000)));
		bottom: var(--kb, 0px);
		display: flex;
		flex-direction: column;
		background: var(--paper);
		color: var(--tx);
		border-radius: var(--r-sheet) var(--r-sheet) 0 0;
		transition: top 220ms ease-out;
		animation: slide-in 220ms ease-out;
	}
	/* 키보드 뒤(시트 아래끝 ~ 화면 아래끝)도 시트 바탕으로 채운다. 안 그러면 반투명 입력 도구 막대 뒤로 아래 화면이 비친다(#640). 내용 자리는 그대로, --kb가 0이면 높이 0. */
	.sheet::after {
		content: '';
		position: absolute;
		top: 100%;
		left: 0;
		right: 0;
		height: var(--kb, 0px);
		background: var(--paper);
	}
	.sheet.tall {
		--base-top: 15dvh;
	}
	.sheet.full {
		--size-top: 0px;
	}
	/* 내용 높이: 위끝은 내용이 정한다. 키보드가 있어도 머리(56px) 아래까지만 올라온다 */
	.sheet.fit {
		top: auto;
		max-height: calc(100dvh - 56px - var(--kb, 0px));
		transition: none;
	}
	/* 키보드가 있는 동안은 top 전환을 끈다: iOS가 보이는 영역을 밀 때 --vv-top이 계속 바뀌는데 220ms 전환이 따라오기를 늦춰 틈이 보인다(bottom은 전환이 없다). */
	:global(html[data-kb]) .sheet {
		transition: none;
	}
	.sheet.dragging {
		transition: none;
	}
	.handle {
		align-self: center;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 96px;
		height: 48px;
		flex: none;
		border: 0;
		background: none;
		cursor: grab;
		touch-action: none;
	}
	.grip {
		width: 40px;
		height: 5px;
		border-radius: 3px;
		background: var(--meta);
	}
	.grip-space {
		height: 16px;
		flex: none;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 8px 8px var(--pad);
	}
	.lead {
		flex: none;
		display: flex;
		align-items: center;
		height: 48px;
		margin-bottom: 4px;
		padding: 0 var(--pad);
	}
	h2 {
		flex: 1;
		outline: none;
		font: var(--t-title);
		color: var(--tx);
	}
	.close {
		min-width: 48px;
		min-height: 48px;
		padding: 0 12px;
		border: 0;
		background: none;
		color: var(--tx);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.close:disabled {
		color: var(--sub);
		cursor: default;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 var(--pad) env(safe-area-inset-bottom, 0px);
	}
	/* 바닥 영역: 스크롤하는 내용과 갈라 보이게 위에 절취선. 아래 여백은 홈 막대를 피한다 */
	.body.has-foot {
		padding-bottom: 20px;
	}
	.foot {
		flex: none;
		display: flex;
		justify-content: center;
		padding: 12px var(--pad) max(16px, env(safe-area-inset-bottom, 0px));
		border-top: 2px dashed #cfc8b6;
		background: var(--paper);
	}
	/* 시트 안 누르는 것은 48px 이상(rules 1-3). 내용 부품이 따로 정하지 않아도 지킨다. */
	.body :global(:is(button, a[href], [role='button'])) {
		min-width: 48px;
		min-height: 48px;
	}
	@keyframes slide-in {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}
</style>
