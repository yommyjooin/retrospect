// 12-22 #691 기념품 카드 누름: 받은 기념품 카드는 단추 하나. 누르면 방 안 그 기념품이 한 번 반짝이고 카드 아래 알림 줄 "방 안에 놓여 있어요"가 2초.
// 곧 올 기념품 카드는 누름이 없다. 남의 아지트에는 없다.
// 명세: docs/design/flows/11-azit-diary.md "기념품 카드 누름 (12-22 #691)"(반짝·알림 줄 이름, 항목 표), 내 아지트 배치 표 "기념품 카드" 줄,
// "키보드와 초점(내 아지트)" 1, requirements/azit.md 12-22 카드 줄. 대표 원문 "기념품 카드 누르면 (가)로 하고"(시안 design/explorations/1222-azit 2절 (가)).
// 문구 "방 안에 놓여 있어요", "{기념품 이름}, 방에서 보기"는 임시(content-writer). 바뀌면 world.ts NOTICE·cardName 한 곳을 PM이 고친다.
// 가짜 API = ../azit-bubble/world.ts(→ ../azit-tab/fake-api.ts, 남의 방 ../azit-visit/fake-api.ts).
import { expect, test, type Page } from "@playwright/test";
import { received, upcoming } from "../azit-tab/fake-api";
import {
  itemOf,
  keepsakeImg,
  keepsakeItems,
  keepsakeName,
} from "../azit-tab/helpers";
import { COPY } from "../azit-bubble/copy";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import {
  editButton,
  expectShown,
  freezeClock,
  openMine,
  openVisit,
  ownerRoom,
  pauseBadge,
  resumeBadge,
  sheet,
  shownTexts,
  tabTo,
} from "../azit-bubble/world";
import {
  NOTICE,
  NOTICE_MS,
  anyCard,
  cardName,
  notice,
  rangeOverFrames,
  receivedCard,
  scrollState,
} from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ context }) => {
  await useNormalBubbleEdition(context);
});

const XMAS = "2026-12-25T19:00:00+09:00";
const B1 = "오늘은 뜨개 하는 날";
const B2 = "귤 까먹는 중";
const B3 = "놀러 와 줘서 고마워";
const THREE = [B1, B2, B3];
const WEBKIT_TAB =
  "WebKit은 기본 설정에서 Tab이 단추를 건너뛴다. Tab 순서는 Chromium에서 본다";

/** 반짝(튀기 8px)으로 보는 그림 윗변 움직임(px) / 서 있다고 보는 폭 */
const BOUNCED = 3;
const STILL = 0.5;

/** 받은 기념품 그림(방 탁자 위) 윗변이 ms 동안 움직인 폭. 브라우저가 그릴 때마다 잰다(러너 속도와 무관) */
async function artRange(page: Page, year: number, ms: number): Promise<number> {
  const r = await rangeOverFrames(page, keepsakeName(year), ms);
  if (r === null) throw new Error(`${year} 기념품 그림이 방에 없다`);
  return r;
}

/**
 * 누르면서 잰다: 재기를 먼저 시작하고(브라우저 안에서) 곧바로 누른다. 누르기가 느린 러너에서 늦게 끝나도
 * 튐의 처음을 놓치지 않는다. 창은 누르기 전부터 1.5초다(명세 "1초 안에 끝난다" + 누르기 지연 여유)
 */
async function artRangeWhilePressing(
  page: Page,
  year: number,
  press: () => Promise<void>,
): Promise<number> {
  const [r] = await Promise.all([artRange(page, year, 1_500), press()]);
  return r;
}

/** 알림 줄이 그 카드(항목) 안에 보인다 */
async function expectNoticeIn(page: Page, year: number): Promise<void> {
  await expect(
    notice(itemOf(page, year)),
    `${year} 카드의 알림 줄`,
  ).toBeVisible();
}

/** 항목 상자들 */
async function itemBoxes(page: Page): Promise<{ y: number; height: number }[]> {
  return keepsakeItems(page).evaluateAll((els) =>
    els.map((e) => ({
      y: e.getBoundingClientRect().top,
      height: e.getBoundingClientRect().height,
    })),
  );
}

// ---------------------------------------------------------------------------------------------------------------
test.describe("received keepsake card is a button (12-22 #691)", () => {
  for (const [id, year, name] of [
    ["tree-2026-from-the-name-table", 2026, "2026 회고 트리"],
    ["tree-2025-not-in-the-table", 2025, "2025 크리스마스 트리"],
  ] as const) {
    test(`received_card_is_one_button_named_with_the_keepsake_name_then_view_in_room_${id}`, async ({
      page,
    }) => {
      await openMine(page, { bubbles: [], keepsakes: [received(year)] });
      const card = page.getByRole("button", {
        name: cardName(name),
        exact: true,
      });
      await expect(card).toHaveCount(1);
      await expect(card).toHaveAccessibleName(`${name}, 방에서 보기`);
      // 카드 하나가 단추 하나: 이름 줄을 단추가 품고, 카드 안에 다른 단추·링크가 없다
      await expect(card.getByText(name, { exact: true })).toHaveCount(1);
      await expect(itemOf(page, year).getByRole("link")).toHaveCount(0);
      await expect(itemOf(page, year).getByRole("button")).toHaveCount(1);
    });
  }

  test("received_card_press_area_is_the_whole_card_at_least_64px_tall", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    const card = receivedCard(page, 2025);
    await expect(card).toBeVisible();
    const b = await card.boundingBox();
    const item = await itemOf(page, 2025).boundingBox();
    if (!b || !item) throw new Error("상자가 없다");
    expect(b.height, "누르는 영역 높이 64 이상").toBeGreaterThanOrEqual(63.5);
    expect(b.height, "카드 전체(항목 높이의 대부분)").toBeGreaterThanOrEqual(
      item.height - 2,
    );
  });

  test("upcoming_card_is_not_a_button_and_pressing_it_does_nothing", async ({
    page,
  }) => {
    const { api } = await openMine(page, {
      bubbles: [],
      keepsakes: [upcoming(XMAS), received(2025)],
    });
    const item = itemOf(page, 2026);
    await expect(item).toBeVisible();
    await expect(
      item.getByRole("button"),
      "곧 올 기념품 카드는 단추가 아니다",
    ).toHaveCount(0);
    await expect(item.getByRole("link")).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: cardName(keepsakeName(2026)),
        exact: true,
      }),
    ).toHaveCount(0);
    const before = {
      url: page.url(),
      calls: api.calls.length,
      scroll: await scrollState(page),
    };
    await item.click();
    await page.waitForTimeout(600);
    await expect(notice(page), "알림 줄 없음").toHaveCount(0);
    expect(page.url()).toBe(before.url);
    expect(api.calls.length).toBe(before.calls);
    expect(await scrollState(page)).toBe(before.scroll);
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("pressing a received keepsake card (12-22 #691)", () => {
  test("pressing_a_received_card_shows_the_notice_line_in_that_card_for_2s_then_it_goes", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expect(receivedCard(page, 2025)).toBeVisible();
    await freezeClock(page);
    await receivedCard(page, 2025).click();
    await expectNoticeIn(page, 2025);
    await page.clock.runFor(NOTICE_MS - 200);
    await expectNoticeIn(page, 2025);
    await page.clock.runFor(400);
    await expect(notice(page), "2초 뒤 없어진다").toBeHidden();
  });

  test("pressing_a_received_card_bounces_that_keepsake_in_the_room_once", async ({
    page,
  }) => {
    // 반짝: 빛과 별이 한 번 일고 그림이 8px 한 번 튄다. 1초 안에 끝난다(값은 designer)
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expect(keepsakeImg(page, 2025).first()).toBeVisible();
    expect(
      await artRange(page, 2025, 600),
      "누르기 전 그림은 서 있다",
    ).toBeLessThan(STILL);
    expect(
      await artRangeWhilePressing(page, 2025, () =>
        receivedCard(page, 2025).click(),
      ),
      "누른 뒤 1초 안에 튄다",
    ).toBeGreaterThanOrEqual(BOUNCED);
    expect(
      await artRange(page, 2025, 800),
      "한 번에 끝나고 다시 서 있다",
    ).toBeLessThan(STILL);
  });

  test("pressing_the_same_card_again_while_the_line_shows_bounces_again_and_counts_2s_anew", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expect(receivedCard(page, 2025)).toBeVisible();
    // 첫 누름 전에 페이지 시계를 멈춘다: 알림 줄 2초는 페이지 시계로 세고, 반짝(CSS)은 실제 시간으로 끝난다.
    // 느린 러너에서도 두 번째 누름이 알림 줄이 보이는 동안에 온다
    await freezeClock(page);
    await receivedCard(page, 2025).click();
    await expectNoticeIn(page, 2025);
    await expect
      .poll(() => artRange(page, 2025, 300), { message: "첫 반짝이 끝났다" })
      .toBeLessThan(STILL);
    await page.clock.runFor(1_500);
    await expectNoticeIn(page, 2025);
    expect(
      await artRangeWhilePressing(page, 2025, () =>
        receivedCard(page, 2025).click(),
      ),
      "다시 누르면 다시 튄다(막지 않음)",
    ).toBeGreaterThanOrEqual(BOUNCED);
    await page.clock.runFor(NOTICE_MS - 200);
    await expectNoticeIn(page, 2025);
    await page.clock.runFor(400);
    await expect(notice(page), "두 번째 누른 때부터 2초").toBeHidden();
  });

  test("pressing_the_same_card_again_restarts_the_2s_on_the_page_clock", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expect(receivedCard(page, 2025)).toBeVisible();
    await freezeClock(page);
    await receivedCard(page, 2025).click();
    await page.clock.runFor(1_500);
    await expectNoticeIn(page, 2025);
    await receivedCard(page, 2025).click();
    await page.clock.runFor(1_500);
    await expectNoticeIn(page, 2025);
    await page.clock.runFor(700);
    await expect(notice(page)).toBeHidden();
  });

  test("pressing_another_received_card_clears_the_first_line_at_once_and_shows_one_line_only", async ({
    page,
  }) => {
    await openMine(page, {
      bubbles: [],
      keepsakes: [received(2026), received(2025)],
    });
    await expect(receivedCard(page, 2026)).toBeVisible();
    await freezeClock(page);
    await receivedCard(page, 2026).click();
    await expectNoticeIn(page, 2026);
    await receivedCard(page, 2025).click();
    await expect(
      notice(itemOf(page, 2026)),
      "앞 카드의 알림 줄은 바로 없어진다",
    ).toBeHidden();
    await expectNoticeIn(page, 2025);
    await expect(
      notice(page).filter({ visible: true }),
      "알림 줄은 한 번에 하나",
    ).toHaveCount(1);
  });

  test("the_notice_line_does_not_change_the_card_height_or_move_other_cards", async ({
    page,
  }) => {
    await openMine(page, {
      bubbles: [],
      keepsakes: [upcoming(XMAS), received(2025), received(2024)],
    });
    await expect(receivedCard(page, 2025)).toBeVisible();
    // 누를 카드를 먼저 화면 안으로 옮긴다: click()이 스크롤하면 그 움직임이 알림 줄 탓으로 잡힌다.
    // 스크롤과 배치가 멎은 뒤(150ms 사이 두 번 잰 자리가 같음) before를 잰다
    await receivedCard(page, 2025).scrollIntoViewIfNeeded();
    let before = await itemBoxes(page);
    for (let i = 0; ; i += 1) {
      await page.waitForTimeout(150);
      const now = await itemBoxes(page);
      const same =
        now.length === before.length &&
        now.every(
          (b, k) =>
            Math.abs(b.y - (before[k]?.y ?? NaN)) < 0.5 &&
            Math.abs(b.height - (before[k]?.height ?? NaN)) < 0.5,
        );
      before = now;
      if (same) break;
      if (i >= 20) throw new Error("카드 자리가 3초 안에 멈추지 않는다");
    }
    await freezeClock(page);
    await receivedCard(page, 2025).click();
    await expectNoticeIn(page, 2025);
    const during = await itemBoxes(page);
    await page.clock.runFor(NOTICE_MS + 200);
    await expect(notice(page)).toBeHidden();
    const after = await itemBoxes(page);
    for (const [i, b] of before.entries()) {
      for (const [when, list] of [
        ["알림 줄이 보이는 동안", during],
        ["없어진 뒤", after],
      ] as const) {
        const o = list[i];
        if (!o) throw new Error("항목 수가 바뀌었다");
        expect(Math.abs(o.y - b.y), `${i}번째 카드 자리 ${when}`).toBeLessThan(
          1,
        );
        expect(
          Math.abs(o.height - b.height),
          `${i}번째 카드 높이 ${when}`,
        ).toBeLessThan(1);
      }
    }
  });

  test("the_notice_line_is_a_status_announced_once_inside_the_card", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await freezeClock(page);
    await receivedCard(page, 2025).click();
    const status = itemOf(page, 2025).getByRole("status");
    await expect(
      status.filter({ hasText: NOTICE }),
      "알림 줄은 role=status",
    ).toHaveCount(1);
    await expect(
      page.getByRole("status").filter({ hasText: NOTICE }),
    ).toHaveCount(1);
  });

  test("pressing_keeps_the_address_scroll_bubble_pause_and_opens_nothing_and_sends_nothing", async ({
    page,
  }) => {
    // "그 밖은 바뀌지 않는다: 주소·스크롤·말풍선·멈춤·초점이 그대로다". 방이 고정이라 스크롤을 옮기지 않는다(C-691c)
    const many = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019].map((y) =>
      received(y),
    );
    const { api } = await openMine(page, { bubbles: THREE, keepsakes: many });
    await expectShown(
      page,
      [...THREE, COPY.keepsakeGuide, COPY.writeGuide],
      B1,
    );
    await pauseBadge(page).click();
    await page.mouse.move(1, 1);
    await expect(resumeBadge(page)).toHaveCount(1);
    const card = receivedCard(page, 2022);
    await card.scrollIntoViewIfNeeded();
    const before = {
      url: page.url(),
      scroll: await scrollState(page),
      shown: (await shownTexts(page, THREE)).map((x) => x.text),
      calls: api.calls.length,
    };
    await card.click();
    await page.mouse.move(1, 1);
    await expectNoticeIn(page, 2022);
    expect(page.url(), "주소 그대로").toBe(before.url);
    expect(await scrollState(page), "스크롤 그대로").toBe(before.scroll);
    expect(
      (await shownTexts(page, THREE)).map((x) => x.text),
      "말풍선 그대로",
    ).toEqual(before.shown);
    await expect(resumeBadge(page), "배지 멈춤 그대로").toHaveCount(1);
    await expect(sheet(page), "쓰기 시트가 열리지 않는다").toHaveCount(0);
    expect(api.calls.length, "요청 없음").toBe(before.calls);
  });

  for (const key of ["Enter", "Space"] as const) {
    test(`keyboard_${key.toLowerCase()}_presses_the_card_and_focus_stays_on_it`, async ({
      page,
    }) => {
      await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
      await receivedCard(page, 2025).focus();
      await page.keyboard.press(key);
      await expectNoticeIn(page, 2025);
      await expect(receivedCard(page, 2025), "초점 그대로").toBeFocused();
    });
  }

  test("tab_reaches_the_received_cards_after_the_edit_button", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", WEBKIT_TAB);
    await openMine(page, {
      bubbles: [],
      keepsakes: [upcoming(XMAS), received(2025)],
    });
    await expect(receivedCard(page, 2025)).toBeVisible();
    await tabTo(page, editButton(page));
    // 초점 순서: … → 말풍선 편집 단추 → 방 아래(기념품 목록 영역과 그 안 받은 기념품 카드)
    await tabTo(page, receivedCard(page, 2025), 4);
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("pressing a received keepsake card with reduced motion (12-22 #691)", () => {
  test.use({ reducedMotion: "reduce" });

  test("reduced_motion_pressing_a_card_changes_only_the_notice_line_without_bounce", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expect(keepsakeImg(page, 2025).first()).toBeVisible();
    // 알림 줄 2초는 페이지 시계로 센다: 멈춰 두면 느린 러너에서도 재기(1.5초, 실제 시간) 뒤에 알림 줄이 남아 있다
    await freezeClock(page);
    expect(
      await artRangeWhilePressing(page, 2025, () =>
        receivedCard(page, 2025).click(),
      ),
      "빛·별·튀기가 없다",
    ).toBeLessThan(STILL);
    await expectNoticeIn(page, 2025);
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("visited azit has no keepsake card press (12-22 #691)", () => {
  test("the_visited_room_has_no_view_in_room_button_and_pressing_a_keepsake_shows_no_line", async ({
    page,
  }) => {
    await openVisit(page, []);
    await expect(ownerRoom(page)).toBeVisible();
    await expect(anyCard(page), '"…, 방에서 보기" 단추 없음').toHaveCount(0);
    const art = page
      .getByRole("img", { name: /\d{4}\s*(크리스마스 트리|회고 트리|기념품)$/ })
      .first();
    if ((await art.count()) > 0) {
      const b = await art.boundingBox();
      if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    }
    await page.waitForTimeout(600);
    await expect(notice(page)).toHaveCount(0);
  });
});
