// canvas 2D에 장면을 그린다(web-client-scene.md 1-3 draw/, 2-1 그리기).
// 칸 격자를 기기 픽셀로 옮긴다: 칸 (x, y) → (X0 + x·D, Y0 + y·D, D, D). X0·Y0·D가 정수라 칸 경계가 늘 기기 픽셀 경계다.
// 불투명 단색 fillRect만 쓴다(같은 색 칸은 가로로 이어 한 번에 칠한다).
import { moonCell, waitingSeatCell } from '../layout/index';
import { twinkleBeat } from '../motion/index';
import { SKY, SKY_RAMP } from '../palette';
import { paintForeground, paintSkyBand, type Star } from '../sprites/ground';
import type { Grid } from '../sprites/grid';
import { paintPlaceholderPerson } from '../sprites/placeholder-person';
import { CANVAS_H, CANVAS_W, paintYard } from '../sprites/yard';
import type { SceneGeom, SceneInput } from '../types';

export type DrawOptions = {
	/** 움직임 줄이기(1-4). true면 정지 장면만, 반짝임 없음 */
	reducedMotion: boolean;
	/** 장면을 띄운 뒤 지난 ms */
	time: number;
};

/** 작은 캐시: 같은 입력이면 같은 격자를 다시 쓴다 */
function memo<K, V>(make: (k: K) => V, limit = 8): (k: K) => V {
	const cache = new Map<K, V>();
	return (k) => {
		const hit = cache.get(k);
		if (hit !== undefined) return hit;
		const v = make(k);
		if (cache.size >= limit) cache.delete(cache.keys().next().value as K);
		cache.set(k, v);
		return v;
	};
}

const yardGrid = memo((key: string) => {
	const [open, mx, my] = key.split(':');
	return paintYard({ open: open === '1', moon: [Number(mx), Number(my)] });
});
const bandGrid = memo((rows: number) => paintSkyBand(rows));
const foreGrid = memo((rows: number) => paintForeground(rows));

/** 이 구도·입력의 캔버스(130×96칸) 그림. 공개 전이면 기다리는 사람을 자리에 올린다 */
export function sceneCanvasGrid(input: SceneInput, g: SceneGeom): Grid {
	const open = input.phase === 'after_reveal';
	const [mx, my] = moonCell(g);
	const base = yardGrid(`${open ? 1 : 0}:${mx}:${my}`);
	if (open || input.people.length === 0) return base;
	const grid = base.clone();
	const cells = input.people
		.filter((p) => p.state === 'waiting')
		.map((p) => waitingSeatCell(p.seat, g))
		.filter((c): c is [number, number] => c !== null)
		.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
	for (const [x, y] of cells) paintPlaceholderPerson(grid, x, y);
	return grid;
}

/** 반짝임: 박자마다 하늘 띠 별 몇 개가 어두워진다 */
function twinkle(grid: Grid, stars: Star[], beat: number): Grid {
	const out = grid.clone();
	stars.forEach((s, i) => {
		if ((beat + i) % 4 === 0) out.px(s.x, s.y, SKY_RAMP[2]);
	});
	return out;
}

/**
 * 장면 상자 전체를 그린다: 위 하늘 띠, 캔버스 그림, 아래 눈 바닥.
 * ctx.canvas는 geom.pixelWidth × geom.pixelHeight다. 변환을 기기 픽셀 그대로(단위 행렬)로 두고 그린다.
 */
export function drawScene(
	ctx: CanvasRenderingContext2D,
	input: SceneInput,
	geom: SceneGeom,
	opts: DrawOptions
): void {
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.imageSmoothingEnabled = false;
	const D = geom.D;
	const X0 = Math.round(geom.left * geom.dpr);
	const Y0 = Math.round(geom.top * geom.dpr);
	const c0 = Math.floor(-X0 / D);
	const c1 = Math.ceil((geom.pixelWidth - X0) / D);
	const r0 = Math.min(0, Math.floor(-Y0 / D));
	const r1 = Math.max(CANVAS_H, Math.ceil((geom.pixelHeight - Y0) / D));

	const yard = sceneCanvasGrid(input, geom);
	const bandRows = -r0;
	const band = bandRows > 0 ? bandGrid(bandRows) : null;
	const bandPainted =
		band && !opts.reducedMotion ? twinkle(band.grid, band.stars, twinkleBeat(opts.time, false)) : band?.grid;
	const foreRows = r1 - CANVAS_H;
	const fore = foreRows > 0 ? foreGrid(foreRows) : null;

	const clampX = (c: number) => Math.min(CANVAS_W - 1, Math.max(0, c));
	const colorAt = (c: number, r: number): string => {
		if (r < 0) {
			if (!bandPainted || c < 0 || c >= CANVAS_W) return SKY;
			return bandPainted.get(c, r + bandRows) || SKY;
		}
		if (r < CANVAS_H) return yard.get(clampX(c), r) || SKY;
		return fore?.get(clampX(c), r - CANVAS_H) || SKY;
	};

	for (let r = r0; r < r1; r++) {
		let runStart = c0;
		let runColor = colorAt(c0, r);
		for (let c = c0 + 1; c <= c1; c++) {
			const color = c < c1 ? colorAt(c, r) : '';
			if (color === runColor) continue;
			ctx.fillStyle = runColor;
			ctx.fillRect(X0 + runStart * D, Y0 + r * D, (c - runStart) * D, D);
			runStart = c;
			runColor = color;
		}
	}
}
