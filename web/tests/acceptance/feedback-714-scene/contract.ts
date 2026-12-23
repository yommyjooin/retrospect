// #714 2차 묶음(장면) 인수 테스트가 기대하는 순수 함수의 공개 모양. 명세가 이름을 정하지 않아 test-designer가 정했다.
// 구현 모듈은 load.ts가 파일 경로로 불러와 이 타입으로 본다(구현이 없을 때도 npm run check·lint가 깨지지 않게).
// README "구현이 맞춰야 할 공개 이름"이 원본 설명이다.

// ---------------------------------------------------------------- 살아 있는 마당(flows 07 "살아 있는 마당 (12-22 #714)")

/** 1단계 사건 종류. 땅: 토끼, 눈싸움 아이 둘. 하늘: 별똥별 */
export type LivingKind = "rabbit" | "snowball_kids" | "shooting_star";

/** 상자(CSS px, 마당 장면 상자 왼쪽 위가 (0, 0)) */
export interface LivingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LivingYardInput {
  /** 마당을 열 때마다 한 번 뽑는 씨앗(0 이상 2^32 미만 정수) */
  seed: number;
  /** 마당 장면 상자 크기(CSS px) */
  width: number;
  height: number;
  /** 금지 구역(트리, 얼굴 공과 둘레, 이름표·말풍선, 31명 이상 눈길 사람·팻말, 머리 띠, 칩, 아래 탭) */
  blocked: readonly LivingBox[];
}

/** 순서표의 칸 하나. start = 마당이 보인 때부터 ms. kind가 null이면 쉼(눈만 내림) */
export interface LivingSlot {
  start: number;
  kind: LivingKind | null;
}

/** 그 순간 움직이는 그림 하나 */
export interface LivingSprite {
  layer: "ground" | "sky";
  kind: LivingKind;
  box: LivingBox;
}

/** 시각 t의 그림: 움직이는 그림과 남은 발자국 */
export interface LivingFrame {
  moving: LivingSprite[];
  footprints: LivingBox[];
}

/** 움직임 줄이기의 정지 그림: 출연진 중 하나 + 고정 발자국 두세 개 */
export interface LivingStill {
  figure: LivingSprite | null;
  footprints: LivingBox[];
}

export interface LivingYard {
  /** 시각 t(ms)의 출연진 */
  castAt(t: number): LivingKind[];
  /** 0부터 untilMs까지 시작하는 순서표 칸(시작 순) */
  slots(untilMs: number): LivingSlot[];
  /** 시각 t(ms)의 그림 */
  frame(t: number): LivingFrame;
  /** 움직임 줄이기 그림 */
  still(): LivingStill;
}

export interface LivingYardApi {
  createLivingYard(input: LivingYardInput): LivingYard;
}

// ---------------------------------------------------------------- 아지트 방 창밖(flows 11 "아지트 방 F2·F3·F4" F3)

export type WindowTime = "dawn" | "day" | "dusk" | "night";
export type WindowSnow = "falls" | "sometimes" | "none";

export interface WindowView {
  time: WindowTime;
  snow: WindowSnow;
}

export interface WindowViewApi {
  /** 기기 시각(Date의 지역 시각·지역 월)으로 창밖을 정한다 */
  windowView(at: Date): WindowView;
}
