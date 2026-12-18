// 내 아지트 방 화면 배치 (가) 2차(#543): 방 크기는 기념품 0·1·여러 개, 불러오는 중·실패에서 같다, 목록 영역만 스크롤(❓Q11-543a 기본값 A, PM 판단 12-18),
// 목록 영역 접근성, 넘침일 때만 더 있다는 그림자, 같은 탭 다시 누름 → 목록 맨 위, 곧 올 기념품 그림만 blur(4px)(테두리·글은 또렷, 칸은 aria-hidden).
// 명세: docs/design/flows/11-azit-diary.md "아지트 배치 (가) 2차: 공통과 내 아지트"(공통 상태 이름, 방 화면 공통 배치, 화면 폭 표,
// 내 아지트 배치, 곧 올 기념품 흐림, 내 아지트 경계), "기념품 목록의 항목" 표 "그림" 줄.
// 가짜 API는 ../azit-tab/fake-api.ts(#489, 계약 GET /me/azit 모양), 지금 = 서울 2026-12-20 낮.
import { expect, test, type Page } from "@playwright/test";
import {
  AZIT_TAB_ON,
  keepsakeName,
  openAzit,
  tabLink,
} from "../azit-tab/helpers";
import {
  received,
  upcoming,
  type FakeApi,
  type MyKeepsake,
} from "../azit-tab/fake-api";
import {
  FIXED_VIEWPORT_SKIP,
  TOL,
  blurFilters,
  boxOf,
  expectDocumentDoesNotScroll,
  expectListAreaBetweenHeaderAndTabs,
  expectShade,
  fixedBoxes,
  fixedProblems,
  fmt,
  listScroll,
  myList,
  myRoom,
  near,
  roomColumnFor,
  roomHeightFor,
  sameBox,
  scrollListTo,
  waitFrames,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(() => {
  test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책): /azit 방 화면이 없다");
});

const XMAS = "2026-12-25T19:00:00+09:00";
const BUBBLE = "시즌에 답을 남기면 기념품이 도착해요";

/** 곧 올 것 하나 + 받은 것 열둘(2025–2014) = 열세 항목. 390×844·360×740 모두 넘친다 */
const MANY: MyKeepsake[] = [
  upcoming(XMAS),
  ...Array.from({ length: 12 }, (_, i) => received(2025 - i)),
];
/** 곧 올 것 하나 + 받은 것 하나 = 두 항목. 넘치지 않는다 */
const TWO: MyKeepsake[] = [upcoming(XMAS), received(2025)];

const itemOf = (p: Page, name: string) =>
  myList(p)
    .getByRole("listitem")
    .filter({
      hasText: new RegExp(
        `^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
      ),
    });

/** 방이 보이고, 목록 없음이면 말풍선, 아니면 목록의 항목이 다 보일 때까지 */
async function waitMine(page: Page, keepsakes: MyKeepsake[]): Promise<void> {
  await expect(myRoom(page)).toBeVisible();
  if (keepsakes.length === 0) {
    await expect(page.getByText(BUBBLE, { exact: true })).toBeVisible();
  } else {
    await expect(myList(page)).toBeVisible();
    await expect(myList(page).getByRole("listitem")).toHaveCount(
      keepsakes.length,
    );
  }
  await waitFrames(page);
}

async function openMine(page: Page, keepsakes: MyKeepsake[]): Promise<FakeApi> {
  const api = await openAzit(page, { keepsakes });
  await waitMine(page, keepsakes);
  return api;
}

/** 같은 가짜 서버의 기념품을 바꾸고 다시 연다 */
async function reopenMine(
  page: Page,
  api: FakeApi,
  keepsakes: MyKeepsake[],
): Promise<void> {
  api.keepsakes = keepsakes.map((k) => ({ ...k }));
  await page.goto("/azit");
  await waitMine(page, keepsakes);
}

test.describe("room size does not depend on the number of keepsakes", () => {
  test("room_has_the_same_box_with_no_keepsake_one_keepsake_and_many", async ({
    page,
  }) => {
    const api = await openMine(page, []);
    const none = await boxOf(myRoom(page), "방(목록 없음)");
    await reopenMine(page, api, [upcoming(XMAS)]);
    const one = await boxOf(myRoom(page), "방(하나)");
    await reopenMine(page, api, MANY);
    const many = await boxOf(myRoom(page), "방(여럿)");
    expect(
      sameBox(none, one),
      `목록 없음 ${fmt(none)} / 하나 ${fmt(one)}`,
    ).toBe(true);
    expect(sameBox(one, many), `하나 ${fmt(one)} / 여럿 ${fmt(many)}`).toBe(
      true,
    );
  });

  test("room_height_and_width_follow_the_room_height_rule_for_this_screen_in_every_list_state", async ({
    page,
  }) => {
    const v = page.viewportSize();
    if (!v) throw new Error("창 크기가 없다");
    const height = roomHeightFor(v.width, v.height);
    const col = roomColumnFor(v.width);
    const api = await openMine(page, []);
    for (const [what, ks] of [
      ["목록 없음", []],
      ["하나", [received(2025)]],
      ["여럿", MANY],
    ] as const) {
      await reopenMine(page, api, [...ks]);
      const b = await boxOf(myRoom(page), what);
      expect(
        near(b.height, height),
        `${what} 방 높이 ${b.height} / ${v.width}×${v.height} 명세 ${height}`,
      ).toBe(true);
      if (col) {
        expect(near(b.width, col.width), `${what} 방 폭 ${b.width}`).toBe(true);
        expect(near(b.x, col.x), `${what} 방 x ${b.x}`).toBe(true);
      }
    }
  });

  test("room_box_while_loading_and_after_a_failure_equals_the_loaded_room", async ({
    page,
  }) => {
    test.skip(test.info().project.name === "chromium-360", FIXED_VIEWPORT_SKIP);
    const api = await openMine(page, MANY);
    const loaded = await boxOf(myRoom(page), "방(받은 뒤)");
    api.on("GET /me/azit", (_c, a) => ({ ...a.meAzit(), delayMs: 3000 }));
    await page.goto("/azit");
    await expect(page.getByText("불러오는 중…", { exact: true })).toBeVisible();
    const loading = await boxOf(myRoom(page), "방(불러오는 중)");
    expect(
      sameBox(loaded, loading),
      `받은 뒤 ${fmt(loaded)} / 불러오는 중 ${fmt(loading)}`,
    ).toBe(true);
    api.on("GET /me/azit", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await page.goto("/azit");
    await expect(
      page.getByRole("button", { name: "다시 시도하기", exact: true }),
    ).toBeVisible();
    const failed = await boxOf(myRoom(page), "방(실패)");
    expect(
      sameBox(loaded, failed),
      `받은 뒤 ${fmt(loaded)} / 실패 ${fmt(failed)}`,
    ).toBe(true);
  });

  test("room_keeps_its_box_when_the_empty_state_becomes_a_list_on_the_next_open", async ({
    page,
  }) => {
    const api = await openMine(page, []);
    const none = await boxOf(myRoom(page), "방(목록 없음)");
    await reopenMine(page, api, [upcoming(XMAS)]);
    await expect(page.getByText(BUBBLE, { exact: true })).toHaveCount(0);
    const one = await boxOf(myRoom(page), "방(곧 올 것만)");
    expect(sameBox(none, one), `${fmt(none)} → ${fmt(one)}`).toBe(true);
  });
});

test.describe("only the list area scrolls", () => {
  test("scrolling_the_keepsake_list_to_the_end_keeps_the_room_list_header_and_tabs_in_place", async ({
    page,
  }) => {
    await openMine(page, MANY);
    const list = myList(page);
    const before = await fixedBoxes(page, myRoom(page), list);
    await scrollListTo(list, "bottom");
    expect(
      (await listScroll(list)).top,
      "목록 영역이 스크롤됐다",
    ).toBeGreaterThan(0);
    await expect(itemOf(page, keepsakeName(2014))).toBeInViewport();
    const after = await fixedBoxes(page, myRoom(page), list);
    expect(fixedProblems(before, after)).toEqual([]);
    await expectDocumentDoesNotScroll(page, "목록 끝까지 스크롤 뒤");
  });

  test("mouse_wheel_over_the_keepsake_list_scrolls_the_list_and_not_the_document", async ({
    page,
  }) => {
    await openMine(page, MANY);
    const list = myList(page);
    const room = await boxOf(myRoom(page), "방");
    const lb = await boxOf(list, "목록 영역");
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    await page.mouse.wheel(0, 400);
    await expect
      .poll(async () => (await listScroll(list)).top)
      .toBeGreaterThan(0);
    expect(sameBox(room, await boxOf(myRoom(page), "방"))).toBe(true);
    await expectDocumentDoesNotScroll(page, "목록 위 휠 뒤");
  });

  test("document_is_exactly_the_screen_high_in_every_list_state", async ({
    page,
  }) => {
    const api = await openMine(page, []);
    await expectDocumentDoesNotScroll(page, "목록 없음");
    await reopenMine(page, api, TWO);
    await expectDocumentDoesNotScroll(page, "둘");
    await reopenMine(page, api, MANY);
    await expectDocumentDoesNotScroll(page, "여럿");
  });

  test("keepsake_list_area_runs_from_below_its_header_down_to_the_top_of_the_tabs", async ({
    page,
  }) => {
    await openMine(page, MANY);
    await expectListAreaBetweenHeaderAndTabs(page, myList(page), myRoom(page));
  });

  test("keepsake_list_overflows_only_when_the_items_are_taller_than_the_area", async ({
    page,
  }) => {
    const api = await openMine(page, TWO);
    const fit = await listScroll(myList(page));
    expect(fit.scrollHeight, "두 항목은 영역 안에 든다").toBeLessThanOrEqual(
      fit.clientHeight + TOL,
    );
    await reopenMine(page, api, MANY);
    const over = await listScroll(myList(page));
    expect(over.scrollHeight, "열세 항목은 넘친다").toBeGreaterThan(
      over.clientHeight + TOL,
    );
  });

  test("tapping_the_azit_tab_again_brings_the_list_back_to_the_top_and_keeps_the_room", async ({
    page,
  }) => {
    await openMine(page, MANY);
    const list = myList(page);
    const room = await boxOf(myRoom(page), "방");
    await scrollListTo(list, "bottom");
    expect((await listScroll(list)).top).toBeGreaterThan(0);
    await tabLink(page, "아지트").click();
    await expect
      .poll(async () => (await listScroll(myList(page))).top)
      .toBeLessThanOrEqual(TOL);
    expect(sameBox(room, await boxOf(myRoom(page), "방"))).toBe(true);
    await expectDocumentDoesNotScroll(page, "같은 탭 다시 누름 뒤");
  });
});

test.describe("keepsake list accessibility", () => {
  test("keepsake_list_is_a_focusable_list_named_after_its_header_with_a_listitem_per_keepsake", async ({
    page,
  }) => {
    await openMine(page, TWO);
    const list = myList(page);
    await expect(list).toHaveCount(1);
    await expect(list).toHaveAttribute("tabindex", "0");
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await expect(itemOf(page, keepsakeName(2026))).toHaveCount(1);
    await expect(itemOf(page, keepsakeName(2025))).toHaveCount(1);
  });

  test("empty_state_has_no_keepsake_list_area", async ({ page }) => {
    await openMine(page, []);
    await expect(myList(page)).toHaveCount(0);
  });

  test("keyboard_focus_on_the_keepsake_list_scrolls_it_with_page_down", async ({
    page,
  }) => {
    await openMine(page, MANY);
    const list = myList(page);
    await list.focus();
    await expect(list).toBeFocused();
    await page.keyboard.press("PageDown");
    await expect
      .poll(async () => (await listScroll(list)).top)
      .toBeGreaterThan(0);
    await expectDocumentDoesNotScroll(page, "PageDown 뒤");
  });
});

test.describe("there-is-more shading", () => {
  test("overflowing_keepsake_list_at_the_top_is_shaded_only_at_the_bottom_edge", async ({
    page,
  }) => {
    await openMine(page, MANY);
    await expectShade(
      page,
      myList(page),
      { top: false, bottom: true },
      "맨 위",
    );
  });

  test("overflowing_keepsake_list_at_the_bottom_is_shaded_only_at_the_top_edge", async ({
    page,
  }) => {
    await openMine(page, MANY);
    await scrollListTo(myList(page), "bottom");
    await expectShade(
      page,
      myList(page),
      { top: true, bottom: false },
      "맨 아래",
    );
  });

  test("keepsake_list_that_fits_has_no_shading", async ({ page }) => {
    await openMine(page, TWO);
    await expectShade(
      page,
      myList(page),
      { top: false, bottom: false },
      "넘침 아님",
    );
  });
});

test.describe("upcoming keepsake blur", () => {
  test("upcoming_keepsake_picture_has_blur_4px", async ({ page }) => {
    await openMine(page, TWO);
    const filters = await blurFilters(itemOf(page, keepsakeName(2026)));
    expect(filters.length, "흐린 요소").toBeGreaterThan(0);
    for (const f of filters) expect(f, "흐림 값").toContain("blur(4px)");
  });

  test("received_keepsake_has_no_blur", async ({ page }) => {
    await openMine(page, TWO);
    expect(await blurFilters(itemOf(page, keepsakeName(2025)))).toEqual([]);
  });

  test("upcoming_keepsake_name_and_reveal_line_are_not_blurred", async ({
    page,
  }) => {
    await openMine(page, TWO);
    const blurredText = await itemOf(page, keepsakeName(2026)).evaluate(
      (item) => {
        const out: string[] = [];
        const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = (n.textContent ?? "").trim();
          if (!t) continue;
          for (
            let e: Element | null = n.parentElement;
            e && item.contains(e);
            e = e.parentElement
          ) {
            if (getComputedStyle(e).filter.includes("blur")) {
              out.push(t);
              break;
            }
          }
        }
        return out;
      },
    );
    expect(blurredText, "흐린 글").toEqual([]);
  });

  test("upcoming_keepsake_blur_sits_inside_a_sharp_bordered_box_that_clips_it", async ({
    page,
  }) => {
    await openMine(page, TWO);
    const problem = await itemOf(page, keepsakeName(2026)).evaluate((item) => {
      const blurred = [item, ...Array.from(item.querySelectorAll("*"))].filter(
        (e) => getComputedStyle(e).filter.includes("blur"),
      );
      if (blurred.length === 0) return "흐린 요소가 없다";
      for (const b of blurred) {
        let boxFound = false;
        let clipped = false;
        for (
          let e: Element | null = b.parentElement;
          e && item.contains(e);
          e = e.parentElement
        ) {
          const cs = getComputedStyle(e);
          if (cs.overflow !== "visible" || cs.overflowX !== "visible")
            clipped = true;
          if (
            parseFloat(cs.borderTopWidth) >= 2 &&
            parseFloat(cs.borderBottomWidth) >= 2
          ) {
            // 테두리 칸과 그 조상은 흐리지 않는다
            for (
              let a: Element | null = e;
              a && item.contains(a);
              a = a.parentElement
            ) {
              if (getComputedStyle(a).filter.includes("blur"))
                return "테두리 칸이 흐림 안에 있다";
            }
            boxFound = true;
            break;
          }
        }
        if (!boxFound) return "흐린 그림을 감싼 테두리 칸(2px)이 없다";
        if (!clipped)
          return "테두리 칸이 흐림 가장자리를 자르지 않는다(overflow visible)";
      }
      return "ok";
    });
    expect(problem).toBe("ok");
  });

  test("blurred_upcoming_picture_is_hidden_from_screen_readers", async ({
    page,
  }) => {
    await openMine(page, TWO);
    const ok = await itemOf(page, keepsakeName(2026)).evaluate((item) =>
      [item, ...Array.from(item.querySelectorAll("*"))]
        .filter((e) => getComputedStyle(e).filter.includes("blur"))
        .every(
          (e) =>
            e.closest('[aria-hidden="true"]') !== null &&
            item.contains(e.closest('[aria-hidden="true"]')),
        ),
    );
    expect(ok, "흐린 그림은 aria-hidden 칸 안").toBe(true);
  });

  test("every_upcoming_keepsake_is_blurred_at_4px_and_every_received_one_is_sharp", async ({
    page,
  }) => {
    await openMine(page, MANY);
    const upcomingFilters = await blurFilters(itemOf(page, keepsakeName(2026)));
    expect(upcomingFilters.length).toBeGreaterThan(0);
    for (const f of upcomingFilters) expect(f).toContain("blur(4px)");
    for (let y = 2025; y >= 2014; y -= 1)
      expect(
        await blurFilters(itemOf(page, keepsakeName(y))),
        String(y),
      ).toEqual([]);
  });
});
