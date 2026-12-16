<!-- 탭 첫 화면 머리(system.md 4-1, #478): 높이 56, 제목 가운데, 위 여백 없음. 시즌·다이어리·더보기가 함께 쓴다. 제목 색은 면(--tx, --title-shadow)이 정한다. -->
<script lang="ts">
	let { title }: { title: string } = $props();
</script>

<header class="head"><h1>{title}</h1></header>

<style>
	.head {
		display: flex;
		align-items: center;
		min-height: 56px;
		padding: 0 var(--pad);
	}
	h1 {
		font: var(--t-scene);
		color: var(--tx);
		text-shadow: var(--title-shadow);
	}
</style>
