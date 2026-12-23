// 아지트 방 그림 데이터(design/current/azit-room-1216.html "아지트 방" 그림 함수의 일부를 옮김): 아이소메트릭 방, 화면 폭 390 기준.
// 바닥·두 벽·창·러그·책장·방석·낮은 상·받은 기념품(트리 + 선물)을 그린다. 시안의 전구 줄·벽 소품·라디오·스탠드·화분·책 더미는
// 내 아지트 탭(#489)이 같은 부품을 넓힐 때 더한다. 이 파일은 그림 값만 계산하고 화면을 모른다.
import type { KeepsakeKey } from './keepsake';
import type { WindowTime } from './window-view';

export type Pt = readonly [number, number];
export type Poly = { readonly points: string; readonly fill: string; readonly stroke?: boolean };
export type Rect = { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly fill: string };
export type Line = { readonly a: Pt; readonly b: Pt; readonly color: string; readonly width: number };

/** 그림 상자(시안 data-vb "0 22 390 340": 위아래 빈 여백을 잘라 340px) */
export const ROOM_VIEW = { x: 0, y: 22, w: 390, h: 340 } as const;

/**
 * 높이를 고정한 방 화면(#543)의 그림 상자: 위 20부터 400까지. 칸 폭에 맞춰 키우고(`xMidYMin slice`) 위에서부터 칸 높이만큼만 보인다.
 * 390×380이면 배율 1로 20~400, 480×340이면 배율 1.23으로 20~296이 보인다(시안 azit-layout-543 `A_first`).
 */
export const ROOM_VIEW_FIXED = { x: 0, y: 20, w: 390, h: 400 } as const;

const F0: Pt = [195, 160];
const TA: Pt = [30, 15];
const TB: Pt = [-30, 15];
const WH = 125;
const fp = (i: number, j: number): Pt => [F0[0] + TA[0] * i + TB[0] * j, F0[1] + TA[1] * i + TB[1] * j];
const up = (p: Pt, h: number): Pt => [p[0], p[1] - h];
const add = (p: Pt, v: Pt, k: number): Pt => [p[0] + v[0] * k, p[1] + v[1] * k];
const rw = (i: number, h: number): Pt => up(fp(i, 0), h);
const lw = (j: number, h: number): Pt => up(fp(0, j), h);
const pts = (list: readonly Pt[]) => list.map((p) => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`).join(' ');

export const OUTLINE = '#2B1A3A';
const SHADOW = 'rgba(70,34,120,.36)';

/** 그리는 것 하나. 뒤에서 앞으로 그린다 */
export type Draw =
	| { kind: 'poly'; poly: Poly }
	| { kind: 'line'; line: Line }
	| { kind: 'rects'; rects: readonly Rect[] }
	| { kind: 'keepsake'; key: KeepsakeKey; rects: readonly Rect[]; box: Rect }
	/** 창밖 그림 자리(#714 F3). 하늘은 `windowDraws(time)`, 눈은 `windowFlake`가 그린다. 부르는 쪽(Room.svelte)이 `data-azit-window` 묶음으로 낸다 */
	| { kind: 'window' }
	/** 이름이 있는 가구 하나(책장). 그림 안 그림이라 접근 이름과 장면 강조(빛 테두리·튀기)를 붙인다 */
	| { kind: 'part'; name: 'bookshelf'; draws: readonly Draw[]; box: Rect };

const poly = (list: readonly Pt[], fill: string, stroke = false): Draw => ({ kind: 'poly', poly: { points: pts(list), fill, stroke } });
const line = (a: Pt, b: Pt, color: string, width: number): Draw => ({ kind: 'line', line: { a, b, color, width } });

/** 그림 묶음의 바깥 상자(다각형 꼭짓점의 최소·최대). 장면 강조 테두리가 쓴다 */
function boundsOf(list: readonly Draw[]): Rect {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const it of list) {
		if (it.kind !== 'poly') continue;
		for (const pair of it.poly.points.split(' ')) {
			const [x, y] = pair.split(',').map(Number) as [number, number];
			x0 = Math.min(x0, x);
			y0 = Math.min(y0, y);
			x1 = Math.max(x1, x);
			y1 = Math.max(y1, y);
		}
	}
	return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, fill: 'none' };
}

/** 상자 하나(윗면·왼면·오른면과 그림자) */
function box(i: number, j: number, w: number, d: number, h: number, c: readonly [string, string, string]): Draw[] {
	const p0 = fp(i, j);
	const p1 = fp(i + w, j);
	const p2 = fp(i + w, j + d);
	const p3 = fp(i, j + d);
	return [
		poly([p1, p1, add(p2, TB, 0.45), add(p3, TB, 0.45), p3, p2], SHADOW),
		poly([p3, p2, up(p2, h), up(p3, h)], c[1], true),
		poly([p1, p2, up(p2, h), up(p1, h)], c[2], true),
		poly([up(p0, h), up(p1, h), up(p2, h), up(p3, h)], c[0], true)
	];
}

// --- 그림 칸(스프라이트) ---
const PAL: Record<string, string> = {
	K: '#141414', W: '#FFFFFF', w: '#FFF3D6', R: '#D7263D', r: '#9E1B2C', Y: '#F5C842', y: '#D9A21B',
	G: '#2F8A4E', g: '#1E5E36', h: '#5DBB6E', B: '#8A5A2B', b: '#5E3A1C', U: '#3E7FC6', u: '#2B5C99'
};
const TREE = [
	'..........Y..........', '.........YYY.........', '..........Y..........', '.........GGG.........', '........GRGGG........',
	'.......GGGGGGG.......', '........GGGGG........', '.......GGGUGGG.......', '......GGGGGGGGG......', '.....GGGGGGGRGG......',
	'......GGGGGGG........', '......GGGGGGGGG......', '.....GGYGGGGGGGG.....', '....GGGGGGGGGUGGG....', '...GGGGGGGGGGGGGGG...',
	'.....GGGGGGGGGGG.....', '....GGGRGGGGGGGGG....', '...GGGGGGGGGGGGGYGG..', '..GGGGGGGGGGGGGGGGG..', '.GGGGGUGGGGGGGGGGGGG.',
	'GGGGGGGGGGGGGGGGGGGGG', '.........BBB.........', '.........BBB.........', '.......RRRRRRR.......', '.......rrrrrrr.......'
].map((row) => {
	// 가장자리 초록은 밝게(왼)·어둡게(오른)
	let o = '';
	for (let x = 0; x < row.length; x += 1) {
		let c = row[x]!;
		if (c === 'G') {
			if (row[x + 1] !== 'G' && !'RUY'.includes(row[x + 1] ?? '.')) c = 'g';
			else if (row[x - 1] !== 'G' && !'RUY'.includes(row[x - 1] ?? '.')) c = 'h';
		}
		o += c;
	}
	return o;
});
const GIFT = ['..Y.Y..', '...Y...', 'RRRYRRR', 'RRRYRRR', 'YYYYYYY', 'rRRYRRr', 'rRRYRRr', 'rrrYrrr'];
const GIFT2 = ['.Y..Y.', '..YY..', 'UUYYUU', 'UUYYUU', 'YYYYYY', 'uUYYUu', 'uuYYuu'];
const MUG = ['.w.w..', '......', 'KKKKK.', 'KRRRKK', 'KRWRK.K', 'KRRRKK.', 'KKKKK..'];

/** 그림 칸 지도를 사각형으로(가로로 이은 같은 색은 한 번에) */
function sprite(map: readonly string[], px: number, ox: number, oy: number): Rect[] {
	const out: Rect[] = [];
	map.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			const c = row[x]!;
			let end = x + 1;
			while (end < row.length && row[end] === c) end += 1;
			const fill = PAL[c];
			if (fill !== undefined) out.push({ x: ox + x * px, y: oy + y * px, w: (end - x) * px, h: px, fill });
			x = end;
		}
	});
	return out;
}
/** 바닥 점 c에 발을 딛는 그림 */
function standing(map: readonly string[], px: number, c: Pt): { rects: Rect[]; box: Rect } {
	const w = (map[0]?.length ?? 0) * px;
	const h = map.length * px;
	const ox = Math.round(c[0] - w / 2);
	const oy = Math.round(c[1] - h + 2);
	return { rects: sprite(map, px, ox, oy), box: { x: ox, y: oy, w, h, fill: 'none' } };
}

/**
 * 기념품이 놓이는 바닥 자리(칸 좌표). 첫째는 시안의 트리 자리(구석), 나머지는 방을 가로질러 빈 곳을 따라 놓는다.
 * 일곱째부터는 앞 자리를 조금 비껴 다시 쓴다(해마다 하나라 그렇게 많아질 일은 아직 없다).
 */
const SLOTS: readonly Pt[] = [
	[0.95, 0.95], [5.0, 1.0], [5.2, 3.2], [3.0, 5.1], [1.4, 5.2], [5.2, 5.1]
];
const slotAt = (n: number): Pt => {
	const base = SLOTS[n % SLOTS.length]!;
	const lap = Math.floor(n / SLOTS.length);
	return [base[0] - lap * 0.15, base[1] - lap * 0.15];
};

/** 방 그림: 받은 기념품 목록(해 늦은 순으로 받는다)을 놓은 모습 */
export function roomDraws(keepsakes: readonly KeepsakeKey[]): Draw[] {
	const d: Draw[] = [];
	const OL = true;
	// 바닥 아래 그림자, 벽, 판벽, 두께
	d.push(poly([add(fp(0, 6), [0, 24], 1), add(fp(6, 6), [0, 30], 1), add(fp(6, 0), [0, 24], 1), [195, 270]], 'rgba(10,4,30,.38)'));
	d.push(poly([fp(0, 0), fp(0, 6), lw(6, WH), lw(0, WH)], '#F0CF86'));
	d.push(poly([fp(0, 0), fp(6, 0), rw(6, WH), rw(0, WH)], '#E3B964'));
	d.push(poly([fp(0, 0), fp(0, 6), lw(6, 42), lw(0, 42)], '#2F6B4C'));
	d.push(poly([fp(0, 0), fp(6, 0), rw(6, 42), rw(0, 42)], '#245A3F'));
	for (let j = 0.5; j < 6; j += 0.75) d.push(line(lw(j, 6), lw(j, 36), 'rgba(0,0,0,.28)', 2));
	for (let i = 0.5; i < 6; i += 0.75) d.push(line(rw(i, 6), rw(i, 36), 'rgba(0,0,0,.28)', 2));
	d.push(poly([lw(0, 42), lw(6, 42), lw(6, 46), lw(0, 46)], '#7A4A26'));
	d.push(poly([rw(0, 42), rw(6, 42), rw(6, 46), rw(0, 46)], '#6B3F20'));
	d.push(line(fp(0, 0), lw(0, WH), 'rgba(43,26,58,.5)', 2));
	const oL: Pt = [-8, -4];
	const oR: Pt = [8, -4];
	d.push(poly([lw(6, WH), lw(0, WH), add(add(lw(0, WH), oL, 1), oR, 1), add(lw(6, WH), oL, 1)], '#4A2E5C', OL));
	d.push(poly([rw(6, WH), rw(0, WH), add(add(rw(0, WH), oL, 1), oR, 1), add(rw(6, WH), oR, 1)], '#3B2449', OL));
	d.push(poly([fp(0, 6), lw(6, WH), add(lw(6, WH), oL, 1), add(fp(0, 6), oL, 1)], '#5A3A6E', OL));
	d.push(poly([fp(6, 0), rw(6, WH), add(rw(6, WH), oR, 1), add(fp(6, 0), oR, 1)], '#4A2E5C', OL));
	// 바닥: 두께와 나무 널
	d.push(poly([fp(0, 6), fp(6, 6), add(fp(6, 6), [0, 14], 1), add(fp(0, 6), add(oL, [0, 14], 1), 1), add(fp(0, 6), oL, 1)], '#6E3F22', OL));
	d.push(poly([fp(6, 6), fp(6, 0), add(fp(6, 0), oR, 1), add(fp(6, 0), add(oR, [0, 14], 1), 1), add(fp(6, 6), [0, 14], 1)], '#57311A', OL));
	d.push(poly([fp(0, 0), fp(6, 0), fp(6, 6), fp(0, 6)], '#B8743F'));
	for (let j = 0.5; j < 6; j += 0.5) d.push(line(fp(0, j), fp(6, j), '#95592E', 1));
	// 창으로 드는 달빛(바닥)
	d.push(poly([fp(1.8, 0.15), fp(3.8, 0.15), fp(3.2, 2.7), fp(1.2, 2.7)], 'rgba(200,212,255,.26)'));
	// 러그: 빨강·크림 체크
	const R0: Pt = [1.3, 2.3];
	const RW = 3.4;
	const RD = 3.2;
	const n = 8;
	d.push(poly([fp(R0[0] - 0.12, R0[1] - 0.12), fp(R0[0] + RW + 0.12, R0[1] - 0.12), fp(R0[0] + RW + 0.12, R0[1] + RD + 0.12), fp(R0[0] - 0.12, R0[1] + RD + 0.12)], '#F5C842', OL));
	for (let a = 0; a < n; a += 1)
		for (let b = 0; b < n; b += 1) {
			const i = R0[0] + (RW * a) / n;
			const j = R0[1] + (RD * b) / n;
			d.push(poly([fp(i, j), fp(i + RW / n, j), fp(i + RW / n, j + RD / n), fp(i, j + RD / n)], (a + b) % 2 ? '#C8283B' : a % 2 ? '#F4E7CF' : '#A51E30'));
		}
	// 창문(밤하늘, 눈)과 커튼
	d.push(line(rw(1.3, 121), rw(4.3, 121), '#5E3A1C', 3));
	d.push(poly([rw(1.8, 112), rw(3.8, 112), rw(3.8, 46), rw(1.8, 46)], '#7A4A26', OL));
	d.push({ kind: 'window' });
	d.push(poly([rw(1.95, 52), rw(1.95, 62), rw(2.5, 66), rw(3.0, 60), rw(3.65, 64), rw(3.65, 52)], '#E9EEF8'));
	d.push(line(rw(2.8, 106), rw(2.8, 52), '#7A4A26', 3));
	d.push(line(rw(1.95, 79), rw(3.65, 79), '#7A4A26', 3));
	d.push(poly([rw(1.7, 46), rw(3.9, 46), add(rw(3.9, 42), TB, 0.22), add(rw(1.7, 42), TB, 0.22)], '#F4E7CF', OL));
	d.push(poly([rw(1.35, 120), rw(1.9, 120), rw(1.75, 40), rw(1.3, 40)], '#C8283B', OL));
	d.push(poly([rw(3.7, 120), rw(4.25, 120), rw(4.3, 40), rw(3.85, 40)], '#C8283B', OL));
	// 책장(왼벽): 모두가 가진 첫 가구. 이름이 있는 한 묶음이다
	const shelf: Draw[] = [];
	shelf.push(...box(0, 2.1, 0.75, 1.7, 82, ['#8A5A2B', '#6E4421', '#5E3A1C']));
	const cols = ['#D7263D', '#F5C842', '#3E7FC6', '#2F8A4E', '#F4E7CF', '#8E5BC4', '#FF8A1F'];
	[10, 36, 60].forEach((h0, sh) => {
		shelf.push(poly([up(fp(0.75, 2.1), h0 - 2), up(fp(0.75, 3.8), h0 - 2), up(fp(0.75, 3.8), h0), up(fp(0.75, 2.1), h0)], '#3E2412'));
		for (let k = 0, jj = 2.2; jj < 3.65; k += 1) {
			const bw = 0.09 + ((k * 7 + sh) % 3) * 0.03;
			const bh = 14 + ((k * 5 + sh * 3) % 4) * 3;
			if ((k + sh) % 6 === 5) {
				jj += 0.12;
				continue;
			}
			shelf.push(poly([up(fp(0.75, jj), h0), up(fp(0.75, jj + bw), h0), up(fp(0.75, jj + bw), h0 + bh), up(fp(0.75, jj), h0 + bh)], cols[(k * 3 + sh) % 7]!, OL));
			jj += bw + 0.015;
		}
	});
	d.push({ kind: 'part', name: 'bookshelf', draws: shelf, box: boundsOf(shelf) });
	// 방석(아바타 자리), 낮은 상과 머그
	d.push(...box(1.55, 3.25, 0.95, 0.95, 7, ['#F5C842', '#D9A21B', '#B8860B']));
	d.push(...box(3.35, 2.6, 1.15, 0.9, 16, ['#8A5A2B', '#6E4421', '#5E3A1C']));
	const mug = up(fp(4.25, 2.8), 16);
	d.push({ kind: 'rects', rects: sprite(MUG, 2, Math.round(mug[0] - 6), Math.round(mug[1] - 12)) });
	// 받은 기념품: 해 늦은 순으로 자리에 놓는다. 앞쪽(바닥 값이 큰) 것이 뒤 것을 가리도록 깊이 순으로 그린다
	const placed = keepsakes.map((key, k) => ({ key, at: slotAt(k) })).sort((a, b) => a.at[0] + a.at[1] - (b.at[0] + b.at[1]));
	for (const { key, at } of placed) {
		const c = fp(at[0], at[1]);
		if (at[0] === SLOTS[0]![0] && at[1] === SLOTS[0]![1]) {
			d.push({ kind: 'rects', rects: standing(GIFT, 3, fp(1.75, 1.35)).rects });
			d.push({ kind: 'rects', rects: standing(GIFT2, 3, fp(1.35, 1.9)).rects });
		}
		const s = standing(TREE, 3, c);
		d.push({ kind: 'keepsake', key, rects: s.rects, box: s.box });
	}
	return d;
}

// --- 창밖(#714 F3): 시각대마다 하늘이 다르다. 유리는 오른쪽 벽의 평행사변형이라 가로 위치 i(1.95–3.65)와 높이 h(52–106)로 그린다.
const GLASS = { i0: 1.95, i1: 3.65, h0: 52, h1: 106 } as const;
const glassBand = (h0: number, h1: number, fill: string): Draw => poly([rw(GLASS.i0, h1), rw(GLASS.i1, h1), rw(GLASS.i1, h0), rw(GLASS.i0, h0)], fill);
const dot = (i: number, h: number, w: number, hh: number, fill: string): Draw => {
	const p = rw(i, h);
	return { kind: 'rects', rects: [{ x: p[0], y: p[1], w, h: hh, fill }] };
};
const STARS: readonly (readonly [number, number])[] = [[2.1, 96], [2.45, 88], [3.0, 100], [2.25, 74], [3.3, 78]];

/** 창 안 하늘 그림. 새벽·낮·노을·밤(밤은 지금까지의 그림 그대로) */
export function windowDraws(time: WindowTime): Draw[] {
	const { h0, h1 } = GLASS;
	switch (time) {
		case 'dawn':
			return [
				glassBand(h0, 72, '#F2A488'),
				glassBand(72, 90, '#C58AA6'),
				glassBand(90, h1, '#6B5B95'),
				dot(2.3, 100, 2, 2, '#FFF3C2'),
				dot(3.2, 94, 2, 2, '#FFF3C2'),
				dot(2.75, 54, 12, 5, '#FFD9A0')
			];
		case 'day':
			return [
				glassBand(h0, 82, '#B5E2FA'),
				glassBand(82, h1, '#8ECDF2'),
				dot(3.3, 100, 8, 8, '#FFE066'),
				dot(2.15, 82, 12, 4, '#FFFFFF'),
				dot(2.25, 86, 8, 3, '#FFFFFF'),
				dot(2.95, 70, 12, 4, '#FFFFFF')
			];
		case 'dusk':
			return [
				glassBand(h0, 66, '#F7B15C'),
				glassBand(66, 84, '#E8714A'),
				glassBand(84, h1, '#7A4FA0'),
				dot(2.7, 58, 12, 5, '#FFD28A'),
				dot(3.2, 98, 2, 2, '#FFF3C2')
			];
		default: {
			const out: Draw[] = [glassBand(h0, h1, '#25336E')];
			STARS.forEach(([i, h], k) => out.push(dot(i, h, k % 3 ? 2 : 3, k % 3 ? 2 : 3, '#FFF3C2')));
			const moon = rw(3.35, 102);
			out.push({
				kind: 'rects',
				rects: [
					{ x: moon[0], y: moon[1], w: 8, h: 8, fill: '#FFF3C2' },
					{ x: moon[0] + 3, y: moon[1] - 1, w: 7, h: 7, fill: '#1A2557' }
				]
			});
			return out;
		}
	}
}

/** 눈 한 알의 창 안 자리(그림 값 좌표). x·y는 창 안 0–1(0이 위·왼쪽) */
export function windowFlake(x: number, y: number, size: 1 | 2): Rect {
	const p = rw(GLASS.i0 + x * (GLASS.i1 - GLASS.i0), GLASS.h1 - 2 - y * (GLASS.h1 - GLASS.h0 - 4));
	const w = size === 2 ? 3 : 2;
	return { x: Math.round(p[0]), y: Math.round(p[1]), w, h: w, fill: '#FFFFFF' };
}

/** 기념품 목록 줄의 작은 그림(방에 놓이는 것과 같은 그림, 칸 하나 = 1). 오브제는 12/25에 트리 하나다 */
export function keepsakeIcon(): { w: number; h: number; rects: readonly Rect[] } {
	return { w: TREE[0]?.length ?? 0, h: TREE.length, rects: sprite(TREE, 1, 0, 0) };
}

/** 방석 위 아바타의 발 자리(그림 상자 안 비율). 아바타는 부르는 쪽이 그림 위에 얹는다 */
export function avatarFoot(): { left: number; top: number } {
	const c = up(fp(2.02, 3.72), 5);
	return { left: (c[0] - ROOM_VIEW.x) / ROOM_VIEW.w, top: (c[1] - ROOM_VIEW.y) / ROOM_VIEW.h };
}

/** 방석 위 아바타의 발 자리(그림 값 좌표). 높이를 고정한 방(`ROOM_VIEW_FIXED`)에서 배율에 맞춰 놓는 데 쓴다 */
export function avatarFootPoint(): { x: number; y: number } {
	const c = up(fp(2.02, 3.72), 5);
	return { x: c[0], y: c[1] };
}
