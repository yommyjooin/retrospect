<!--
	구역 머리글(#737 F3, 접기·펴기): WAI-ARIA APG Accordion. 제목 안에 단추 하나, `aria-expanded`, `aria-controls` = 그 구역 목록 id.
	모양: 줄 전체가 누르는 곳(높이 48 이상), 왼쪽 구역 그림(PixelIcon 18px, 색 없음), 글자(t-label), 오른쪽 끝 접힘 표시
	(읽기 시트 질문 줄과 같은 9×9 꺾쇠, 펼쳤으면 위로). 색 칩 바탕 없음. 숫자 없음.
-->
<script lang="ts">
	import PixelIcon from '#lib/ui/PixelIcon.svelte';

	type Props = {
		/** 제목 id(목록의 aria-labelledby가 가리킨다) */
		id: string;
		/** 접고 펴는 목록 id */
		controls: string;
		label: string;
		/** 구역 그림. "공개일 질문" 묶음에는 없다 */
		glyph?: 'hourglass' | 'sun' | 'star';
		expanded: boolean;
		ontoggle: () => void;
		/** 시트 첫 줄 위의 안내 글 바로 아래라 위 간격을 줄인다 */
		tight?: boolean;
	};
	let { id, controls, label, glyph, expanded, ontoggle, tight = false }: Props = $props();
</script>

<h3 class="zh" class:tight {id}>
	<button type="button" aria-expanded={expanded} aria-controls={controls} onclick={(e: MouseEvent & { currentTarget: HTMLButtonElement }) => {
			// WebKit(Safari)은 단추를 눌러도 초점을 옮기지 않는다: 눌러도 접어도 펴도 초점이 이 머리글 단추에 남게 한다(flows 02 "접기와 펴기")
			e.currentTarget.focus({ preventScroll: true });
			ontoggle();
		}}>
		{#if glyph}<PixelIcon {glyph} />{/if}
		<span class="t">{label}</span>
		<svg class="chev" class:up={expanded} viewBox="0 3 9 4" width="18" height="8" aria-hidden="true" shape-rendering="crispEdges">
			<path d="M1 3h1v1H1zM2 4h1v1H2zM3 5h1v1H3zM4 6h1v1H4zM5 5h1v1H5zM6 4h1v1H6zM7 3h1v1H7z" fill="currentColor" />
		</svg>
	</button>
</h3>

<style>
	.zh {
		margin: 24px 0 0;
		font: var(--t-label);
		color: var(--tx);
		background: none;
	}
	.zh.tight {
		margin-top: 12px;
	}
	button {
		width: 100%;
		min-height: 48px;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	button :global(svg:first-child) {
		flex: none;
	}
	.t {
		flex: 1;
		min-width: 0;
	}
	.chev {
		flex: none;
		color: var(--meta);
	}
	.chev.up {
		transform: rotate(180deg);
	}
</style>
