// 컴퓨터에서 시즌 관리의 공개일 바꾸기·지난 시즌 전환일(#461): 만들기 3단계와 같은 달력·시각 목록, 범위만 다르다.
// 명세: docs/design/flows/10-season-manage.md "날짜·시각 고르기: 기기에 따라 둘"(쓰는 곳 셋, 두 부품에 같은 것: 관리 공개일 지금 + 1시간부터,
// 전환일 공개일 + 1–90일, 달력 7 "관리의 시트는 닫히지 않는다", 시각 목록 2 "목록에 없는 값은 한 줄 더"), 10-B "공개일 바꾸기"·"지난 시즌 전환일",
// seasons 계약 PUT /seasons/{id}/reveal-at·past-season-at(본문은 그 키 하나). 가짜 API·시계는 ../flow-04/fake-api.ts(지금 = 서울 2026-12-08 10:00).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi, type FakeApi, type SeedSeason } from "../flow-04/fake-api";
import { TODAY, manageRow } from "../flow-04/helpers";
import {
  DESKTOP,
  addDays,
  calendar,
  dateRow,
  dayButton,
  dayName,
  nextMonth,
  option,
  prevMonth,
  showPickerCalls,
  slot,
  spyShowPicker,
  timeList,
  timeOptions,
  timeRow,
} from "./helpers";

test.use({ ...DESKTOP });

const transitionRow = (p: Page) =>
  p.getByRole("button", { name: /^답 받는 기간/ });
/** 관리 시트: "저장" 버튼이 든 dialog(달력도 dialog라 저장 버튼으로 가른다) */
const sheetOf = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ has: p.getByRole("button", { name: "저장", exact: true }) });
const saveIn = (sheet: Locator) =>
  sheet.getByRole("button", { name: "저장", exact: true });

async function openManage(page: Page, seed: SeedSeason = {}): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, seasons: [seed] });
  await spyShowPicker(page);
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
  return api;
}

async function openRevealSheet(page: Page): Promise<Locator> {
  await manageRow(page, "공개일").click();
  const sheet = sheetOf(page);
  await expect(sheet).toBeVisible();
  return sheet;
}

test.describe("changing the reveal date on a computer", () => {
  test("reveal_sheet_uses_the_calendar_and_saves_only_reveal_at_as_the_seoul_instant", async ({
    page,
  }) => {
    const api = await openManage(page);
    const sheet = await openRevealSheet(page);
    await expect(dateRow(sheet)).toContainText(dayName("2026-12-25"));
    await dateRow(sheet).click();
    const cal = calendar(page);
    await expect(cal).toBeVisible();
    await expect(dayButton(cal, "2026-12-25")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await dayButton(cal, "2026-12-27").click();
    await expect(calendar(page)).toHaveCount(0);
    // 달력을 닫아도 관리 시트는 그대로다
    await expect(sheet).toBeVisible();
    await expect(dateRow(sheet)).toContainText(dayName("2026-12-27"));
    await timeRow(sheet).click();
    await expect(timeList(page)).toBeVisible();
    await option(page, slot(20, 30)).click();
    await expect(timeList(page)).toHaveCount(0);
    await saveIn(sheet).click();
    await expect
      .poll(() => api.callsTo("PUT /seasons/{id}/reveal-at").length)
      .toBe(1);
    const body = (api.callsTo("PUT /seasons/{id}/reveal-at")[0]?.body ??
      {}) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["reveal_at"]);
    expect(Date.parse(String(body["reveal_at"]))).toBe(
      Date.parse("2026-12-27T20:30:00+09:00"),
    );
    await expect(sheet).toHaveCount(0);
    expect(await showPickerCalls(page)).toBe(0);
  });

  test("escape_in_the_calendar_closes_only_the_calendar_not_the_manage_sheet", async ({
    page,
  }) => {
    const api = await openManage(page);
    const sheet = await openRevealSheet(page);
    await dateRow(sheet).click();
    await expect(calendar(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(calendar(page)).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(dateRow(sheet)).toBeFocused();
    expect(api.callsTo("PUT /seasons/{id}/reveal-at")).toHaveLength(0);
  });

  test("escape_in_the_time_list_closes_only_the_list_not_the_manage_sheet", async ({
    page,
  }) => {
    await openManage(page);
    const sheet = await openRevealSheet(page);
    await timeRow(sheet).click();
    await expect(timeList(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(timeList(page)).toHaveCount(0);
    await expect(sheet).toBeVisible();
  });

  test("pressing_save_while_the_calendar_is_open_only_closes_the_calendar", async ({
    page,
  }) => {
    // 달력 8: 바깥 누르기는 달력만 닫고 아래로 지나가지 않는다(시트의 "저장"이 뜻하지 않게 눌리지 않게)
    const api = await openManage(page);
    const sheet = await openRevealSheet(page);
    await dateRow(sheet).click();
    const cal = calendar(page);
    await expect(cal).toBeVisible();
    const calBox = await cal.boundingBox();
    const saveBox = await saveIn(sheet).boundingBox();
    if (!calBox || !saveBox) throw new Error("상자가 없다");
    const [x, y] = [
      saveBox.x + saveBox.width / 2,
      saveBox.y + saveBox.height / 2,
    ];
    const covered =
      x >= calBox.x &&
      x <= calBox.x + calBox.width &&
      y >= calBox.y &&
      y <= calBox.y + calBox.height;
    await page.mouse.click(x, y);
    // 달력이 저장 버튼을 덮는 배치면 그 누름은 달력 안이다(README "모호한 점"). 어느 쪽이든 저장은 일어나지 않는다
    if (!covered) await expect(calendar(page)).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    expect(api.callsTo("PUT /seasons/{id}/reveal-at")).toHaveLength(0);
  });

  test("reveal_calendar_disables_yesterday_and_allows_today", async ({
    page,
  }) => {
    await openManage(page);
    const sheet = await openRevealSheet(page);
    await dateRow(sheet).click();
    const cal = calendar(page);
    await expect(cal).toBeVisible();
    await expect(dayButton(cal, addDays(TODAY, -1))).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(dayButton(cal, TODAY)).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(prevMonth(cal)).toHaveCount(0);
  });

  test("on_today_times_before_now_plus_one_hour_are_disabled", async ({
    page,
  }) => {
    // 관리 공개일: 지금 + 1시간부터(10-B). 지금 = 10:00 → 10:30은 막히고 11:30은 된다
    await openManage(page);
    const sheet = await openRevealSheet(page);
    await dateRow(sheet).click();
    await dayButton(calendar(page), TODAY).click();
    await expect(calendar(page)).toHaveCount(0);
    await timeRow(sheet).click();
    await expect(timeList(page)).toBeVisible();
    await expect(option(page, slot(10, 30))).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(option(page, slot(11, 30))).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  test("a_time_not_on_the_half_hour_grid_gets_its_own_selected_row_in_time_order", async ({
    page,
  }) => {
    // 시각 목록 2: 휴대폰에서 19:15로 만든 시즌. 48줄 + 한 줄, 19:00과 19:30 사이
    await openManage(page, { revealAt: "2026-12-25T19:15:00+09:00" });
    const sheet = await openRevealSheet(page);
    await timeRow(sheet).click();
    await expect(timeList(page)).toBeVisible();
    await expect(timeOptions(page)).toHaveCount(49);
    await expect(option(page, slot(19, 0))).toHaveAccessibleName("저녁 7시");
    await expect(option(page, slot(19, 0) + 1)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(option(page, slot(19, 0) + 2)).toHaveAccessibleName(
      "저녁 7시 30분",
    );
    await expect(
      timeList(page).locator('[role="option"][aria-selected="true"]'),
    ).toHaveCount(1);
  });
});

test.describe("past season transition date on a computer", () => {
  test("transition_calendar_offers_one_to_ninety_days_after_reveal_and_saves_only_past_season_at", async ({
    page,
  }) => {
    // 공개 12-25 19:00, 전환 기본 2027-01-08 19:00. 범위 12-26 ~ 2027-03-25(공개일 + 1–90일)
    const api = await openManage(page);
    await transitionRow(page).click();
    const sheet = sheetOf(page);
    await expect(sheet).toBeVisible();
    await dateRow(sheet).click();
    const cal = calendar(page);
    await expect(cal).toBeVisible();
    await expect(cal.getByText("2027년 1월", { exact: true })).toBeVisible();
    await expect(dayButton(cal, "2027-01-08")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await prevMonth(cal).click();
    await expect(cal.getByText("2026년 12월", { exact: true })).toBeVisible();
    await expect(prevMonth(cal)).toHaveCount(0);
    await expect(dayButton(cal, "2026-12-25")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await dayButton(cal, "2026-12-25").click({ force: true });
    await expect(calendar(page)).toBeVisible();
    await nextMonth(cal).click();
    await nextMonth(cal).click();
    await nextMonth(cal).click();
    await expect(cal.getByText("2027년 3월", { exact: true })).toBeVisible();
    await expect(nextMonth(cal)).toHaveCount(0);
    await expect(dayButton(cal, "2027-03-25")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(dayButton(cal, "2027-03-26")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await prevMonth(cal).click();
    await prevMonth(cal).click();
    await prevMonth(cal).click();
    await dayButton(cal, "2026-12-26").click();
    await expect(calendar(page)).toHaveCount(0);
    await expect(dateRow(sheet)).toContainText(dayName("2026-12-26"));
    await saveIn(sheet).click();
    await expect
      .poll(() => api.callsTo("PUT /seasons/{id}/past-season-at").length)
      .toBe(1);
    const body = (api.callsTo("PUT /seasons/{id}/past-season-at")[0]?.body ??
      {}) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["past_season_at"]);
    expect(Date.parse(String(body["past_season_at"]))).toBe(
      Date.parse("2026-12-26T19:00:00+09:00"),
    );
    expect(api.callsTo("PUT /seasons/{id}/reveal-at")).toHaveLength(0);
    expect(await showPickerCalls(page)).toBe(0);
  });
});
