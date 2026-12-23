// #714 1: 공개일 연출의 사람은 앞줄 가운데부터 선다. 나 먼저(docs/design/flows/06-reveal.md "연출의 사람 자리와 '나' 표 (12-22 #714)").
// 대표 원문(12-22, 0.10.0 실기기): "사람 배치도 가운데부터 되게끔 수정해." 본 화면: 사람 둘이 화면 왼쪽 끝에 세로로 섰다.
// 차례는 공개 전 마당과 같은 waitingSeatOrder(W)(../seats-center/order-rule.ts가 옮긴 기준 모델).
// 연출 사람은 aria-hidden이다. 4단계(안내)에서 시계를 멈추고 층을 하나씩 숨겨 찍어 그린 그림으로 잰다(README "테스트 방식과 가정").
// 31명 이상 공개 후 마당은 눈길 사람이 닉네임 버튼이라 버튼 자리로 잰다.
import { expect, test, type Page } from "@playwright/test";
import { ME, SEEN_AT, installApi } from "../flow-03/fake-api";
import { myOrnament, openYard } from "../flow-03/helpers";
import {
  CROWD,
  advance,
  askStatus,
  crowdSeeds,
  crowdSign,
  freeze,
  myLightButton,
  openRevealing,
  revealScene,
  stepUntil,
} from "../flow-03-reveal/helpers";
import { FRONT_ORDER, frontCount } from "../seats-center/order-rule";
import {
  ME_FIGURE,
  fmtBox,
  measureRevealLayers,
  toCss,
  type CssBox,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 장면 가운데와 앞줄 가운데의 허용 차이(px): 연출 한 칸(배율 4–7) + 반올림 */
const CENTER_TOL = 8;
/**
 * 사람 그림의 가로 칸 수 가장 작은 값: 테두리까지 8–9칸(#714 구현 보고, 공개 전 마당과 같은 그림).
 * 잰 그림 폭 / 8 ≥ 한 장면 칸. 이웃과 테두리 한 칸 겹침을 받는 한도로 쓴다
 */
const FIGURE_CELLS_MIN = 8;
/** 같은 줄로 보는 발끝 차이(px) */
const SAME_ROW = 1;

/** 주인 없는 시즌에 나 + 다른 사람 n−1명, 연출을 처음 본다. 4단계(안내)에서 시계를 멈춘 채로 둔다 */
async function stopAtAsk(page: Page, n: number): Promise<void> {
  await installApi(page, {
    owner: null,
    seeds: crowdSeeds(n),
    revealSeenAt: null,
  });
  await openRevealing(page);
  await freeze(page);
  expect(
    await stepUntil(page, askStatus(page), 10_000),
    "4단계 안내",
  ).not.toBeNull();
  await expect(myLightButton(page)).toBeVisible();
  // 안내가 나타나는 동안의 움직임(페이지 시계)을 끝낸다. 5초 규칙 안이다
  await advance(page, 400);
  await expect(askStatus(page)).toBeVisible();
}

async function sceneCenterX(page: Page): Promise<number> {
  const b = await revealScene(page).boundingBox();
  const vp = page.viewportSize();
  if (!b || !vp) throw new Error("장면 상자를 못 잼");
  const left = Math.max(0, b.x);
  const right = Math.min(vp.width, b.x + b.width);
  return (left + right) / 2;
}

interface People {
  me: CssBox;
  others: CssBox[];
}

async function measurePeople(page: Page): Promise<People> {
  const m = await measureRevealLayers(page, revealScene(page));
  expect(m.counts.me, `${ME_FIGURE} 요소`).toBeGreaterThan(0);
  expect(m.me.box, "내 사람 그림 픽셀").not.toBeNull();
  const me = m.me.box;
  if (!me) throw new Error("내 사람 그림이 없다");
  const others = m.others.blobs.map((b) => toCss(b, m.clip, m.dpr));
  if (m.counts.others === 0 && others.length > 0)
    throw new Error("다른 사람 층 표시 없이 픽셀이 바뀌었다");
  return { me: toCss(me, m.clip, m.dpr), others };
}

function widthOf(page: Page): number {
  const v = page.viewportSize();
  if (!v) throw new Error("뷰포트를 모름");
  return v.width;
}

function cases(): void {
  test("alone_in_the_reveal_i_stand_at_the_front_row_center_not_at_the_left_edge", async ({
    page,
  }) => {
    await stopAtAsk(page, 1);
    const { me, others } = await measurePeople(page);
    expect(others, "다른 사람 없음").toEqual([]);
    const center = await sceneCenterX(page);
    const w = widthOf(page);
    // 앞줄 가운데(가운데가 둘이면 왼쪽): 가운데에서 반 칸 안. 왼쪽 끝 바깥 자리(앞 판 자리 8)가 아니다
    expect(
      Math.abs(me.cx - center),
      `나 ${fmtBox(me)}, 장면 가운데 ${center.toFixed(1)}`,
    ).toBeLessThanOrEqual(w * 0.12 + CENTER_TOL);
    expect(me.left, "왼쪽 끝 바깥이 아니다").toBeGreaterThan(w * 0.25);
    expect(me.cx, "가운데 또는 가운데 왼쪽").toBeLessThanOrEqual(
      center + CENTER_TOL,
    );
  });

  test("two_people_stand_side_by_side_in_the_front_row_under_the_tree_with_me_on_the_first_center_seat", async ({
    page,
  }) => {
    await stopAtAsk(page, 2);
    const { me, others } = await measurePeople(page);
    expect(others, "다른 사람 하나").toHaveLength(1);
    const other = others[0] as CssBox;
    const w = widthOf(page);
    const nF = frontCount(w) as 6 | 7 | 8;
    const [mySeat, nextSeat] = FRONT_ORDER[nF] as [number, number];
    const center = await sceneCenterX(page);
    const msg = `폭 ${w} 앞줄 ${nF}: 나 ${fmtBox(me)} / 다른 사람 ${fmtBox(other)} / 장면 가운데 ${center.toFixed(1)}`;
    // 둘 다 앞줄: 발끝이 같은 높이(앞 판은 세로로 섰다)
    expect(
      Math.abs(me.bottom - other.bottom),
      `같은 줄. ${msg}`,
    ).toBeLessThanOrEqual(SAME_ROW);
    // 나란히: 옆에 선다. 앞줄 자리 간격은 공개 전 마당(#95 fitRow)과 같은 45px이고 그림은 테두리까지 8–9칸이라
    // 이웃과 테두리 한 칸이 겹친다(공개 전 마당에 이미 있는 모양, PM 12-22). 그래서 한 장면 칸까지 겹침을 받는다.
    // 공개 전 마당 인수 시험은 canvas 안 그림 겹침을 보지 않는다(../visible.ts 머리말).
    const [l, r] = me.cx < other.cx ? [me, other] : [other, me];
    // 한 장면 칸 = 잰 그림 폭 / 8(배율마다 다르다). 기기 픽셀 반올림 0.5px
    const cell =
      Math.max(l.right - l.left, r.right - r.left) / FIGURE_CELLS_MIN;
    expect(
      l.right,
      `나란히(한 칸 ${cell.toFixed(2)}px까지 겹침). ${msg}`,
    ).toBeLessThanOrEqual(r.left + cell + 0.5);
    // 반례: 한 칸 넘게 겹치거나 포개 서지 않는다(가운데 사이가 그림 폭의 반보다 넓다)
    expect(r.cx - l.cx, `포개 서지 않음. ${msg}`).toBeGreaterThan(
      Math.max(l.right - l.left, r.right - r.left) / 2,
    );
    // 자리 차례: 나 = 차례 첫 자리, 다른 사람 = 둘째 자리. 자리 번호가 크면 오른쪽
    if (nextSeat > mySeat)
      expect(other.cx, `다른 사람은 오른쪽. ${msg}`).toBeGreaterThan(me.cx);
    else expect(other.cx, `다른 사람은 왼쪽. ${msg}`).toBeLessThan(me.cx);
    // 트리 아래 가운데: 앞줄 가운데가 둘이면(nF 짝수) 둘의 가운데가, 하나면(nF 7) 내가 장면 가운데
    const mid = nF % 2 === 0 ? (me.cx + other.cx) / 2 : me.cx;
    expect(Math.abs(mid - center), `가운데부터. ${msg}`).toBeLessThanOrEqual(
      CENTER_TOL,
    );
  });

  test("three_people_fill_the_front_row_from_the_center_outward", async ({
    page,
  }) => {
    await stopAtAsk(page, 3);
    const { me, others } = await measurePeople(page);
    expect(others, "다른 사람 둘").toHaveLength(2);
    const all = [me, ...others].sort((a, b) => a.cx - b.cx);
    const bottoms = all.map((p) => p.bottom);
    expect(
      Math.max(...bottoms) - Math.min(...bottoms),
      `셋 다 앞줄: ${all.map(fmtBox).join(" / ")}`,
    ).toBeLessThanOrEqual(SAME_ROW);
    // 가운데 셋 자리: 이웃끼리 간격이 같다(빈자리 없이 붙어 선다)
    const [a, b, c] = all as [CssBox, CssBox, CssBox];
    expect(
      Math.abs(b.cx - a.cx - (c.cx - b.cx)),
      `붙어 선다: ${all.map((p) => p.cx.toFixed(1)).join(", ")}`,
    ).toBeLessThanOrEqual(CENTER_TOL);
    const center = await sceneCenterX(page);
    expect(
      Math.abs(b.cx - center),
      `가운데 사람이 장면 가운데(반 칸 안): ${b.cx.toFixed(1)} / ${center.toFixed(1)}`,
    ).toBeLessThanOrEqual((c.cx - b.cx) / 2 + CENTER_TOL);
    // 나는 차례 첫 자리: 앞줄 가운데(nF 7) 또는 가운데 왼쪽(nF 6·8). 셋 가운데 맨 오른쪽이 아니다
    expect(me.cx, "나는 맨 오른쪽이 아니다").toBeLessThan(c.cx);
  });
}

test.describe("reveal seats fill from the center, project width", () => {
  cases();
});

test.describe("reveal seats fill from the center at 320x568", () => {
  test.use({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2 });
  test.beforeEach(() => {
    test.skip(
      test.info().project.name !== "chromium-390",
      "화면 크기를 직접 정한 묶음은 chromium-390 프로젝트에서 한 번만 돈다",
    );
  });
  cases();
});

// ---------------------------------------------------------------- 31명 이상 공개 후 마당(눈길 여덟)

const STAND_NAMES = new RegExp(`^(${[...CROWD].join("|")}|${ME}\\s*\\(나\\))$`);

test.describe("thirty one or more: my standing seat is next to the sign in the front row", () => {
  test("with_forty_people_i_stand_in_the_front_row_right_next_to_the_sign", async ({
    page,
  }) => {
    // flows 06 "31명 이상(눈길 여덟 + 팻말)": 팻말 자리를 뺀 waitingSeatOrder 차례, 나 먼저 → 팻말 바로 옆 앞줄.
    // 공개 후 마당 31명 이상도 같은 차례("공개 후 마당 31명 이상" 줄)
    await installApi(page, {
      owner: null,
      seeds: crowdSeeds(40),
      revealSeenAt: SEEN_AT,
    });
    await openYard(page);
    await expect(crowdSign(page)).toBeVisible();
    const standing = page.getByRole("button", { name: STAND_NAMES });
    await expect(standing).toHaveCount(8);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    const mineBox = await myOrnament(page, ME).boundingBox();
    if (!mineBox) throw new Error("내 눈길 사람 상자를 못 잼");
    const center = (r: {
      x: number;
      y: number;
      width: number;
      height: number;
    }) => ({
      x: r.x + r.width / 2,
      bottom: r.y + r.height,
    });
    const boxes: { me: boolean; x: number; bottom: number }[] = [];
    for (const b of await standing.all()) {
      const r = await b.boundingBox();
      if (!r) throw new Error("눈길 사람 상자를 못 잼");
      const same =
        Math.abs(r.x - mineBox.x) < 0.5 && Math.abs(r.y - mineBox.y) < 0.5;
      boxes.push({ me: same, ...center(r) });
    }
    expect(
      boxes.filter((b) => b.me),
      "눈길 여덟 안에 나",
    ).toHaveLength(1);
    const sign = await crowdSign(page).boundingBox();
    if (!sign) throw new Error("팻말 상자를 못 잼");
    const signX = sign.x + sign.width / 2;
    const front = Math.max(...boxes.map((b) => b.bottom));
    const mine = boxes.find((b) => b.me);
    if (!mine) throw new Error("내 눈길 사람이 없다");
    expect(front - mine.bottom, "나는 앞줄").toBeLessThanOrEqual(1.5);
    const row = boxes
      .filter((b) => front - b.bottom <= 1.5)
      .map((b) => ({ x: b.x, me: b.me, sign: false }));
    row.push({ x: signX, me: false, sign: true });
    row.sort((a, b) => a.x - b.x);
    const i = row.findIndex((r) => r.me);
    const j = row.findIndex((r) => r.sign);
    expect(
      Math.abs(i - j),
      `앞줄 차례(왼쪽부터): ${row.map((r) => (r.sign ? "팻말" : r.me ? "나" : "·")).join(" ")}`,
    ).toBe(1);
  });
});
