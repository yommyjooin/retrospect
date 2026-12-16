// 터치 기기(휴대폰·태블릿 손가락)의 날짜·시각 고르기는 지금 그대로다(#461 "휴대폰은 기본").
// 명세: docs/design/flows/10-season-manage.md "기기 가르기" 표 둘째 줄(거짓 → 기기 선택기, 지금 동작 그대로), system.md 8-3(showPicker).
// 이 파일은 프로젝트 설정(chromium-360·chromium-390·webkit-390, hasTouch: true)을 그대로 쓴다. 지금 구현에서도 통과해야 한다.
// 틀렸다면 보일 증거: 터치 기기에서 달력(dialog "날짜")이나 시각 목록(listbox "시각")이 뜬다.
import { expect, test, type Page } from "@playwright/test";
import { installApi } from "../flow-04/fake-api";
import {
  dialog,
  lastCreateBody,
  createButton,
  manageRow,
  next,
  seasonNameField,
  setDateTime,
  toStep3,
} from "../flow-04/helpers";
import {
  calendar,
  dayName,
  matchesFinePointer,
  showPickerCalls,
  spyShowPicker,
  timeList,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 닫힌 줄의 글(역할을 가정하지 않는다: 지금 부품이 버튼이든 label이든 그 글을 누른다) */
const rowText = (p: Page | ReturnType<typeof dialog>, text: string) =>
  p.getByText(text).first();

test("touch_projects_do_not_match_hover_and_fine_pointer", async ({ page }) => {
  await installApi(page, { loggedIn: true });
  await page.goto("/");
  expect(await matchesFinePointer(page)).toBe(false);
});

test("on_touch_the_create_step_keeps_the_device_pickers_and_never_opens_the_calendar_or_time_list", async ({
  page,
}) => {
  const api = await installApi(page, { loggedIn: true });
  await spyShowPicker(page);
  await toStep3(page);
  await expect(page.locator('input[type="date"]')).toHaveCount(1);
  await expect(page.locator('input[type="time"]')).toHaveCount(1);
  await rowText(page, dayName("2026-12-25")).click();
  await page.waitForTimeout(400);
  await expect(calendar(page)).toHaveCount(0);
  await expect(page.getByRole("grid")).toHaveCount(0);
  await rowText(page, "저녁 7시").click();
  await page.waitForTimeout(400);
  await expect(timeList(page)).toHaveCount(0);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  // 줄을 누르면 기기 선택기를 부른다(system.md 8-3 showPicker)
  expect(await showPickerCalls(page)).toBeGreaterThanOrEqual(2);
  // 기기 선택기로 고른 값이 그대로 간다
  await seasonNameField(page).fill("우리 연말");
  await setDateTime(page, "2026-12-31", "21:30");
  await next(page).click();
  await createButton(page).click();
  await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
  expect(Date.parse(lastCreateBody(api).reveal_at)).toBe(
    Date.parse("2026-12-31T21:30:00+09:00"),
  );
});

test("on_touch_the_manage_reveal_sheet_keeps_the_device_pickers", async ({
  page,
}) => {
  const api = await installApi(page, { loggedIn: true, seasons: [{}] });
  await spyShowPicker(page);
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
  await manageRow(page, "공개일").click();
  const sheet = dialog(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('input[type="date"]')).toHaveCount(1);
  await expect(sheet.locator('input[type="time"]')).toHaveCount(1);
  await rowText(sheet, dayName("2026-12-25")).click();
  await page.waitForTimeout(400);
  await expect(calendar(page)).toHaveCount(0);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect(await showPickerCalls(page)).toBeGreaterThanOrEqual(1);
  await setDateTime(sheet, "2026-12-27", "19:00");
  await sheet.getByRole("button", { name: "저장", exact: true }).click();
  await expect
    .poll(() => api.callsTo("PUT /seasons/{id}/reveal-at").length)
    .toBe(1);
  const body = (api.callsTo("PUT /seasons/{id}/reveal-at")[0]?.body ??
    {}) as Record<string, unknown>;
  expect(Date.parse(String(body["reveal_at"]))).toBe(
    Date.parse("2026-12-27T19:00:00+09:00"),
  );
});
