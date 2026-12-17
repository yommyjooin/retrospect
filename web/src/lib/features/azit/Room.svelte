<!--
  아지트 방 그림(design/current/azit-room-1216.md, flows 11 "첫 책장"·"12/25 아지트 탭 화면"). 남의 아지트(#501)가 먼저 쓰고,
  내 아지트 탭(#489)이 같은 부품을 쓴다. 빈 방 + 첫 책장(모두가 가진다) + 방석 위 주인의 사람 아이콘 + 받은 기념품.
  - 기념품 하나가 그림 하나다. 읽는 이름은 기념품 이름("2026 크리스마스 트리", 시즌 이름 없음). 곧 올 기념품·흐린 그림은 이 부품이 그리지 않는다(부르는 쪽이 주지 않는다).
  - 그림 전체는 role="group"(이름 "{닉네임}의 아지트 방"), 기념품은 그 안의 role="img"다.
  - 방 그림은 장식이다: 누르는 곳이 없다. 넓은 화면은 칸 폭에 맞춰 커진다.
-->
<script lang="ts">
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import { keepsakeName, type KeepsakeKey } from './keepsake';
	import { avatarFoot, OUTLINE, ROOM_VIEW, roomDraws } from './room-art';

	type Props = {
		/** 받은 기념품(오브제 × 해). 부르는 쪽이 정한 순서 그대로 놓는다 */
		keepsakes: readonly KeepsakeKey[];
		/** 방 주인의 사람 아이콘(서버 `Icon`) */
		icon: unknown;
		/** 그림 대체 글 */
		label: string;
	};
	let { keepsakes, icon, label }: Props = $props();

	const draws = $derived(roomDraws(keepsakes));
	const foot = avatarFoot();
	const person = $derived(toPersonIcon(icon));
</script>

<div class="room">
	<svg
		viewBox="{ROOM_VIEW.x} {ROOM_VIEW.y} {ROOM_VIEW.w} {ROOM_VIEW.h}"
		shape-rendering="crispEdges"
		role="group"
		aria-label={label}
	>
		{#each draws as item, n (n)}
			{#if item.kind === 'poly'}
				<polygon
					points={item.poly.points}
					fill={item.poly.fill}
					stroke={item.poly.stroke ? OUTLINE : undefined}
					stroke-width={item.poly.stroke ? 1.5 : undefined}
					stroke-linejoin="round"
				/>
			{:else if item.kind === 'line'}
				<line
					x1={item.line.a[0]}
					y1={item.line.a[1]}
					x2={item.line.b[0]}
					y2={item.line.b[1]}
					stroke={item.line.color}
					stroke-width={item.line.width}
				/>
			{:else if item.kind === 'rects'}
				{#each item.rects as r, k (k)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />{/each}
			{:else}
				<g role="img" aria-label={keepsakeName(item.key)}>
					{#each item.rects as r, k (k)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />{/each}
				</g>
			{/if}
		{/each}
	</svg>
	<span class="avatar" style:left="{foot.left * 100}%" style:top="{foot.top * 100}%" aria-hidden="true">
		<PersonIcon icon={person} size="large" cell={3} />
	</span>
</div>

<style>
	.room {
		position: relative;
		width: 100%;
		aspect-ratio: 390 / 340;
		background: #1a1038;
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
</style>
