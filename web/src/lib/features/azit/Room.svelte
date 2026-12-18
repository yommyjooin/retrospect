<!--
  아지트 방 그림(design/current/azit-room-1216.md, flows 11 "첫 책장"·"12/25 아지트 탭 화면"). 남의 아지트(#501)와 내 아지트 탭(#489)이 같은 부품을 쓴다.
  빈 방 + 첫 책장(모두가 가진다) + 방석 위 주인의 사람 아이콘 + 받은 기념품.
  - 기념품 하나가 그림 하나다. 읽는 이름은 기념품 이름("2026 크리스마스 트리", 시즌 이름 없음). 곧 올 기념품·흐린 그림은 이 부품이 그리지 않는다(부르는 쪽이 주지 않는다).
  - 책장도 이름이 있는 그림이다("책장"). 사람 아이콘은 `iconLabel`을 주면 이름이 있는 그림("내 아이콘"), 아니면 장식이다. `icon`이 null이면(닉네임 전) 그리지 않는다.
  - 그림 전체의 역할은 `artRole`: 남의 방은 group(안의 그림 이름이 읽힌다), 내 방은 img(이름 "내 아지트 방", 문구 9절).
  - `describeParts` false: 장면이 쓴다. 책장·기념품 그림을 장식으로 두고(장면 그림이 이름을 말한다) 방 전체 이름만 둔다.
  - `highlight`: 장면의 강조(W-4): 책장 또는 기념품 하나에 빛 테두리 + 제자리에서 8px 튀기(1.1초 주기). 움직임 줄이기면 global.css가 애니메이션을 꺼서 테두리만 남는다.
    `drop`이면 그 기념품이 위에서 떨어진다(도착 장면). 방 위에 올릴 것(말풍선 등)은 `children`.
  - 방 그림은 장식이다: 누르는 곳이 없다. 넓은 화면은 칸 폭에 맞춰 커진다.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import { keepsakeName, type KeepsakeKey } from './keepsake';
	import { messages } from './messages';
	import { avatarFoot, avatarFootPoint, OUTLINE, ROOM_VIEW, ROOM_VIEW_FIXED, roomDraws, type Draw, type Rect } from './room-art';

	type Highlight = { kind: 'shelf' } | { kind: 'keepsake'; key: KeepsakeKey; drop?: boolean };
	type Props = {
		/** 받은 기념품(오브제 × 해). 부르는 쪽이 정한 순서 그대로 놓는다 */
		keepsakes: readonly KeepsakeKey[];
		/** 방 주인의 사람 아이콘(서버 `Icon`). null이면 아이콘을 그리지 않는다 */
		icon: unknown;
		/** 그림 대체 글 */
		label: string;
		artRole?: 'group' | 'img';
		/** 있으면 사람 아이콘이 이름 있는 그림이 된다 */
		iconLabel?: string;
		describeParts?: boolean;
		/** 방 높이를 CSS 변수 `--azit-room-h` 하나로 고정한다(방 화면 #543). 아니면 칸 폭에 맞춰 커진다(장면) */
		fixed?: boolean;
		highlight?: Highlight | null;
		/** 방 그림 위에 얹는 것(말풍선 등). 누르지 못하는 겹침 칸 안에 그려진다 */
		children?: Snippet;
	};
	let { keepsakes, icon, label, artRole = 'group', iconLabel, describeParts = true, fixed = false, highlight = null, children }: Props = $props();

	const draws = $derived(roomDraws(keepsakes));
	const foot = avatarFoot();
	const point = avatarFootPoint();
	/** 높이 고정 방의 그림 배율: 폭에 맞추되 높이가 모자라면 높이에 맞춘다(slice). 방 상자 크기에서 센다 */
	const SCALE = 'max(100cqw / 390, 100cqh / 400)';
	const view = $derived(fixed ? ROOM_VIEW_FIXED : ROOM_VIEW);
	const hasIcon = $derived(icon !== null && icon !== undefined);
	const person = $derived(toPersonIcon(icon));

	const sameKey = (a: KeepsakeKey, b: KeepsakeKey) => a.object_type === b.object_type && a.year === b.year;
	const GLOW = 3;
	const grow = (b: Rect) => ({ x: b.x - GLOW, y: b.y - GLOW, width: b.w + GLOW * 2, height: b.h + GLOW * 2 });
</script>

{#snippet rects(list: readonly Rect[])}
	{#each list as r, k (k)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />{/each}
{/snippet}

{#snippet glow(b: Rect)}
	{@const g = grow(b)}
	<rect class="glow" x={g.x} y={g.y} width={g.width} height={g.height} fill="none" stroke="#F5C842" stroke-width={GLOW} />
{/snippet}

{#snippet node(item: Draw)}
	{#if item.kind === 'poly'}
		<polygon
			points={item.poly.points}
			fill={item.poly.fill}
			stroke={item.poly.stroke ? OUTLINE : undefined}
			stroke-width={item.poly.stroke ? 1.5 : undefined}
			stroke-linejoin="round"
		/>
	{:else if item.kind === 'line'}
		<line x1={item.line.a[0]} y1={item.line.a[1]} x2={item.line.b[0]} y2={item.line.b[1]} stroke={item.line.color} stroke-width={item.line.width} />
	{:else if item.kind === 'rects'}
		{@render rects(item.rects)}
	{:else if item.kind === 'part'}
		{@const hot = highlight?.kind === 'shelf'}
		<g
			class:hop={hot}
			role={describeParts ? 'img' : undefined}
			aria-label={describeParts ? messages.bookshelf : undefined}
			aria-hidden={describeParts ? undefined : true}
		>
			{#each item.draws as inner, n (n)}{@render node(inner)}{/each}
			{#if hot}{@render glow(item.box)}{/if}
		</g>
	{:else}
		{@const hot = highlight?.kind === 'keepsake' && sameKey(highlight.key, item.key)}
		{@const drop = hot && highlight?.kind === 'keepsake' && highlight.drop === true}
		<g
			class:hop={hot && !drop}
			class:drop
			role={describeParts ? 'img' : undefined}
			aria-label={describeParts ? keepsakeName(item.key) : undefined}
			aria-hidden={describeParts ? undefined : true}
		>
			{@render rects(item.rects)}
			{#if hot}{@render glow(item.box)}{/if}
		</g>
	{/if}
{/snippet}

<div class="room" class:fixed>
	<svg
		viewBox="{view.x} {view.y} {view.w} {view.h}"
		preserveAspectRatio={fixed ? 'xMidYMin slice' : undefined}
		shape-rendering="crispEdges"
		role={artRole}
		aria-label={label}
	>
		{#each draws as item, n (n)}{@render node(item)}{/each}
	</svg>
	{#if hasIcon}
		<span
			class="avatar"
			style:left={fixed ? `calc(50cqw + ${point.x - 195} * ${SCALE})` : `${foot.left * 100}%`}
			style:top={fixed ? `calc(${point.y - ROOM_VIEW_FIXED.y} * ${SCALE})` : `${foot.top * 100}%`}
			role={iconLabel ? 'img' : undefined}
			aria-label={iconLabel}
			aria-hidden={iconLabel ? undefined : true}
		>
			<PersonIcon icon={person} size="large" cell={3} />
		</span>
	{/if}
	{#if children}<div class="over">{@render children()}</div>{/if}
</div>

<style>
	.room {
		position: relative;
		width: 100%;
		aspect-ratio: 390 / 340;
		background: #1a1038;
	}
	/* 높이 고정(#543): 방 높이는 `--azit-room-h` 한 곳(global.css). 그림 상자 = 방 상자라 방 그림 이름이 붙은 svg가 방 크기다 */
	.room.fixed {
		aspect-ratio: auto;
		height: var(--azit-room-h);
		overflow: hidden;
		container-type: size;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	/* 방석 위에 앉는다: 발 자리를 그림 상자 비율로 두고 가운데 아래를 맞춘다 */
	.avatar {
		position: absolute;
		display: block;
		transform: translate(-50%, -100%);
		pointer-events: none;
	}
	.over {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	/* 장면의 강조(W-4): 튀기는 0%→25% 위로 8px, 25%→55% 제자리, 나머지 쉼(1.1초 주기). 빛 테두리는 투명도만 깜박인다 */
	.hop {
		animation: hop 1.1s ease-in-out infinite;
	}
	/* 도착 장면: 위에서 떨어진 뒤 튄다 */
	.drop {
		animation:
			drop 0.9s cubic-bezier(0.3, 0, 0.7, 1) both,
			hop 1.1s ease-in-out 1.2s infinite;
	}
	.glow {
		filter: drop-shadow(0 0 5px #f5c842);
		animation: blink 1.2s ease-in-out infinite;
	}
	@keyframes hop {
		0%,
		55%,
		100% {
			transform: translateY(0);
		}
		25% {
			transform: translateY(-8px);
		}
	}
	@keyframes drop {
		from {
			transform: translateY(-140px);
			opacity: 0;
		}
		60% {
			opacity: 1;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}
	@keyframes blink {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.5;
		}
	}
</style>
