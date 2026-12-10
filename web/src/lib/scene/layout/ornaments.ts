// 공개 후 트리 얼굴 장식 자리(15명 이하, #201). 시안 flow-03-reveal.html `Y1_SEATS`·`Y1_FILL`·`seatPos` 그대로.
// 장식 버튼은 48px이다(12-06 "트리 얼굴 장식 그림 42px, 장식 48px"). 자리 간격이 48px보다 좁은 배율이면
// 트리 가운데(65, 51칸)를 기준으로 벌린다(seatPos의 kx·ky). 16명 이상 모양은 ④(#201 C-201b)에서 더한다.
import type { SceneGeom } from '../types';
import { MIN_TARGET } from './hit';
import { cssX, cssY } from './scale';

/** 장식 자리(칸 x, y). 이름은 시안의 줄(A 맨 위 – E 맨 아래)과 칸 번호 */
const SEATS: Readonly<Record<string, readonly [number, number]>> = {
	A: [65, 32],
	B0: [60.5, 41.5],
	B1: [69.5, 41.5],
	C0: [56, 51],
	C1: [65, 51],
	C2: [74, 51],
	D0: [51.5, 60.5],
	D1: [60.5, 60.5],
	D2: [69.5, 60.5],
	D3: [78.5, 60.5],
	E0: [47, 70],
	E1: [56, 70],
	E2: [65, 70],
	E3: [74, 70],
	E4: [83, 70]
};

/** 채우는 차례(시안 Y1_FILL): k번째 장식이 앉는 자리 */
const FILL = ['C1', 'B0', 'D2', 'E1', 'A', 'C0', 'D0', 'B1', 'E3', 'C2', 'D3', 'E0', 'D1', 'E4', 'E2'] as const;

/** 15명 이하 모양에 들어가는 장식 수 */
export const ORNAMENT_SEATS = FILL.length;

/** 트리 가운데(칸) */
const MID_X = 65;
const MID_Y = 51;
/** 이웃 자리 간격(칸) */
const STEP_X = 9;
const STEP_Y = 9.5;

/**
 * k번째(0부터) 장식의 가운데 칸. 배율 S(CSS px/칸)에서 이웃 간격이 48px보다 좁으면 가운데 기준으로 벌린다.
 * 15를 넘는 k는 null(16명 이상 모양은 이 함수가 다루지 않는다).
 */
export function ornamentCell(k: number, S: number): [number, number] | null {
	const name = FILL[k];
	if (name === undefined) return null;
	const [x, y] = SEATS[name]!;
	const kx = Math.max(1, MIN_TARGET / (STEP_X * S));
	const ky = Math.max(1, MIN_TARGET / (STEP_Y * S));
	return [MID_X + (x - MID_X) * kx, MID_Y + (y - MID_Y) * ky];
}

/** k번째 장식의 가운데(장면 상자 CSS px) */
export function ornamentCenter(k: number, g: SceneGeom): { x: number; y: number } | null {
	const c = ornamentCell(k, g.S);
	if (c === null) return null;
	return { x: cssX(g, c[0]), y: cssY(g, c[1]) };
}
