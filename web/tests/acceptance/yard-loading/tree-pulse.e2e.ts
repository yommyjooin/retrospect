// 트리 가장자리 금빛 "반짝 쉼"(#691)은 마당에서 그리지 않는다(12-22 밤 #714 1b R2).
// 대표 원문(12-22 밤): "마당에서 트리 둘레에 노란색 [트리 가장자리 금빛 선] 이게 뜨는 시점이 언제야? 트리 클릭할 때도 뜨는거야?
// 이건 공개일 연출에서만 뜨게 해줘."
// PM 규칙 R2(12-22): 반짝 쉼은 공개 전 마당과 공개 후 마당 어디에서도 그려지지 않는다(내 답 유무, 트리 누름 전후 상관없이).
// 공개일 연출에서만 남는다. 앞 판(#691 system.md 7-1 "트리 반짝 쉼") 시험은 이 규칙으로 바꿨다(README "바꾼 시험").
// 트리의 키보드 초점 선(tree-edge.md, WCAG 2.4.7)은 반짝 쉼이 아니라 그대로 있다(tree-focus.e2e.ts). 이 파일은 그 선을 "트리 둘레 자리"를
// 찾는 대조로 쓴다: 끝 사진(아무것도 하지 않은 때)과 키보드 초점 사진의 차이가 트리 둘레 자리다. 끝 사진에 늘 켜진 선이 있으면 이 자리가 비지 않는다.
// 시간으로 기다리지 않는다: 페이지 시계를 멈추고(page.clock) runFor로만 옮기며, 옮길 때마다 트리 둘레 화면 사진의 픽셀을 센다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installClock } from "../clock";
import { installApi as installFlow01 } from "../flow-01/fake-api";
import {
  installApi as installAfter,
  seedsWithoutMe,
} from "../flow-03/fake-api";
import {
  YARD_PATH as AFTER_PATH,
  anyTree,
  readSheet,
  readTree,
} from "../flow-03/helpers";
import { installApi, type FakeApiOptions } from "../flow-02/fake-api";
import { YARD_PATH, questionSheet, tree } from "../flow-02/helpers";
import {
  GOLD,
  GOLD_TOL,
  RING_MIN,
  freezeClock,
  makeRingMask,
  newColorCount,
  ringShare,
  runUntilVisible,
  shoot,
  treeClip,
  type TreeClip,
} from "./helpers";
import { outsidePoint } from "../feedback-714b/outside";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });
test.describe.configure({ timeout: 90_000 });

const OTHERS = ["몽글", "눈오리", "가람"];
/** 앞 판 반짝 쉼은 5초 안에 끝났다. 그 두 배 가까이 본다 */
const END = 9_000;
const STEP = 250;

const sheetClose = (p: Page) =>
  questionSheet(p).getByRole("button", { name: "닫기", exact: true });

/** 지금부터 until(ms)까지 step마다 사진을 찍는다 */
async function record(
  page: Page,
  clip: TreeClip,
  until: number,
  step: number,
  prefix: string,
): Promise<string[]> {
  const names: string[] = [];
  for (let t = 0; t <= until; t += step) {
    const name = `${prefix}${t}`;
    await shoot(page, clip, name);
    names.push(name);
    if (t + step <= until) await page.clock.runFor(step);
  }
  return names;
}

/** 사진마다 기준보다 새로 생긴 노랑 픽셀 수 */
async function grownGold(
  page: Page,
  names: readonly string[],
  ref: string,
): Promise<number[]> {
  const out: number[] = [];
  for (const n of names)
    out.push(await newColorCount(page, n, ref, GOLD, GOLD_TOL));
  return out;
}

/** 키보드로 트리에 초점을 준다(tree-focus.e2e.ts와 같은 길) */
async function focusByKeyboard(page: Page, target: Locator): Promise<void> {
  const isFocused = () =>
    target.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press("Tab");
    if (await isFocused()) break;
  }
  if (!(await isFocused())) {
    await page.keyboard.press("Shift");
    await target.focus();
  }
  expect(await isFocused(), "트리에 초점").toBe(true);
}

/**
 * 반짝 쉼이 없다: 끝 사진(ref)을 기준으로 앞 사진 어디에도 노랑이 RING_MIN/2 이상 새로 생기지 않는다.
 * 대조: 그 뒤 키보드 초점을 주어 트리 둘레 자리를 잡는다. 자리가 RING_MIN 이상이면 끝 사진의 둘레는 비어 있다(늘 켜진 선도 없다).
 * 자리 안에서 앞 사진의 노랑 몫도 15% 이하다.
 */
async function expectNoPulse(
  page: Page,
  target: Locator,
  clip: TreeClip,
  names: readonly string[],
  ref: string,
): Promise<void> {
  const grown = await grownGold(page, names, ref);
  expect(
    Math.max(...grown),
    `트리 둘레에 새 노랑이 없다(사진별 ${grown.join(",")})`,
  ).toBeLessThan(RING_MIN / 2);
  await focusByKeyboard(page, target);
  await page.clock.runFor(100);
  await shoot(page, clip, "focus");
  expect(
    await makeRingMask(page, "focus", ref),
    "초점 선이 그릴 트리 둘레가 끝 사진에서 비어 있다(늘 켜진 가장자리 선 없음)",
  ).toBeGreaterThanOrEqual(RING_MIN);
  for (const n of names)
    expect(
      await ringShare(page, n, ref),
      `${n}: 둘레에 노랑이 섞이지 않는다`,
    ).toBeLessThanOrEqual(0.15);
}

/** 이 기기 첫 진입을 지나(초대 말풍선이 뜰 수 있다) 시계를 멈추고 두 번째 진입에 선다 */
async function secondEntryFrozen(page: Page): Promise<TreeClip> {
  await installClock(page);
  await page.goto(YARD_PATH);
  await expect(tree(page)).toBeVisible();
  await tree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  await sheetClose(page).click();
  await expect(questionSheet(page)).toBeHidden();
  await freezeClock(page);
  await page.reload();
  await runUntilVisible(page, tree(page));
  await page.clock.runFor(48);
  return treeClip(tree(page));
}

/** 이 기기 첫 진입의 초대 말풍선 첫 줄(02 "초대 말풍선") */
const INVITE_LINE = "회고에 초대받았어요";

/**
 * 첫 진입의 초대 말풍선을 사진에서 뺀다: 말풍선이 나타나며 트리 위 노란 장식을 덮었다 드러내 "새 노랑"으로 잘못 세지 않게
 * (12-23 구현 실행에서 966 픽셀). 말풍선 글을 품은 가장 가까운 바탕 있는 상자를 보이지 않게 한다. 말풍선이 없으면 아무것도 하지 않는다.
 * 반짝 쉼은 트리 가장자리에 그려지므로 이것으로 가려지지 않는다(말풍선 밖 둘레는 그대로 잰다).
 */
async function hideInviteBubble(page: Page): Promise<void> {
  const line = page.getByText(INVITE_LINE, { exact: true });
  for (let t = 0; t < 1_000 && (await line.count()) === 0; t += 16)
    await page.clock.runFor(16);
  if ((await line.count()) === 0) return;
  await line.first().evaluate((el) => {
    const opaque = (e: Element) => {
      const c = getComputedStyle(e).backgroundColor.replace(/\s+/g, "");
      return c !== "transparent" && !/rgba\([^)]*,0\)$/.test(c);
    };
    let box: Element = el;
    for (
      let e: Element | null = el;
      e && e !== document.body;
      e = e.parentElement
    ) {
      if (opaque(e)) {
        box = e;
        break;
      }
    }
    (box as HTMLElement).style.setProperty("visibility", "hidden", "important");
  });
  await page.clock.runFor(32);
}

/** 첫 진입부터 시계를 멈추고 연다 */
async function firstEntryFrozen(page: Page): Promise<TreeClip> {
  await installClock(page);
  await freezeClock(page);
  await page.goto(YARD_PATH);
  await runUntilVisible(page, tree(page));
  await page.clock.runFor(48);
  return treeClip(tree(page));
}

async function noAnswerYard(
  page: Page,
  o: FakeApiOptions = {},
): Promise<TreeClip> {
  await installApi(page, { others: OTHERS, ...o });
  return secondEntryFrozen(page);
}

test.describe("no tree edge pulse in the yard before reveal (#714 R2)", () => {
  test("no_pulse_before_reveal_for_a_person_without_answers", async ({
    page,
  }) => {
    // 앞 판에서 반짝 쉼이 뜨던 바로 그 사람(내 답 없음, 두 번째 진입)
    const clip = await noAnswerYard(page);
    const names = await record(page, clip, END, STEP, "f");
    await expectNoPulse(page, tree(page), clip, names, names.at(-1) ?? "");
  });

  test("no_pulse_before_reveal_on_the_first_entry_of_this_device_either", async ({
    page,
  }) => {
    await installApi(page, { others: OTHERS });
    const clip = await firstEntryFrozen(page);
    await hideInviteBubble(page);
    const names = await record(page, clip, END, STEP, "f");
    await expectNoPulse(page, tree(page), clip, names, names.at(-1) ?? "");
  });

  test("no_pulse_for_a_logged_out_visitor_without_answers", async ({
    page,
  }) => {
    await installFlow01(page);
    const clip = await secondEntryFrozen(page);
    const names = await record(page, clip, END, STEP, "f");
    await expectNoPulse(page, tree(page), clip, names, names.at(-1) ?? "");
  });

  for (const c of [
    { id: "visible_answer", mine: [{ question: 0, body: "뜨개질" }] },
    {
      id: "private_answer_only",
      mine: [{ question: 0, body: "뜨개질", is_private: true }],
    },
  ] as const) {
    test(`no_pulse_for_a_person_who_has_an_answer_even_on_the_first_entry_${c.id}`, async ({
      page,
    }) => {
      await installApi(page, { others: OTHERS, mine: [...c.mine] });
      const clip = await firstEntryFrozen(page);
      const names = await record(page, clip, 7_000, STEP, "f");
      await expectNoPulse(page, tree(page), clip, names, names.at(-1) ?? "");
    });
  }

  test("no_pulse_before_reveal_after_pressing_the_tree_and_closing_the_question_sheet", async ({
    page,
  }) => {
    const clip = await noAnswerYard(page);
    const pre = await record(page, clip, 1_500, STEP, "p");
    await tree(page).click({ force: true });
    await page.clock.runFor(300);
    await expect(questionSheet(page)).toBeVisible();
    await sheetClose(page).click();
    await page.clock.runFor(300);
    await expect(questionSheet(page)).toBeHidden();
    // 마우스로 닫았다: 트리에 초점 선도 없어야 한다(tree-edge.md "구현 제안" 3). 초점을 다른 곳으로 옮기지 않는다
    const post = await record(page, clip, END - 2_100, STEP, "a");
    const ref = post.at(-1) ?? "";
    const grown = await grownGold(page, [...pre, ...post], ref);
    expect(
      Math.max(...grown),
      `누르기 전·닫은 뒤 새 노랑 없음(${grown.join(",")})`,
    ).toBeLessThan(RING_MIN / 2);
  });
});

test.describe("no tree edge pulse in the yard after reveal (#714 R2)", () => {
  test("no_pulse_after_reveal_for_a_person_without_answers", async ({
    page,
  }) => {
    // 앞 판 #691 PM 12-22 "공개 후에도 반짝 쉼"을 덮는다
    await installAfter(page, { seeds: seedsWithoutMe() });
    await page.goto(AFTER_PATH);
    await expect(anyTree(page)).toBeVisible();
    await anyTree(page).click({ force: true });
    await expect(page.getByRole("dialog").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await freezeClock(page);
    await page.reload();
    await runUntilVisible(page, anyTree(page));
    await page.clock.runFor(48);
    const clip = await treeClip(anyTree(page));
    const names = await record(page, clip, END, STEP, "f");
    const ref = names.at(-1) ?? "";
    const grown = await grownGold(page, names, ref);
    expect(Math.max(...grown), `새 노랑 없음(${grown.join(",")})`).toBeLessThan(
      RING_MIN / 2,
    );
  });
});

/** 대표 길: 공개 후 마당(함께한 사람) → 트리 누름 → 읽기 시트 → 바깥 누름 → 마당. 누르기 전 사진(첫 진입 안내가 사라진 뒤)이 기준 */
async function pressTreeThenTapOutside(
  page: Page,
  how: "mouse" | "touch",
): Promise<void> {
  await installAfter(page);
  await page.goto(AFTER_PATH);
  await expect(readTree(page)).toBeVisible();
  await freezeClock(page);
  await page.clock.runFor(3_500);
  const clip = await treeClip(readTree(page));
  await shoot(page, clip, "base");
  if (how === "touch") await readTree(page).tap({ force: true });
  else await readTree(page).click({ force: true });
  for (let t = 0; t < 2_000 && !(await readSheet(page).isVisible()); t += 100)
    await page.clock.runFor(100);
  await expect(readSheet(page)).toBeVisible();
  // 바깥 누름은 시계가 흐르는 채로 한다: 시트가 다 올라오기(움직임이 끝남)와 닫힘을 조건으로 기다리고, 닫힌 뒤 다시 멈춘다
  await page.clock.resume();
  const at = await outsidePoint(readSheet(page));
  if (how === "touch") await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await expect(readSheet(page), "바깥을 누르면 닫힌다").toBeHidden();
  await freezeClock(page);
  const names = await record(page, clip, 6_000, STEP, "a");
  const grown = await grownGold(page, names, "base");
  expect(
    Math.max(...grown),
    `닫은 뒤 트리 둘레에 금빛 선이 없다(${grown.join(",")})`,
  ).toBeLessThan(RING_MIN / 2);
}

test.describe("pressing the tree after reveal draws no tree edge (#714 R2, mouse)", () => {
  test("after_reveal_pressing_the_tree_by_mouse_and_closing_the_read_sheet_by_tapping_outside_draws_no_tree_edge", async ({
    page,
  }) => {
    await pressTreeThenTapOutside(page, "mouse");
  });
});

test.describe("pressing the tree after reveal draws no tree edge (#714 R2, touch)", () => {
  test.use({ hasTouch: true });
  test("after_reveal_pressing_the_tree_by_touch_and_closing_the_read_sheet_by_tapping_outside_draws_no_tree_edge", async ({
    page,
  }) => {
    await pressTreeThenTapOutside(page, "touch");
  });
});

test.describe("no steady tree edge line with reduced motion either (#714 R2)", () => {
  test.use({ reducedMotion: "reduce" });

  test("with_reduced_motion_no_steady_tree_edge_line_for_a_person_without_answers", async ({
    page,
  }) => {
    // 앞 판: 움직임 줄이기면 깜빡임 없이 고정 선 5초. 이제 그 선도 없다
    const clip = await noAnswerYard(page);
    const names = await record(page, clip, END - 1_000, STEP, "f");
    await expectNoPulse(page, tree(page), clip, names, names.at(-1) ?? "");
  });
});
