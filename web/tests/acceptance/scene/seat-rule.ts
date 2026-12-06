// 공개 전 사람 자리 규칙의 기준 모델(이슈 #95). 출처: design/current/proto-yard.md "좁은 화면 자리 배치" 1–5,
// "누르는 영역 규칙". 구현을 보지 않고 명세 문장을 그대로 옮겼다. 테스트가 구현 결과를 이 모델과 맞춰 본다.
// 장면 구도(left, top, cell)는 구현의 sceneGeom 값을 받는다(sceneGeom은 scene-geom.test.ts가 따로 본다).
import type { SceneGeom } from './contract';

/** 사람 그림 7×11칸 */
export const FIG_W = 7;
export const FIG_H = 11;
/** 사람 버튼 폭(48px 하한) */
export const BTN_W = 48;
/** "나" 표 높이 */
export const ME_TAG = 16;
/** 앞줄·뒷줄 그림 왼쪽 위 y 칸 */
export const FRONT_Y = 83;
export const BACK_Y = 70;
/** 뒷줄 칸 B0–B3 그림 왼쪽 위 x(줄이기 전) */
export const BACK_X = [26, 40, 79, 93] as const;

export type Slot = { row: 'front'; j: number } | { row: 'back'; b: 0 | 1 | 2 | 3 };

/** 1. 앞줄 자리 수 nF = min(8, max(6, floor(W / 48))) */
export const frontCount = (width: number): number =>
	Math.min(8, Math.max(6, Math.floor(width / 48)));

/** 2. 자리 → 칸. W로만 정한다. 8 → B0, 9 → B3, 7 → B2(nF ≤ 7), 6 → B1(nF = 6) */
export function slotOf(seat: number, width: number): Slot {
	const nF = frontCount(width);
	if (seat < nF) return { row: 'front', j: seat };
	const b = ({ 6: 1, 7: 2, 8: 0, 9: 3 } as const)[seat as 6 | 7 | 8 | 9];
	return { row: 'back', b };
}

/** 3. 그림 가운데 x(칸, 반올림 전). fitRows: 줄 양끝 = 그 줄 칸 전체, k = min(1, (W/칸 − 7 − 2.4) / 양끝 거리) */
export function figureCenterX(seat: number, g: SceneGeom): number {
	const vu = g.width / g.cell;
	const slot = slotOf(seat, g.width);
	if (slot.row === 'front') {
		const nF = frontCount(g.width);
		const c = 65 + (slot.j - (nF - 1) / 2) * 12;
		const span = (nF - 1) * 12;
		const k = Math.min(1, (vu - FIG_W - 2.4) / span);
		return 65 + (c - 65) * k;
	}
	// 뒷줄 양끝 = B0·B3 가운데(29.5, 96.5), 줄 가운데 63
	const a = BACK_X[0] + FIG_W / 2;
	const b = BACK_X[3] + FIG_W / 2;
	const m = (a + b) / 2;
	const k = Math.min(1, (vu - FIG_W - 2.4) / (b - a));
	return 65 + (BACK_X[slot.b] + FIG_W / 2 - m) * k;
}

/** 그림 왼쪽 위 칸. x는 칸으로 반올림한다. */
export function figureCell(seat: number, g: SceneGeom): [number, number] {
	const slot = slotOf(seat, g.width);
	return [Math.round(figureCenterX(seat, g) - FIG_W / 2), slot.row === 'front' ? FRONT_Y : BACK_Y];
}

export type Box = { left: number; top: number; width: number; height: number };

const cssX = (g: SceneGeom, x: number) => g.left + x * g.cell;
const cssY = (g: SceneGeom, y: number) => g.top + y * g.cell;

/** 4. 10자리 모두의 사람 버튼(CSS px, 장면 상자 기준) */
export function seatButtons(g: SceneGeom): Map<number, Box> {
	const W = g.width;
	const h = 11 * g.cell + 12;
	const nF = frontCount(W);
	const out = new Map<number, Box>();

	// 앞줄: p = min(max(그림 간격, 48), (W − 48)/(nF − 1)), 줄 가운데를 두고 놓고, 장면 밖이면 줄째로 민다
	const drawnGap = (figureCenterX(1, g) - figureCenterX(0, g)) * g.cell;
	const p = Math.min(Math.max(drawnGap, BTN_W), (W - BTN_W) / (nF - 1));
	const rowMid = cssX(g, (figureCenterX(0, g) + figureCenterX(nF - 1, g)) / 2);
	let lefts = Array.from({ length: nF }, (_, j) => rowMid + (j - (nF - 1) / 2) * p - BTN_W / 2);
	const first = lefts[0] ?? 0;
	const last = (lefts[nF - 1] ?? 0) + BTN_W;
	const shift = first < 0 ? -first : last > W ? W - last : 0;
	lefts = lefts.map((l) => l + shift);
	const frontTop = cssY(g, FRONT_Y + 5.5) - h / 2;
	lefts.forEach((l, j) => out.set(j, { left: l, top: frontTop, width: BTN_W, height: h }));

	// 뒷줄: 버튼마다 장면 안으로, 그다음 B1 ≥ B0 + 48, B2 ≤ B3 − 48. 세로는 앞줄 위끝 − 높이까지 올린다
	const backTop = Math.min(cssY(g, BACK_Y + 5.5) - h / 2, frontTop - h);
	const backSeat = (b: number) => [8, 6, 7, 9][b] as number;
	const bl = [0, 1, 2, 3].map((b) => {
		const cx = cssX(g, 65 + ((BACK_X[b] ?? 0) + FIG_W / 2 - 63) * backK(g));
		return Math.max(0, Math.min(W - BTN_W, cx - BTN_W / 2));
	});
	bl[1] = Math.max(bl[1] ?? 0, (bl[0] ?? 0) + BTN_W);
	bl[2] = Math.min(bl[2] ?? 0, (bl[3] ?? 0) - BTN_W);
	for (let b = 0; b < 4; b++) {
		const seat = backSeat(b);
		const slot = slotOf(seat, W);
		if (slot.row === 'back' && slot.b === b) {
			out.set(seat, {
				left: bl[b] ?? 0,
				top: backTop,
				width: BTN_W,
				height: h
			});
		}
	}
	return out;
}

function backK(g: SceneGeom): number {
	return Math.min(1, (g.width / g.cell - FIG_W - 2.4) / 67);
}

const hits = (a: Box, b: Box) =>
	Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 1e-9 &&
	Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 1e-9;

/**
 * 5. 트리 버튼: x 40–90칸 ± 4px, y 12–80칸. 앞줄·B1·B2에 걸리면 아래끝을 그 위끝(내 사람이면 "나" 표 16px 더)까지,
 * 그다음 줄어든 상자로 B0·B3에 걸리면 옆을 깎는다(가운데 65칸보다 왼쪽이면 왼쪽 끝을, 아니면 오른쪽 끝을).
 */
export function treeBox(g: SceneGeom, seats: readonly number[], me: number | null): Box {
	const all = seatButtons(g);
	let L = cssX(g, 40) - 4;
	let R = cssX(g, 90) + 4;
	const T = cssY(g, 12);
	let B = cssY(g, 80);
	const avoid = seats.flatMap((seat) => {
		const b = all.get(seat);
		if (!b) return [];
		const tag = seat === me ? ME_TAG : 0;
		const slot = slotOf(seat, g.width);
		const side = slot.row === 'back' && (slot.b === 0 || slot.b === 3);
		return [{ side, box: { ...b, top: b.top - tag, height: b.height + tag } }];
	});
	for (const a of avoid) {
		if (!a.side && hits({ left: L, top: T, width: R - L, height: B - T }, a.box))
			B = Math.min(B, a.box.top);
	}
	const mid = cssX(g, 65);
	for (const a of avoid) {
		if (!a.side || !hits({ left: L, top: T, width: R - L, height: B - T }, a.box)) continue;
		if (a.box.left + a.box.width / 2 < mid) L = Math.max(L, a.box.left + a.box.width);
		else R = Math.min(R, a.box.left);
	}
	return { left: L, top: T, width: R - L, height: B - T };
}
