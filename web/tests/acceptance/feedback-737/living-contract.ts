// #737 F7a가 더하는 순수 함수의 공개 모양(flows 07 "마당 값 (12-24 #737 F7a)", 시험 문장 9·13·14·16).
// 명세가 이름을 정하지 않아 test-designer가 정했다(README "구현이 맞춰야 할 공개 이름"). 모두 살아 있는 마당 모듈
// src/lib/scene/motion/living-yard.ts(../feedback-714-scene/contract.ts와 같은 모듈)에서 export한다.
// 구현이 없을 때도 npm run check·lint가 깨지지 않게 파일 경로로 불러온다(../feedback-714-scene/load.ts와 같은 방식).
import { libPath } from "../feedback-714-scene/load";
import type { LivingBox } from "../feedback-714-scene/contract";

/** 눈 한 겹 */
export interface SnowLayer {
  /** 눈송이 상자(CSS px, 마당 장면 상자 기준, 한 바퀴의 시작 자리) */
  flakes: LivingBox[];
  /** 한 화면을 내려오는 시간(ms) */
  loopMs: number;
  /** 층: 뒤 겹은 트리 뒤, 앞 겹은 트리 앞(얼굴 공·이름표·단추 아래) */
  depth: "behind_tree" | "front_of_tree";
}

/** 느린 기기에서 끄는 차례의 이름 */
export type LivingLayerName = "snow_back" | "snow_front" | "sky" | "ground";

export interface LivingValuesApi {
  /** 사건 칸 사이 간격(ms). r은 [0, 1) 난수. 5000 + r × 3000 */
  livingGapMs(r: number): number;
  /** 칸 번호 slotIndex(0부터)의 난수 r로 그 칸이 쉼인가. r < 0.1이면 쉼. 첫 칸(0)·둘째 칸(1)은 쉼이 아니다 */
  livingSlotIsRest(r: number, slotIndex: number): boolean;
  /** 하늘 띠 줄 수 rows의 띠 별 개수 = round(130 × rows × 0.02) */
  bandStarCount(rows: number): number;
  /** 장면 안 하늘 별 가운데 반짝이는 별의 수(46개 가운데 앞 24개) */
  sceneTwinklingStarCount(): number;
  /** 씨앗으로 정하는 눈 두 겹(마당 장면 상자 크기) */
  livingSnow(input: { seed: number; width: number; height: number }): {
    back: SnowLayer;
    front: SnowLayer;
  };
  /** 평균 프레임이 24ms를 넘어 끈 단계 수 drops(0부터)에서 남은 층. 끄는 차례: 앞 눈 겹 → 하늘 사건 → 땅 사건. 뒤 눈 겹은 남는다 */
  livingLayersAfterDrops(drops: number): LivingLayerName[];
}

export const LIVING_YARD_MODULE = "scene/motion/living-yard.ts";

export async function loadLivingValues(): Promise<LivingValuesApi> {
  return (await import(
    /* @vite-ignore */ libPath(LIVING_YARD_MODULE)
  )) as LivingValuesApi;
}
