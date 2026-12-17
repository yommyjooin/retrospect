<!--
  다이어리 답 동작 메뉴(#483, design/current/action-menu-1216.md 안 ① 다듬은 안 M-1–M-7): ⋯ 옆에 붙는 작은 메뉴.
  Bits UI DropdownMenu가 접근성(menu·menuitem, aria-haspopup·aria-expanded, 화살표 키, Esc, 포커스 돌려주기)과 자리(아래 우선, 모자라면 위)를 맡는다.
  이 앱에서 Bits UI는 이 메뉴만 쓴다(대표 결정 12-16, 다른 시트·확인 창은 12/25 뒤 #496).
  - 줄 52px, 폭 232px, 화면 좌우 10px 안, 아래 자리가 (메뉴 + 탭 줄)보다 작으면 위로 연다. 가림막은 없다(투명 덮개가 바깥 누름을 삼킨다).
  - 바깥을 누르면 닫히고 그 자리의 동작(탭 이동, 다른 답의 ⋯)은 하지 않는다. 뒤로 가기도 메뉴만 닫는다(화면에 머문다).
  - 줄을 고르면 닫히고 onpick을 부른다. 고치기·확인 창이 이어서 포커스를 가져가므로 그때는 ⋯로 포커스를 돌려주지 않는다.
  줄은 부르는 쪽이 정한다(model.ts rowsOf). 남의 답·개수는 모른다.
-->
<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import { beforeNavigate } from '$app/navigation';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { diary } from './store.svelte';
	import { messages } from './messages';
	import { rowLabel, type Row } from './model';

	type Props = { answerId: string; rows: readonly Row[]; onpick: (row: Row) => void };
	let { answerId, rows, onpick }: Props = $props();

	let open = $state(false);
	let content = $state<HTMLElement | null>(null);
	/** 줄을 골라 다른 창이 포커스를 가져간다: 닫을 때 ⋯로 포커스를 돌려주지 않는다 */
	let handOff = false;

	/** 아래 탭 줄(64px)과 화면 가장자리 10px을 피해 자리를 잡는다 */
	const PADDING = { top: 10, left: 10, right: 10, bottom: 74 };

	$effect(() => {
		diary.menuOpen = open;
		return () => {
			diary.menuOpen = false;
		};
	});

	// 기기 뒤로 가기: 메뉴만 닫고 화면에 머문다(M-6)
	beforeNavigate((nav) => {
		if (open && nav.type === 'popstate') {
			nav.cancel();
			open = false;
		}
	});

	function select(row: Row) {
		handOff = row !== 'leave_again';
		onpick(row);
	}
</script>

<DropdownMenu.Root bind:open>
	<DropdownMenu.Trigger class="dm-more" aria-label={messages.actions} data-answer-id={answerId}>
		<PixelIcon glyph="more" />
	</DropdownMenu.Trigger>
	<DropdownMenu.Portal>
		{#if open}
			<!-- 투명 덮개: 메뉴 밖 어디를 눌러도 닫히고, 눌린 자리의 동작은 하지 않는다 -->
			<div class="dm-scrim" aria-hidden="true" onclick={() => (open = false)}></div>
		{/if}
		<!-- preventScroll은 기본(true)을 둔다: false면 위치 방식이 fixed에서 absolute로 바뀌어 위쪽 열기·탭 줄 피하기가 어긋난다(Bits UI popper-layer-inner) -->
		<DropdownMenu.Content
			class="dm-content"
			bind:ref={content}
			side="bottom"
			align="end"
			sideOffset={6}
			collisionPadding={PADDING}
			interactOutsideBehavior="ignore"
			onOpenAutoFocus={(e) => {
				// 열면 첫 줄에 포커스(누르기로 열어도 같다, M-6)
				e.preventDefault();
				content?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
			}}
			onCloseAutoFocus={(e) => {
				if (handOff) e.preventDefault();
				handOff = false;
			}}
		>
			{#each rows as row (row)}
				<DropdownMenu.Item class="dm-item {row === 'delete' ? 'dm-danger' : ''}" onSelect={() => select(row)}>
					{rowLabel[row]}
				</DropdownMenu.Item>
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>

<style>
	/* Bits UI가 그리는 요소(트리거·내용·줄)와 덮개는 이 부품 밖 DOM이라 :global로 쓴다. 이름은 dm-로 시작한다 */
	:global(.dm-more) {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	:global(.dm-more[data-state='open']) {
		background: var(--paper2);
	}
	:global(.dm-more:focus-visible) {
		outline: 3px solid var(--cta);
		outline-offset: -3px;
	}
	.dm-scrim {
		position: fixed;
		inset: 0;
		z-index: 30;
		/* Bits UI가 메뉴가 열린 동안 body에 pointer-events: none을 건다. 덮개는 눌려야 한다 */
		pointer-events: auto;
	}
	:global(.dm-content) {
		z-index: 31;
		box-sizing: border-box;
		width: min(232px, calc(100vw - 20px));
		padding: 4px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow);
		outline: none;
	}
	:global(.dm-item) {
		display: flex;
		align-items: center;
		min-height: 52px;
		padding: 0 12px;
		border-radius: 8px;
		font: var(--t-row);
		cursor: pointer;
		user-select: none;
	}
	:global(.dm-item + .dm-item) {
		border-top: 1px solid var(--hair);
		border-top-left-radius: 0;
		border-top-right-radius: 0;
	}
	:global(.dm-item[data-highlighted]) {
		background: var(--paper2);
		outline: none;
	}
	:global(.dm-item.dm-danger) {
		color: var(--err);
	}
</style>
