// 마당 그림(캔버스 130×96칸): 하늘, 달, 언덕, 눈밭, 아지트 오두막, 울타리, 눈사람, 가로등, 트리, 선물.
// design/current/proto-yard.html Y3.paint를 옮겼다(공개 전 = 불 꺼진 트리, 공개 후 = 불 켜진 트리, 방울 없음).
// 바뀐 점: 투명 겹침은 미리 섞은 단색이다. 트리 칸 위에는 겹침을 칠하지 않는다(트리 칸은 palette.TREE_COLORS만).
import { LIGHTS_AFTER, LIGHTS_BEFORE, MOON, SKY_RAMP, STAR, STAR_DIM, STAR_HALO, TREE } from '../palette';
import { Grid, seeded } from './grid';

export const CANVAS_W = 130;
export const CANVAS_H = 96;

/** 트리 층: [첫 줄, 줄 수, 위 반폭, 아래 반폭] */
const TIERS: readonly (readonly [number, number, number, number])[] = [
	[22, 12, 1, 9],
	[31, 14, 4, 14],
	[42, 16, 6, 19],
	[55, 20, 8, 25]
];
const TREE_CX = 65;

type Tier = (typeof TIERS)[number];

/** 트리 칸 → 그 칸을 마지막으로 덮은 층(시안과 같은 넣는 순서) */
function treeMask(): Map<string, Tier> {
	const mask = new Map<string, Tier>();
	for (const t of TIERS) {
		for (let r = 0; r < t[1]; r++) {
			const y = t[0] + r;
			const hw = Math.round(t[2] + ((t[3] - t[2]) * r) / (t[1] - 1));
			for (let x = TREE_CX - hw; x <= TREE_CX + hw; x++) mask.set(`${x},${y}`, t);
		}
	}
	return mask;
}

/**
 * 트리 반폭(칸, 소수): 줄 v를 덮는 층 가운데 가장 넓은 값, 트리 밖이면 −1.
 * 시안 flow-03-reveal.html `hwAt` 그대로다(반올림하지 않는다). 16–30명 장식 자리 계산(layout/crowd.ts)이 쓴다.
 */
export function treeHalfWidth(v: number): number {
	let m = -1;
	for (const t of TIERS) {
		if (v >= t[0] && v < t[0] + t[1]) m = Math.max(m, t[2] + ((t[3] - t[2]) * (v - t[0])) / (t[1] - 1));
	}
	return m;
}

const MASK = treeMask();
/** 트리 칸인가(몸통 층). 트리 버튼 가운데 점은 이 안에 있다 */
export const inTree = (x: number, y: number): boolean => MASK.has(`${x},${y}`);

/**
 * 트리 모양(칸): 몸통 층 + 밑동 + 별. 트리 가장자리 선(#691, `draw/ring.ts`)이 둘레를 따라 그린다.
 * 밑동은 `paintYard`의 `g.rect(62, 74, 7, 6)`, 별은 `STAR_SHAPE`(가운데 65, 18)이다.
 */
export function treeShapeCells(): ReadonlySet<string> {
	const cells = new Set<string>(MASK.keys());
	for (let y = 74; y < 80; y++) for (let x = 62; x < 69; x++) cells.add(`${x},${y}`);
	for (const [dx, dy] of STAR_SHAPE) cells.add(`${65 + dx},${18 + dy}`);
	return cells;
}

/** 장면 안 하늘 별 46개(자리와 색). 같은 씨앗 11의 앞 난수 세 개씩이다 */
export function sceneSkyStars(): { x: number; y: number; color: string }[] {
	const rnd = seeded(11);
	const out: { x: number; y: number; color: string }[] = [];
	for (let s = 0; s < 46; s++) {
		const x = Math.floor(rnd() * CANVAS_W);
		const y = Math.floor(rnd() * 44);
		out.push({ x, y, color: rnd() > 0.7 ? STAR : STAR_DIM });
	}
	return out;
}

export type YardOptions = {
	/** 공개 후(불 켜진 트리) */
	open: boolean;
	/** 달 자리(칸). 화면 폭에 맞춰 트리 오른쪽 위로 옮긴다(proto-yard.html sceneGeom MOON) */
	moon: readonly [number, number];
};

export function paintYard({ open, moon }: YardOptions): Grid {
	const W = CANVAS_W;
	const H = CANVAS_H;
	const g = new Grid(W, H);
	let rnd: () => number;
	const skyStars = sceneSkyStars();

	// 하늘 그라데이션
	for (let y = 0; y < 64; y++) {
		const i = Math.min(SKY_RAMP.length - 1, Math.floor(y / 8));
		const edge = y % 8 >= 6 && i < SKY_RAMP.length - 1;
		for (let x = 0; x < W; x++) {
			g.px(x, y, (edge && (x + y) % 2 === 0 ? SKY_RAMP[i + 1] : SKY_RAMP[i]) ?? SKY_RAMP[0]);
		}
	}
	for (const s of skyStars) g.px(s.x, s.y, s.color);
	for (const [x, y] of [
		[18, 8],
		[52, 5],
		[88, 14],
		[120, 26]
	] as const) {
		g.px(x, y, STAR);
		g.px(x - 1, y, STAR_HALO);
		g.px(x + 1, y, STAR_HALO);
		g.px(x, y - 1, STAR_HALO);
		g.px(x, y + 1, STAR_HALO);
	}

	// 달
	const [mx, my] = moon;
	g.glow(mx, my, 9, MOON, 0.08);
	for (let dy = -5; dy <= 5; dy++) {
		for (let dx = -5; dx <= 5; dx++) {
			if (dx * dx + dy * dy <= 25 && (dx - 2) * (dx - 2) + (dy + 1) * (dy + 1) > 16) g.px(mx + dx, my + dy, MOON);
		}
	}

	// 먼 언덕과 나무 그림자
	for (let x = 0; x < W; x++) {
		const h1 = 46 + Math.round(3 * Math.sin(x / 10) + 2 * Math.sin(x / 4.3 + 1));
		g.rect(x, h1, 1, 64 - h1, '#2A2660');
		g.px(x, h1, '#7E7BC0');
	}
	for (const [tx, ty] of [
		[44, 49],
		[50, 48],
		[86, 47],
		[92, 49],
		[99, 48],
		[70, 45]
	] as const) {
		for (let k = 0; k < 8; k++) {
			const w = Math.floor(k / 2);
			g.rect(tx - w, ty - 8 + k, 2 * w + 1, 1, '#191541');
		}
		g.px(tx, ty - 8, '#6E6AB5');
	}
	for (let x = 0; x < W; x++) {
		const h2 = 54 + Math.round(2 * Math.sin(x / 7 + 2));
		g.rect(x, h2, 1, 64 - h2, '#211C4E');
		g.px(x, h2, '#5F5AA5');
	}

	// 눈밭(아래로 갈수록 밝다)
	const ramp: readonly (readonly [number, string])[] = [
		[60, '#AEB1DD'],
		[63, '#C3C6EB'],
		[67, '#D6D8F3'],
		[72, '#E3E5F8'],
		[80, '#ECEEFB']
	];
	for (let y = 58; y < H; y++) {
		let col = '#ECEEFB';
		let next: (typeof ramp)[number] | undefined;
		for (let k = 0; k < ramp.length; k++) {
			const r = ramp[k];
			if (r && y >= r[0]) {
				col = r[1];
				next = ramp[k + 1];
			}
		}
		if (y < 60) col = '#9DA0D4';
		for (let x = 0; x < W; x++) {
			const bump = y < 62 ? Math.round(1.5 * Math.sin(x / 5)) : 0;
			if (y + bump < 58) continue;
			g.px(x, y, next && y === next[0] - 1 && (x + y) % 2 ? next[1] : col);
		}
	}
	for (let y = 64; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const d = Math.abs(x - 65) / 60 + Math.abs(y - 80) / 17;
			if (d <= 1 && d > 0.94 && (x + y) % 2) g.px(x, y, '#D3D5F1');
			else if (d <= 0.94 && (x * 7 + y * 3) % 23 === 0) g.px(x, y, '#FFFFFF');
		}
	}

	// 아지트 오두막
	g.rect(27, 39, 4, 8, '#7B3B30');
	g.rect(27, 38, 4, 1, '#FFFFFF');
	for (const [x, y] of [
		[29, 35],
		[30, 33],
		[29, 31],
		[31, 29],
		[30, 27]
	] as const) {
		g.px(x, y, '#A7A3D6', 0.55);
	}
	g.rect(7, 51, 25, 15, '#8A5432');
	for (let y = 53; y < 66; y += 3) g.rect(7, y, 25, 1, '#6E3F24');
	g.rect(28, 51, 4, 15, '#6E3F24');
	g.rect(6, 51, 1, 15, '#2A1A12');
	g.rect(32, 51, 1, 15, '#2A1A12');
	for (let k = 0; k <= 13; k++) {
		const yy = 38 + k;
		g.rect(19 - k - 1, yy, 2 * k + 3, 1, k < 3 ? '#FFFFFF' : k % 3 === 0 ? '#D6D8F3' : '#EEF0FC');
		g.px(19 - k - 2, yy, '#3A3460');
		g.px(19 + k + 2, yy, '#3A3460');
	}
	g.rect(4, 52, 31, 1, '#3A3460');
	for (let x = 6; x < 33; x += 3) g.px(x, 53, '#FFFFFF');
	g.glow(13, 57, 8, '#FFC24A', 0.14);
	g.rect(9, 54, 8, 7, '#2A1A12');
	g.rect(10, 55, 6, 5, '#FFD27A');
	g.rect(10, 55, 2, 2, '#FFF0B8');
	g.rect(12, 55, 1, 5, '#5E3622');
	g.rect(10, 57, 6, 1, '#5E3622');
	g.rect(20, 56, 7, 10, '#2A1A12');
	g.rect(21, 57, 5, 9, '#5E3622');
	g.px(25, 61, '#F5C842');
	for (const [x, y] of [
		[23, 57],
		[22, 58],
		[24, 58],
		[22, 59],
		[24, 59],
		[23, 60]
	] as const) {
		g.px(x, y, '#2E7D4A');
	}
	g.px(23, 58, '#5E3622');
	g.px(23, 61, '#D7263D');
	for (let k = 0; k < 6; k++) g.rect(9 - k, 66 + k, 10 + 2 * k, 1, '#FFC870', 0.32);

	// 울타리와 전구
	const fy = (x: number) => (x <= 65 ? 80 - ((x - 7) * 18) / 58 : 62 + ((x - 65) * 18) / 58);
	for (let x = 7; x <= 123; x++) {
		const by = Math.round(fy(x));
		g.px(x, by - 2, '#7A4A2E');
		g.px(x, by - 5, '#7A4A2E');
		g.px(x, by - 6, '#F3F4FD');
	}
	for (let x = 7; x <= 123; x += 6) {
		const by = Math.round(fy(x));
		g.rect(x, by - 7, 2, 7, '#8C5A35');
		g.rect(x + 1, by - 7, 1, 7, '#5E3622');
		g.rect(x, by - 8, 2, 1, '#FFFFFF');
		g.rect(x, by - 7, 2, 1, '#2A1A12');
	}
	const fence = ['#FF4D5E', '#FFD34D', '#6CE08E', '#7FD4FF'];
	for (let x = 9, k = 0; x <= 121; x += 3, k++) {
		const by = Math.round(fy(x)) - 4;
		const c = fence[k % 4] ?? '#FFD34D';
		g.rect(x - 1, by - 1, 3, 3, c, 0.3);
		g.px(x, by, c);
	}

	// 눈사람
	const balls: readonly (readonly [number, number, number])[] = [
		[106, 79, 4],
		[106, 72, 3],
		[106, 67, 2]
	];
	g.ellipse(109, 83, 6, 1, '#B4AEDF');
	for (const [bx, by, r] of balls) {
		for (let dy = -r - 1; dy <= r + 1; dy++) {
			for (let dx = -r - 1; dx <= r + 1; dx++) {
				const d = dx * dx + dy * dy;
				if (d <= (r + 1) * (r + 1) && d > r * r + 1) g.px(bx + dx, by + dy, '#3A3460');
			}
		}
	}
	for (const [bx, by, r] of balls) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (dx * dx + dy * dy <= r * r + 1) g.px(bx + dx, by + dy, dx + dy > r - 1 ? '#C9CCEB' : '#FFFFFF');
			}
		}
	}
	g.px(105, 66, '#1B1530');
	g.px(107, 66, '#1B1530');
	g.px(108, 67, '#FF8A1F');
	g.rect(103, 69, 7, 1, '#D7263D');
	g.rect(108, 70, 1, 2, '#D7263D');
	g.rect(104, 63, 5, 1, '#1B1530');
	g.rect(105, 61, 3, 2, '#1B1530');
	g.px(106, 72, '#1B1530');
	g.px(106, 74, '#1B1530');
	for (let k = 0; k < 8; k++) {
		g.px(26 + k * 4, 70 + Math.round(k * 1.4), '#C3C6EB');
		g.px(27 + k * 4, 71 + Math.round(k * 1.4), '#C3C6EB');
	}
	g.ellipse(82, 86, 24, 4, '#ABA5DA');
	g.ellipse(78, 86, 14, 2, '#9C95D0');

	// 트리
	g.rect(62, 74, 7, 6, TREE.trunk);
	g.rect(63, 74, 4, 6, TREE.trunkHi);
	for (const [key, t] of MASK) {
		const [x, y] = key.split(',').map(Number) as [number, number];
		const hw = Math.round(t[2] + ((t[3] - t[2]) * (y - t[0])) / (t[1] - 1));
		const rel = (x - TREE_CX) / Math.max(1, hw);
		let col: string = TREE.body;
		if (rel < -0.55) col = TREE.light;
		else if (rel > 0.5) col = TREE.shade;
		else if (rel > 0.25 && (x + y) % 2) col = TREE.shade;
		else if (rel < -0.2 && (x + y) % 2) col = TREE.light;
		if (rel > 0.78) col = TREE.night;
		if ((x * 3 + y * 5) % 11 === 0 && rel < 0.4) col = TREE.leaf;
		if (!inTree(x - 1, y) || !inTree(x + 1, y) || (!inTree(x, y + 1) && y !== t[0] + t[1] - 1)) col = TREE.edge;
		g.px(x, y, col);
	}
	for (const [key, t] of MASK) {
		const [x, y] = key.split(',').map(Number) as [number, number];
		if (y !== t[0] + t[1] - 1) continue;
		g.px(x, y, TREE.edge);
		if (x % 3 !== 0 && inTree(x, y - 1) && inTree(x - 1, y) && inTree(x + 1, y)) {
			g.px(x, y - 1, x - TREE_CX > 8 ? TREE.snowShade : TREE.snow);
		}
		// 층 아래 끝에서 한 칸 내려온 가지 끝(트리 칸 밖이면 트리 색 그대로)
		if (x % 4 === 1) g.px(x, y + 1, TREE.edge);
	}
	for (const t of TIERS) {
		const y0 = t[0] + Math.round(t[1] * 0.3);
		const y1 = t[0] + Math.round(t[1] * 0.85);
		const xl = TREE_CX - t[3];
		const xr = TREE_CX + t[3];
		for (let x = xl; x <= xr; x++) {
			const y = Math.round(y0 + ((y1 - y0) * (x - xl)) / (xr - xl));
			if (inTree(x, y) && inTree(x - 1, y) && inTree(x + 1, y)) {
				g.px(x, y, x % 4 === 0 ? TREE.garlandHi : TREE.garland);
			}
		}
	}
	// 별빛: 트리 칸은 건너뛴다(트리 칸 색은 TREE_COLORS만)
	g.glow(65, 18, open ? 11 : 7, TREE.star, open ? 0.16 : 0.12, (x, y) => inTree(x, y));
	for (const [dx, dy] of STAR_SHAPE) g.px(65 + dx, 18 + dy, TREE.star);
	g.px(65, 18, TREE.starCore);
	g.px(64, 17, TREE.garlandHi);
	rnd = seeded(5);
	const lightColors: readonly string[] = open ? LIGHTS_AFTER : LIGHTS_BEFORE;
	let li = 0;
	for (const key of MASK.keys()) {
		if (!(rnd() < (open ? 0.07 : 0.035))) continue;
		const ii = li++;
		const [x, y] = key.split(',').map(Number) as [number, number];
		if (!inTree(x - 1, y) || !inTree(x + 1, y)) continue;
		// 시안의 불빛 둘레 겹침(3×3, 0.35)은 그리지 않는다: 트리 칸에 섞인 색이 생기지 않게
		g.px(x, y, lightColors[ii % lightColors.length] ?? TREE.garlandHi);
	}

	// 선물
	g.rect(58, 78, 15, 7, '#2A1A12');
	g.rect(59, 79, 13, 5, '#C8283C');
	g.rect(59, 81, 13, 1, '#F5C842');
	g.rect(59, 79, 13, 1, '#E8505F');
	g.rect(68, 79, 4, 5, '#9E1B2E');
	g.px(68, 81, '#C9A030');
	g.sprite(['RRYRR', 'RRYRR', 'YYYYY', 'RRYRR'], 49, 80, { R: '#2F6FB5', Y: '#FFFFFF' }, '#1B1530');
	g.sprite(['..Y..', 'PPYPP', 'PPYPP', 'PPYPP'], 75, 80, { P: '#F5C842', Y: '#D7263D' }, '#1B1530');

	// 가로등
	g.ellipse(121, 90, 10, 2, '#FFE6A8', 0.55);
	g.glow(121, 60, 12, '#FFD36A', 0.12, (x, y) => inTree(x, y));
	g.rect(120, 63, 3, 26, '#2B2840');
	g.rect(121, 63, 1, 26, '#4A4670');
	g.rect(118, 88, 7, 2, '#2B2840');
	g.rect(118, 57, 7, 7, '#2B2840');
	g.rect(119, 58, 5, 5, '#FFE08A');
	g.rect(119, 58, 2, 2, '#FFF6D0');
	g.rect(117, 56, 9, 1, '#2B2840');
	g.rect(118, 55, 7, 1, '#FFFFFF');
	return g;
}

const STAR_SHAPE: readonly (readonly [number, number])[] = [
	[0, -3],
	[0, -2],
	[-1, -1],
	[0, -1],
	[1, -1],
	[-3, 0],
	[-2, 0],
	[-1, 0],
	[0, 0],
	[1, 0],
	[2, 0],
	[3, 0],
	[-1, 1],
	[0, 1],
	[1, 1],
	[-2, 2],
	[2, 2]
];
