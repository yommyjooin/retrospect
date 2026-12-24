// 캔버스 위·아래 남는 자리(web-client-scene.md 2-2).
// 위: 별만 있는 하늘 띠(proto-yard.html addBands). 아래: 같은 배율 앞쪽 눈 바닥(flow-01-entry.html addFore).
import { SKY, SNOW, STAR, STAR_DIM, TREE } from '../palette';
import { CANVAS_W } from './yard';
import { bandStarCount } from '../motion/living-yard';
import { Grid, seeded } from './grid';

export type Star = { x: number; y: number; color: string };

/** 하늘 띠 E줄. 띠의 마지막 줄이 캔버스 0행 바로 위다 */
export function paintSkyBand(rows: number, open = false): { grid: Grid; stars: Star[] } {
	const g = new Grid(CANVAS_W, rows, SKY);
	const rnd = seeded(29);
	const stars: Star[] = [];
	// 공개 후 마당(#737 F7a)은 별이 더 많다. 공개 전은 그대로
	const n = open ? bandStarCount(rows) : Math.round(CANVAS_W * rows * 0.008);
	for (let q = 0; q < n; q++) {
		const x = Math.floor(rnd() * CANVAS_W);
		const y = Math.floor(rnd() * rows);
		const color = rnd() > 0.7 ? STAR : STAR_DIM;
		g.px(x, y, color);
		stars.push({ x, y, color });
	}
	return { grid: g, stars };
}

/** 앞쪽 눈 바닥 E줄. 첫 줄이 캔버스 96행이다 */
export function paintForeground(rows: number): Grid {
	const E = rows;
	const g = new Grid(CANVAS_W, E, SNOW);
	// 눈 둔덕(그늘 → 밝은 윗면)
	for (const [x, y, rx, ry] of [
		[14, E - 5, 14, 4],
		[118, E - 8, 12, 3],
		[40, E + 1, 10, 3]
	] as const) {
		g.ellipse(x, y + 1, rx, ry, '#D6D8F3');
		g.ellipse(x, y, rx - 1, ry - 1, '#F7F8FE');
	}
	// 눈길: 위(트리 앞 마당, 폭 ±7)에서 아래(가까운 쪽)로 넓어진다
	for (let y = 0; y < E; y++) {
		const hw = Math.round(7 + y * 0.4);
		const l = 65 - hw;
		const r = 65 + hw;
		g.rect(l, y, r - l + 1, 1, '#E1E3F7');
		if (y % 2 === 0) {
			g.px(l, y, '#CDD0EF');
			g.px(r, y, '#CDD0EF');
		} else {
			g.px(l - 1, y, '#DADCF4');
			g.px(r + 1, y, '#DADCF4');
		}
	}
	// 발자국: 트리 쪽으로 걸어간 한 사람
	for (let y = 1, i = 0; y < E - 1; y += 3, i++) {
		const fx = 65 + (i % 2 ? 2 : -3);
		g.rect(fx, y, y > E / 2 ? 2 : 1, 2, '#BFC2E6');
	}
	// 눈 덮인 작은 나무 둘
	for (const [x, y0] of [
		[22, E - 14],
		[104, E - 16]
	] as const) {
		g.rect(x - 1, y0 + 8, 2, 3, TREE.trunk);
		for (let k = 0; k < 8; k++) {
			const w = Math.floor(k / 2) + 1;
			g.rect(x - w, y0 + k, 2 * w, 1, k % 3 === 0 ? TREE.snow : k % 2 ? TREE.shade : TREE.body);
		}
	}
	// 반짝이는 눈
	for (let y = 0; y < E; y++) {
		for (let x = 0; x < CANVAS_W; x++) {
			if (Math.abs(x - 65) < 9 + y * 0.4) continue;
			if ((x * 7 + y * 13) % 41 === 0) g.px(x, y, '#FFFFFF');
		}
	}
	return g;
}
