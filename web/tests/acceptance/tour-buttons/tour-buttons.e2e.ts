// 둘러보기 말풍선 안 버튼(이슈 #476): "다음"·"알겠어요"는 보이는 높이 32의 면(테두리 없음), "건너뛰기"는 글자 버튼(400, 밑줄),
// 둘은 한 줄(왼쪽 건너뛰기, 오른쪽 다음), 버튼 요소(누르는 영역)는 48 × 48 이상이고 말풍선 밖으로 나가지 않는다.
// 명세: docs/design/system.md 5-1 "말풍선 안 버튼"(표, 줄, "테스트가 재는 값" (1)–(4)), 9-5 둘러보기 말풍선 "구조",
// docs/design/flows/02-yard-before.md "둘러보기 말풍선"(공개 전 판 1·2·3), 07-after-reveal.md(공개 후 판 1·2).
// 가짜 API는 ../flow-02/fake-api.ts(공개 전), ../flow-03/fake-api.ts(공개 후)를 tourSeen: false로 쓴다(고치지 않음).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBefore } from "../flow-02/fake-api";
import { openYard as openBeforeYard } from "../flow-02/helpers";
import { installApi as installAfter } from "../flow-03/fake-api";
import { openYard as openAfterYard } from "../flow-03/helpers";
import {
  AFTER,
  BEFORE,
  expectBubble,
  gotItButton,
  nextButton,
  skipButton,
  tour,
} from "../yard-tour/helpers";
import {
  TOL,
  buttonGeometry,
  centerX,
  centerY,
  fmt,
  outside,
  type ButtonGeometry,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 5-1 표의 값 */
const FACE_HEIGHT = 32;
const MIN_TARGET = 48;
const LABEL_SIZE = 14;
/** --ink #141414, --meta #565C66(system.md 2절 면 토큰) */
const INK = "rgb(20, 20, 20)";
const META = "rgb(86, 92, 102)";

async function enterBefore(page: Page): Promise<void> {
  await installBefore(page, {
    tourSeen: false,
    mine: [{ question: 0, body: "뜨개질" }],
    others: ["몽글", "눈오리", "가람"],
  });
  await openBeforeYard(page);
  await expectBubble(page, BEFORE.tree);
}

async function enterAfter(page: Page): Promise<void> {
  await installAfter(page, { tourSeen: false });
  await openAfterYard(page);
  await expectBubble(page, AFTER.treeReader);
}

/** 말풍선의 (끝이 있는) 애니메이션이 끝나기를 기다린다 */
async function animationsDone(page: Page): Promise<void> {
  await tour(page).evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ).then(() => undefined),
  );
}

/** 말풍선이 자리 잡을 때까지(같은 순간에 잰 버튼 상자들이 세 번 연속 같을 때) 기다렸다가 함께 잰다 */
async function settled(page: Page, buttons: Locator[]): Promise<ButtonGeometry[]> {
  for (const b of buttons) await expect(b).toBeVisible();
  await animationsDone(page);
  const key = (gs: ButtonGeometry[]) =>
    gs.map((g) => `${g.element.left.toFixed(2)},${g.element.top.toFixed(2)},${g.bubble.height.toFixed(2)}`).join("|");
  let last = "";
  let streak = 0;
  let out: ButtonGeometry[] | null = null;
  await expect
    .poll(
      async () => {
        const gs = await Promise.all(buttons.map((b) => buttonGeometry(b)));
        const k = key(gs);
        streak = k === last ? streak + 1 : 0;
        last = k;
        if (streak >= 2) out = gs;
        return streak >= 2;
      },
      { timeout: 5_000, intervals: [100] },
    )
    .toBe(true);
  if (!out) throw new Error("버튼을 재지 못했다");
  return out;
}

/** "다음"·"알겠어요": 작은 면 버튼 */
function expectFaceButton(g: ButtonGeometry, name: string): void {
  const d = `${name}: 요소 ${fmt(g.element)} / 보이는 모양 ${fmt(g.painted)}`;
  // (1) 누르는 영역 48 × 48 이상
  expect(g.element.height, `${d} 요소 높이 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  expect(g.element.width, `${d} 요소 폭 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  // (2) 보이는 면 높이 32 ± 1. 버튼 요소 자체가 칠해져 있으면 보이는 모양이 48이 되어 걸린다
  expect(g.painted, `${d} 보이는 면이 없다`).not.toBeNull();
  if (!g.painted) return;
  expect(Math.abs(g.painted.height - FACE_HEIGHT), `${d} 보이는 면 높이 32`).toBeLessThanOrEqual(TOL);
  // 테두리 없음(5-1 "테두리 없음")
  expect(g.borderedCount, `${d} 테두리 있는 상자 수`).toBe(0);
  // 면은 버튼 요소 안에서 세로 가운데(위아래로 8씩 넘친다)
  expect(Math.abs(centerY(g.painted) - centerY(g.element)), `${d} 면이 요소 세로 가운데`).toBeLessThanOrEqual(TOL);
  // 글자 --t-label 700 14, 색 --ink
  expect(g.text.fontSize, d).toBe(LABEL_SIZE);
  expect(g.text.fontWeight, d).toBe(700);
  expect(g.text.color, d).toBe(INK);
}

/** "건너뛰기": 글자 버튼 */
function expectTextButton(g: ButtonGeometry): void {
  const d = `건너뛰기: 요소 ${fmt(g.element)} / 보이는 모양 ${fmt(g.painted)}`;
  expect(g.element.height, `${d} 요소 높이 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  expect(g.element.width, `${d} 요소 폭 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  // 글자만: 바탕·테두리·그림자를 칠한 상자가 없다
  expect(g.painted, `${d} 글자 버튼은 칠한 상자가 없다`).toBeNull();
  expect(g.text.underlined, `${d} 밑줄`).toBe(true);
  expect(g.text.fontSize, d).toBe(LABEL_SIZE);
  expect(g.text.fontWeight, d).toBe(400);
  expect(g.text.color, d).toBe(META);
}

/** (3) 한 줄: 세로 가운데가 같고 왼쪽 건너뛰기, 오른쪽 다음. (4) 두 요소가 말풍선 안 */
function expectOneRowInsideBubble(skip: ButtonGeometry, next: ButtonGeometry): void {
  const d = `건너뛰기 ${fmt(skip.element)} / 다음 ${fmt(next.element)}`;
  expect(Math.abs(centerY(skip.element) - centerY(next.element)), `${d} 세로 가운데가 같다`).toBeLessThanOrEqual(TOL);
  expect(skip.element.right, `${d} 건너뛰기가 다음의 왼쪽`).toBeLessThanOrEqual(next.element.left + TOL);
  expect(Math.abs(skip.bubble.left - next.bubble.left) + Math.abs(skip.bubble.top - next.bubble.top), "두 버튼이 같은 말풍선 안").toBeLessThanOrEqual(TOL);
  expect(outside(skip.element, skip.bubbleInner), `건너뛰기 요소 ${fmt(skip.element)} / 말풍선 안쪽 ${fmt(skip.bubbleInner)}`).toEqual([]);
  expect(outside(next.element, next.bubbleInner), `다음 요소 ${fmt(next.element)} / 말풍선 안쪽 ${fmt(next.bubbleInner)}`).toEqual([]);
}

/** 마지막 말풍선: "알겠어요" 하나, 오른쪽, 말풍선 안 */
function expectLastRow(got: ButtonGeometry): void {
  expectFaceButton(got, "알겠어요");
  expect(outside(got.element, got.bubbleInner), `알겠어요 요소 ${fmt(got.element)} / 말풍선 안쪽 ${fmt(got.bubbleInner)}`).toEqual([]);
  expect(centerX(got.element), `알겠어요가 오른쪽: ${fmt(got.element)} / 말풍선 ${fmt(got.bubble)}`).toBeGreaterThan(centerX(got.bubble));
}

async function settledOne(page: Page, button: Locator): Promise<ButtonGeometry> {
  const [g] = await settled(page, [button]);
  if (!g) throw new Error("버튼을 재지 못했다");
  return g;
}

async function checkMiddleBubble(page: Page): Promise<void> {
  const [next, skip] = await settled(page, [nextButton(page), skipButton(page)]);
  if (!next || !skip) throw new Error("버튼 둘을 재지 못했다");
  expectFaceButton(next, "다음");
  expectTextButton(skip);
  expectOneRowInsideBubble(skip, next);
}

for (const size of [
  { id: "390", viewport: { width: 390, height: 844 } },
  { id: "1280", viewport: { width: 1280, height: 800 } },
]) {
  test.describe(`tour bubble buttons ${size.id}`, () => {
    test.use({ viewport: size.viewport });
    test.beforeEach(() => {
      test.skip(
        test.info().project.name === "chromium-360",
        "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
      );
    });

    test(`before_tree_bubble_next_is_a_32_high_face_and_skip_is_a_text_button_on_one_row_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await checkMiddleBubble(page);
    });

    test(`before_person_bubble_keeps_the_same_button_row_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.personFront);
      await checkMiddleBubble(page);
    });

    test(`before_last_chip_bubble_got_it_is_a_32_high_face_on_the_right_inside_the_bubble_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.personFront);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.chip);
      expectLastRow(await settledOne(page, gotItButton(page)));
    });

    test(`after_reveal_tree_bubble_has_the_same_button_row_${size.id}`, async ({
      page,
    }) => {
      await enterAfter(page);
      await checkMiddleBubble(page);
    });

    test(`after_reveal_last_face_bubble_got_it_is_a_32_high_face_inside_the_bubble_${size.id}`, async ({
      page,
    }) => {
      await enterAfter(page);
      await nextButton(page).click();
      await expectBubble(page, AFTER.faceReader);
      expectLastRow(await settledOne(page, gotItButton(page)));
    });
  });
}

test("narrow_360_bubble_still_keeps_skip_and_next_on_one_row_with_48_targets_inside", async ({
  page,
}) => {
  // 5-1 "두 줄로 나누지 않는다". 가장 좁은 프로젝트 폭(360)에서도. chromium-360에서만 돈다
  test.skip(test.info().project.name !== "chromium-360", "360 폭 프로젝트에서만");
  await enterBefore(page);
  await checkMiddleBubble(page);
});
