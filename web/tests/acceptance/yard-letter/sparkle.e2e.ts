// 남긴 뒤 내 얼굴 장식의 반짝임(#871 10-10 "편지지가 열린 뒤" 표 "새 답 × 남김 성공": 15명 이하면 바로 한 번 반짝인다).
// 움직임 줄이기면 멈춘 별이 떴다 사라진다. 보이는 답을 고쳐 저장하거나 다시 남긴 뒤에도 같다(03-answer.md 35줄, 119줄).
// 나만 보는 답의 저장, 나만 보기, 16명 이상에는 없다. 길이(1.5초)는 단언하지 않는다.
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { ME_BALL, ME_RING } from "../feedback-714-scene/helpers";
import { ME, fifteenSeeds } from "../flow-03/fake-api";
import { crowdSeeds } from "../flow-03-reveal/helpers";
import {
  appendText,
  leaveAgainIn,
  leaveIn,
  paper,
  privateConfirmSheet,
  saveIn,
  tapToEdit,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import type { YardOptions } from "../past-season-yard-293/helpers";
import {
  DRAFT,
  LEFT,
  expectYardOnly,
  letNoticesPass,
  mailbox,
  openYard,
  withMine,
  type Yard,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 15명. 나는 공개일 질문에 아직 답하지 않았다 */
const fifteen = () =>
  fifteenSeeds().filter((s) => !(s.by === ME && s.q === "reveal"));

interface Sparkle {
  /** 부른 뒤 한 번이라도 뜬 것 */
  seen: () => Promise<string[]>;
  /** 지금 떠 있는 것 */
  now: () => Promise<string[]>;
}

/**
 * 반짝임: 내 장식(31명 이상은 내 고리)에 겹치는, 글이 없는 작은 새 요소. 이름은 정하지 않는다.
 * 부른 때 이미 있던 모양은 세지 않는다. "나" 고리와 그 반짝 점, 창, 알림, 다른 단추, 눈은 뺀다.
 * 문서에 남아 있어도 투명하면 사라진 것이다. CSS 애니메이션은 page.clock을 따르지 않으므로 사라짐은 poll로 기다린다
 */
async function watchSparkle(page: Page): Promise<Sparkle> {
  await page.evaluate(
    ([ball, ring]) => {
      const around = () => {
        const me =
          document.querySelector(ball) ?? document.querySelector(ring);
        if (!me) throw new Error("내 장식이 없다");
        const m = me.getBoundingClientRect();
        const pad = 16;
        const found = new Map<string, number>();
        for (const n of Array.from(document.body.querySelectorAll("*"))) {
          if (n.contains(me)) continue;
          if (
            n.closest(
              `${ring}, [role="dialog"], [role="status"], [role="alert"], [data-living-snow]`,
            )
          )
            continue;
          // 내 장식의 단추 안은 본다. 다른 단추는 뺀다
          const button = n.closest("button");
          if (button && !button.contains(me)) continue;
          // 그리는 것만: 묶는 상자는 그 안의 것이 투명해져도 남는다
          if (n.childElementCount > 0 || n.textContent.trim() !== "") continue;
          const r = n.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) continue;
          if (r.width > m.width * 3 || r.height > m.height * 3) continue;
          if (r.right < m.left - pad || r.left > m.right + pad) continue;
          if (r.bottom < m.top - pad || r.top > m.bottom + pad) continue;
          if (!n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
          const key = `${n.tagName} ${n.getAttribute("class") ?? ""}`;
          found.set(key, (found.get(key) ?? 0) + 1);
        }
        return found;
      };
      const before = around();
      const extra = () =>
        [...around()]
          .filter(([key, n]) => n > (before.get(key) ?? 0))
          .map(([key]) => key);
      const seen = new Set<string>();
      new MutationObserver(() => {
        for (const key of extra()) seen.add(key);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      });
      Object.assign(window, {
        __sparkle871: { seen: () => [...seen], now: extra },
      });
    },
    [ME_BALL, ME_RING] as const,
  );
  const ask = (what: "seen" | "now") =>
    page.evaluate(
      (k) =>
        (
          window as unknown as {
            __sparkle871: Record<"seen" | "now", () => string[]>;
          }
        ).__sparkle871[k](),
      what,
    );
  return { seen: () => ask("seen"), now: () => ask("now") };
}

/** 들어올 때의 안내와 고리의 처음 반짝 점이 다 지난 마당 */
async function quietYard(page: Page, o: YardOptions = {}): Promise<Yard> {
  const y = await openYard(page, o);
  await letNoticesPass(page, y);
  return y;
}
async function leaveNew(page: Page): Promise<void> {
  await mailbox(page).click();
  await paper(page).fill(DRAFT);
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expectYardOnly(page);
}

async function expectOneSparkle(
  page: Page,
  y: Yard,
  sparkle: Sparkle,
): Promise<void> {
  await expect
    .poll(async () => (await sparkle.seen()).length, {
      message: "내 장식 둘레에 반짝임이 뜬다",
    })
    .toBeGreaterThan(0);
  await letNoticesPass(page, y);
  await expect
    .poll(sparkle.now, { message: "반짝임이 사라진다" })
    .toEqual([]);
}
async function saveEdit(page: Page): Promise<void> {
  await mailbox(page).click();
  await tapToEdit(page);
  await appendText(page, " 그리고 더");
  await saveIn(page).click();
}

for (const [motion, reducedMotion] of [
  ["with_motion", "no-preference"],
  ["with_reduced_motion", "reduce"],
] as const) {
  for (const [id, o] of [
    ["eight_people", {}],
    ["fifteen_people", { seeds: fifteen(), owner: null }],
  ] satisfies [string, YardOptions][]) {
    test(`leaving_a_new_answer_sparkles_my_face_and_then_stops__${motion}__${id}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion });
      const y = await quietYard(page, o);
      const sparkle = await watchSparkle(page);
      await leaveNew(page);
      await expectOneSparkle(page, y, sparkle);
    });
  }

  test(`saving_an_edit_of_a_visible_answer_sparkles_my_face_and_then_stops__${motion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const y = await quietYard(page, { seeds: withMine() });
    const sparkle = await watchSparkle(page);
    await saveEdit(page);
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expectYardOnly(page);
    await expectOneSparkle(page, y, sparkle);
  });

  test(`leaving_a_private_answer_again_sparkles_my_face_and_then_stops__${motion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const y = await quietYard(page, { seeds: withMine(true) });
    const sparkle = await watchSparkle(page);
    await mailbox(page).click();
    await leaveAgainIn(page).click();
    await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
    await expectYardOnly(page);
    await expectOneSparkle(page, y, sparkle);
  });
}

for (const [id, people] of [
  ["sixteen_people", 16],
  ["forty_people", 40],
] as const) {
  test(`leaving_a_new_answer_does_not_sparkle__${id}`, async ({ page }) => {
    const y = await quietYard(page, { seeds: crowdSeeds(people), owner: null });
    const sparkle = await watchSparkle(page);
    await leaveNew(page);
    await letNoticesPass(page, y);
    expect(await sparkle.seen()).toEqual([]);
  });
}

test("changing_my_answer_to_private_does_not_sparkle", async ({ page }) => {
  const y = await quietYard(page, { seeds: withMine() });
  const sparkle = await watchSparkle(page);
  await mailbox(page).click();
  await tapToEdit(page);
  await toPrivateIn(page).click();
  await privateConfirmSheet(page)
    .getByRole("button", { name: "나만 보기", exact: true })
    .click();
  await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
  await settle(page, y.tracker);
  await letNoticesPass(page, y);
  expect(await sparkle.seen()).toEqual([]);
});

test("saving_an_edit_of_a_private_answer_does_not_sparkle", async ({ page }) => {
  const y = await quietYard(page, { seeds: withMine(true) });
  const sparkle = await watchSparkle(page);
  await saveEdit(page);
  await expect(toastExactly(page, "나만 보기로 저장했어요")).toBeVisible();
  await expectYardOnly(page);
  await letNoticesPass(page, y);
  expect(await sparkle.seen()).toEqual([]);
});
