// 장면 입력과 구도의 타입(web-client-scene.md 1-3, 2절).
// SceneInput에는 답 본문 칸이 없다. 그래서 장면 엔진은 본문을 받을 수 없다(web-client.md 2-2).
import type { PersonIcon } from './sprites/person/parts';

/** 색 테마. 용어집의 "테마"(`Season.theme`, 주제 글)와 다르다(web-client-ui.md 1-3). */
export type SceneColorTheme = 'night' | 'fir';

/** 단계. 값은 용어집 `answer_phase`와 같은 말이다. */
export type ScenePhase = 'before_reveal' | 'after_reveal';

/**
 * 사람 하나의 장면 상태.
 * - `waiting`: 공개 전 눈길에서 기다리는 사람.
 * - `standing`: 공개 후 31명 이상 마당(stand)의 눈길에 서 있는 사람(#282).
 * 공개 후 얼굴 장식·공개일 연출의 상태는 연출 이슈에서 더한다(web-client-scene.md 1-3 "state 값").
 */
export type PersonState = 'waiting' | 'standing';

export type ScenePerson = {
	/** 사람 자리 0–9 (10자리 고정, web-client-scene.md 1-3 "사람 자리") */
	seat: number;
	/** 사람 아이콘(web-client-scene.md 3-1, 계약 `Icon` 9개 값). 없으면 뒷모습(로그인 전·남기기 전) */
	icon?: PersonIcon;
	/** 서버가 준 닉네임. 로그인 전·남기기 전에는 없다 */
	nickname?: string;
	isMe: boolean;
	state: PersonState;
};

export type SceneInput = {
	people: ScenePerson[];
	colorTheme: SceneColorTheme;
	phase: ScenePhase;
};

/**
 * 장면 상자 크기(CSS px)와 devicePixelRatio.
 * `height`는 마당 전체 높이 H다(장면 상자 = 하단 내비 84px 아래까지 덮는다, web-client-scene.md 2-1).
 */
export type ScreenSize = { width: number; height: number; dpr: number };

/** S(CSS px/칸), D = round(S × dpr)(기기 px/칸), cell = D / dpr(CSS 칸 크기) */
export type Scale = { S: number; D: number; cell: number };

/** 장면 구도. 좌표는 장면 상자 왼쪽 위가 (0, 0)인 CSS px. */
export type SceneGeom = ScreenSize &
	Scale & {
		/** 캔버스 0행의 y(세로 자리 T). 기기 픽셀에 맞춰 반올림한 값 */
		top: number;
		/** 캔버스 0열의 x. 칸 x=65가 장면 가운데. 기기 픽셀에 맞춰 반올림한 값 */
		left: number;
		/** 장면 왼쪽 끝에 보이는 칸(소수 가능) = −left / cell */
		visibleLeft: number;
		/** 캔버스 기기 픽셀 크기 = round(장면 상자 CSS 크기 × dpr) */
		pixelWidth: number;
		pixelHeight: number;
	};

/** 누르는 곳(칸 단위, web-client-scene.md 2-4) */
export type CellRect = { id: string; x: number; y: number; w: number; h: number; label: string };

/** CSS px로 바꾼 누르는 곳(장면 상자 기준) */
export type CssBox = {
	id: string;
	label: string;
	left: number;
	top: number;
	width: number;
	height: number;
};
