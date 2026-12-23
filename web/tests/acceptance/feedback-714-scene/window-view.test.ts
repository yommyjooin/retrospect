// #714 23: 아지트 방 창밖은 기기 시각·날짜를 따른다(순수 함수).
// 명세: docs/design/flows/11-azit-diary.md "아지트 방 F2·F3·F4 (12-22 #714)" F3 줄 — 새벽 5–8시, 낮 8–16시, 노을 16–19시,
// 밤 19–5시(경계 시각은 뒤 칸. 예: 8:00은 낮). 눈: 12·1·2월 내림, 3월 가끔, 4–11월 없음.
// 공개 모양은 contract.ts. Date는 지역 시각으로 만든다(new Date(y, m, d, h, …)): 기기 시계 = 그 Date의 지역 시각.
import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import type { WindowSnow, WindowTime, WindowViewApi } from "./contract";
import { loadWindowView } from "./load";

let api: WindowViewApi;
beforeAll(async () => {
  api = await loadWindowView();
});

/** 명세 표를 옮긴 기준(시) */
const timeOfHour = (h: number): WindowTime =>
  h >= 5 && h < 8
    ? "dawn"
    : h >= 8 && h < 16
      ? "day"
      : h >= 16 && h < 19
        ? "dusk"
        : "night";

/** 명세 표를 옮긴 기준(월, 1–12) */
const snowOfMonth = (m: number): WindowSnow =>
  m === 12 || m === 1 || m === 2 ? "falls" : m === 3 ? "sometimes" : "none";

/** 지역 시각 Date(월은 1–12) */
const local = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0) =>
  new Date(y, mo - 1, d, h, mi, s, ms);

describe("window time of day (F3 시각)", () => {
  const cases: { id: string; at: [number, number, number, number, number, number, number]; time: WindowTime }[] = [
    { id: "0459_59_999-night", at: [2027, 1, 5, 4, 59, 59, 999], time: "night" },
    { id: "0500-dawn", at: [2027, 1, 5, 5, 0, 0, 0], time: "dawn" },
    { id: "0759_59_999-dawn", at: [2027, 1, 5, 7, 59, 59, 999], time: "dawn" },
    { id: "0800-day", at: [2027, 1, 5, 8, 0, 0, 0], time: "day" },
    { id: "1559_59_999-day", at: [2027, 1, 5, 15, 59, 59, 999], time: "day" },
    { id: "1600-dusk", at: [2027, 1, 5, 16, 0, 0, 0], time: "dusk" },
    { id: "1859_59_999-dusk", at: [2027, 1, 5, 18, 59, 59, 999], time: "dusk" },
    { id: "1900-night", at: [2027, 1, 5, 19, 0, 0, 0], time: "night" },
    { id: "2359_59_999-night", at: [2027, 1, 5, 23, 59, 59, 999], time: "night" },
    { id: "0000-night", at: [2027, 1, 6, 0, 0, 0, 0], time: "night" },
  ];
  for (const c of cases)
    it(`boundary_hour_belongs_to_the_later_band_${c.id}`, () => {
      expect(api.windowView(local(...c.at)).time).toBe(c.time);
    });

  it("every_minute_of_a_day_follows_the_four_bands", () => {
    for (let m = 0; m < 24 * 60; m += 1) {
      const h = Math.floor(m / 60);
      expect(api.windowView(local(2027, 7, 15, h, m % 60)).time, `${h}:${m % 60}`).toBe(timeOfHour(h));
    }
  });

  it("time_of_day_does_not_depend_on_the_month", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 59 }),
        (mo, d, h, mi) => {
          expect(api.windowView(local(2027, mo, d, h, mi)).time).toBe(timeOfHour(h));
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("snow by month (F3 눈)", () => {
  const cases: { id: string; at: [number, number, number, number, number, number, number]; snow: WindowSnow }[] = [
    { id: "nov30_last_ms-none", at: [2027, 11, 30, 23, 59, 59, 999], snow: "none" },
    { id: "dec1_first_ms-falls", at: [2027, 12, 1, 0, 0, 0, 0], snow: "falls" },
    { id: "dec31_last_ms-falls", at: [2027, 12, 31, 23, 59, 59, 999], snow: "falls" },
    { id: "jan1-falls", at: [2027, 1, 1, 0, 0, 0, 0], snow: "falls" },
    { id: "feb28_last_ms-falls", at: [2027, 2, 28, 23, 59, 59, 999], snow: "falls" },
    { id: "feb29_leap-falls", at: [2028, 2, 29, 12, 0, 0, 0], snow: "falls" },
    { id: "mar1_first_ms-sometimes", at: [2027, 3, 1, 0, 0, 0, 0], snow: "sometimes" },
    { id: "mar31_last_ms-sometimes", at: [2027, 3, 31, 23, 59, 59, 999], snow: "sometimes" },
    { id: "apr1_first_ms-none", at: [2027, 4, 1, 0, 0, 0, 0], snow: "none" },
    { id: "jul15-none", at: [2027, 7, 15, 12, 0, 0, 0], snow: "none" },
  ];
  for (const c of cases)
    it(`month_boundary_snow_${c.id}`, () => {
      expect(api.windowView(local(...c.at)).snow).toBe(c.snow);
    });

  it("every_month_follows_the_snow_table_at_any_hour", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2026, max: 2040 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        fc.integer({ min: 0, max: 23 }),
        (y, mo, d, h) => {
          expect(api.windowView(local(y, mo, d, h)).snow).toBe(snowOfMonth(mo));
        },
      ),
      { numRuns: 300 },
    );
  });
});
