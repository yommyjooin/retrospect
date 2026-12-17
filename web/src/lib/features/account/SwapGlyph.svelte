<!--
  "얼굴 바꾸기" 배지 안의 그림(#542, design/current/profile-edit-542.md 배지 후보 1 ⇄): 픽셀 9×9칸, 칸 3px → 27×27.
  배지 아이콘을 바꿀 때(대표가 후보 2 ⟲⟳를 고르면) 이 파일의 PATH만 바꾼다. 색은 currentColor.
-->
<script lang="ts">
	/** 후보 1 ⇄ 격자(시안 .md): 위 화살표 오른쪽, 아래 화살표 왼쪽 */
	const PATH =
		'M6 0h1v1H6zM6 1h2v1H6zM0 2h9v1H0zM6 3h2v1H6zM2 4h1v1H2zM6 4h1v1H6zM1 5h2v1H1zM0 6h9v1H0zM1 7h2v1H1zM2 8h1v1H2z';
</script>

<svg
	width="27"
	height="27"
	viewBox="0 0 9 9"
	shape-rendering="crispEdges"
	aria-hidden="true"
	focusable="false"><path d={PATH} fill="currentColor" /></svg
>

<style>
	svg {
		display: block;
	}
</style>
