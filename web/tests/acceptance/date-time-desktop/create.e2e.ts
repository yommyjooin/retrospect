// 컴퓨터에서 시즌 만들기 3단계의 공개일 고르기(#461): 달력과 시각 목록.
// 명세: docs/design/flows/10-season-manage.md "날짜·시각 고르기: 기기에 따라 둘"(기기 가르기, 두 부품에 같은 것, 달력 1–10, 시각 목록 1–7,
// 접근성), 같은 절 분기표 "오늘 날짜 × 이미 지난 시각", ❓Q10-461a 기본값 A(30분 48줄), glossary "기기 선택기 / 달력 / 시각 목록".
// 범위: 서울 오늘부터 365일까지(flow-04 create-steps와 같다). 가짜 API·시계는 ../flow-04/fake-api.ts(지금 = 서울 2026-12-08 화 10:00).
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_REVEAL_AT, NOW, installApi } from "../flow-04/fake-api";
import {
  STEP3,
  TODAY,
  alertWith,
  createButton,
  lastCreateBody,
  linkCard,
  next,
  seasonNameField,
  seoulDate,
  stepHeading,
  toStep3,
} from "../flow-04/helpers";
import {
  DESKTOP,
  addDays,
  calendar,
  dateRow,
  dayButton,
  dayName,
  expectActiveEnabled,
  expectActiveIs,
  expectActiveName,
  forwardMonths,
  matchesFinePointer,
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

// 세 프로젝트 모두 이 설정(1280, 터치 없음)으로 바뀐다. chromium-360과 chromium-390은 같은 것을 두 번 본다(README "실행").
test.use({ ...DESKTOP });

const YESTERDAY = addDays(TODAY, -1);
const LAST_DAY = seoulDate(NOW.getTime() + 365 * 86_400_000); // 2027-12-08
const DAY_366 = addDays(LAST_DAY, 1);

async function openStep3(page: Page) {
  const api = await installApi(page, { loggedIn: true });
  await spyShowPicker(page);
  await toStep3(page);
  return api;
}

async function openCalendar(page: Page) {
  await dateRow(page).click();
  const cal = calendar(page);
  await expect(cal).toBeVisible();
  return cal;
}

async function openTimeList(page: Page) {
  await timeRow(page).click();
  const list = timeList(page);
  await expect(list).toBeVisible();
  return list;
}

test("this_desktop_setup_matches_hover_and_fine_pointer", async ({ page }) => {
  // 테스트 설정 확인: 아래 테스트는 모두 컴퓨터 부품을 본다
  await installApi(page, { loggedIn: true });
  await page.goto("/");
  expect(await matchesFinePointer(page)).toBe(true);
});

test.describe("calendar (flows 10 달력 1-10)", () => {
  test("date_row_opens_the_calendar_on_the_chosen_month_with_focus_on_the_chosen_date", async ({
    page,
  }) => {
    await openStep3(page);
    await expect(dateRow(page)).toContainText(dayName("2026-12-25"));
    const cal = await openCalendar(page);
    await expect(cal.getByText("2026년 12월", { exact: true })).toBeVisible();
    const chosen = dayButton(cal, "2026-12-25");
    await expect(chosen).toHaveAttribute("aria-selected", "true");
    await expectActiveIs(page, chosen);
    // 시각 목록은 같이 열리지 않는다(10)
    await expect(timeList(page)).toHaveCount(0);
    // 컴퓨터는 기기 선택기를 부르지 않는다(기기 가르기 표)
    expect(await showPickerCalls(page)).toBe(0);
  });

  test("seoul_today_is_marked_today_in_its_name", async ({ page }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    await expect(dayButton(cal, TODAY)).toHaveAccessibleName(/오늘/);
    await expect(dayButton(cal, "2026-12-25")).not.toHaveAccessibleName(/오늘/);
  });

  test("picking_a_date_closes_the_calendar_changes_only_the_date_and_returns_focus_to_the_date_row", async ({
    page,
  }) => {
    const api = await openStep3(page);
    const cal = await openCalendar(page);
    await dayButton(cal, "2026-12-31").click();
    await expect(calendar(page)).toHaveCount(0);
    await expect(dateRow(page)).toContainText(dayName("2026-12-31"));
    await expect(timeRow(page)).toContainText("저녁 7시");
    await expect(dateRow(page)).toBeFocused();
    await seasonNameField(page).fill("우리 연말");
    await next(page).click();
    await createButton(page).click();
    await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
    expect(Date.parse(lastCreateBody(api).reveal_at)).toBe(
      Date.parse("2026-12-31T19:00:00+09:00"),
    );
    expect(await showPickerCalls(page)).toBe(0);
  });

  test("yesterday_is_disabled_and_pressing_it_keeps_the_value_and_the_calendar_open", async ({
    page,
  }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    const yesterday = dayButton(cal, YESTERDAY);
    await expect(yesterday).toHaveAttribute("aria-disabled", "true");
    await expect(dayButton(cal, TODAY)).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await yesterday.click({ force: true });
    await expect(calendar(page)).toBeVisible();
    await expect(dayButton(cal, "2026-12-25")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(dateRow(page)).toContainText(dayName("2026-12-25"));
  });

  test("previous_month_is_hidden_in_the_first_month_of_the_range", async ({
    page,
  }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    await expect(cal.getByText("2026년 12월", { exact: true })).toBeVisible();
    await expect(prevMonth(cal)).toHaveCount(0);
    await expect(nextMonth(cal)).toBeVisible();
  });

  test("day_365_can_be_picked_and_day_366_cannot_and_next_month_is_hidden_in_the_last_month", async ({
    page,
  }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    await forwardMonths(cal, 12);
    await expect(cal.getByText("2027년 12월", { exact: true })).toBeVisible();
    await expect(nextMonth(cal)).toHaveCount(0);
    await expect(prevMonth(cal)).toBeVisible();
    const over = dayButton(cal, DAY_366);
    await expect(over).toHaveAttribute("aria-disabled", "true");
    await over.click({ force: true });
    await expect(calendar(page)).toBeVisible();
    const last = dayButton(cal, LAST_DAY);
    await expect(last).not.toHaveAttribute("aria-disabled", "true");
    await last.click();
    await expect(calendar(page)).toHaveCount(0);
    await expect(dateRow(page)).toContainText(dayName(LAST_DAY));
  });

  test("escape_closes_only_the_calendar_keeps_the_value_and_focuses_the_date_row", async ({
    page,
  }) => {
    await openStep3(page);
    await openCalendar(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(calendar(page)).toHaveCount(0);
    await expect(dateRow(page)).toContainText(dayName("2026-12-25"));
    await expect(dateRow(page)).toBeFocused();
    await expect(stepHeading(page, STEP3)).toBeVisible();
  });

  test("arrow_keys_move_by_a_day_and_a_week_across_months_and_enter_picks", async ({
    page,
  }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    await page.keyboard.press("ArrowRight");
    await expectActiveName(page, new RegExp(dayName("2026-12-26")));
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expectActiveName(page, new RegExp(dayName("2026-12-24")));
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    // 12-24 + 14일 = 1월 7일(다음 달로 넘어가며 달 제목도 바뀐다)
    await expectActiveName(page, new RegExp(dayName("2027-01-07")));
    await expect(cal.getByText("2027년 1월", { exact: true })).toBeVisible();
    await page.keyboard.press("ArrowUp");
    await expectActiveName(page, new RegExp(dayName("2026-12-31")));
    await page.keyboard.press("Enter");
    await expect(calendar(page)).toHaveCount(0);
    await expect(dateRow(page)).toContainText(dayName("2026-12-31"));
    await expect(dateRow(page)).toBeFocused();
  });

  test("page_down_and_page_up_move_by_a_month_and_space_picks", async ({
    page,
  }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    await page.keyboard.press("PageDown");
    await expectActiveName(page, new RegExp(dayName("2027-01-25")));
    await expect(cal.getByText("2027년 1월", { exact: true })).toBeVisible();
    await page.keyboard.press("PageDown");
    await expectActiveName(page, new RegExp(dayName("2027-02-25")));
    await page.keyboard.press("PageUp");
    await expectActiveName(page, new RegExp(dayName("2027-01-25")));
    await page.keyboard.press("Space");
    await expect(calendar(page)).toHaveCount(0);
    await expect(dateRow(page)).toContainText(dayName("2027-01-25"));
  });

  test("keyboard_focus_never_lands_on_a_date_before_today", async ({
    page,
  }) => {
    await openStep3(page);
    await openCalendar(page);
    // 12-25에서 위로 세 주: 12-18, 12-11, (12-04는 범위 밖)
    for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowUp");
    await expectActiveEnabled(page);
    await page.keyboard.press("PageUp");
    await expectActiveEnabled(page);
    await page.keyboard.press("Enter");
    await expect(calendar(page)).toHaveCount(0);
    // 범위 밖(11월, 12-07 이전)이 아니다
    const text = await dateRow(page).innerText();
    const m = /(\d{1,2})월\s*(\d{1,2})일/.exec(text);
    expect(m, text).not.toBeNull();
    const [mm, dd] = [Number(m?.[1]), Number(m?.[2])];
    expect(mm === 12 && dd >= 8, `고른 날짜 ${text}`).toBe(true);
  });

  test("tab_out_of_the_calendar_closes_it_without_trapping_focus", async ({
    page,
  }) => {
    await openStep3(page);
    const cal = await openCalendar(page);
    let left = false;
    for (let i = 0; i < 25 && !left; i += 1) {
      await page.keyboard.press("Tab");
      left = await page.evaluate(
        () => !document.activeElement?.closest('[role="dialog"]'),
      );
    }
    expect(left, "포커스가 달력 밖으로 나간다(가두지 않는다)").toBe(true);
    await expect(cal).toHaveCount(0);
    await expect(dateRow(page)).toContainText(dayName("2026-12-25"));
  });

  test("pressing_outside_closes_the_calendar_and_the_press_does_not_reach_what_is_under", async ({
    page,
  }) => {
    const api = await openStep3(page);
    await seasonNameField(page).fill("우리 연말");
    await dateRow(page).click();
    const cal = calendar(page);
    await expect(cal).toBeVisible();
    const calBox = await cal.boundingBox();
    if (!calBox) throw new Error("달력 상자가 없다");
    // 달력 밖에 있는 것 중 먼저 찾은 것을 누른다: "다음"(지나가면 4단계로 간다) 또는 시즌 이름 칸(지나가면 포커스가 간다)
    const inside = (x: number, y: number) =>
      x >= calBox.x &&
      x <= calBox.x + calBox.width &&
      y >= calBox.y &&
      y <= calBox.y + calBox.height;
    let pressed = false;
    for (const target of [next(page), seasonNameField(page)]) {
      const b = await target.boundingBox();
      if (!b) continue;
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
      if (inside(x, y) || y > 800) continue;
      await page.mouse.click(x, y);
      pressed = true;
      break;
    }
    if (!pressed) await page.mouse.click(4, 796);
    await expect(calendar(page)).toHaveCount(0);
    await expect(stepHeading(page, STEP3)).toBeVisible();
    await expect(linkCard(page)).toHaveCount(0);
    await expect(seasonNameField(page)).not.toBeFocused();
    await expect(dateRow(page)).toContainText(dayName("2026-12-25"));
    expect(api.callsTo("POST /seasons")).toHaveLength(0);
  });

  test("pressing_the_time_row_while_the_calendar_is_open_closes_it_and_opens_the_time_list", async ({
    page,
  }) => {
    await openStep3(page);
    await openCalendar(page);
    await timeRow(page).click();
    await expect(calendar(page)).toHaveCount(0);
    await expect(timeList(page)).toBeVisible();
  });

  test("calendar_stays_inside_a_320px_wide_window", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await openStep3(page);
    const cal = await openCalendar(page);
    const box = await cal.boundingBox();
    if (!box) throw new Error("달력 상자가 없다");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320 + 0.5);
  });
});

test.describe("time list (flows 10 시각 목록 1-7, Q10-461a A)", () => {
  test("time_list_has_48_half_hour_rows_with_the_chosen_one_selected_focused_and_scrolled_into_view", async ({
    page,
  }) => {
    await openStep3(page);
    const list = await openTimeList(page);
    await expect(timeOptions(page)).toHaveCount(48);
    const seven = option(page, slot(19, 0));
    await expect(seven).toHaveAccessibleName("저녁 7시");
    await expect(option(page, slot(19, 30))).toHaveAccessibleName(
      "저녁 7시 30분",
    );
    await expect(seven).toHaveAttribute("aria-selected", "true");
    await expect(
      list.locator('[role="option"][aria-selected="true"]'),
    ).toHaveCount(1);
    await expect(seven).toBeInViewport();
    await expectActiveIs(page, seven);
    await expect(calendar(page)).toHaveCount(0);
    expect(await showPickerCalls(page)).toBe(0);
  });

  test("picking_a_time_closes_the_list_changes_only_the_time_and_is_sent_as_the_seoul_instant", async ({
    page,
  }) => {
    const api = await openStep3(page);
    await openTimeList(page);
    await option(page, slot(19, 30)).click();
    await expect(timeList(page)).toHaveCount(0);
    await expect(timeRow(page)).toContainText("저녁 7시 30분");
    await expect(dateRow(page)).toContainText(dayName("2026-12-25"));
    await expect(timeRow(page)).toBeFocused();
    await seasonNameField(page).fill("우리 연말");
    await next(page).click();
    await createButton(page).click();
    await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
    expect(Date.parse(lastCreateBody(api).reveal_at)).toBe(
      Date.parse("2026-12-25T19:30:00+09:00"),
    );
  });

  test("calendar_then_time_list_together_send_the_chosen_seoul_instant", async ({
    page,
  }) => {
    const api = await openStep3(page);
    await dateRow(page).click();
    await dayButton(calendar(page), "2026-12-31").click();
    await expect(calendar(page)).toHaveCount(0);
    await timeRow(page).click();
    await option(page, slot(21, 30)).click();
    await expect(timeList(page)).toHaveCount(0);
    await seasonNameField(page).fill("우리 연말");
    await next(page).click();
    await createButton(page).click();
    await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
    const sent = lastCreateBody(api).reveal_at;
    expect(sent).toMatch(/(Z|[+-]\d{2}:\d{2})$/);
    expect(Date.parse(sent)).toBe(Date.parse("2026-12-31T21:30:00+09:00"));
    expect(await showPickerCalls(page)).toBe(0);
  });

  test("arrow_down_moves_one_row_and_enter_picks", async ({ page }) => {
    await openStep3(page);
    await openTimeList(page);
    await page.keyboard.press("ArrowDown");
    await expectActiveName(page, /^저녁 7시 30분$/);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expectActiveIs(page, option(page, slot(18, 30)));
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(timeList(page)).toHaveCount(0);
    await expect(timeRow(page)).toContainText("저녁 7시 30분");
    await expect(timeRow(page)).toBeFocused();
  });

  test("home_and_end_go_to_the_first_and_last_rows", async ({ page }) => {
    const api = await openStep3(page);
    await openTimeList(page);
    await page.keyboard.press("End");
    await expectActiveIs(page, option(page, 47));
    await page.keyboard.press("Home");
    await expectActiveIs(page, option(page, 0));
    await page.keyboard.press("Enter");
    await expect(timeList(page)).toHaveCount(0);
    await seasonNameField(page).fill("우리 연말");
    await next(page).click();
    await createButton(page).click();
    await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
    expect(Date.parse(lastCreateBody(api).reveal_at)).toBe(
      Date.parse("2026-12-25T00:00:00+09:00"),
    );
  });

  test("escape_closes_only_the_time_list_and_keeps_the_time", async ({
    page,
  }) => {
    await openStep3(page);
    await openTimeList(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(timeList(page)).toHaveCount(0);
    await expect(timeRow(page)).toContainText("저녁 7시");
    await expect(timeRow(page)).not.toContainText("30분");
    await expect(timeRow(page)).toBeFocused();
  });

  test("on_today_times_before_now_are_disabled_and_pressing_one_changes_nothing", async ({
    page,
  }) => {
    await openStep3(page);
    await dateRow(page).click();
    await dayButton(calendar(page), TODAY).click();
    await expect(calendar(page)).toHaveCount(0);
    await openTimeList(page);
    // 지금 = 서울 10:00(시계가 흐른다). 9:30은 지났고 10:30은 아직이다
    const past = option(page, slot(9, 30));
    await expect(past).toHaveAttribute("aria-disabled", "true");
    await expect(option(page, slot(0, 0))).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(option(page, slot(10, 30))).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await past.click({ force: true });
    await expect(timeList(page)).toBeVisible();
    await expect(option(page, slot(19, 0))).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(timeRow(page)).toContainText("저녁 7시");
  });

  test("on_a_later_day_morning_times_are_not_disabled", async ({ page }) => {
    await openStep3(page);
    await openTimeList(page);
    await expect(option(page, slot(9, 30))).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(option(page, 0)).not.toHaveAttribute("aria-disabled", "true");
  });

  test("changing_the_date_to_today_keeps_a_past_time_and_next_shows_the_error", async ({
    page,
  }) => {
    const api = await openStep3(page);
    await seasonNameField(page).fill("우리 연말");
    // 12-25에 아침 9시를 고르고
    await openTimeList(page);
    await option(page, slot(9, 0)).click();
    await expect(timeList(page)).toHaveCount(0);
    // 날짜를 오늘로 바꾸면 9시는 지난 시각이지만 저절로 바뀌지 않는다(시각 목록 6)
    await dateRow(page).click();
    await dayButton(calendar(page), TODAY).click();
    await expect(calendar(page)).toHaveCount(0);
    await openTimeList(page);
    await expect(option(page, slot(9, 0))).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("Escape");
    await next(page).click();
    await expect(alertWith(page)).toHaveCount(1);
    await expect(stepHeading(page, STEP3)).toBeVisible();
    await expect(linkCard(page)).toHaveCount(0);
    expect(api.callsTo("POST /seasons")).toHaveLength(0);
  });

  test("untouched_default_is_still_december_25_at_19_seoul", async ({
    page,
  }) => {
    const api = await openStep3(page);
    await seasonNameField(page).fill("우리 연말");
    await next(page).click();
    await createButton(page).click();
    await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
    expect(Date.parse(lastCreateBody(api).reveal_at)).toBe(
      Date.parse(DEFAULT_REVEAL_AT),
    );
  });
});
