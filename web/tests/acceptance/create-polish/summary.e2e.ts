// #675 3절: 4단계 요약 "이렇게 만들어요".
// 명세: flows 10 '요약 "이렇게 만들어요"' 표(틀, 줄 모양, 줄 순서, 시즌 이름, 질문 "외 {N}개", 공개일, 누가, 스크린리더 dl),
// 12-21 #675·#730 "테마 칸 없앰"(요약 테마 줄 없음, 명세 2698575b),
// "날짜 줄·요약의 글자"(12-16 #459). 대표 12-22 #675 "3절 안A". 테스트 시계: 서울 2026-12-08.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi, type FakeApi } from "../flow-04/fake-api";
import {
  STEP3,
  YEAR_END,
  addQuestion,
  createButton,
  linkCard,
  next,
  onlyMeCard,
  ownerRow,
  removeQuestion,
  seasonNameField,
  setDateTime,
  stepHeading,
  toStep2,
  toStep3,
  toStep4,
} from "../flow-04/helpers";
import { THIRTY, boxOf, setYearEndQuestions } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const P1 = YEAR_END[0]?.text ?? "";
const P4 = YEAR_END[3]?.text ?? "";
const LAST_Q = YEAR_END.at(-1)?.text ?? "";

const summary = (p: Page) =>
  p.locator("dl").filter({ has: p.locator("dt", { hasText: "시즌 이름" }) });
const dt = (p: Page, label: string) =>
  summary(p).locator(`xpath=.//dt[normalize-space(.)="${label}"]`);
const dd = (p: Page, label: string) =>
  summary(p).locator(
    `xpath=.//dt[normalize-space(.)="${label}"]/following-sibling::dd[1]`,
  );
const flat = async (l: Locator) =>
  (await l.innerText()).replace(/\s+/g, " ").trim();

/** 3단계에서 4단계로 */
async function step3To4(page: Page, title = "우리 연말"): Promise<void> {
  await expect(stepHeading(page, STEP3)).toBeVisible();
  await seasonNameField(page).fill(title);
  await next(page).click();
  await expect(linkCard(page)).toBeVisible();
}

async function open4(page: Page, title = "우리 연말"): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true });
  await toStep4(page, title);
  return api;
}

test.describe("step 4 summary", () => {
  test("summary_is_a_dl_titled_this_way_in_order_name_questions_reveal_who", async ({
    page,
  }) => {
    await open4(page);
    await expect(
      page.getByText("이렇게 만들어요", { exact: true }),
    ).toBeVisible();
    await expect(summary(page)).toHaveCount(1);
    const labels = (await summary(page).locator("dt").allInnerTexts()).map(
      (x) => x.trim(),
    );
    // 12-21 #675·#730 "테마 칸 없앰": 연말 회고를 골라도 테마 줄이 없다(앞 판은 테마 "연말 회고" 줄)
    expect(labels, "줄 순서: 시즌 이름 → 질문 → 공개일 → 누가").toEqual([
      "시즌 이름",
      "질문",
      "공개일",
      "누가",
    ]);
    await expect(dt(page, "테마"), "테마 줄 없음").toHaveCount(0);
  });

  test("summary_has_no_theme_row_when_the_theme_is_empty", async ({ page }) => {
    await installApi(page, { loggedIn: true });
    await toStep2(page, "직접 짓기");
    await addQuestion(page, "직접 지은 질문은?");
    await next(page).click();
    await step3To4(page);
    const labels = (await summary(page).locator("dt").allInnerTexts()).map(
      (x) => x.trim(),
    );
    // 직접 짓기도 테마 줄이 없다(12-21 #675·#730 "테마 칸 없앰": 어느 세트든 줄이 없다)
    expect(labels, "테마 줄이 없다").toEqual([
      "시즌 이름",
      "질문",
      "공개일",
      "누가",
    ]);
  });

  test("summary_uses_the_new_labels_not_the_old_ones", async ({ page }) => {
    await open4(page);
    await expect(dt(page, "날짜"), '"날짜" → "공개일"').toHaveCount(0);
    // 요약 안의 이름 칸만 본다(4단계 화면 제목은 이 절의 범위 밖)
    await expect(
      dt(page, "누가 들어올까요?"),
      '"누가 들어올까요?" → "누가"',
    ).toHaveCount(0);
    await expect(dt(page, "공개일")).toHaveCount(1);
    await expect(dt(page, "누가")).toHaveCount(1);
  });

  test("each_summary_row_has_its_name_above_its_value_at_the_same_left", async ({
    page,
  }) => {
    await open4(page);
    for (const label of ["시즌 이름", "질문", "공개일", "누가"]) {
      const t = await boxOf(dt(page, label));
      const d = await boxOf(dd(page, label));
      expect(d.y, `이름이 위, 값이 아래: ${label}`).toBeGreaterThanOrEqual(
        t.y + t.height - 1,
      );
      expect(Math.abs(d.x - t.x), `같은 왼쪽: ${label}`).toBeLessThanOrEqual(2);
    }
  });

  test("summary_has_nothing_to_press", async ({ page }) => {
    await open4(page);
    await expect(summary(page).getByRole("button")).toHaveCount(0);
    await expect(summary(page).getByRole("link")).toHaveCount(0);
  });

  test("summary_name_is_the_full_40_character_name_in_the_title_text_style", async ({
    page,
  }) => {
    const title = Array.from({ length: 40 }, (_v, i) =>
      String.fromCharCode(0xac00 + i * 3),
    ).join("");
    await open4(page, title);
    const v = dd(page, "시즌 이름");
    expect(await flat(v), "줄이지 않는다(Q10-15)").toBe(title);
    const style = await v.evaluate((el) => {
      let x: Element = el;
      while (
        x.children.length === 1 &&
        x.firstElementChild &&
        (x.firstElementChild.textContent ?? "") === (x.textContent ?? "")
      ) {
        x = x.firstElementChild;
      }
      const cs = getComputedStyle(x);
      return {
        size: parseFloat(cs.fontSize),
        weight: Number(cs.fontWeight),
        clipped:
          (x as HTMLElement).scrollWidth > (x as HTMLElement).clientWidth + 1 ||
          cs.textOverflow === "ellipsis",
      };
    });
    expect(style.size, "--t-title(18px)").toBeCloseTo(18, 0);
    expect(style.weight, "--t-title(700)").toBeGreaterThanOrEqual(700);
    expect(style.clipped, '잘리거나 "…"로 줄지 않는다').toBe(false);
  });

  test("summary_questions_show_the_first_question_and_others_count_without_reveal_questions", async ({
    page,
  }) => {
    await open4(page);
    // 연말 회고: 공개 전 12개 + 공개일 질문 1개 → "외 11개"(공개일 질문은 세지 않는다)
    expect(await flat(dd(page, "질문"))).toBe(`${P1} 외 11개`);
  });

  test("summary_questions_follow_the_step2_order_and_count", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep2(page);
    await ownerRow(page, P4).click();
    for (let place = 3; place >= 1; place -= 1) {
      await page
        .getByRole("button", { name: "위로 옮기기", exact: true })
        .click();
      await expect(
        page.getByRole("status").filter({ hasText: `${place}번째로 옮겼어요` }),
      ).toHaveCount(1);
    }
    await removeQuestion(page, LAST_Q);
    await next(page).click();
    await step3To4(page);
    expect(
      await flat(dd(page, "질문")),
      "첫 질문 = 2단계 순서의 첫 질문, 외 N = 질문 수 − 1",
    ).toBe(`${P4} 외 10개`);
  });

  test("summary_with_one_question_has_no_others_count", async ({ page }) => {
    await installApi(page, { loggedIn: true });
    await toStep2(page, "직접 짓기");
    await addQuestion(page, "하나뿐인 질문은?");
    await next(page).click();
    await step3To4(page);
    expect(await flat(dd(page, "질문"))).toBe("하나뿐인 질문은?");
  });

  test("summary_with_thirty_questions_says_others_29", async ({ page }) => {
    const api = await installApi(page, { loggedIn: true });
    setYearEndQuestions(api, THIRTY);
    await toStep3(page);
    await step3To4(page);
    expect(await flat(dd(page, "질문"))).toBe(
      `${THIRTY[0]?.text ?? ""} 외 29개`,
    );
  });

  const reveals = [
    {
      id: "default",
      date: null,
      time: null,
      want: "12월 25일 금요일 · 저녁 7시",
    },
    {
      id: "next_year",
      date: "2027-01-01",
      time: "21:30",
      want: "2027년 1월 1일 금요일 · 저녁 9시 30분",
    },
  ] as const;
  for (const r of reveals) {
    test(`summary_reveal_value_is_date_weekday_and_time_${r.id}`, async ({
      page,
    }) => {
      await installApi(page, { loggedIn: true });
      await toStep3(page);
      if (r.date && r.time) await setDateTime(page, r.date, r.time);
      await step3To4(page);
      expect(await flat(dd(page, "공개일"))).toBe(r.want);
    });
  }

  test("summary_who_follows_the_chosen_card", async ({ page }) => {
    const api = await open4(page);
    expect(await flat(dd(page, "누가"))).toBe("링크가 있는 사람");
    await onlyMeCard(page).click();
    await expect.poll(() => flat(dd(page, "누가"))).toBe("나만");
    await linkCard(page).click();
    await expect.poll(() => flat(dd(page, "누가"))).toBe("링크가 있는 사람");
    await expect(createButton(page)).toBeVisible();
    expect(api.callsTo("POST /seasons")).toHaveLength(0);
  });

  test("summary_name_is_the_name_from_step3", async ({ page }) => {
    await open4(page, "우리 연말");
    expect(await flat(dd(page, "시즌 이름"))).toBe("우리 연말");
  });
});
