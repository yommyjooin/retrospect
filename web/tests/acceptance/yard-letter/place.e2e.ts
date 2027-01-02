// 우체통의 자리와 크기(#871 10-9 "말과 자리" 표, 10-10 문장 6, 7, 20, 26).
// 정한 값만 본다: 가리지 않음, 누르는 자리 48px, 말이 잘리지 않음, 장면의 높이. 좌표와 그림은 단언하지 않는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { findSmallText, findSmallTouchTargets } from "../../e2e/principles";
import { fixRandom } from "../before-reveal-motion/helpers";
import {
  LIVING,
  ME_BALL,
  ME_RING,
  NOTHING,
  drawnInside,
  forbiddenZones,
  only,
  shot,
  viewportClip,
} from "../feedback-714-scene/helpers";
import {
  BIG,
  FACE_NAMES,
  STAND,
  openYardFrozen,
} from "../feedback-714-scene/yard";
import { ME } from "../flow-03/fake-api";
import { HINT_OWNER, YARD_PATH, anyTree, nameTag } from "../flow-03/helpers";
import { CROWD, crowdSeeds, crowdSign } from "../flow-03-reveal/helpers";
import { OWNER_WITHOUT_ANSWER } from "../past-season-yard-293/helpers";
import { expectReallyVisible } from "../visible";
import { whenStill } from "../when-still";
import { freezeClock } from "../yard-loading/helpers";
import {
  AFTER,
  expectBubble,
  gotItButton,
  nextButton,
  tour,
} from "../yard-tour/helpers";
import {
  MAILBOX_NAMES,
  boxOf,
  expectMailbox,
  expectNoMailbox,
  expectSameBox,
  install,
  letNoticesPass,
  mailbox,
  openYard,
  said,
  withMine,
  type Box,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SIZES = [
  [390, 844],
  [390, 667],
  [360, 600],
  [320, 568],
] as const;
const PEOPLE = [8, 22, 40] as const;
/** 소수점 자리 레이아웃에서 48px가 47.99…로 읽히는 것만 받는다(flow-03 yard와 같다) */
const TAP_MIN = 48 - 0.01;
const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

interface Thing extends Box {
  name: string;
}
/**
 * 우체통 단추, 말(글의 줄들을 감싼 상자), 트리의 가운데, 가리면 안 되는 것들을 한 번에 잰다.
 * 가리면 안 되는 것: 트리를 뺀 다른 누르는 것(얼굴, 사람, 팻말, 머리, 탭)과 내 자리 표시
 */
async function measure(page: Page) {
  const tree = await anyTree(page).elementHandle();
  return whenStill(
    mailbox(page),
    (el, arg) => {
      const rect = (n: Element | Range) => {
        const r = n.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const t = rect(arg.tree);
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let words: ReturnType<typeof rect> | null = null;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if ((n.textContent ?? "").trim() === "") continue;
        if (!n.parentElement?.checkVisibility({ visibilityProperty: true }))
          continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        words = rect(range);
      }
      const mine = new Set(
        document.querySelectorAll(`${arg.ball}, ${arg.ring}`),
      );
      const things = Array.from(
        document.querySelectorAll(
          `button, a[href], [role="button"], ${arg.ball}, ${arg.ring}`,
        ),
      )
        .filter((n) => n !== arg.tree && n !== el && !el.contains(n))
        .filter((n) => n.checkVisibility({ visibilityProperty: true }))
        .map((n) => ({
          name: mine.has(n)
            ? "내 자리 표시"
            : (n.getAttribute("aria-label") ?? n.textContent.trim()),
          ...rect(n),
        }))
        .filter((r) => r.w > 2 && r.h > 2);
      return {
        me: rect(el),
        words,
        centre: { x: t.x + t.w / 2, y: t.y + t.h / 2, w: 1, h: 1 },
        things,
        view: { w: innerWidth, h: innerHeight },
      };
    },
    { tree: tree as unknown as Element, ball: ME_BALL, ring: ME_RING },
  );
}

/** 단추와 말이 화면 안에 있고 아무것도 가리지 않는다 */
async function expectGoodPlace(page: Page, n: number): Promise<Box> {
  await expectMailbox(page, "flag");
  const m = await measure(page);
  expect(m.me.w).toBeGreaterThanOrEqual(TAP_MIN);
  expect(m.me.h).toBeGreaterThanOrEqual(TAP_MIN);
  if (!m.words) throw new Error("말이 없다");
  const things: Thing[] = m.things;
  // 잴 것이 실제로 있어야 "가리지 않는다"가 뜻이 있다. 16–30명의 얼굴은 누르는 것이 아니다
  expect(
    things.some((x) => x.name === "내 자리 표시"),
    "내 자리 표시를 찾았다",
  ).toBe(true);
  if (n !== 22)
    expect(
      things.filter((x) => [ME, ...CROWD].some((who) => x.name.startsWith(who)))
        .length,
      "얼굴이나 사람을 찾았다",
    ).toBeGreaterThanOrEqual(6);
  if (n === 40) await expect(crowdSign(page)).toBeVisible();
  for (const [what, r] of [
    ["우체통", m.me],
    ["말", m.words],
  ] as const) {
    expect(r.x, what).toBeGreaterThanOrEqual(-0.5);
    expect(r.y, what).toBeGreaterThanOrEqual(-0.5);
    expect(r.x + r.w, what).toBeLessThanOrEqual(m.view.w + 0.5);
    expect(r.y + r.h, what).toBeLessThanOrEqual(m.view.h + 0.5);
    expect(overlap(r, m.centre), `${what}이 트리의 가운데를 덮는다`).toBe(false);
    expect(
      things.filter((x) => overlap(r, x)).map((x) => x.name),
      `${what}이 덮은 것`,
    ).toEqual([]);
  }
  return m.me;
}

/**
 * 글씨 200%: 지금 있는 모든 글의 크기와 줄 간격을 두 배로 한다(휴대폰의 글자 크기 설정처럼 px로 적은 글도 커진다).
 * 화면 확대가 아니다. 상자의 크기는 바꾸지 않는다
 */
async function doubleText(page: Page): Promise<void> {
  await page.evaluate(() => {
    const all = Array.from(document.body.querySelectorAll("*"))
      .filter((n) => n instanceof HTMLElement)
      .map((n) => {
        const s = getComputedStyle(n);
        return {
          n,
          size: parseFloat(s.fontSize),
          row: parseFloat(s.lineHeight),
        };
      });
    for (const { n, size, row } of all) {
      n.style.setProperty("font-size", `${size * 2}px`, "important");
      if (!Number.isNaN(row))
        n.style.setProperty("line-height", `${row * 2}px`, "important");
    }
  });
}

/**
 * 겹치면 이것이 우체통과 말보다 위에 보인다. 지금 자리에서는 겹치지 않는 때가 많다.
 * 그래서 우체통을 이것의 가운데로 잠깐 옮겨 겹친 점의 맨 위 요소를 본다. 겹침 순서는 바꾸지 않는다
 */
async function expectAboveMailbox(
  page: Page,
  top: Locator,
  what: string,
): Promise<void> {
  const over = await whenStill(
    top,
    (el, box) => {
      const b = box as unknown as HTMLElement;
      const a = el.getBoundingClientRect();
      const r = b.getBoundingClientRect();
      const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
      const old = b.getAttribute("style");
      // 마지막 둘러보기 말풍선은 누름을 아래로 보낸다. 그려진 차례를 보려고 재는 동안만 누름을 받게 한다
      const top = el as HTMLElement;
      const oldTop = top.getAttribute("style");
      top.style.setProperty("pointer-events", "auto", "important");
      const at = getComputedStyle(b);
      const dx = x - (r.x + r.width / 2);
      const dy = y - (r.y + r.height / 2);
      b.style.setProperty("left", `${parseFloat(at.left) + dx}px`, "important");
      b.style.setProperty("top", `${parseFloat(at.top) + dy}px`, "important");
      const n = b.getBoundingClientRect();
      const moved = x > n.left && x < n.right && y > n.top && y < n.bottom;
      const hit = document.elementFromPoint(x, y);
      if (old === null) b.removeAttribute("style");
      else b.setAttribute("style", old);
      if (oldTop === null) top.removeAttribute("style");
      else top.setAttribute("style", oldTop);
      return { moved, above: hit !== null && el.contains(hit) };
    },
    (await mailbox(page).elementHandle()) as unknown as Element,
  );
  expect(over, `${what}이 우체통보다 위에 있다`).toEqual({
    moved: true,
    above: true,
  });
}

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const n of PEOPLE) {
      test(`s06_mailbox_and_its_words_cover_nothing_and_are_48px__${n}_people`, async ({
        page,
      }) => {
        const y = await openYard(page, { seeds: crowdSeeds(n) });
        await letNoticesPass(page, y);
        await expectGoodPlace(page, n);
        await expectReallyVisible(said(page), { minVisibleShare: 0.99 });
      });

      test(`s06_words_at_200_percent_are_whole_and_cover_nothing__${n}_people`, async ({
        page,
      }) => {
        const y = await openYard(page, { seeds: crowdSeeds(n) });
        await letNoticesPass(page, y);
        const size = () =>
          said(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        const before = await size();
        await doubleText(page);
        expect(await size()).toBeCloseTo(before * 2, 1);
        await expectGoodPlace(page, n);
        await expectReallyVisible(said(page), { minVisibleShare: 0.99 });
      });
    }

    test("s07_words_wait_for_the_tour_bubbles_and_the_mailbox_stays", async ({
      page,
    }) => {
      const y = await install(page, { tourSeen: false });
      await page.goto(YARD_PATH);
      await expectBubble(page, AFTER.treeReader);
      await expectMailbox(page, "flag", { hushed: true });
      const first = await boxOf(page);
      await expectAboveMailbox(page, tour(page), "첫 둘러보기 말풍선");
      await nextButton(page).click();
      await expectBubble(page, AFTER.faceReader);
      await expectMailbox(page, "flag", { hushed: true });
      expectSameBox(await boxOf(page), first);
      await expectAboveMailbox(page, tour(page), "둘째 둘러보기 말풍선");
      await gotItButton(page).click();
      await expect(tour(page)).toHaveCount(0);
      await letNoticesPass(page, y);
      await expectMailbox(page, "flag");
      expectSameBox(await boxOf(page), first);
    });

    test("s07_words_wait_for_the_first_entry_notice_and_the_mailbox_stays", async ({
      page,
    }) => {
      // 답 없는 시즌 주인에게는 들어올 때마다 안내가 뜬다(07 "마당 구성" 표)
      const y = await install(page, OWNER_WITHOUT_ANSWER);
      await page.goto(YARD_PATH);
      const notice = page.getByRole("status").filter({ hasText: HINT_OWNER });
      await expect(notice).toBeVisible();
      await freezeClock(page);
      await expectMailbox(page, "flag", { hushed: true });
      const during = await boxOf(page);
      await page.clock.resume();
      await letNoticesPass(page, y);
      await expect(notice).toHaveCount(0);
      await expectMailbox(page, "flag");
      expectSameBox(await boxOf(page), during);
    });

    test("name_tags_are_shown_above_the_words_and_the_mailbox_stays", async ({
      page,
    }) => {
      const y = await openYard(page, { seeds: crowdSeeds(8) });
      await letNoticesPass(page, y);
      const before = await boxOf(page);
      for (const name of [ME, ...CROWD.slice(0, 7)]) {
        // 앞 이름표가 다음 얼굴 위에 있을 수 있어 요소에 직접 보낸다(flow-03 yard와 같다)
        await page
          .getByRole("button", { name: new RegExp(`^${name}\\s*(\\(나\\))?$`) })
          .dispatchEvent("click");
        const tag = nameTag(page, name);
        await expect(tag).toBeVisible();
        expectSameBox(await boxOf(page), before);
        await expectAboveMailbox(page, tag, `${name}의 이름표`);
      }
    });
  });
}

// 다른 규칙 시험은 첫 안내가 떠 있을 때 마당을 재어 말이 아직 없다. 그래서 말이 보이는 마당을 여기서 잰다
test("words_and_mailbox_meet_the_text_size_touch_and_contrast_rules", async ({
  page,
}) => {
  const y = await openYard(page);
  await letNoticesPass(page, y);
  await expectMailbox(page, "flag");
  expect(await findSmallTouchTargets(page)).toEqual([]);
  expect(await findSmallText(page)).toEqual([]);
  const ratio = await said(page).evaluate((el) => {
    const nums = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const light = (c: string) => {
      const [r = 0, g = 0, b = 0] = nums(c).map((v) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let paper: string | null = null;
    for (let n: Element | null = el; n && !paper; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor;
      const alpha = nums(c)[3] ?? 1;
      if (c.startsWith("rgb") && alpha === 1) paper = c;
    }
    if (!paper) return 0;
    const [a, b] = [light(getComputedStyle(el).color), light(paper)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  expect(ratio, "글과 바탕의 대비").toBeGreaterThanOrEqual(4.5);
});

/** 장면: 트리 버튼을 담은 상자 가운데 큰 그림(canvas·svg·img)이 든 가장 가까운 것. 그 그림들의 보이는 자리를 돌려준다 */
async function sceneOf(page: Page): Promise<Box[]> {
  return whenStill(anyTree(page), (tree) => {
    const clipped = (n: Element) => {
      const r = n.getBoundingClientRect();
      let [x1, y1, x2, y2] = [r.left, r.top, r.right, r.bottom];
      for (let p = n.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowY === "visible") continue;
        const b = p.getBoundingClientRect();
        x1 = Math.max(x1, b.left);
        y1 = Math.max(y1, b.top);
        x2 = Math.min(x2, b.right);
        y2 = Math.min(y2, b.bottom);
      }
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    };
    for (let box = tree.parentElement; box; box = box.parentElement) {
      const big = Array.from(box.querySelectorAll("canvas, svg, img"))
        .filter((n) => n.checkVisibility())
        .map(clipped)
        .filter((r) => r.w > innerWidth / 2 && r.h > innerHeight / 4);
      if (big.length > 0) return big;
    }
    throw new Error("장면 그림이 없다");
  });
}

/** main(99735c21, 우체통 없는 마당)에서 2027-01-02에 잰 트리 단추의 상자. 장면은 모두 화면 전체였다 */
const MAIN_TREE: Record<string, readonly [number, number, number, number]> = {
  "390x844-8": [41, 170, 308, 408],
  "390x844-22": [41, 170, 308, 408],
  "390x844-40": [52.19, 170, 285.59, 404],
  "390x667-8": [66, 125, 258, 340],
  "390x667-22": [66, 125, 258, 340],
  "390x667-40": [66, 125, 258, 333],
  "360x600-8": [51, 95, 258, 340],
  "360x600-22": [51, 95, 258, 340],
  "360x600-40": [51, 95, 258, 282],
  "320x568-8": [56, 116, 208, 272],
  "320x568-22": [56, 116, 208, 222],
  "320x568-40": [56, 116, 208, 222],
};
for (const [width, height] of SIZES) {
  for (const n of PEOPLE) {
    test(`s20_scene_is_as_high_as_on_main_with_and_without_the_mailbox__${width}x${height}__${n}_people`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const want = MAIN_TREE[`${width}x${height}-${n}`];
      if (!want) throw new Error("main에서 잰 값이 없다");
      const check = async () => {
        const scene = await sceneOf(page);
        expect(Math.min(...scene.map((r) => r.y))).toBeCloseTo(0, 0);
        expect(Math.max(...scene.map((r) => r.y + r.h))).toBeCloseTo(height, 0);
        const t = await anyTree(page).boundingBox();
        if (!t) throw new Error("트리가 없다");
        [t.x, t.y, t.width, t.height].forEach((v, i) => {
          expect(Math.abs(v - (want[i] ?? -1)), `트리 상자 ${i}`).toBeLessThan(1);
        });
      };
      await openYard(page, { seeds: crowdSeeds(n) });
      await expect(mailbox(page)).toBeVisible();
      await check();
      await openYard(page, { seeds: crowdSeeds(n), closed: true });
      await expectNoMailbox(page);
      await check();
    });
  }
}

for (const look of ["flag", "letter"] as const) {
  test(`s20_mailbox_stays_above_the_safe_area_of_the_phone__${look}`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "안전 영역은 CDP로만 만든다");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { bottom: 34 },
    });
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      const y = await openYard(
        page,
        look === "letter" ? { seeds: withMine() } : {},
      );
      await letNoticesPass(page, y);
      await expectMailbox(page, look);
      const m = await measure(page);
      for (const r of [m.me, ...(m.words ? [m.words] : [])])
        expect(r.y + r.h, `${width}x${height}`).toBeLessThanOrEqual(
          height - 34 + 0.5,
        );
    }
  });
}

test.describe("living things", () => {
  test.describe.configure({ timeout: 180_000 });
  for (const [id, o] of [
    ["8_or_fewer_people", BIG],
    ["40_people", STAND],
  ] as const) {
    for (const seed of [1, 2]) {
      test(`s26_rabbit_and_snowball_never_cross_the_mailbox_or_its_words__${id}__seed_${seed}`, async ({
        page,
      }) => {
        await fixRandom(page, seed);
        await openYardFrozen(page, o);
        await page.clock.runFor(8_000);
        await expect(mailbox(page)).toHaveAccessibleName(MAILBOX_NAMES.flag);
        await expect(said(page)).toBeVisible();
        const words = await said(page).boundingBox();
        const box = await mailbox(page).boundingBox();
        if (!words || !box) throw new Error("우체통이나 말의 상자가 없다");
        const zones = [
          ["말", words],
          ["우체통", box],
        ] as const;
        const clip = await viewportClip(page);
        await shot(page, clip, NOTHING, { scale: "css", keep: "mb-base" });
        const hits: string[] = [];
        let drawn = 0;
        for (let t = 0; t <= 45_000; t += 250) {
          await shot(page, clip, only(LIVING), { scale: "css", keep: "mb-now" });
          const r = await drawnInside(page, "mb-now", "mb-base", [
            ...(await forbiddenZones(page, FACE_NAMES)),
            ...zones.map(([why, b]) => ({
              why,
              left: b.x,
              top: b.y,
              right: b.x + b.width,
              bottom: b.y + b.height,
            })),
          ]);
          if (r.drawn > 0) drawn += 1;
          if (r.inside > 0) hits.push(`t=${t}ms ${r.inside}px (${r.first})`);
          await page.clock.runFor(250);
        }
        expect(hits).toEqual([]);
        expect(drawn, "재는 동안 그린 것이 있다").toBeGreaterThan(0);
      });
    }
  }
});
