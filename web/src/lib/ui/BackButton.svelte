<!--
  머리 ← 버튼 하나(#290, design/current/otp-header-back-1214.md "머리 ← 부품").
  누르는 영역 48×48, PixelIcon back 21px(그림자 없음), 왼쪽을 -12px 당겨 그림이 안쪽 여백선(--pad)에 선다.
  색은 부르는 쪽 color(currentColor). 포커스 고리 --cta 3px.
  동작은 부르는 쪽 onclick이 정한다(여기서 history.back()을 부르지 않는다). 읽는 이름 label도 화면마다 다르다.
-->
<script lang="ts">
	import PixelIcon from './PixelIcon.svelte';

	type Props = { label: string; onclick: () => void; disabled?: boolean };

	let { label, onclick, disabled = false }: Props = $props();
</script>

<button type="button" class="back" aria-label={label} {disabled} {onclick}>
	<PixelIcon glyph="back" />
</button>

<style>
	.back {
		flex: none;
		width: 48px;
		height: 48px;
		margin-left: -12px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.back:disabled {
		cursor: default;
	}
	.back:focus-visible {
		outline: 3px solid var(--cta);
		outline-offset: -3px;
	}
</style>
