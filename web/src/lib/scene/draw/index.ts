// canvas 2D에 장면을 그린다(web-client-scene.md 1-3 draw/, 2-1 그리기).
// 칸 격자를 기기 픽셀로 옮긴다: 칸 (x, y) → (X0 + x·D, Y0 + y·D, D, D). X0·Y0·D가 정수라 칸 경계가 늘 기기 픽셀 경계다.
// 불투명 단색 fillRect만 쓴다(같은 색 칸은 가로로 이어 한 번에 칠한다).
import { moonCell, waitingSeatCell } from '../layout/index';
import { twinkleBeat } from '../motion/index';
import { SKY, SKY_RAMP } from '../palette';
import { paintForeground, paintSkyBand, type Star } from '../sprites/ground';
import type { Grid } from '../sprites/grid';
import { backColorsFor, paintWaitingPerson } from '../sprites/people';
import { CANVAS_H, CANVAS_W, paintYard, sceneSkyStars } from '../sprites/yard';
import { sceneTwinklingStarCount } from '../motion/living-yard';
import type { PersonState, SceneGeom, SceneInput } from '../types';

export type DrawOptions = {
	/** 움직임 줄이기(1-4). true면 정지 장면만, 반짝임 없음 */
	reducedMotion: boolean;
	/** 장면을 띄운 뒤 지난 ms */
	time: number;
	/**
	 * 뒷모습 색 씨앗(web-client-scene.md 3-3). 장면을 띄울 때 한 번 무작위로 뽑는다(Scene.svelte).
	 * 같은 씨앗이면 같은 그림이다. 없으면 1.
	 */
	backSeed?: number;
	/** 하늘 별을 살아 있는 마당 값으로 그린다(띠 별이 더 많고 장면 별 24개가 반짝인다, #737 F7a·#765). 없으면 공개 후(`after_reveal`)만. 사람 그림은 `phase`가 정한다 */
	living?: boolean;
};

/** 이 단계에서 그리는 사람의 상태: 공개 전 waiting, 공개 후 standing(31명 이상 마당 눈길, #282) */
const want = (open: boolean): PersonState => (open ? 'standing' : 'waiting');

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
const bandGrid = memo((key: string) => {
	const [rows, open] = key.split(':');
	return paintSkyBand(Number(rows), open === '1');
});
const SKY_STARS = sceneSkyStars();
const foreGrid = memo((rows: number) => paintForeground(rows));

/**
 * 이 구도·입력의 캔버스(130×96칸) 그림. 사람이 있으면 자리에 올린다(공개 전 기다리는 사람, 공개 후 31명 이상 마당의 눈길 사람 #282).
 * 아이콘이 있는 사람은 작은 그림, 없는 사람은 뒷모습(색은 backSeed와 자리로 정한다).
 */
export function sceneCanvasGrid(input: SceneInput, g: SceneGeom, backSeed = 1): Grid {
	const open = input.phase === 'after_reveal';
	const [mx, my] = moonCell(g);
	const base = yardGrid(`${open ? 1 : 0}:${mx}:${my}`);
	if (input.people.length === 0 || !input.people.some((p) => p.state === want(open))) return base;
	const grid = base.clone();
	const seen = new Set<number>();
	const placed = input.people
		.filter((p) => p.state === want(open))
		.flatMap((p) => {
			const cell = waitingSeatCell(p.seat, g);
			// 0–9가 아닌 자리, 같은 자리의 두 번째 사람은 그리지 않는다(4-3)
			if (cell === null || seen.has(p.seat)) return [];
			seen.add(p.seat);
			return [{ p, x: cell[0], y: cell[1] }];
		})
		.sort((a, b) => a.y - b.y || a.x - b.x);
	for (const { p, x, y } of placed) paintWaitingPerson(grid, x, y, p.icon, backColorsFor(backSeed, p.seat));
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

/** 장면 안 하늘 별 가운데 앞 24개의 반짝임. 칸이 아직 그 별 색일 때만 어둡게 한다(트리·달이 덮은 칸은 두지 않는다) */
function twinkleScene(grid: Grid, beat: number): Grid {
	const out = grid.clone();
	SKY_STARS.slice(0, sceneTwinklingStarCount()).forEach((s, i) => {
		if ((beat + i) % 4 === 0 && grid.get(s.x, s.y) === s.color) out.px(s.x, s.y, SKY_RAMP[2]);
	});
	return out;
}

/** 칸 색 (c, r)을 기기 픽셀에 칠한다. 같은 색 칸은 가로로 이어 한 번에. `dy`: 칸 0줄의 기기 픽셀 y */
function paintCells(
	ctx: CanvasRenderingContext2D,
	geom: SceneGeom,
	rows: readonly [number, number],
	dy: number,
	colorAt: (c: number, r: number) => string
): void {
	const D = geom.D;
	const X0 = Math.round(geom.left * geom.dpr);
	const c0 = Math.floor(-X0 / D);
	const c1 = Math.ceil((geom.pixelWidth - X0) / D);
	for (let r = rows[0]; r < rows[1]; r++) {
		let runStart = c0;
		let runColor = colorAt(c0, r);
		for (let c = c0 + 1; c <= c1; c++) {
			const color = c < c1 ? colorAt(c, r) : '';
			if (color === runColor) continue;
			ctx.fillStyle = runColor;
			ctx.fillRect(X0 + runStart * D, dy + r * D, (c - runStart) * D, D);
			runStart = c;
			runColor = color;
		}
	}
}

const clampX = (c: number) => Math.min(CANVAS_W - 1, Math.max(0, c));

/**
 * 장면 상자 아래에 덧대는 바닥(#871 봉투 줄 뒤). 장면의 아래 끝을 거울처럼 뒤집어 이어 그린다. 사람은 넣지 않는다.
 * ctx.canvas는 geom.pixelWidth × heightPx(기기 픽셀)이고 그 윗변이 장면 상자의 아랫변이다. 바닥 색과 눈 그림은 장면(테마)의 것이다.
 */
export function drawGround(ctx: CanvasRenderingContext2D, input: SceneInput, geom: SceneGeom, heightPx: number): void {
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.imageSmoothingEnabled = false;
	const Y0 = Math.round(geom.top * geom.dpr);
	const edge = Math.ceil((geom.pixelHeight - Y0) / geom.D);
	const yard = sceneCanvasGrid({ ...input, people: [] }, geom);
	const foreRows = Math.max(CANVAS_H, edge) - CANVAS_H;
	const fore = foreRows > 0 ? foreGrid(foreRows) : null;
	const sceneAt = (c: number, r: number): string =>
		(r < CANVAS_H ? yard.get(clampX(c), Math.max(0, r)) : fore?.get(clampX(c), r - CANVAS_H)) || SKY;
	const last = Math.ceil((geom.pixelHeight + heightPx - Y0) / geom.D);
	paintCells(ctx, geom, [edge - 1, last], Y0 - geom.pixelHeight, (c, r) => sceneAt(c, r < edge ? r : 2 * edge - 1 - r));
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
	const Y0 = Math.round(geom.top * geom.dpr);
	const r0 = Math.min(0, Math.floor(-Y0 / D));
	const r1 = Math.max(CANVAS_H, Math.ceil((geom.pixelHeight - Y0) / D));

	const open = input.phase === 'after_reveal';
	// 별 값(띠 별 수·장면 별 반짝)은 사람 그림과 따로 정한다(#765)
	const living = opts.living ?? open;
	const base = sceneCanvasGrid(input, geom, opts.backSeed);
	// 공개 후 마당(#737 F7a): 장면 안 하늘 별 46개 가운데 앞 24개가 띠 별과 같이 반짝인다
	const yard = living && !opts.reducedMotion ? twinkleScene(base, twinkleBeat(opts.time, false)) : base;
	const bandRows = -r0;
	const band = bandRows > 0 ? bandGrid(`${bandRows}:${living ? 1 : 0}`) : null;
	const bandPainted =
		band && !opts.reducedMotion ? twinkle(band.grid, band.stars, twinkleBeat(opts.time, false)) : band?.grid;
	const foreRows = r1 - CANVAS_H;
	const fore = foreRows > 0 ? foreGrid(foreRows) : null;

	const colorAt = (c: number, r: number): string => {
		if (r < 0) {
			if (!bandPainted || c < 0 || c >= CANVAS_W) return SKY;
			return bandPainted.get(c, r + bandRows) || SKY;
		}
		if (r < CANVAS_H) return yard.get(clampX(c), r) || SKY;
		return fore?.get(clampX(c), r - CANVAS_H) || SKY;
	};

	paintCells(ctx, geom, [r0, r1], Y0, colorAt);
}
