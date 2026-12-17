<!--
  "얼굴 바꾸기" 배지 안의 그림(#542, design/current/profile-edit-542.md 배지 ⇄): 픽셀 8×8칸, 칸 3px → 24×24(대표 12-17 확정, 원 36 안 정가운데).
  배지 아이콘을 바꿀 때 이 파일의 PATH만 바꾼다. 색은 currentColor.
-->
<script lang="ts">
	/** 8×8 격자(시안 .md): 위 화살표 오른쪽, 아래 화살표 왼쪽 */
	const PATH =
		'M5 0h1v1h-1z M6 1h1v1h-1z M3 2h5v1h-5z M2 3h1v1h-1z M6 3h1v1h-1z M1 4h1v1h-1z M5 4h1v1h-1z M0 5h5v1h-5z M1 6h1v1h-1z M2 7h1v1h-1z';
</script>

<svg
	width="24"
	height="24"
	viewBox="0 0 8 8"
	shape-rendering="crispEdges"
	aria-hidden="true"
	focusable="false"><path d={PATH} fill="currentColor" /></svg
>

<style>
	svg {
		display: block;
	}
</style>
