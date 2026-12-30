// 줄의 자리와 크기(#871 10-9 "낮은 화면", "31명 이상", "질문이 길다", "안내·둘러보기 말풍선", 10-10 문장 6, 7).
// 정한 값만 본다: 겹치지 않음, 누르는 자리 48px, 두 줄(높이 600 이하는 한 줄). 줄의 높이나 여백은 단언하지 않는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ME, fifteenSeeds } from "../flow-03/fake-api";
import {
  HINT_OWNER,
  YARD_PATH,
  anyTree,
  nameTag,
  readTree,
} from "../flow-03/helpers";
import { CROWD, crowdSeeds, crowdSign } from "../flow-03-reveal/helpers";
import { leaveIn, paper } from "../my-answer/helpers";
import {
  OWNER_WITHOUT_ANSWER,
  setSeason,
  type YardOptions,
} from "../past-season-yard-293/helpers";
import {
  openGuestReadSheet,
  openLoginFromLink,
  phoneLoginInSheet,
} from "../read-sheet-login/helpers";
import { expectReallyVisible } from "../visible";
import { whenStill } from "../when-still";
import { freezeClock } from "../yard-loading/helpers";
import { AFTER, expectBubble, gotItButton, nextButton, tour } from "../yard-tour/helpers";
import {
  DRAFT,
  LETTER,
  enter,
  expectSameBox,
  install,
  letNoticesPass,
  line,
  lookOf,
  openYard,
  setLetters,
  type Look,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SIZES = [
  [390, 844],
  [390, 667],
  [360, 640],
  [320, 568],
] as const;
/** 소수점 자리 레이아웃에서 48px가 47.99…로 읽히는 것만 받는다(flow-03 yard와 같다) */
const TAP_MIN = 48 - 0.01;
/** 200자 질문 */
const LONG = "읽고 나서 가장 오래 남은 문장을 천천히 적어 볼까요 "
  .repeat(8)
  .slice(0, 199)
  .trimEnd()
  .padEnd(199, "요")
  .concat("?");

const SEASONS: readonly [string, YardOptions, readonly string[]][] = [
  [
    "fifteen_people",
    { seeds: fifteenSeeds(), owner: null },
    [...new Set(fifteenSeeds().map((s) => s.by))],
  ],
  ["thirty_one_and_more", { seeds: crowdSeeds(40) }, [ME, ...CROWD]],
];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;

/** 줄, 트리의 가운데를 덮는가, 줄과 겹치는 다른 누르는 것(트리 빼고) */
async function measure(page: Page, question: string) {
  const tree = await anyTree(page).elementHandle();
  return whenStill(
    line(page, question),
    (el, treeEl) => {
      const rect = (n: Element) => {
        const r = n.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const me = rect(el);
      const t = rect(treeEl);
      const cx = t.x + t.w / 2;
      const cy = t.y + t.h / 2;
      const covered = Array.from(
        document.querySelectorAll('button, a[href], [role="button"]'),
      )
        .filter((n) => n !== el && n !== treeEl && !el.contains(n))
        .filter((n) => n.checkVisibility({ visibilityProperty: true }))
        .map((n) => ({
          name: n.getAttribute("aria-label") ?? n.textContent.trim(),
          ...rect(n),
        }))
        .filter(
          (r) =>
            r.w > 2 &&
            r.h > 2 &&
            Math.min(me.x + me.w, r.x + r.w) - Math.max(me.x, r.x) > 0.5 &&
            Math.min(me.y + me.h, r.y + r.h) - Math.max(me.y, r.y) > 0.5,
        )
        .map((r) => r.name);
      return {
        me,
        coversTreeCentre:
          me.x < cx && cx < me.x + me.w && me.y < cy && cy < me.y + me.h,
        covered,
        view: { w: innerWidth, h: innerHeight },
      };
    },
    tree as unknown as Element,
  );
}

async function expectGoodPlace(
  page: Page,
  question: string = LETTER,
  o: { mayScroll?: boolean } = {},
): Promise<Rect> {
  await expect(line(page, question)).toBeVisible();
  const m = await measure(page, question);
  expect(m.me.w).toBeGreaterThanOrEqual(TAP_MIN);
  expect(m.me.h).toBeGreaterThanOrEqual(TAP_MIN);
  expect(m.me.x).toBeGreaterThanOrEqual(-0.5);
  expect(m.me.y).toBeGreaterThanOrEqual(-0.5);
  expect(m.me.x + m.me.w).toBeLessThanOrEqual(m.view.w + 0.5);
  if (!o.mayScroll)
    expect(m.me.y + m.me.h, "내리지 않아도 다 보인다").toBeLessThanOrEqual(
      m.view.h + 0.5,
    );
  expect(m.coversTreeCentre, "줄이 트리의 가운데를 덮는다").toBe(false);
  expect(m.covered, "줄이 덮은 단추").toEqual([]);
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
/** 줄 안에서 가장 큰 글씨 */
const biggestText = (l: Locator) =>
  l.evaluate((el) =>
    Math.max(
      ...[el, ...Array.from(el.querySelectorAll("*"))].map((n) =>
        parseFloat(getComputedStyle(n).fontSize),
      ),
    ),
  );

/** 이 사람들의 이름표를 하나씩 띄워 줄과 겹치는 이름을 모은다 */
async function tagsUnderLine(
  page: Page,
  names: readonly string[],
  me: Rect,
): Promise<{ shown: number; under: string[] }> {
  const under: string[] = [];
  let shown = 0;
  for (const name of names) {
    const face = page.getByRole("button", {
      name: new RegExp(`^${name}\\s*(\\(나\\))?$`),
    });
    if ((await face.count()) === 0) continue;
    // 앞 이름표가 다음 얼굴 위에 있을 수 있어 요소에 직접 보낸다(flow-03 yard와 같다)
    await face.dispatchEvent("click");
    const tag = nameTag(page, name);
    await expect(tag).toBeVisible();
    shown += 1;
    const box = await whenStill(tag, (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    if (overlap(box, me)) under.push(name);
  }
  return { shown, under };
}

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const [id, o, names] of SEASONS) {
      test(`s06_line_covers_no_tree_centre_face_or_name_tag_and_is_48px__${id}`, async ({
        page,
      }) => {
        const y = await openYard(page, o);
        await letNoticesPass(page, y);
        const me = await expectGoodPlace(page);
        await expectReallyVisible(line(page), { minVisibleShare: 0.99 });
        if (id === "thirty_one_and_more")
          await expect(crowdSign(page)).toBeVisible();
        const tags = await tagsUnderLine(page, names, me);
        expect(tags.shown).toBeGreaterThanOrEqual(
          id === "fifteen_people" ? 15 : 6,
        );
        expect(tags.under, "줄이 덮은 이름표").toEqual([]);
        expectSameBox((await lookOf(page)).box, me);
      });
    }

    test("s06_a_200_character_question_is_cut_and_the_name_has_all_of_it", async ({
      page,
    }) => {
      expect([...LONG]).toHaveLength(200);
      const y = await install(page, { seeds: fifteenSeeds(), owner: null });
      setLetters(y.api, [LONG]);
      await enter(page, y);
      await letNoticesPass(page, y);
      await expect(line(page, LONG)).toHaveCount(1);
      const rows = await whenStill(line(page, LONG), (el) => {
        // 질문 글이 든 글 조각의 줄 가운데, 잘리지 않고 반 넘게 보이는 것
        const tops = new Set<number>();
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (!(n.textContent ?? "").includes("읽고 나서")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of Array.from(range.getClientRects())) {
            let top = r.top;
            let bottom = r.bottom;
            for (
              let p = n.parentElement;
              p && el.contains(p);
              p = p.parentElement
            ) {
              if (p !== el && getComputedStyle(p).overflowY === "visible")
                continue;
              const b = p.getBoundingClientRect();
              top = Math.max(top, b.top);
              bottom = Math.min(bottom, b.bottom);
            }
            if (r.width > 1 && bottom - top > r.height / 2)
              tops.add(Math.round(r.top));
          }
        }
        return tops.size;
      });
      expect(rows).toBeGreaterThanOrEqual(1);
      expect(rows).toBeLessThanOrEqual(height <= 600 ? 1 : 2);
      const me = await line(page, LONG).boundingBox();
      if (!me) throw new Error("줄의 상자가 없다");
      expect(me.height).toBeGreaterThanOrEqual(TAP_MIN);
      expect(me.y + me.height).toBeLessThanOrEqual(height + 0.5);
      for (const name of new Set(fifteenSeeds().map((s) => s.by))) {
        const face = await page
          .getByRole("button", { name: new RegExp(`^${name}\\s*(\\(나\\))?$`) })
          .boundingBox();
        if (!face) throw new Error(`${name}의 얼굴이 없다`);
        expect(
          overlap(
            { x: face.x, y: face.y, w: face.width, h: face.height },
            { x: me.x, y: me.y, w: me.width, h: me.height },
          ),
          name,
        ).toBe(false);
      }
    });

    for (const [id, o, names] of SEASONS) {
      for (const [length, question] of [
        ["short_question", LETTER],
        ["200_characters", LONG],
      ] as const) {
        test(`s06_with_text_at_200_percent_the_line_covers_no_face__${id}__${length}`, async ({
          page,
        }) => {
          const y = await install(page, o);
          setLetters(y.api, [question]);
          await enter(page, y);
          await letNoticesPass(page, y);
          const before = await biggestText(line(page, question));
          await doubleText(page);
          expect(await biggestText(line(page, question))).toBeCloseTo(
            before * 2,
            1,
          );
          // 얼굴이 실제로 있어야 "가리지 않는다"가 뜻이 있다
          const faces = page.getByRole("button", {
            name: new RegExp(`^(${names.join("|")})\\s*(\\(나\\))?$`),
          });
          expect(await faces.count()).toBeGreaterThanOrEqual(
            id === "fifteen_people" ? 15 : 6,
          );
          await expectGoodPlace(page, question, { mayScroll: true });
        });
      }
    }

    test("s07_line_keeps_its_place_under_the_tour_bubbles", async ({ page }) => {
      const y = await install(page, { tourSeen: false });
      await page.goto(YARD_PATH);
      await expectBubble(page, AFTER.treeReader);
      const first = await apart(page, tour(page).getByText(AFTER.treeReader));
      await nextButton(page).click();
      await expectBubble(page, AFTER.faceReader);
      const second = await apart(page, tour(page).getByText(AFTER.faceReader));
      await gotItButton(page).click();
      await expect(tour(page)).toHaveCount(0);
      await letNoticesPass(page, y);
      const after = await lookOf(page);
      expectSameBox(first, after.box);
      expectSameBox(second, after.box);
    });

    test("s07_line_keeps_its_place_under_the_first_entry_notice", async ({
      page,
    }) => {
      // 답 없는 시즌 주인에게는 들어올 때마다 안내가 뜬다(07 "마당 구성" 표)
      const y = await install(page, OWNER_WITHOUT_ANSWER);
      await page.goto(YARD_PATH);
      const notice = page.getByRole("status").filter({ hasText: HINT_OWNER });
      await expect(notice).toBeVisible();
      await freezeClock(page);
      const during = await apart(page, notice);
      await page.clock.resume();
      await letNoticesPass(page, y);
      await expect(notice).toHaveCount(0);
      expectSameBox(during, (await lookOf(page)).box);
    });
  });
}

/** 말풍선(칠한 상자와 그 안의 단추)과 줄이 겹치지 않는다. 줄의 자리를 돌려준다 */
async function apart(page: Page, text: Locator): Promise<Look["box"]> {
  await expect(readTree(page)).toBeVisible();
  await expect(line(page)).toBeVisible();
  const handle = await line(page).elementHandle();
  const m = await whenStill(
    text,
    (el, lineEl) => {
      const rect = (n: Element) => {
        const r = n.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const painted = (n: Element) => {
        const s = getComputedStyle(n);
        return (
          !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) ||
          s.backgroundImage !== "none" ||
          s.borderTopWidth !== "0px"
        );
      };
      // 글에서 위로 올라가며 칠한 상자를 찾는다. 화면만 한 상자는 말풍선이 아니다
      let bubble: Element = el;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const r = rect(n);
        if (r.w * r.h > innerWidth * innerHeight * 0.6) break;
        if (painted(n)) bubble = n;
      }
      return { bubble: rect(bubble), me: rect(lineEl) };
    },
    handle as unknown as Element,
  );
  expect(m.bubble.w).toBeGreaterThan(0);
  expect(overlap(m.bubble, m.me), "말풍선과 줄이 겹치지 않는다").toBe(false);
  return m.me;
}

/** 장면: 트리 버튼을 담은 상자 가운데 큰 그림(canvas·svg·img)이 든 가장 가까운 것. 그 그림들의 보이는 자리를 돌려준다 */
async function sceneOf(page: Page): Promise<Rect[]> {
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

for (const [width, height] of [
  [390, 844],
  [360, 600],
  [320, 568],
] as const) {
  test(`s20_scene_keeps_the_whole_height_without_the_line__${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openYard(page, { closed: true });
    const scene = await sceneOf(page);
    expect(Math.max(...scene.map((r) => r.y + r.h))).toBeGreaterThanOrEqual(
      height - 0.5,
    );
  });

  for (const [n, id, question] of [
    [8, "8_people", LETTER],
    [40, "40_people", LETTER],
    [40, "40_people_long_question", LONG],
  ] as const) {
    test(`s20_line_is_below_the_scene_and_never_over_it__${width}x${height}__${id}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const y = await install(page, { seeds: crowdSeeds(n) });
      setLetters(y.api, [question]);
      await enter(page, y);
      const early = await sceneOf(page);
      await letNoticesPass(page, y);
      const me = await expectGoodPlace(page, question);
      const scene = await sceneOf(page);
      for (const r of [...early, ...scene]) {
        expect(overlap(r, me), "줄과 장면이 겹친다").toBe(false);
        expect(r.y + r.h, "줄은 장면 아래다").toBeLessThanOrEqual(me.y + 0.5);
      }
      // 장면이 줄어도 그 안의 사람과 팻말은 잘리지 않는다
      const bottom = Math.max(...scene.map((r) => r.y + r.h));
      const inside = [
        ...[ME, ...CROWD].map((name) =>
          page.getByRole("button", {
            name: new RegExp(`^${name}\\s*(\\(나\\))?$`),
          }),
        ),
        ...(n === 40 ? [crowdSign(page)] : []),
      ];
      let seen = 0;
      for (const l of inside) {
        if ((await l.count()) === 0) continue;
        const b = await l.boundingBox();
        if (!b) throw new Error("사람이나 팻말의 상자가 없다");
        seen += 1;
        expect(b.y + b.height).toBeLessThanOrEqual(bottom + 0.5);
      }
      expect(seen).toBeGreaterThanOrEqual(n === 40 ? 7 : 8);
    });
  }
}

const bottomOf = async (page: Page) =>
  Math.max(...(await sceneOf(page)).map((r) => r.y + r.h));

test("s20_scene_takes_the_whole_height_back_when_the_line_goes_away_while_the_yard_is_open", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const y = await openYard(page);
  expect(await bottomOf(page)).toBeLessThan(844 - 48);
  setSeason(y.api, { closed: true });
  await line(page).click();
  await paper(page).fill(DRAFT);
  await leaveIn(page).click();
  await expect(page.locator("textarea")).toHaveCount(0);
  await expect(line(page)).toHaveCount(0);
  await expect.poll(() => bottomOf(page)).toBeGreaterThanOrEqual(844 - 0.5);
});

test("s20_scene_makes_room_when_the_line_comes_while_the_yard_is_open", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, { loggedIn: false });
  await openGuestReadSheet(page);
  expect(await bottomOf(page)).toBeGreaterThanOrEqual(844 - 0.5);
  await openLoginFromLink(page);
  await phoneLoginInSheet(page);
  await expect(line(page)).toBeVisible();
  await expect
    .poll(async () => {
      const me = await line(page).boundingBox();
      return me !== null && (await bottomOf(page)) <= me.y + 0.5;
    })
    .toBe(true);
});

test("s20_line_stays_above_the_safe_area_of_the_phone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "안전 영역은 CDP로만 만든다");
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { bottom: 34 },
  });
  await openYard(page);
  const me = await expectGoodPlace(page);
  expect(me.y + me.h).toBeLessThanOrEqual(844 - 34 - 8 + 0.5);
  expect(await bottomOf(page)).toBeLessThanOrEqual(me.y + 0.5);
});
