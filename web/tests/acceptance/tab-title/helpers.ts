// 세 탭 제목 한 자리(이슈 #478) 인수 테스트의 잣대. 명세: docs/design/system.md "4-1. 탭 첫 화면의 제목 자리".
// 셀렉터는 역할·접근 이름·글만 쓴다. 구현의 클래스·부품 이름(TabHead 등)은 보지 않는다. 화면에 놓인 h1 상자와 계산된 글자 값만 잰다.
import { expect, type Locator, type Page } from "@playwright/test";
import {
  installApi,
  codeOf,
  DAY,
  seasonIn,
  type FakeApi,
  type SeasonSeed,
} from "../flow-14/fake-api";

/** 4-1 "테스트가 재는 값"의 허용 오차(±1px) */
export const TOL = 1;

/** 4-1 표: 머리 높이 56, 제목 y 14.25, 높이 27.5(22 × 1.25), x = 칸 왼쪽 + 20 */
export const HEAD_HEIGHT = 56;
export const TITLE_Y = 14.25;
export const TITLE_HEIGHT = 27.5;
export const TITLE_FONT_SIZE = 22;
export const TITLE_FONT_WEIGHT = 400;
export const PAD = 20;

export const TABS = [
  { name: "시즌", path: "/seasons" },
  { name: "다이어리", path: "/diary" },
  { name: "더보기", path: "/more" },
] as const;
export type TabName = (typeof TABS)[number]["name"];

export const SEASONS: SeasonSeed[] = [
  seasonIn("우리들의 크리스마스", codeOf(0), 3 * DAY, true),
  seasonIn("가을 독서 모임", codeOf(1), 9 * DAY, false),
];

/**
 * 세 탭을 모두 열 수 있는 가짜 API. 시즌 탭·더보기는 흐름 14 가짜(GET /seasons, /auth/me, /me/profile, /me/nickname)를 그대로 쓰고,
 * 다이어리만 계약 모양(diary.md GET /me/diary: {seasons, next_cursor})의 빈 목록을 더한다.
 */
export async function installTabsApi(
  page: Page,
  seasons: SeasonSeed[] = SEASONS,
): Promise<FakeApi> {
  const api = await installApi(page, { pages: [seasons] });
  api.on("GET /me/diary", () => ({
    status: 200,
    body: { seasons: [], next_cursor: null },
  }));
  return api;
}

/** 아래 탭 막대(navigation 안 "시즌" 링크가 있는 것) */
export const tabBar = (p: Page) =>
  p
    .getByRole("navigation")
    .filter({ has: p.getByRole("link", { name: "시즌", exact: true }) });

export const tabLink = (p: Page, name: TabName) =>
  tabBar(p).getByRole("link", { name, exact: true });

/** 화면의 제목: 보이는 h1(heading level 1) 하나 */
export const title = (p: Page): Locator => p.getByRole("heading", { level: 1 });

export interface TitleMetrics {
  x: number;
  y: number;
  height: number;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  color: string;
  textShadow: string;
}

/** 제목 h1의 화면 위 상자(뷰포트 기준)와 계산된 글자 값. 글꼴이 다 불러와진 뒤 잰다 */
export async function measureTitle(page: Page): Promise<TitleMetrics> {
  await expect(title(page)).toHaveCount(1);
  await expect(title(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return title(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: r.left,
      y: r.top,
      height: r.height,
      fontSize: parseFloat(cs.fontSize),
      fontWeight: Number(cs.fontWeight),
      fontFamily: cs.fontFamily,
      color: cs.color,
      textShadow: cs.textShadow,
    };
  });
}

/** 제목이 움직이지 않을 때까지(두 번 잰 값이 같을 때) 기다렸다가 잰다. 화면 전환 애니메이션을 넘긴다 */
export async function settledTitle(page: Page): Promise<TitleMetrics> {
  let last: TitleMetrics | null = null;
  let out: TitleMetrics | null = null;
  await expect
    .poll(
      async () => {
        const m = await measureTitle(page);
        const same =
          last !== null &&
          Math.abs(last.x - m.x) < 0.01 &&
          Math.abs(last.y - m.y) < 0.01 &&
          Math.abs(last.height - m.height) < 0.01;
        last = m;
        if (same) out = m;
        return same;
      },
      { timeout: 5_000, intervals: [100, 150, 250] },
    )
    .toBe(true);
  if (!out) throw new Error("제목을 재지 못했다");
  return out;
}

export function describeMetrics(m: TitleMetrics): string {
  return `x ${m.x.toFixed(2)} y ${m.y.toFixed(2)} 높이 ${m.height.toFixed(2)} 글자 ${m.fontSize}px/${m.fontWeight}`;
}

/** 4-1 "테스트가 재는 값" 1: y 14.25, 높이 27.5, 22px, 400, x = 칸 왼쪽 + 20 */
export function expectAtTheSharedSpot(
  m: TitleMetrics,
  where: string,
  columnX: number,
): void {
  const d = `${where}: ${describeMetrics(m)}`;
  expect(Math.abs(m.y - TITLE_Y), `${d} / y ${TITLE_Y}`).toBeLessThanOrEqual(
    TOL,
  );
  expect(
    Math.abs(m.height - TITLE_HEIGHT),
    `${d} / 높이 ${TITLE_HEIGHT}`,
  ).toBeLessThanOrEqual(TOL);
  expect(
    Math.abs(m.x - (columnX + PAD)),
    `${d} / x ${columnX + PAD}`,
  ).toBeLessThanOrEqual(TOL);
  expect(m.fontSize, d).toBe(TITLE_FONT_SIZE);
  expect(m.fontWeight, d).toBe(TITLE_FONT_WEIGHT);
}

/** 화면 위 머리 띠(0–56) 안에 보이는 버튼·링크(크기 1px 넘는 것). 아래 탭 막대는 뺀다 */
export async function controlsInHeadBand(page: Page): Promise<string[]> {
  return page.evaluate((head) => {
    const out: string[] = [];
    const nav = Array.from(document.querySelectorAll("nav"));
    const els = document.querySelectorAll(
      "button, a[href], [role=button], [role=link]",
    );
    for (const el of Array.from(els)) {
      if (nav.some((n) => n.contains(el))) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility !== "visible" || cs.display === "none") continue;
      if (r.bottom <= 0 || r.top >= head) continue;
      const name =
        el.getAttribute("aria-label") ||
        (el as HTMLElement).innerText?.trim().slice(0, 24) ||
        "";
      out.push(
        `<${el.tagName.toLowerCase()} "${name}"> y ${r.top.toFixed(1)}~${r.bottom.toFixed(1)}`,
      );
    }
    return out;
  }, HEAD_HEIGHT);
}

/** 시즌 탭 두 버튼(링크나 버튼) */
export const seasonTabAction = (p: Page, name: string) =>
  p
    .getByRole("button", { name, exact: true })
    .or(p.getByRole("link", { name, exact: true }));
