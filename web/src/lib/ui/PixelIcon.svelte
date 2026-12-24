<!--
  UI 아이콘 한 벌: 픽셀 7×7칸, 칸 3px → 21×21(season-head-icons.md 5절, system.md 4·7절).
  예외 `pencil-text`(글자 곁 연필: 말풍선 편집 단추·읽기 시트 쓰기 줄·질문 보고 쓰기 알약, #730 14번): 8×8칸, 칸 2px → 16×16. 글자(14–16px)와 같은 크기다.
  색은 버튼의 color(currentColor)가 정한다. shadow는 장면 위 머리 아이콘만(D-198b): drop-shadow(2px 2px 0 var(--ink)).
-->
<script lang="ts">
	type Glyph = 'back' | 'share' | 'close' | 'more' | 'pencil' | 'pencil-text' | 'pause' | 'play' | 'hourglass' | 'sun' | 'star';
	type Props = { glyph: Glyph; shadow?: boolean };

	let { glyph, shadow = false }: Props = $props();

	/**
	 * 칸 그림(점 "K" 하나 = 칸 하나)을 9×9칸 가운데에 놓고 가로로 이어 붙인 path로 바꾼다(구역 머리글 아이콘, #737 F3).
	 * 원본은 design/current/choices-1204.html 한 벌(지난날 모래시계·오늘 해·다가올 날 별)
	 */
	function fromRows(rows: string[]): string {
		const dy = Math.floor((9 - rows.length) / 2);
		const dx = Math.floor((9 - (rows[0]?.length ?? 0)) / 2);
		let d = '';
		rows.forEach((row, y) => {
			for (let x = 0; x < row.length; ) {
				if (row[x] !== 'K') {
					x += 1;
					continue;
				}
				let w = 1;
				while (row[x + w] === 'K') w += 1;
				d += `M${x + dx} ${y + dy}h${w}v1h-${w}z`;
				x += w;
			}
		});
		return d;
	}

	const PATHS: Record<Glyph, string> = {
		/** 구역 머리글(9×9칸, 칸 2px = 18px): 지난날 모래시계 / 오늘 해 / 다가올 날 별 */
		hourglass: fromRows(['KKKKKKK', '.K...K.', '.KK.KK.', '..KKK..', '...K...', '..K.K..', '.K.K.K.', '.KKKKK.', 'KKKKKKK']),
		sun: fromRows(['....K....', '.K.....K.', '...KKK...', '..KKKKK..', 'K.KKKKK.K', '..KKKKK..', '...KKK...', '.K.....K.', '....K....']),
		star: fromRows(['....K....', '....K....', '...KKK...', 'KKKKKKKKK', '.KKKKKKK.', '..KKKKK..', '..KKKKK..', '.KKK.KKK.', 'KK.....KK']),
		back: 'M0 3h7v1H0zM3 0h1v1H3zM2 1h1v1H2zM1 2h1v1H1zM1 4h1v1H1zM2 5h1v1H2zM3 6h1v1H3z',
		share:
			'M3 0h1v5H3zM2 1h1v1H2zM4 1h1v1H4zM1 2h1v1H1zM5 2h1v1H5zM0 4h1v2H0zM6 4h1v2H6zM0 6h7v1H0z',
		/** 연필(#487 얼굴 바꾸기 배지): 오른쪽 위에서 왼쪽 아래로 눕고 끝이 왼쪽 아래 */
		pencil: 'M5 0h2v1H5zM4 1h3v1H4zM3 2h3v1H3zM2 3h3v1H2zM1 4h3v1H1zM1 5h2v1H1zM0 6h1v1H0z',
		/** 글자 곁 연필(#730 14번): 8×8칸, 칸 2px */
		'pencil-text': 'M6 0h2v1H6zM5 1h3v1H5zM4 2h3v1H4zM3 3h3v1H3zM2 4h3v1H2zM1 5h3v1H1zM1 6h2v1H1zM0 7h1v1H0z',
		/** 정지 ⏸·재생 ▶(#644 방 아래 멈춤 단추(#677)) */
		pause: 'M1 1h2v5H1zM4 1h2v5H4z',
		play: 'M1 0h1v7H1zM2 1h1v5H2zM3 2h1v3H3zM4 3h1v1H4z',
		/** 가로 점 셋(⋯) */
		more: 'M0 3h1v1H0zM3 3h1v1H3zM6 3h1v1H6z',
		close:
			'M0 0h1v1H0zM6 0h1v1H6zM1 1h1v1H1zM5 1h1v1H5zM2 2h1v1H2zM4 2h1v1H4zM3 3h1v1H3zM2 4h1v1H2zM4 4h1v1H4zM1 5h1v1H1zM5 5h1v1H5zM0 6h1v1H0zM6 6h1v1H6z'
	};

	/** 칸 수 × 칸 한 변(px). 기본은 7칸 × 3px = 21 */
	const BOX: Partial<Record<Glyph, { cells: number; cell: number }>> = {
		'pencil-text': { cells: 8, cell: 2 },
		hourglass: { cells: 9, cell: 2 },
		sun: { cells: 9, cell: 2 },
		star: { cells: 9, cell: 2 }
	};
	const box = $derived(BOX[glyph] ?? { cells: 7, cell: 3 });
</script>

<svg
	class:shadow
	width={box.cells * box.cell}
	height={box.cells * box.cell}
	viewBox="0 0 {box.cells} {box.cells}"
	shape-rendering="crispEdges"
	aria-hidden="true"
	focusable="false"><path d={PATHS[glyph]} fill="currentColor" /></svg
>

<style>
	svg {
		display: block;
	}
	.shadow {
		filter: drop-shadow(2px 2px 0 var(--ink));
	}
</style>
