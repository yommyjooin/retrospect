// 살아 있는 마당 그리기(#714): 칸 그림·점·발자국을 띠 캔버스에 칠한다. 계산은 `motion/living-yard.ts`가 하고 이 파일은 칠하기만 한다.
// 캔버스 하나는 마당 폭 × 세로 띠 하나다(`livingStrips`). 칠하는 칸 수가 적어(칸 그림 둘 + 점 수십 개) 바뀐 사각형만 지우고 다시 칠한다.
import type { LivingFootprint, LivingPixel, LivingSprite } from '../motion/living-yard';
import { UNIT } from '../motion/living-yard';
import { LIVING_GRIDS, livingColor } from '../sprites/living';

export type StripView = {
	/** 캔버스가 덮는 첫 줄의 마당 y(CSS px) */
	y0: number;
	dpr: number;
};

/** 칠한 사각형(기기 px). 다음에 이만큼만 지운다 */
export type Painted = { x: number; y: number; w: number; h: number };

const FOOTPRINT = '#8E87C4';
const PAD = 2;

function rect(ctx: CanvasRenderingContext2D, v: StripView, x: number, y: number, w: number, h: number, color: string, alpha: number, out: Painted[]) {
	const x0 = Math.round(x * v.dpr);
	const y0 = Math.round((y - v.y0) * v.dpr);
	const x1 = Math.round((x + w) * v.dpr);
	const y1 = Math.round((y + h - v.y0) * v.dpr);
	if (x1 <= x0 || y1 <= y0) return;
	ctx.globalAlpha = alpha;
	ctx.fillStyle = color;
	ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
	out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
}

function drawArt(ctx: CanvasRenderingContext2D, v: StripView, s: LivingSprite, out: Painted[]) {
	if (!s.art) return;
	const grid = LIVING_GRIDS[s.art][s.pose];
	if (!grid) return;
	const w = grid[0]?.length ?? 0;
	grid.forEach((row, cy) => {
		for (let cx = 0; cx < w; cx += 1) {
			const ch = row[s.flip ? w - 1 - cx : cx];
			if (!ch || ch === '.') continue;
			const color = livingColor(s.art!, ch);
			if (color) rect(ctx, v, s.at.x + cx * UNIT, s.at.y + cy * UNIT, UNIT, UNIT, color, s.alpha, out);
		}
	});
}

function drawPixel(ctx: CanvasRenderingContext2D, v: StripView, p: LivingPixel, out: Painted[]) {
	rect(ctx, v, p.x, p.y, p.w, p.h, p.color, p.alpha, out);
}

/** 이전에 칠한 사각형을 지우고 이번 그림을 칠한다. 이번에 칠한 사각형을 돌려준다 */
export function paintLiving(
	ctx: CanvasRenderingContext2D,
	v: StripView,
	prev: readonly Painted[],
	sprites: readonly LivingSprite[],
	footprints: readonly LivingFootprint[]
): Painted[] {
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.globalCompositeOperation = 'source-over';
	for (const r of prev) ctx.clearRect(r.x - PAD, r.y - PAD, r.w + 2 * PAD, r.h + 2 * PAD);
	const out: Painted[] = [];
	for (const f of footprints) rect(ctx, v, f.x, f.y, f.w, f.h, FOOTPRINT, f.alpha * 0.8, out);
	for (const s of sprites) {
		drawArt(ctx, v, s, out);
		for (const p of s.pixels) drawPixel(ctx, v, p, out);
	}
	ctx.globalAlpha = 1;
	return out;
}

/** 캔버스를 통째로 비운다(크기가 바뀌었거나 계획을 다시 짰을 때) */
export function clearAll(ctx: CanvasRenderingContext2D): void {
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}
