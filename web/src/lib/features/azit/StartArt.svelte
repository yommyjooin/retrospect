<!--
  시작하기 카드의 장식 그림 둘(#644 B1, design/explorations/644-polish/644-polish-2.html 시안): 새 시즌 만들기 = 별 달린 트리를 화분에 심음, 초대 코드로 들어가기 = 하트 봉인 편지.
  픽셀 칸 3px(11칸 → 33px). 장식이다(`aria-hidden`): 이름·설명에 그림 이름을 넣지 않는다. 나중에 다른 그림으로 바꿔도 카드의 다른 줄은 그대로다.
-->
<script lang="ts">
	type Kind = 'tree' | 'letter';
	let { kind }: { kind: Kind } = $props();

	/** 한 글자 = 한 칸. 점은 빈 칸 */
	const ROWS: Record<Kind, readonly string[]> = {
		tree: [
			'.....y.....',
			'....kgk....',
			'...kgrgk...',
			'...kgggk...',
			'..kgggogk..',
			'..kgggggk..',
			'.kgdgggrgk.',
			'....kbk....',
			'..kkkkkkk..',
			'..kssssssk.',
			'...kkkkkk..'
		],
		letter: [
			'kkkkkkkkkkk',
			'kkwwwwwwwkk',
			'kwkwwwwwkwk',
			'kwwkwwwkwwk',
			'kwwwkwkwwwk',
			'kwwwwkwwwwk',
			'kwwwrwrwwwk',
			'kwwwwrwwwwk',
			'kkkkkkkkkkk'
		]
	};
	const FILL: Record<string, string> = {
		k: '#141414',
		g: '#2F7A45',
		d: '#1E5632',
		y: '#F5C842',
		r: '#C8323C',
		b: '#7A3B1E',
		o: '#E8943A',
		w: '#F4E7CF',
		s: '#6E4421'
	};

	const rows = $derived(ROWS[kind]);
	const cells = $derived(
		rows.flatMap((row, y) => [...row].flatMap((c, x) => (FILL[c] ? [{ x, y, fill: FILL[c] }] : [])))
	);
</script>

<svg
	width="33"
	height={rows.length * 3}
	viewBox="0 0 11 {rows.length}"
	shape-rendering="crispEdges"
	aria-hidden="true"
	focusable="false"
>
	{#each cells as c (`${c.x}-${c.y}`)}<rect x={c.x} y={c.y} width="1" height="1" fill={c.fill} />{/each}
</svg>

<style>
	svg {
		display: block;
	}
</style>
