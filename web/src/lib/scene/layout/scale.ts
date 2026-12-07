// 배율과 장면 구도(web-client-scene.md 2-1, 2-2, proto-yard.md "공개일 연출 구도" sceneGeom). DOM 없이 돈다.
import type { Scale, SceneGeom, ScreenSize } from '../types';

/** 머리(← 와 시즌 이름) 자리 */
export const HEAD = 56;
/** 아래(하단 내비·연출 버튼) 자리 */
export const FOOT = 84;
/** 트리 가운데 칸(가로) */
export const CENTER_X = 65;
/** 트리 가운데 줄(세로) */
export const CENTER_Y = 47;

const SCALES = [7, 6, 5] as const;
const FALLBACK = 4;

/**
 * S: 7, 6, 5 중 ① 62·S ≤ 폭 ② 56 + 88·S + 84 ≤ 높이를 둘 다 만족하는 가장 큰 값, 없으면 4.
 * D = round(S × dpr): 칸 하나가 늘 정수 기기 픽셀. cell = D / dpr.
 */
export function pickScale({ width, height, dpr }: ScreenSize): Scale {
	const S = SCALES.find((s) => 62 * s <= width && HEAD + 88 * s + FOOT <= height) ?? FALLBACK;
	const D = Math.max(1, Math.round(S * dpr));
	return { S, D, cell: D / dpr };
}

/** CSS px 값을 기기 픽셀 경계에 맞춘다 */
const snap = (css: number, dpr: number) => Math.round(css * dpr) / dpr;

/**
 * 장면 구도. height는 마당 전체 높이 H(장면 상자 = 하단 내비 아래까지).
 * - 가로: 칸 65를 장면 가운데에(left = W/2 − 65·cell).
 * - 세로: T = max(56 − 8·c, min(0.45·H − 47·c, H − 84 − 96·c)), c = cell(정수 DPR이면 S와 같다).
 * - left·top은 기기 픽셀에 맞춰 반올림한다. 그래서 칸 경계가 늘 기기 픽셀 경계다.
 */
export function sceneGeom(size: ScreenSize): SceneGeom {
	const { width, height, dpr } = size;
	const scale = pickScale(size);
	const c = scale.cell;
	const top = snap(Math.max(HEAD - 8 * c, Math.min(0.45 * height - CENTER_Y * c, height - FOOT - 96 * c)), dpr);
	const left = snap(width / 2 - CENTER_X * c, dpr);
	return {
		width,
		height,
		dpr,
		...scale,
		top,
		left,
		visibleLeft: -left / c,
		pixelWidth: Math.round(width * dpr),
		pixelHeight: Math.round(height * dpr)
	};
}

/** 칸 x → 장면 상자 CSS px */
export const cssX = (g: SceneGeom, x: number): number => g.left + x * g.cell;
/** 칸 y → 장면 상자 CSS px */
export const cssY = (g: SceneGeom, y: number): number => g.top + y * g.cell;
/** 장면 폭에 보이는 칸 수 */
export const visibleCells = (g: SceneGeom): number => g.width / g.cell;

/**
 * 달 자리(칸): 화면 오른쪽 끝에서 7칸 안, 머리 아래(proto-yard.html sceneGeom MOON).
 */
export function moonCell(g: SceneGeom): [number, number] {
	const right = g.visibleLeft + visibleCells(g);
	return [
		Math.min(104, Math.floor(right) - 7),
		Math.max(11, Math.ceil((HEAD + 4 - g.top) / g.cell) + 5)
	];
}
