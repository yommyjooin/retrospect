// 터치 기기(휴대폰·태블릿 손가락)는 기기 선택기를 쓴다(#461 "휴대폰은 기본"). 줄을 누르면 닿는 것이 진짜 기기 칸이다(#746).
// 명세: docs/design/flows/10-season-manage.md "기기 가르기" 표 둘째 줄(거짓 → 기기 선택기), 이슈 #746 계약 1·2.
// #746 전에는 showPicker를 부른 수를 셌다. 아이폰은 그 함수로 선택기를 열지 않아 놓쳤다. 줄의 모든 점·쓰는 곳 다섯은 ../date-time-touch/ 가 본다.
// 이 파일은 프로젝트 설정(chromium-360·chromium-390·webkit-390, hasTouch: true)을 그대로 쓴다.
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
  timeList,
} from "./helpers";
import {
  breakShowPicker,
  expectRowIsTheField,
  expectRowText,
  fieldOf,
  settledRow,
  type Kind,
  type Scope,
} from "../date-time-touch/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 줄의 모든 점이 그 줄의 칸인지 보고, 줄 가운데를 손가락으로 누른다. 누름이 끝난 것은 칸의 초점으로 안다 */
async function pressRow(page: Page, scope: Scope, kind: Kind): Promise<void> {
  await expectRowIsTheField(page, scope, kind);
  const r = await settledRow(scope, kind);
  await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  await expect(fieldOf(scope, kind)).toBeFocused();
}

test("touch_projects_do_not_match_hover_and_fine_pointer", async ({ page }) => {
  await installApi(page, { loggedIn: true });
  await page.goto("/");
  expect(await matchesFinePointer(page)).toBe(false);
});

test("on_touch_the_create_step_keeps_the_device_pickers_and_never_opens_the_calendar_or_time_list", async ({
  page,
}) => {
  const api = await installApi(page, { loggedIn: true });
  await breakShowPicker(page, "does_nothing");
  await toStep3(page);
  await expect(page.locator('input[type="date"]')).toHaveCount(1);
  await expect(page.locator('input[type="time"]')).toHaveCount(1);
  await expectRowText(page, "date", dayName("2026-12-25"));
  await pressRow(page, page, "date");
  await expect(calendar(page)).toHaveCount(0);
  await expect(page.getByRole("grid")).toHaveCount(0);
  await expectRowText(page, "time", "저녁 7시");
  await pressRow(page, page, "time");
  await expect(timeList(page)).toHaveCount(0);
  await expect(page.getByRole("listbox")).toHaveCount(0);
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
  await breakShowPicker(page, "does_nothing");
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
  await manageRow(page, "공개일").click();
  const sheet = dialog(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('input[type="date"]')).toHaveCount(1);
  await expect(sheet.locator('input[type="time"]')).toHaveCount(1);
  await expectRowText(sheet, "date", dayName("2026-12-25"));
  await pressRow(page, sheet, "date");
  await pressRow(page, sheet, "time");
  await expect(calendar(page)).toHaveCount(0);
  await expect(page.getByRole("listbox")).toHaveCount(0);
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
