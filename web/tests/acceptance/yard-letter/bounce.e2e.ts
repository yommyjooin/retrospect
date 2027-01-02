// 우체통의 튕김(#871 10-9 "튕김" 표, 10-10 문장 22, 23, 24).
// 튕김은 되풀이하는 CSS 움직임이다. 도는지 섰는지는 getAnimations()의 playState로, 박자는 움직임의 시각을 직접 옮겨 본다.
// CSS 움직임은 page.clock을 따르지 않는다. 그래서 시간을 기다리지 않는다. 그림의 모양은 보지 않는다.
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { pauseButton, playButton } from "../feedback-714-scene/helpers";
import { YARD_PATH, closeReadSheet, openReadSheet } from "../flow-03/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  expectReadMode,
  leaveIn,
  paper,
  toastExactly,
} from "../my-answer/helpers";
import { AFTER, expectBubble, gotItButton, nextButton } from "../yard-tour/helpers";
import {
  DRAFT,
  LEFT,
  MINE,
  closeBy,
  enter,
  expectBackOnMailbox,
  expectMailbox,
  expectNewWriter,
  expectYardOnly,
  gateList,
  install,
  letNoticesPass,
  mailbox,
  openYard,
  withMine,
  type Yard,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

interface Bounce {
  /** 끝이 없는 움직임마다 지금 상태 */
  states: string[];
  /** 움직임의 시각(ms). 여럿이면 가장 이른 것. 없으면 null */
  at: number | null;
  /** 문서의 시각(ms). 흐른 시간을 잴 때 쓴다 */
  now: number;
}
const bounce = (page: Page): Promise<Bounce> =>
  mailbox(page).evaluate(async (el) => {
    const all = el
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().endTime === Infinity);
    // 막 걸린 멈춤이나 재생이 실제로 들 때까지. 그 앞에서는 시각이 한 프레임 더 간다
    await Promise.all(all.map((a) => a.ready.catch(() => undefined)));
    const times = all.map((a) => Number(a.currentTime ?? 0));
    return {
      states: all.map((a) => a.playState),
      at: times.length === 0 ? null : Math.min(...times),
      now: Number(document.timeline.currentTime),
    };
  });
const expectRunning = (page: Page, why: string) =>
  expect
    .poll(
      async () => {
        const { states } = await bounce(page);
        return states.length > 0 && states.every((x) => x === "running");
      },
      { message: why },
    )
    .toBe(true);
/** 선 상태: 도는 것이 하나도 없다 */
const expectHeld = (page: Page, why: string) =>
  expect
    .poll(async () => (await bounce(page)).states.includes("running"), {
      message: why,
    })
    .toBe(false);
/** 튕김을 이 시각으로 옮긴다. 도는 상태는 바꾸지 않는다 */
const moveTo = (page: Page, ms: number) =>
  mailbox(page).evaluate((el, t) => {
    const all = el
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().endTime === Infinity);
    if (all.length === 0) throw new Error("튕김이 없다");
    for (const a of all) a.currentTime = t;
  }, ms);

interface Hop {
  from: number;
  to: number;
}
/**
 * 움직임의 시각을 0부터 20ms씩 옮기며 우체통 안의 것이 쉬는 모양과 다른 구간을 모은다.
 * 단추와 말의 상자는 늘 같은 자리여야 한다. 움직임을 손으로 멈추므로 이 뒤에는 멈춤 규칙을 보지 않는다
 */
const hopsOf = (page: Page, until: number): Promise<{ hops: Hop[]; moved: string[] }> =>
  mailbox(page).evaluate((el, end) => {
    const all = el
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().endTime === Infinity);
    for (const a of all) a.pause();
    const nodes = [el, ...Array.from(el.querySelectorAll("*"))];
    const words = nodes.filter(
      (n) => n.childElementCount === 0 && n.textContent.trim() !== "",
    );
    const box = (n: Element) => {
      const r = n.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => v.toFixed(2)).join(",");
    };
    const shape = () =>
      nodes
        .map((n) => {
          const s = getComputedStyle(n);
          return [
            box(n),
            // 제자리 변환은 변환이 없는 것과 같다
            s.transform === "matrix(1, 0, 0, 1, 0, 0)" ? "none" : s.transform,
            s.translate,
            s.opacity,
            s.visibility,
            s.backgroundPosition,
          ].join(" ");
        })
        .join("|");
    const still = () => [box(el), ...words.map(box)].join("|");
    const at = (t: number) => {
      for (const a of all) a.currentTime = t;
    };
    at(0);
    const rest = shape();
    const place = still();
    const hops: { from: number; to: number }[] = [];
    const moved: string[] = [];
    let open: number | null = null;
    for (let t = 0; t <= end; t += 20) {
      at(t);
      const off = shape() !== rest;
      if (off && open === null) open = t;
      if (!off && open !== null) {
        hops.push({ from: open, to: t });
        open = null;
      }
      if (still() !== place) moved.push(`${t}ms`);
    }
    return { hops, moved };
  }, until);

/** 깃발의 큰 튕김 안에는 바닥에 닿는 짧은 때가 있다. 1초 안에 이어진 것은 한 번으로 센다 */
function joined(hops: readonly Hop[]): Hop[] {
  const out: Hop[] = [];
  for (const h of hops) {
    const last = out.at(-1);
    if (last && h.from - last.to < 1_000) last.to = h.to;
    else out.push({ ...h });
  }
  return out;
}

const LOOKS = [
  { look: "flag", mine: false, first: 1_000, every: 12_000 },
  { look: "letter", mine: true, first: 12_000, every: 24_000 },
] as const;

async function quiet(page: Page, mine: boolean): Promise<Yard> {
  const y = await openYard(page, mine ? { seeds: withMine() } : {});
  await letNoticesPass(page, y);
  await expectMailbox(page, mine ? "letter" : "flag");
  return y;
}

for (const c of LOOKS) {
  test(`s22_${c.look}_mailbox_bounces_first_after_${c.first / 1000}s_and_then_every_${c.every / 1000}s`, async ({
    page,
  }) => {
    await quiet(page, c.mine);
    await expectRunning(page, "튕김이 돈다");
    const { hops, moved } = await hopsOf(page, c.first + c.every * 2 + 2_000);
    const times = joined(hops);
    expect(times).toHaveLength(3);
    times.forEach((h, i) => {
      expect(
        Math.abs(h.from - (c.first + c.every * i)),
        `${i + 1}번째가 ${h.from}ms`,
      ).toBeLessThanOrEqual(60);
      expect(h.to - h.from, "한 번은 1초보다 짧다").toBeLessThan(1_000);
    });
    expect(moved, "누르는 자리와 말은 움직이지 않는다").toEqual([]);
  });

  test(`s24_pressing_during_a_bounce_opens_the_writer__${c.look}`, async ({
    page,
  }) => {
    await quiet(page, c.mine);
    await expectRunning(page, "튕김이 돈다");
    await moveTo(page, c.first + 20);
    await mailbox(page).click();
    if (c.mine) await expectReadMode(page, MINE);
    else await expectNewWriter(page);
  });

  test(`s23_no_bounce_with_reduced_motion__${c.look}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await quiet(page, c.mine);
    await letFramesPass(page);
    expect((await bounce(page)).states).toEqual([]);
  });
}

test("s22_empty_mailbox_does_not_bounce", async ({ page }) => {
  const y = await install(page);
  gateList(y.api).fail("unavailable");
  await enter(page, y);
  await letNoticesPass(page, y);
  await expectMailbox(page, "empty");
  expect((await bounce(page)).states).toEqual([]);
});

test("s22_flag_waits_for_the_tour_to_close_and_counts_from_there", async ({
  page,
}) => {
  await install(page, { tourSeen: false });
  await page.goto(YARD_PATH);
  await expectBubble(page, AFTER.treeReader);
  await expectMailbox(page, "flag", { hushed: true });
  await expectHeld(page, "첫 말풍선이 떠 있는 동안");
  await nextButton(page).click();
  await expectBubble(page, AFTER.faceReader);
  await letFramesPass(page);
  await expectHeld(page, "둘째 말풍선이 떠 있는 동안");
  const closing = (await bounce(page)).now;
  await gotItButton(page).click();
  await expectMailbox(page, "flag");
  await expectRunning(page, "말이 보이면 돈다");
  const b = await bounce(page);
  expect(b.at, "말이 보인 때부터 센다").toBeLessThanOrEqual(b.now - closing);
});

test("s22_twelve_seconds_start_when_the_answer_is_left", async ({ page }) => {
  await quiet(page, false);
  await expectRunning(page, "튕김이 돈다");
  // 깃발의 시각이 이어지면 곧 튕긴다
  await moveTo(page, 11_500);
  await mailbox(page).click();
  await paper(page).fill(DRAFT);
  const leaving = (await bounce(page)).now;
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expectYardOnly(page);
  await expectMailbox(page, "letter");
  await expectRunning(page, "편지 우체통의 튕김이 돈다");
  const b = await bounce(page);
  expect(b.at).toBeLessThanOrEqual(b.now - leaving);
});

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (h ? "hidden" : "visible"),
    });
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => h,
    });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, hidden);

interface Hold {
  id: string;
  hold: (page: Page) => Promise<void>;
  go: (page: Page) => Promise<void>;
}
const HOLDS: readonly Hold[] = [
  {
    id: "stop_button",
    hold: (page) => pauseButton(page).click(),
    go: (page) => playButton(page).click(),
  },
  {
    id: "read_sheet",
    hold: async (page) => {
      await openReadSheet(page);
    },
    go: (page) => closeReadSheet(page),
  },
  {
    id: "hidden_tab",
    hold: (page) => setHidden(page, true),
    go: (page) => setHidden(page, false),
  },
  {
    id: "writer",
    // 사람의 누름처럼 눌린 모양이 그려진 뒤에 뗀다. 바로 떼면 누르는 동안의 모양이 한 번도 그려지지 않을 수 있다
    hold: async (page) => {
      await mailbox(page).hover();
      await page.mouse.down();
      await letFramesPass(page);
      await page.mouse.up();
    },
    go: async (page) => {
      await closeBy(page, "back");
      await expectBackOnMailbox(page);
    },
  },
];
/** 다음 튕김까지 한참 남은 시각 */
const MIDDLE = 5_000;
for (const c of LOOKS) {
  for (const way of HOLDS) {
    test(`s23_bounce_holds_and_then_goes_on_with_the_time_that_was_left__${way.id}__${c.look}`, async ({
      page,
    }) => {
      const y = await quiet(page, c.mine);
      await expectRunning(page, "튕김이 돈다");
      const start = (await bounce(page)).now;
      await moveTo(page, MIDDLE);
      await way.hold(page);
      await expectHeld(page, "선다");
      const held = await bounce(page);
      await letFramesPass(page);
      expect((await bounce(page)).at, "선 동안 시간이 가지 않는다").toBe(held.at);
      await way.go(page);
      await settle(page, y.tracker);
      await expectRunning(page, "다시 돈다");
      const b = await bounce(page);
      // 다시 세면 5초보다 작고, 선 동안도 셌으면 흐른 시간만큼 크다
      expect(b.at, "남은 시간을 잇는다").toBeGreaterThanOrEqual(MIDDLE);
      expect(b.at).toBeLessThan(MIDDLE + (b.now - start));
    });
  }
}

test("s23_a_stopped_yard_stays_stopped_after_the_writer_closes", async ({
  page,
}) => {
  await quiet(page, false);
  await expectRunning(page, "튕김이 돈다");
  await pauseButton(page).click();
  await expectHeld(page, "정지를 눌렀다");
  await mailbox(page).click();
  await expectNewWriter(page);
  await closeBy(page, "back");
  await expectBackOnMailbox(page);
  await letFramesPass(page);
  await expectHeld(page, "편지지를 닫아도 서 있다");
  await playButton(page).click();
  await expectRunning(page, "재생이면 돈다");
});
