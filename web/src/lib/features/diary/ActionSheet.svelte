<!--
  동작 시트(diary-more.md 4-1–4-6, "상태별 규칙"): 제목 "이 답", 그 아래 질문 두 줄, 줄 하나씩. 줄은 부르는 쪽이 정한다(rowsOf).
  닫기 ×·가림막·Esc는 Sheet가 한다. 지우기는 맨 아래 빨간 글자.
-->
<script lang="ts">
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { messages } from './messages';
	import { rowLabel, type Row } from './model';

	type Props = { question: string; rows: readonly Row[]; onpick: (row: Row) => void; onclose: () => void };
	let { question, rows, onpick, onclose }: Props = $props();
</script>

<Sheet title={messages.actionTitle} {onclose}>
	<div class="fit">
		<p class="q">{question}</p>
		<ul>
			{#each rows as row (row)}
				<li>
					<button type="button" class="row" class:danger={row === 'delete'} onclick={() => onpick(row)}
						>{rowLabel[row]}</button
					>
				</li>
			{/each}
		</ul>
	</div>
</Sheet>

<style>
	.fit {
		padding-bottom: 24px;
	}
	.q {
		margin-bottom: 8px;
		font: var(--t-body);
		color: var(--tx-sub);
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	ul {
		list-style: none;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--hair);
	}
	.row {
		display: flex;
		align-items: center;
		width: 100%;
		min-height: 56px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx);
		font: var(--t-row);
		text-align: left;
		cursor: pointer;
	}
	.row.danger {
		color: var(--err);
	}
</style>
