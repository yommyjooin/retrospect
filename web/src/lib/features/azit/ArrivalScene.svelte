<!--
  도착 장면 부품 하나(flows 11 "첫 책장"·도착 장면 표, azit-tab-copy.md 7·8절). 두 장면이 같이 쓴다:
  - 첫 책장 받는 장면(`kind="shelf"`): "방에 책장이 놓였어요" + 한 줄 + 책장에 빛 테두리·튀기. 아지트를 처음 열 때.
  - 기념품 도착 장면(`kind="keepsake"`): "기념품이 도착했어요" + 방 탁자 위로 떨어지는 기념품 + 엽서 한 장(이름 줄 + 우표 칸·소인, #691 flows 11 "기념품 이름 줄과 우표"). 엽서는 버튼 위에 놓인다(떨어진 뒤 0.6초, 소인 0.3초). Q8-1의 세 때(마당에서).
  화면 전체를 덮는다: 부른 화면의 머리·아래 탭이 보이지 않고 눌리지 않는다(뒤 화면 inert). 버튼 하나 "이 자리에 두기"(`onplace`).
  움직임 줄이기면 멈춘 장면이다(Room의 CSS 애니메이션을 global.css가 끈다). 기기 "봄" 키는 부르는 쪽이 이 장면을 띄울 때 적는다(scene-keys.ts).
  제목은 제목(h1) 자리에 둔다: 장면이 열릴 때 스크린리더가 읽는다.
-->
<script lang="ts">
	import { inertBehind } from '#lib/ui/inert.js';
	import { keepsakeName, spokenKeepsakeName } from './keepsake-names';
	import { messages } from './messages';
	import Room from './Room.svelte';
	import Stamp from './Stamp.svelte';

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
			{#if !key}<p>{messages.shelfLine}</p>{/if}
		</div>
		{#if key}
			<!-- 엽서 한 장(#714 시안 A): 이름 묶음(간판체 가운데 최대 2줄 + 점선 2줄)이 우표 칸 높이의 세로 가운데 + 우표 칸. 소인은 우표 칸 안에서 aria-hidden이고 이름은 한 번만 읽는다 -->
			<div class="postcard">
				<div class="mail">
					<b class="nm">{name}</b>
					{#if spokenKeepsakeName(key) !== name}<span class="sr-only">{key.year}</span>{/if}
					<span class="addr" aria-hidden="true"></span>
					<span class="addr" aria-hidden="true"></span>
				</div>
				<Stamp keepsake={key} size="card" />
			</div>
		{/if}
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
	/* 엽서(시안 `.arrive.pc`): 종이 바탕 + 2px 먹 테두리, 그림자 없음. 떨어진 기념품 뒤 0.9초에 0.6초 들어온다 */
	.postcard {
		display: flex;
		align-items: center;
		gap: 14px;
		box-sizing: border-box;
		width: calc(100% - 2 * var(--pad));
		max-width: 320px;
		margin-inline: auto;
		padding: 14px;
		border: 2px solid var(--ink);
		border-radius: 4px;
		background: var(--paper);
		color: var(--ink);
		transform: rotate(-1.5deg);
		animation: cardin 0.6s ease-out 0.9s backwards;
	}
	.mail {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 10px;
	}
	.nm {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		font: var(--t-scene);
		text-align: center;
	}
	/* 주소 줄 장식 */
	.addr {
		display: block;
		height: 2px;
		background: repeating-linear-gradient(90deg, #7c8296 0 4px, transparent 4px 8px);
	}
	@keyframes cardin {
		from {
			opacity: 0;
			transform: translateY(70px) rotate(-7deg);
		}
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
