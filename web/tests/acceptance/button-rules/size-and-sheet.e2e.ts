// 5-1 "시트·창 안 48"(강조·보조 같은 높이, 12-22 대표 "시트 단추 쌍 48+48"), 6-0 ⋯ 메뉴 "줄 높이 48",
// 6절 "높이: 내용 맞춤(기본) … 최대 = 화면 높이 − 56". 예외(내용 맞춤이 아닌 시트)는 README "시트 높이 예외"에 적었다.
// 크기는 보이는 면(테두리를 그린 요소)의 높이로 잰다. 허용 오차 ±1px.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  PRIVATE_TITLE,
  Q2,
  ROW_PRIVATE,
  book,
  openActions,
  openDiary,
  yearEnd,
} from "../diary/helpers";
import {
  logoutSheet,
  openLogoutSheet,
  openMoreScreen,
} from "../more-logout/helpers";
import { inviteSheet, shareButton } from "../flow-04/helpers";
import { SCREENS } from "./screens";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  viewport: { width: 390, height: 844 },
});

test.beforeEach(() => {
  test.skip(
    test.info().project.name !== "chromium-390",
    "버튼 규칙 표는 chromium-390에서 돈다",
  );
});

const VH = 844;
const TOL = 1;
/** 내용 맞춤 판의 빈 곳(판 위끝 → 첫 내용, 마지막 내용 → 판 아래끝)의 합 상한: 손잡이 위 8 + 아래 24 + 여유 */
const MAX_EMPTY = 120;

const screen = (id: string) => {
  const s = SCREENS.find((x) => x.id === id);
  if (!s) throw new Error(`화면 표에 ${id}가 없다`);
  return s;
};

/** scope 안의 테두리 있는 단추들의 보이는 면 높이(이름 → 높이). 테두리 1.5px 이상인 자기 또는 덮는 안쪽 요소 */
async function faceHeights(scope: Locator): Promise<Record<string, number>> {
  return scope.evaluate((root) => {
    const out: Record<string, number> = {};
    for (const el of Array.from(
      root.querySelectorAll("button, a[href], [role=button]"),
    )) {
      const own = el.getBoundingClientRect();
      if (own.width <= 1 || own.height <= 1) continue;
      const cands = [el, ...Array.from(el.querySelectorAll("*"))];
      const face = cands.find((n) => {
        const cs = getComputedStyle(n);
        if (
          (parseFloat(cs.borderTopWidth) || 0) < 1.5 ||
          cs.borderTopStyle === "none"
        )
          return false;
        if (n === el) return true;
        const r = n.getBoundingClientRect();
        return r.width >= own.width * 0.7 && r.height >= own.height * 0.6;
      });
      if (!face) continue;
      const name =
        el.getAttribute("aria-label") ??
        (el.textContent ?? "").replace(/\s+/g, " ").trim();
      out[name] = face.getBoundingClientRect().height;
    }
    return out;
  });
}

async function expectPairOf48(
  scope: Locator,
  names: string[],
  what: string,
): Promise<void> {
  await expect(scope).toBeVisible();
  let h: Record<string, number> = {};
  await expect
    .poll(
      async () => {
        h = await faceHeights(scope);
        return names.every((n) => Math.abs((h[n] ?? 0) - 48) <= TOL);
      },
      { timeout: 3_000 },
    )
    .toBe(true)
    .catch(() => undefined); // 기다리기만 한다. 판정은 아래 줄마다
  for (const n of names)
    expect(
      h[n],
      `${what}: "${n}"의 보이는 높이는 48(5-1 시트·창 안 48, 잰 값 ${JSON.stringify(h)})`,
    ).toBeCloseTo(48, 0);
}

interface SheetBox {
  top: number;
  bottom: number;
  contentTop: number;
  contentBottom: number;
}

/** 시트 판: dialog 안에서 제목을 품고 위로 올라가며 처음 만나는 불투명 바탕 요소(없으면 dialog). 판 안 내용 = 보이는 잎 요소와 단추 */
async function sheetBox(sheet: Locator): Promise<SheetBox> {
  return sheet.evaluate((d) => {
    const opaque = (e: Element) => {
      const c = getComputedStyle(e).backgroundColor;
      return c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c);
    };
    const title = d.querySelector("h1, h2, h3, [role='heading']") ?? d;
    let panel: Element = title;
    while (panel !== d && !opaque(panel) && panel.parentElement)
      panel = panel.parentElement;
    const p = panel.getBoundingClientRect();
    let top = Infinity;
    let bottom = -Infinity;
    for (const e of Array.from(panel.querySelectorAll("*"))) {
      if (!(e.children.length === 0 || e.matches("button, a"))) continue;
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden") continue;
      const b = e.getBoundingClientRect();
      if (b.width === 0 || b.height === 0 || b.height >= p.height * 0.9)
        continue;
      top = Math.min(top, b.top);
      bottom = Math.max(bottom, b.bottom);
    }
    return {
      top: p.top,
      bottom: p.bottom,
      contentTop: top,
      contentBottom: bottom,
    };
  });
}

async function expectContentHeightSheet(
  sheet: Locator,
  what: string,
): Promise<void> {
  await expect(sheet).toBeVisible();
  let prev = -1;
  await expect
    .poll(async () => {
      const t = (await sheetBox(sheet)).top;
      const same = Math.abs(t - prev) < 0.5;
      prev = t;
      return same;
    })
    .toBe(true);
  const b = await sheetBox(sheet);
  expect(b.top, `${what}: 위끝이 머리(56) 아래`).toBeGreaterThan(56 + TOL);
  expect(b.bottom, `${what}: 화면 아래에 붙는다`).toBeGreaterThanOrEqual(
    VH - TOL,
  );
  expect(
    b.contentTop - b.top + (b.bottom - b.contentBottom),
    `${what}: 내용 높이(빈 곳 ${MAX_EMPTY} 이하, 고정 높이가 아니다). 판 ${b.top.toFixed(0)}~${b.bottom.toFixed(0)}, 내용 ${b.contentTop.toFixed(0)}~${b.contentBottom.toFixed(0)}`,
  ).toBeLessThanOrEqual(MAX_EMPTY);
}

async function openPrivateWindow(page: Page): Promise<Locator> {
  await openDiary(page, { seasons: [yearEnd(), book()] });
  const menu = await openActions(page, Q2);
  await menu.getByRole("menuitem", { name: ROW_PRIVATE, exact: true }).click();
  const win = page
    .getByRole("dialog", { name: PRIVATE_TITLE })
    .or(page.getByRole("alertdialog", { name: PRIVATE_TITLE }))
    .first();
  await expect(win).toBeVisible();
  return win;
}

test.describe("buttons inside sheets and windows are a 48 + 48 pair (5-1)", () => {
  test("logout_sheet_confirm_and_keep_buttons_are_both_48_high", async ({
    page,
  }) => {
    await openMoreScreen(page);
    await openLogoutSheet(page);
    await expectPairOf48(
      logoutSheet(page),
      ["로그아웃", "그대로 두기"],
      "로그아웃 시트",
    );
  });

  test("confirm_window_both_buttons_are_48_high", async ({ page }) => {
    const win = await openPrivateWindow(page);
    await expectPairOf48(
      win,
      ["나만 보기", "그대로 두기"],
      "확인창(나만 보기)",
    );
  });
});

test.describe("answer actions menu rows are 48 high (6-0)", () => {
  test("diary_actions_menu_every_row_is_48_high", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), book()] });
    const menu = await openActions(page, Q2);
    const rows = await menu
      .getByRole("menuitem")
      .evaluateAll((els) =>
        els.map((e) => ({
          name: (e.textContent ?? "").trim(),
          h: e.getBoundingClientRect().height,
        })),
      );
    expect(rows.length, "메뉴 줄이 있다").toBeGreaterThan(0);
    for (const r of rows)
      expect(r.h, `⋯ 메뉴 줄 "${r.name}" 높이 48(전 52)`).toBeCloseTo(48, 0);
  });
});

test.describe("sheets are content height by default (6)", () => {
  test("logout_sheet_is_content_height_below_the_header", async ({ page }) => {
    await openMoreScreen(page);
    await openLogoutSheet(page);
    await expectContentHeightSheet(logoutSheet(page), "로그아웃 시트");
  });

  test("invite_sheet_is_content_height_below_the_header", async ({ page }) => {
    await screen("owner_yard").open(page);
    await shareButton(page).click();
    await expectContentHeightSheet(inviteSheet(page), "초대 링크 보내기 시트");
  });
});
