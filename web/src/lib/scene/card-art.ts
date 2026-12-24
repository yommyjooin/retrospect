// 초대장 카드(#737)가 캔버스에 올리는 칸 그림 둘: 트리, 사람 얼굴. 앱 안 그림만 쓴다(다른 출처 그림 없음).
// 칸 격자를 { 가로 칸, 세로 칸, 칠할 칸 목록 }으로 돌려준다. 픽셀로 옮기는 일은 부르는 쪽이 한다.
import { renderPerson, toPersonIcon } from './sprites/person/index';
import { paintYard, treeShapeCells } from './sprites/yard';

export type CardArt = {
	readonly w: number;
	readonly h: number;
	/** 칠할 칸: [x, y, '#RRGGBB'] */
	readonly cells: readonly (readonly [number, number, string])[];
};

let treeMemo: CardArt | null = null;

/** 마당 트리(공개 전, 불 꺼진 모양)만 오려 낸 칸 그림. 하늘·눈밭은 없다 */
export function cardTree(): CardArt {
	if (treeMemo) return treeMemo;
	const yard = paintYard({ open: false, moon: [0, 0] });
	const all = [...treeShapeCells()].map((k) => k.split(',').map(Number) as [number, number]);
	// 밑동 맨 아랫줄은 눈밭 선물 색이 비치므로 뺀다
	const bottom = Math.max(...all.map(([, y]) => y));
	const shape = all.filter(([, y]) => y < bottom);
	const xs = shape.map(([x]) => x);
	const ys = shape.map(([, y]) => y);
	const x0 = Math.min(...xs);
	const y0 = Math.min(...ys);
	const cells: [number, number, string][] = [];
	for (const [x, y] of shape) {
		const color = yard.get(x, y);
		if (color !== '') cells.push([x - x0, y - y0, color]);
	}
	treeMemo = { w: Math.max(...xs) - x0 + 1, h: Math.max(...ys) - y0 + 1, cells };
	return treeMemo;
}

/** 사람 얼굴(테두리 포함 14×14칸) */
export function cardFace(icon: unknown, scarf = true): CardArt {
	const grid = renderPerson(toPersonIcon(icon), 'face', { scarf });
	const cells: [number, number, string][] = [];
	for (let y = 0; y < grid.h; y++) {
		for (let x = 0; x < grid.w; x++) {
			const c = grid.get(x, y);
			if (c !== '') cells.push([x, y, c]);
		}
	}
	return { w: grid.w, h: grid.h, cells };
}
