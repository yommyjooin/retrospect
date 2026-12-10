<!--
  칸 아래·폼 안 오류 꼬리표(system.md 9-4 "오류 꼬리표 모양", 2026-12-10 대표 결정 옵션 C, #243).
  상자 없이 글 + 왼쪽 7x7 픽셀 아이콘(칸 2px = 14x14). 오류는 role="alert", 기다림(429)은 role="status".
  text가 비면 글자 줄 하나만큼 자리를 비워 둔다(오류가 생겨도 아래가 밀리지 않는다).
-->
<script lang="ts">
	type Props = {
		text?: string;
		/** error: 빨간 글 + 경고 아이콘. wait: 400 --tx 글 + 모래시계(빨강 아님) */
		kind?: 'error' | 'wait';
		id?: string;
	};

	let { text = '', kind = 'error', id }: Props = $props();
</script>

<p {id} class="note" class:wait={kind === 'wait'} role={kind === 'wait' ? 'status' : 'alert'}>
	{#if text}
		<svg class="glyph" viewBox="0 0 7 7" width="14" height="14" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
			{#if kind === 'wait'}
				<path
					d="M0 0h7v1H0zM1 1h5v1H1zM2 2h3v1H2zM3 3h1v1H3zM2 4h1v1H2zM4 4h1v1H4zM1 5h1v1H1zM3 5h1v1H3zM5 5h1v1H5zM0 6h7v1H0z"
					fill="currentColor"
				/>
			{:else}
				<path
					d="M3 0h1v1H3zM2 1h3v1H2zM2 2h1v1H2zM4 2h1v1H4zM1 3h2v1H1zM4 3h2v1H4zM1 4h5v1H1zM0 5h3v1H0zM4 5h3v1H4zM0 6h7v1H0z"
					fill="currentColor"
				/>
			{/if}
		</svg>
		<span>{text}</span>
	{/if}
</p>

<style>
	.note {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		min-height: 1lh;
		font: var(--t-error);
		color: var(--tx-err, var(--err));
	}
	.note.wait {
		font-weight: 400;
		color: var(--tx, var(--ink));
	}
	.glyph {
		flex: none;
		margin-top: 4px;
	}
</style>
