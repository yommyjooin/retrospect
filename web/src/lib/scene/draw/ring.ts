// 트리 가장자리 선(#691, system.md 7-1, 마당에서는 키보드 초점일 때만(#714), design/explorations/1222-yard/tree-edge.md 안1).
// 트리 모양(층·밑동·별) 둘레를 따라 노랑 2px 선을 칠한다. 키보드 초점이면 바깥에 남색 받침 2px를 더한다(WCAG 2.4.7, C40).
// 선은 트리 칸 바깥에만 칠한다: 칸 경계를 따라 바깥 변마다 띠를 놓고 끝을 선 굵기만큼 늘려 바깥 모서리를 메운 뒤, 트리 칸은 도로 비운다.
// 깜빡임은 이 그림을 다시 그리지 않고 캔버스의 opacity만 바꾼다(Scene.svelte).
import { treeShapeCells } from '../sprites/yard';
import type { SceneGeom } from '../types';

/** 선 굵기(CSS px)와 색. 노랑은 `--gold`와 같은 값, 받침은 장면 선 색 */
export const RING_CSS = 2;
export const RING_GOLD = '#F5C842';
export const RING_BACK = '#1B1530';

const SHAPE = treeShapeCells();
const CELLS: readonly (readonly [number, number])[] = [...SHAPE].map((k) => {
	const [x, y] = k.split(',').map(Number) as [number, number];
	return [x, y] as const;
});
const has = (x: number, y: number) => SHAPE.has(`${x},${y}`);

/** 선 굵기(기기 px) */
export const ringThickness = (dpr: number) => Math.max(1, Math.round(RING_CSS * dpr));

export type RingOptions = {
	/** 바깥 남색 받침(키보드 초점) */
	backing: boolean;
};

/** ctx.canvas(geom.pixelWidth × geom.pixelHeight)를 비우고 선을 그린다. 변환은 기기 픽셀 그대로다 */
export function drawTreeRing(ctx: CanvasRenderingContext2D, geom: SceneGeom, opts: RingOptions): void {
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalCompositeOperation = 'source-over';
	ctx.clearRect(0, 0, geom.pixelWidth, geom.pixelHeight);
	const D = geom.D;
	const X0 = Math.round(geom.left * geom.dpr);
	const Y0 = Math.round(geom.top * geom.dpr);
	const t = ringThickness(geom.dpr);
	const layers: readonly (readonly [string, number])[] = opts.backing
		? [
				[RING_BACK, 2 * t],
				[RING_GOLD, t]
			]
		: [[RING_GOLD, t]];
	for (const [color, th] of layers) {
		ctx.fillStyle = color;
		for (const [x, y] of CELLS) {
			const px = X0 + x * D;
			const py = Y0 + y * D;
			if (!has(x - 1, y)) ctx.fillRect(px - th, py - th, th, D + 2 * th);
			if (!has(x + 1, y)) ctx.fillRect(px + D, py - th, th, D + 2 * th);
			if (!has(x, y - 1)) ctx.fillRect(px - th, py - th, D + 2 * th, th);
			if (!has(x, y + 1)) ctx.fillRect(px - th, py + D, D + 2 * th, th);
		}
	}
	// 늘린 끝이 트리 칸 안으로 들어간 곳(안쪽 모서리)을 비운다: 선은 트리 바깥에만 있다
	ctx.globalCompositeOperation = 'destination-out';
	for (const [x, y] of CELLS) ctx.fillRect(X0 + x * D, Y0 + y * D, D, D);
	ctx.globalCompositeOperation = 'source-over';
}
