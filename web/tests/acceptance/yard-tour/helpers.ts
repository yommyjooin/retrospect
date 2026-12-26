// 둘러보기 말풍선(#462)을 찾는 손잡이와 정한 문구. 셀렉터는 역할·접근 가능한 이름·글만 쓴다(README "구현이 맞춰야 할 공개 이름").
import { expect, type Locator, type Page } from "@playwright/test";

/** 스크린 리더 묶음 이름(정함 PM 12-16) */
export const TOUR_NAME = "마당 둘러보기";

/** 둘러보기 묶음. 역할은 정하지 않았다: group·region·dialog·status 중 이름이 정확히 "마당 둘러보기"인 것 */
export const tour = (p: Page) =>
  p
    .getByRole("group", { name: TOUR_NAME, exact: true })
    .or(p.getByRole("region", { name: TOUR_NAME, exact: true }))
    .or(p.getByRole("dialog", { name: TOUR_NAME, exact: true }))
    .or(p.getByRole("status", { name: TOUR_NAME, exact: true }));

/** 마지막이 아닌 말풍선의 넘기기 버튼(정함 PM 12-16 "다음") */
export const nextButton = (p: Page) =>
  tour(p).getByRole("button", { name: "다음", exact: true });
/** 마지막 말풍선의 끝 버튼(정함 PM 12-16 "알겠어요") */
export const gotItButton = (p: Page) =>
  tour(p).getByRole("button", { name: "알겠어요", exact: true });
/** 건너뛰기(마지막이 아닌 말풍선만, 정함 PM 12-16) */
export const skipButton = (p: Page) =>
  tour(p).getByRole("button", { name: "건너뛰기", exact: true });

/** 공개 전 판 문구(확정 PM·content-writer 12-16) */
export const BEFORE = {
  tree: "트리를 누르면 질문이 열려요",
  personFront: "사람을 누르면 닉네임이 보여요",
  personBack: "답을 하나 남기면 누구인지 보여요",
  chip: "이 날 모두의 답이 함께 공개돼요",
} as const;

/** 공개 후 판 문구(확정 PM·content-writer 12-16) */
export const AFTER = {
  treeReader: "트리를 누르면 모두의 답을 볼 수 있어요",
  treeOutsider: "트리를 누르고 하나 남기면 모두의 답이 열려요",
  faceReader: "얼굴을 누르면 그 사람의 답이 보여요",
  faceOutsider: "답을 하나 남기면 누구인지 보여요",
} as const;

const ALL_TEXTS = [
  ...new Set([...Object.values(BEFORE), ...Object.values(AFTER)]),
];

/** 둘러보기에 이 말풍선 하나만 보인다(다른 말풍선 글은 없다, 한 번에 하나) */
export async function expectBubble(page: Page, text: string): Promise<void> {
  const t = tour(page);
  await expect(t).toBeVisible();
  await expect(t).toContainText(text);
  for (const other of ALL_TEXTS) {
    if (other === text || text.includes(other) || other.includes(text))
      continue;
    await expect(
      t,
      `한 번에 하나: "${other}"가 같이 보이면 안 된다`,
    ).not.toContainText(other);
  }
}

/** 마지막이 아닌 말풍선: "다음"과 "건너뛰기"가 있고 "알겠어요"는 없다 */
export async function expectMiddleButtons(page: Page): Promise<void> {
  await expect(nextButton(page)).toBeVisible();
  await expect(skipButton(page)).toBeVisible();
  await expect(gotItButton(page)).toHaveCount(0);
}

/** 마지막 말풍선: "알겠어요"만 있고 "다음"·"건너뛰기"는 없다 */
export async function expectLastButtons(page: Page): Promise<void> {
  await expect(gotItButton(page)).toBeVisible();
  await expect(skipButton(page)).toHaveCount(0);
  await expect(nextButton(page)).toHaveCount(0);
}

/** 이 시간 동안 둘러보기가 한 번도 보이지 않는다 */
export async function expectNoTourFor(page: Page, ms = 3_000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    await expect(tour(page)).toHaveCount(0);
    await page.waitForTimeout(250);
  }
}

/** 기기 저장소에 적지 못하게 한다(localStorage·sessionStorage의 setItem이 QuotaExceededError). 페이지보다 먼저 심는다 */
export async function blockStorageWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Storage.prototype.setItem = function setItem() {
      throw new DOMException("blocked by test", "QuotaExceededError");
    };
  });
}

/**
 * 포커스를 Tab으로 둘러보기 밖까지 옮긴다. 옮겼으면 true.
 * Tab으로 둘러보기가 끝나 요소가 없어질 수 있다. locator.evaluate는 없어진 요소가 다시 나타나기를 시험 시간 끝까지 기다리므로,
 * 기다리지 않는 evaluateAll로 지금 있는 것만 한 번에 묻는다(#744). 없으면 포커스도 그 안에 없다
 */
export async function tabOutOf(
  page: Page,
  scope: Locator,
  max = 15,
): Promise<boolean> {
  await expect(scope).toBeVisible();
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    const inside = await scope.evaluateAll((all) =>
      all.some((el) => el.contains(document.activeElement)),
    );
    if (!inside) return true;
  }
  return false;
}
