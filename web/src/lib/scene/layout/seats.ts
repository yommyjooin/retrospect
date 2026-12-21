// 공개 전 사람 자리 10칸(web-client-scene.md 4-3, proto-yard.md "좁은 화면 자리 배치").
// 자리 → 줄·칸은 장면 폭 W로만 정한다. 누가 있는지·들어온 순서와 상관없다. 그림은 7×11칸.
import type { SceneGeom } from '../types';
import { CENTER_X, visibleCells } from './scale';

export const SEAT_COUNT = 10;
export const PERSON_W = 7;
export const PERSON_H = 11;
/** 사람 버튼 폭(CSS px). 앞줄 자리 수를 정하는 단위다 */
export const SEAT_BUTTON_W = 48;

/** 앞줄·뒷줄 그림 왼쪽 위 y 칸 */
export const FRONT_Y = 83;
export const BACK_Y = 70;
/** 앞줄 그림 가운데 간격(칸, 줄이기 전) */
export const FRONT_GAP = 12;
/** 뒷줄 칸 B0–B3 그림 왼쪽 위 x(줄이기 전). B0·B3 = 예전 자리 8·9 */
export const BACK_X = [26, 40, 79, 93] as const;
/** 뒷줄로 가는 자리 → 뒷줄 칸. 8 → B0, 6 → B1, 7 → B2, 9 → B3 */
const BACK_SLOT: Readonly<Record<number, 0 | 1 | 2 | 3>> = { 8: 0, 6: 1, 7: 2, 9: 3 };

export type SeatSlot = { row: 'front'; j: number; n: number } | { row: 'back'; b: 0 | 1 | 2 | 3 };

/** 앞줄 자리 수 nF = min(8, max(6, floor(W / 48))). 나머지 10 − nF 자리는 뒷줄 */
export function frontCount(width: number): number {
	return Math.min(8, Math.max(6, Math.floor(width / SEAT_BUTTON_W)));
}

/** 자리 → 줄·칸. 앞줄 = 자리 0 … nF−1. 0–9가 아니면 null */
export function waitingSeatSlot(seat: number, width: number): SeatSlot | null {
	if (!Number.isInteger(seat) || seat < 0 || seat >= SEAT_COUNT) return null;
	const n = frontCount(width);
	if (seat < n) return { row: 'front', j: seat, n };
	const b = BACK_SLOT[seat];
	return b === undefined ? null : { row: 'back', b };
}

/** 줄의 칸 전체(줄이기 전 그림 가운데 x). 앞줄 nF칸 12칸 간격 가운데 65, 뒷줄 B0–B3 */
function rowCenters(slot: SeatSlot): number[] {
	if (slot.row === 'back') return BACK_X.map((x) => x + PERSON_W / 2);
	return Array.from({ length: slot.n }, (_, j) => CENTER_X + (j - (slot.n - 1) / 2) * FRONT_GAP);
}

/** fitRows: 줄 가운데를 65에 두고 간격만 k배로 좁힌다. k = min(1, (보이는 칸 − 7 − 2.4) / 줄 양끝 가운데 거리) */
function fitRow(row: number[], c: number, g: SceneGeom): number {
	const a = Math.min(...row);
	const b = Math.max(...row);
	const m = (a + b) / 2;
	const k = b > a ? Math.max(0, Math.min(1, (visibleCells(g) - PERSON_W - 2.4) / (b - a))) : 1;
	return CENTER_X + (c - m) * k;
}

/**
 * 화면 폭에 맞춘 그림 가운데 x(칸, 반올림 전). 줄 양끝은 그 줄의 칸 전체로 잡는다
 * (앞줄 0 … nF−1, 뒷줄 B0 … B3, 쓰지 않는 칸도). 그래서 누가 더 들어와도 다른 사람 자리가 움직이지 않는다.
 * 범위 밖 자리는 null.
 */
export function waitingSeatCenterX(seat: number, g: SceneGeom): number | null {
	const slot = waitingSeatSlot(seat, g.width);
	if (!slot) return null;
	const row = rowCenters(slot);
	return fitRow(row, row[slot.row === 'front' ? slot.j : slot.b] ?? CENTER_X, g);
}

/** 뒷줄 칸 B0–B3의 그림 가운데 x(칸, 반올림 전). 그 칸을 쓰는 자리가 없는 폭에서도 값이 있다 */
export function backCenterX(b: number, g: SceneGeom): number {
	const row = BACK_X.map((x) => x + PERSON_W / 2);
	return fitRow(row, row[b] ?? CENTER_X, g);
}

/** 그림 왼쪽 위 칸. 칸 경계에 그리도록 x를 반올림한다. 범위 밖 자리는 null. */
export function waitingSeatCell(seat: number, g: SceneGeom): [number, number] | null {
	const cx = waitingSeatCenterX(seat, g);
	const slot = waitingSeatSlot(seat, g.width);
	if (cx === null || !slot) return null;
	return [Math.round(cx - PERSON_W / 2), slot.row === 'front' ? FRONT_Y : BACK_Y];
}

/**
 * 공개 전 사람이 서는 차례(#678, 대표 12-22 "가운데부터 채우기"). 1번째 … 10번째 사람의 자리 번호.
 * 앞줄은 가운데에서 바깥으로 번갈아(가운데가 둘이면 왼쪽 먼저), 앞줄이 차면 뒷줄 안쪽(B1=6·B2=7, 그 폭에서 쓰일 때) → 바깥(B0=8·B3=9).
 * 자리의 칸 위치는 그대로다. W로만 정하므로 누가 더 들어와도 이미 선 사람의 자리는 움직이지 않는다.
 */
export function waitingSeatOrder(width: number): readonly number[] {
	const n = frontCount(width);
	const out: number[] = [];
	// 가운데(왼쪽 먼저)에서 왼쪽·오른쪽으로 번갈아. n이 짝수면 왼쪽 가운데, 홀수면 정가운데부터
	let left = Math.ceil(n / 2) - 1;
	let right = left + 1;
	if (n % 2 === 1) {
		out.push(left);
		left -= 1;
	}
	while (left >= 0 || right < n) {
		if (left >= 0) out.push(left--);
		if (right < n) out.push(right++);
	}
	for (let seat = n; seat < SEAT_COUNT; seat++) out.push(seat); // 6·7(안쪽) → 8·9(바깥)
	return out;
}
