<!--
  방 화면의 목록 칸(flows 11 "방 화면 공통 배치", #543, 12-24 #737 문서 스크롤): 목록 칸 머리 + 목록 영역. 내 아지트(기념품)와 남의 아지트(함께한 시즌)가 같이 쓴다.
  - 목록 영역: `role="list"`, 접근 이름 = 칸 머리 글자(aria-labelledby). 부르는 쪽이 항목을 `role="listitem"` 안에 둔다.
    안쪽 스크롤이 없다(`overflow` 없음, `tabindex` 없음): 문서 전체가 스크롤되고 머리(←·탭 머리)와 아래 탭만 제자리에 있다. 칸 머리는 붙지 않고 함께 움직인다.
    맨 아래 여백은 12 + 아래 탭 높이다(고정된 아래 탭이 마지막 카드를 덮지 않게). 키보드 스크롤은 브라우저 문서 스크롤이다.
  - `topSignal`: 값이 바뀔 때마다 문서를 맨 위로(같은 탭을 다시 눌렀을 때, 방은 그대로).
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';

	let { title, topSignal = 0, children }: { title: string; topSignal?: number; children: Snippet } = $props();

	const uid = $props.id();
	const labelId = `${uid}-label`;

	$effect(() => {
		void topSignal;
		untrack(() => window.scrollTo({ top: 0 }));
	});
</script>

<h2 class="lh" id={labelId}>{title}</h2>
<div class="area" role="list" aria-labelledby={labelId}>
	{@render children()}
</div>

<style>
	.lh {
		flex: none;
		padding: 14px var(--pad) 6px;
		font: var(--t-label);
		color: var(--on-bg);
	}
	.area {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 0 var(--pad) calc(12px + var(--tab-h) + env(safe-area-inset-bottom, 0px));
	}
	.area > :global(*) {
		flex: none;
	}
</style>
