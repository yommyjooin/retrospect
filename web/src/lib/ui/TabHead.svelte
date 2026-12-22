<!-- 탭 첫 화면 머리(system.md 4-1, #478): 높이 56, 제목 왼쪽, 위 여백 없음. 시즌·다이어리·더보기·아지트가 함께 쓴다. 제목 색은 면(--tx, --title-shadow)이 정한다.
  `nickname`(#677, 내 아지트만): 있으면 h1 오른쪽에 가운뎃점(장식, 읽지 않음) + 닉네임 글. 닉네임은 제목이 아니고 h1·점은 줄지 않으며 닉네임만 한 줄 끝 "…"로 준다. 없으면(null·undefined) h1만. -->
<script lang="ts">
	let { title, nickname = null }: { title: string; nickname?: string | null } = $props();
</script>

<header class="head">
	<div class="row">
		<h1>{title}</h1>
		{#if nickname !== null}
			<span class="dot" aria-hidden="true">·</span>
			<span class="nick">{nickname}</span>
		{/if}
	</div>
</header>

<style>
	.head {
		display: flex;
		align-items: center;
		min-height: 56px;
		padding: 0 var(--pad);
	}
	.row {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
		max-width: 100%;
		font: var(--t-scene);
	}
	h1 {
		flex: none;
		white-space: nowrap;
		font: inherit;
		color: var(--tx);
		text-shadow: var(--title-shadow);
	}
	.dot {
		flex: none;
		color: var(--tx-sub);
	}
	.nick {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		color: var(--tx);
		text-shadow: var(--title-shadow);
		/* 오른쪽 글자 그림자(2px)가 줄임 칸 끝에서 잘리지 않게 */
		padding-right: 2px;
	}
</style>
