// 픽셀 그림 고유 색(web-client-ui.md 1-1). 색 테마 색(--bg 등)은 tokens.css가 갖는다.
// 값은 design/current/proto-yard.html의 장면 그림(Y3.paint), flow-01-entry.html(addFore, FIG_BACK)과 같다.
import type { SceneColorTheme } from './types';

/** 하늘 띠(캔버스 위 남는 곳, web-client-scene.md 2-2) */
export const SKY = '#0C1230';
/** 눈밭(캔버스 아래 눈 바닥 바탕, proto-yard.md "공개일 연출 구도") */
export const SNOW = '#ECEEFB';

/** 하늘 그라데이션(캔버스 0–63줄, 8줄마다 한 칸 밝아진다) */
export const SKY_RAMP = [
	'#0C1230',
	'#10173D',
	'#141C4A',
	'#1A2157',
	'#222664',
	'#2D2C70',
	'#3B337B',
	'#4A3A84'
] as const;

export const STAR = '#FFF6D8';
export const STAR_DIM = '#B9C0F0';
export const STAR_HALO = '#9FA6E0';
export const MOON = '#FFF1C9';

/** 트리 몸통 */
export const TREE = {
	body: '#2E7D4A',
	light: '#4FA865',
	shade: '#1C5A35',
	night: '#24435E',
	leaf: '#7CC97F',
	edge: '#0B2A1B',
	snow: '#F4F6FF',
	snowShade: '#C9CCEB',
	garland: '#F5C842',
	garlandHi: '#FFF1A8',
	star: '#FFD34D',
	starCore: '#FFFFFF',
	trunk: '#4A2C1A',
	trunkHi: '#6B4126'
} as const;

/** 트리 불빛: 공개 전(꺼진 트리의 작은 불) */
export const LIGHTS_BEFORE = ['#FFF4C2'] as const;
/** 트리 불빛: 공개 후(켜진 트리) */
export const LIGHTS_AFTER = ['#FFF4C2', '#FF8FA0', '#9EE6FF', '#FFE07A'] as const;

/**
 * 트리 그림에 쓰는 색 모두(공개 전·공개 후). 트리 칸에는 이 색만 칠한다(투명 겹침 없음).
 * 덮개 맞춤 검사(web-client-scene.md 2-5 3)가 트리 버튼 가운데 점의 색을 이 목록에서 찾는다.
 */
export const TREE_COLORS: readonly string[] = [
	...new Set<string>([...Object.values(TREE), ...LIGHTS_BEFORE, ...LIGHTS_AFTER])
];

/** 장면 선(사람·소품 테두리) */
export const OUTLINE = '#1B1530';

/**
 * 기다리는 사람 자리 표시(사람 아이콘이 들어오기 전 임시 그림, 뒷모습 FIG_BACK 모양 + 한 벌 색).
 * 사람 아이콘(web-client-scene.md 3절)이 들어오면 이 색 대신 부위 색·뒷모습 무작위 색을 쓴다.
 */
export const PLACEHOLDER_PERSON: Readonly<Record<string, string>> = {
	W: '#3A3470',
	H: '#2B2550',
	h: '#2B2550',
	j: '#2B2550',
	A: '#2B2550',
	F: '#241F48',
	O: '#241F48',
	E: OUTLINE
};
export const PERSON_SHADOW = '#B4AEDF';

/** 색 테마 → tokens.css 클래스 이름(web-client-ui.md 1-3) */
export const THEME_CLASS: Readonly<Record<SceneColorTheme, string>> = {
	night: 'theme-night',
	fir: 'theme-fir'
};
