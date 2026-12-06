<!--
  시트 데모(tests/acceptance/ui/README.md "데모 페이지", web-client-parts.md 1-3 "뒤로 가기").
  앱과 같은 shallow routing: 열 때 pushState(기록 하나), 높이 바꾸기 replaceState, 닫기 history.back().
-->
<script lang="ts">
	import { pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';

	const ID = 'demo-question';
	const questions = ['올해 처음 해 본 것은?', '올해 자주 들은 노래는?', '지금 가장 고마운 사람은?'];

	const open = $derived(page.state.sheet?.id === ID);
	let size = $state<'base' | 'full'>('base');

	function openSheet() {
		size = 'base';
		void pushState('', { sheet: { id: ID, size: 'base' } });
	}

	$effect(() => {
		const current = page.state.sheet;
		if (current?.id === ID && current.size !== size) {
			void replaceState('', { sheet: { id: ID, size } });
		}
	});
</script>

<main class="demo">
	<h1>시트 데모</h1>
	<button type="button" class="open" onclick={openSheet}>시트 열기</button>
	{#if open}
		<Sheet title="질문에 답하기" sizable bind:size onclose={() => history.back()}>
			<ul class="list">
				{#each questions as q (q)}
					<li><button type="button" class="row">{q}</button></li>
				{/each}
			</ul>
		</Sheet>
	{/if}
</main>

<style>
	.demo {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: var(--pad);
	}
	h1 {
		font: var(--t-screen);
	}
	.open {
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
	}
	.list {
		list-style: none;
	}
	.row {
		width: 100%;
		min-height: var(--row-h);
		border: 0;
		border-bottom: 1px solid var(--hair);
		background: none;
		color: var(--tx);
		font: var(--t-row);
		text-align: left;
	}
</style>
