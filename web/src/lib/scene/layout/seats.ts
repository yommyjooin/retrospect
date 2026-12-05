// 공개 전 사람 자리 10칸(web-client-scene.md 1-3 "사람 자리").
// 값은 proto-yard.html waitCrowd(10명)와 fitRows 그대로다. 그림 왼쪽 위 칸, 그림은 7×11칸.
import type { SceneGeom } from '../types';
import { CENTER_X, visibleCells } from './scale';

export const SEAT_COUNT = 10;
export const PERSON_W = 7;
export const PERSON_H = 11;

/** 자리 0–7: 앞줄(y 83), 8·9: 뒷줄 양옆(y 70). [x, y] = 그림 왼쪽 위 칸(줄이기 전) */
export const WAITING_SEATS: readonly (readonly [number, number])[] = [
	[19, 83],
	[31, 83],
	[43, 83],
	[55, 83],
	[67, 83],
	[79, 83],
	[91, 83],
	[103, 83],
	[26, 70],
	[93, 70]
];

/**
 * 화면 폭에 맞춘 그림 가운데 x(칸, 반올림 전). fitRows: 줄마다 가운데(65)를 두고 간격만 좁힌다(넓으면 그대로).
 * 줄 양끝은 그 줄의 10자리 전체로 잡는다. 그래서 누가 더 들어와도 다른 사람 자리가 움직이지 않는다.
 * 범위 밖 자리는 null.
 */
export function waitingSeatCenterX(seat: number, g: SceneGeom): number | null {
	const s = WAITING_SEATS[seat];
	if (!Number.isInteger(seat) || !s) return null;
	const [x, y] = s;
	const row = WAITING_SEATS.filter((p) => p[1] === y).map((p) => p[0] + PERSON_W / 2);
	const a = Math.min(...row);
	const b = Math.max(...row);
	const m = (a + b) / 2;
	const k = b > a ? Math.max(0, Math.min(1, (visibleCells(g) - PERSON_W - 2.4) / (b - a))) : 1;
	return CENTER_X + (x + PERSON_W / 2 - m) * k;
}

/** 그림 왼쪽 위 칸. 칸 경계에 그리도록 x를 반올림한다. 범위 밖 자리는 null. */
export function waitingSeatCell(seat: number, g: SceneGeom): [number, number] | null {
	const cx = waitingSeatCenterX(seat, g);
	const s = WAITING_SEATS[seat];
	if (cx === null || !s) return null;
	return [Math.round(cx - PERSON_W / 2), s[1]];
}
