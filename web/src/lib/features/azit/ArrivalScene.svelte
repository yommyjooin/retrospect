<!--
  도착 장면 부품 하나(flows 11 "첫 책장"·도착 장면 표, azit-tab-copy.md 7·8절). 두 장면이 같이 쓴다:
  - 첫 책장 받는 장면(`kind="shelf"`): "방에 책장이 놓였어요" + 한 줄 + 책장에 빛 테두리·튀기. 아지트를 처음 열 때.
  - 기념품 도착 장면(`kind="keepsake"`): "기념품이 도착했어요" + 기념품 이름 + 방 탁자 위로 떨어지는 기념품. Q8-1의 세 때(마당에서).
  화면 전체를 덮는다: 부른 화면의 머리·아래 탭이 보이지 않고 눌리지 않는다(뒤 화면 inert). 버튼 하나 "이 자리에 두기"(`onplace`).
  움직임 줄이기면 멈춘 장면이다(Room의 CSS 애니메이션을 global.css가 끈다). 기기 "봄" 키는 부르는 쪽이 이 장면을 띄울 때 적는다(scene-keys.ts).
  제목은 제목(h1) 자리에 둔다: 장면이 열릴 때 스크린리더가 읽는다.
-->
<script lang="ts">
	import { inertBehind } from '#lib/ui/inert.js';
	import { keepsakeName } from './keepsake';
	import { messages } from './messages';
	import Room from './Room.svelte';

	/** kind keepsake는 year(기념품 해)를 준다. 오브제는 12/25에 트리 하나다 */
	type Props = { kind: 'shelf' | 'keepsake'; year?: number; onplace: () => void };
	let { kind, year, onplace }: Props = $props();

	const key = $derived(kind === 'keepsake' && year !== undefined ? { object_type: 'tree', year } : null);
	const name = $derived(key ? keepsakeName(key) : '');
	const title = $derived(key ? messages.arrivalTitle : messages.shelfTitle);
	const art = $derived(key ? messages.arrivalArt(name) : messages.shelfArt);

	let root = $state<HTMLElement>();
	let button = $state<HTMLButtonElement>();
	$effect(() => {
		if (!root) return;
		const release = inertBehind(root);
		button?.focus();
		return release;
	});
</script>

<div class="cover surface-theme" bind:this={root} role="dialog" aria-modal="true" aria-labelledby="scene-title">
	<div class="col">
		<div class="art">
			<Room
				keepsakes={key ? [key] : []}
				icon={null}
				label={art}
				artRole="img"
				describeParts={false}
				highlight={key ? { kind: 'keepsake', key, drop: true } : { kind: 'shelf' }}
			/>
		</div>
		<div class="text">
			<h1 id="scene-title">{title}</h1>
			{#if key}
				<p class="name">{name}</p>
			{:else}
				<p>{messages.shelfLine}</p>
			{/if}
		</div>
		<div class="act">
			<button type="button" class="btn primary" bind:this={button} onclick={onplace}>{messages.place}</button>
		</div>
	</div>
</div>

<style>
	.cover {
		position: fixed;
		inset: 0;
		z-index: 40;
		overflow-y: auto;
		background: var(--bg);
		color: var(--on-bg);
	}
	.col {
		width: var(--col-w);
		min-height: 100dvh;
		margin-inline: auto;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 24px;
		padding: 24px 0 calc(24px + env(safe-area-inset-bottom, 0px));
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 0 var(--pad);
		text-align: center;
	}
	h1 {
		font: var(--t-scene);
		color: var(--on-bg);
		text-shadow: var(--title-shadow);
	}
	p {
		font: var(--t-body);
		color: var(--on-bg-sub);
	}
	.name {
		font: var(--t-title);
		color: var(--on-bg);
	}
	.act {
		padding: 0 var(--pad);
	}
	.btn {
		width: 100%;
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
</style>
