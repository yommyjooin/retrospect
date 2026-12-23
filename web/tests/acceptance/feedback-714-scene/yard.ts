// 공개 후 마당을 멈춘 시계로 여는 손잡이(흐름 03 가짜 API를 고치지 않고 쓴다).
import type { Page } from "@playwright/test";
import {
  FACE_OTHERS,
  ME,
  NOW,
  installApi,
  type FakeApiOptions,
} from "../flow-03/fake-api";
import { YARD_PATH, anyTree } from "../flow-03/helpers";
import { CROWD, crowdSeeds } from "../flow-03-reveal/helpers";
import { ME_RING, pauseBeforeOpen, runUntil, runUntilVisible } from "./helpers";

/** 15명 이하(big): 흐름 03 기본 시즌(나 + 다섯) */
export const BIG: FakeApiOptions = {};
/** 16–30명(mid): 나 + 열아홉 + 답 없는 주인 = 21명 */
export const MID: FakeApiOptions = { seeds: crowdSeeds(20) };
/** 31명 이상(stand): 나 + 서른아홉 + 답 없는 주인 = 41명 */
export const STAND: FakeApiOptions = { seeds: crowdSeeds(40) };

/** 얼굴 공 버튼 이름이 될 수 있는 닉네임(둘레를 금지 구역에 더한다) */
export const FACE_NAMES: readonly string[] = [ME, ...FACE_OTHERS, ...CROWD];

/**
 * 공개 후 마당을 멈춘 시계로 연다. 트리가 보인 때(마당이 보인 때)가 시각 0 근처다.
 * 그 뒤 고리 요소가 붙을 때까지(얼굴 명단을 받음, 최대 3초) 16ms씩 옮긴다. 트리가 보인 뒤 옮긴 ms를 돌려준다.
 */
export async function openYardFrozen(
  page: Page,
  o: FakeApiOptions,
): Promise<number> {
  await installApi(page, o);
  await pauseBeforeOpen(page, Date.parse(NOW) + 60_000);
  await page.goto(YARD_PATH);
  await runUntilVisible(page, anyTree(page));
  const moved = await runUntil(
    page,
    async () => (await page.locator(ME_RING).count()) > 0,
    3_000,
  );
  return moved ?? 3_000;
}
