// 컴퓨터 날짜·시각 고르기(#461)를 따라가는 손잡이. 셀렉터는 역할·접근 가능한 이름만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 흐름 04 것을 그대로 쓴다(../flow-04/fake-api.ts, 고치지 않는다).
import { expect, type Locator, type Page } from "@playwright/test";
import { escapeRe } from "../flow-04/helpers";

/** 컴퓨터: 마우스 + 큰 창. 이 설정에서 `(hover: hover) and (pointer: fine)`이 참이다(브리핑 12-16, 잰 값) */
export const DESKTOP = {
  viewport: { width: 1280, height: 800 },
  hasTouch: false,
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
} as const;

export const FINE_POINTER = "(hover: hover) and (pointer: fine)";

/** 달력: role=dialog, 이름 "날짜"(flows 10 "접근성", 정함 PM 12-16) */
export const calendar = (p: Page | Locator) =>
  p.getByRole("dialog", { name: "날짜", exact: true });
/** 시각 목록: role=listbox, 이름 "시각"(flows 10, 정함 PM 12-16) */
export const timeList = (p: Page | Locator) =>
  p.getByRole("listbox", { name: "시각", exact: true });
export const timeOptions = (p: Page | Locator) =>
  timeList(p).getByRole("option");
/** 닫힌 날짜 줄 "날짜 · 12월 25일 금요일 ›"(system.md 8-3). 컴퓨터에서 누르면 달력이 열리고 포커스가 돌아오는 곳이라 버튼으로 본다(TD) */
export const dateRow = (p: Page | Locator) =>
  p.getByRole("button", { name: /^\s*날짜/ });
/** 닫힌 시각 줄 "시각 · 저녁 7시 ›" */
export const timeRow = (p: Page | Locator) =>
  p.getByRole("button", { name: /^\s*시각/ });
export const prevMonth = (cal: Locator) =>
  cal.getByRole("button", { name: "이전 달", exact: true });
export const nextMonth = (cal: Locator) =>
  cal.getByRole("button", { name: "다음 달", exact: true });

const WEEKDAYS = [
  "일요일",
  "월요일",
  "화요일",
  "수요일",
  "목요일",
  "금요일",
  "토요일",
] as const;

/** 'YYYY-MM-DD' → "12월 25일 금요일"(flows 10 "날짜 버튼의 이름") */
export function dayName(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}월 ${d}일 ${WEEKDAYS[wd]}`;
}

/** 달력의 날짜 버튼. 이름에 "12월 25일 금요일"이 든다(오늘이면 "오늘"이 더 붙을 수 있다) */
export const dayButton = (cal: Locator, ymd: string) =>
  cal.getByRole("button", {
    name: new RegExp(`(^|\\s|,)${escapeRe(dayName(ymd))}(\\s|,|$)`),
  });

/** 'YYYY-MM-DD'에 n일을 더한다(달력 날짜 셈) */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 30분 칸 번호(00:00 = 0, 19:00 = 38, 23:30 = 47) */
export const slot = (hh: number, mm: 0 | 30) => hh * 2 + (mm === 30 ? 1 : 0);

/**
 * 지금 키보드가 가리키는 것(포커스, 또는 포커스한 요소의 aria-activedescendant)에 표시를 달고 그 로케이터를 준다.
 * 달력 날짜·시각 줄 어느 쪽 방식(진짜 포커스, activedescendant)이든 같게 본다.
 */
export function active(page: Page): Locator {
  return page.locator('[data-td-active="1"]');
}
async function markActive(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll("[data-td-active]")))
      el.removeAttribute("data-td-active");
    let el: Element | null = document.activeElement;
    const id = el?.getAttribute("aria-activedescendant");
    if (id) el = document.getElementById(id);
    el?.setAttribute("data-td-active", "1");
  });
}
/** 키보드가 가리키는 것의 이름이 re에 맞을 때까지 기다린다 */
export async function expectActiveName(page: Page, re: RegExp): Promise<void> {
  await expect(async () => {
    await markActive(page);
    await expect(active(page)).toHaveAccessibleName(re, { timeout: 250 });
  }).toPass({ timeout: 5_000 });
}
/** 키보드가 가리키는 것이 이 요소일 때까지 기다린다 */
export async function expectActiveIs(
  page: Page,
  target: Locator,
): Promise<void> {
  await expect(async () => {
    await markActive(page);
    const same = await target.evaluate(
      (el) => el.getAttribute("data-td-active") === "1",
    );
    expect(same).toBe(true);
  }).toPass({ timeout: 5_000 });
}
/** 키보드가 가리키는 것이 aria-disabled가 아니다 */
export async function expectActiveEnabled(page: Page): Promise<void> {
  await markActive(page);
  await expect(active(page)).toHaveCount(1);
  await expect(active(page)).not.toHaveAttribute("aria-disabled", "true");
}

/** 이 칸 i번째 시각 줄 */
export const option = (p: Page | Locator, i: number) => timeOptions(p).nth(i);

/** showPicker() 부른 수를 센다. 페이지보다 먼저 심는다. 기기 기본 선택기가 실제로 뜨지 않게 아무 일도 하지 않는 함수로 바꾼다 */
export async function spyShowPicker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __tdShowPicker: number };
    w.__tdShowPicker = 0;
    Object.defineProperty(HTMLInputElement.prototype, "showPicker", {
      configurable: true,
      writable: true,
      value: function showPicker() {
        w.__tdShowPicker += 1;
      },
    });
  });
}
export const showPickerCalls = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __tdShowPicker: number }).__tdShowPicker,
  );

export const matchesFinePointer = (page: Page) =>
  page.evaluate((q) => matchMedia(q).matches, FINE_POINTER);

/** 다음 달 버튼을 n번 누른다 */
export async function forwardMonths(cal: Locator, n: number): Promise<void> {
  for (let i = 0; i < n; i += 1) await nextMonth(cal).click();
}
