<!--
  접히는 답 본문: 8줄까지 펼친 채 보이고, 넘으면 8째 줄에서 "…"와 "더 읽기". 누르면 그 자리에서 펼치고 "접기"로 돌린다.
  다이어리 AnswerCard 접기와 같은 규칙이다(합치기는 후속). 지금은 남의 아지트 시즌 안 화면(#501)만 쓴다.
  접힌 동안 넘치는지 잰다. 글이 바뀌거나 폭이 바뀌면 다시 잰다. 한 번 넘친다고 알면 펼쳐도 "접기"를 위해 남긴다.
-->
<script lang="ts">
	let { body, readMore, fold }: { body: string; readMore: string; fold: string } = $props();

	let bodyEl = $state<HTMLElement>();
	let open = $state(false);
	let long = $state(false);

	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		void body;
		const measure = () => {
			if (!open) long = el.scrollHeight > el.clientHeight + 1;
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	});
</script>

<p class="eb" class:clamp={!open} bind:this={bodyEl}>{body}</p>
{#if long && !open}
	<button type="button" class="tlink" onclick={() => (open = true)}>{readMore}</button>
{:else if long && open}
	<button type="button" class="tlink" onclick={() => (open = false)}>{fold}</button>
{/if}

<style>
	.eb {
		margin-top: 8px;
		padding-right: 12px;
		font: 400 var(--fs-4) / 32px var(--f-body);
		color: var(--ink);
		background: linear-gradient(transparent 31px, #ddd5bf 31px) 0 0 / 100% 32px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.eb.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 8;
		line-clamp: 8;
		overflow: hidden;
	}
</style>
