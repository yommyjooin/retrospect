// #675 4절: 3단계 시즌 이름 칸(미리 채우기, 손댄 이름, 지우기 ×, "31/40", 40자에서 멈춤, 코드 포인트).
// 명세: flows 10 "시즌 이름 칸"(공통 상태, 미리 채우기 표, {올해}·{세트 이름}, 그만두기, 안내 없음, 글자색, 칸 동작 표,
// 글자 수 규칙 세 줄), 분기표 "시즌 이름 빈 칸으로 다음"·"× 그만두기", requirements/season-create.md 수용 기준(12-22 #675),
// [계약 seasons] title 1–40자(코드 포인트, 앞뒤 공백 제거). ❓Q10-675e 기본값 A(만들기를 연 때의 서울 연도).
// 대표 12-22 #675 "4절 ㅇㅋ". 테스트 시계: 서울 2026-12-08(../flow-04/fake-api.ts NOW).
import fc from "fast-check";
import { expect, test, type Page } from "@playwright/test";
import { installApi, type FakeApi } from "../flow-04/fake-api";
import {
  STEP1,
  STEP2,
  STEP3,
  addQuestion,
  alertWith,
  createButton,
  dialog,
  lastCreateBody,
  linkCard,
  next,
  openStep1,
  seasonNameField,
  setCard,
  setDateTime,
  stepHeading,
  toStep3,
} from "../flow-04/helpers";
import {
  EMPTY_NAME_ERROR,
  anyCounter,
  backButton,
  boxOf,
  codePoints,
  counterText,
  nameClear,
  quitButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const field = seasonNameField;

/** 2단계에서 3단계로(질문이 없어 막히면 하나 더하고 간다) */
async function step2To3(page: Page): Promise<void> {
  await expect(stepHeading(page, STEP2)).toBeVisible();
  await next(page).click();
  const s3 = stepHeading(page, STEP3);
  if (!(await s3.isVisible().catch(() => false))) {
    await expect(s3.or(alertWith(page)).first()).toBeVisible();
    if (!(await s3.isVisible())) {
      await addQuestion(page, "직접 지은 질문은?");
      await next(page).click();
    }
  }
  await expect(s3).toBeVisible();
}

/** 1단계에서 세트를 고르고 3단계까지 */
async function chooseAndGo(page: Page, set: string): Promise<void> {
  await expect(stepHeading(page, STEP1)).toBeVisible();
  await setCard(page, set).click();
  await next(page).click();
  await step2To3(page);
}

/** 3단계에서 1단계로 */
async function backToStep1(page: Page): Promise<void> {
  await backButton(page).click();
  await expect(stepHeading(page, STEP2)).toBeVisible();
  await backButton(page).click();
  await expect(stepHeading(page, STEP1)).toBeVisible();
}

async function openStep3(page: Page, set = "연말 회고"): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true });
  await openStep1(page);
  await chooseAndGo(page, set);
  return api;
}

/** 칸 끝에 글을 친다(손댄 이름) */
async function typeAtEnd(page: Page, text: string): Promise<void> {
  await field(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

test.describe("prefill", () => {
  const sets = [
    { id: "year_end", set: "연말 회고", want: "2026 연말 회고" },
    { id: "relationship", set: "관계 회고", want: "2026 관계 회고" },
    { id: "custom", set: "직접 짓기", want: "" },
  ];
  for (const { id, set, want } of sets) {
    test(`name_is_prefilled_from_the_${id}_set`, async ({ page }) => {
      await openStep3(page, set);
      await expect(field(page)).toHaveValue(want);
    });
  }

  test("name_is_prefilled_from_the_set_chosen_at_first_without_pressing_a_card", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await openStep1(page);
    await next(page).click();
    await step2To3(page);
    await expect(
      field(page),
      "처음 골라진 세트(연말 회고)로 채운다",
    ).toHaveValue("2026 연말 회고");
  });

  test("changing_the_reveal_date_to_next_year_keeps_the_name", async ({
    page,
  }) => {
    await openStep3(page);
    await setDateTime(page, "2027-01-05", "19:00");
    await expect(
      field(page),
      "{올해}는 공개일을 따르지 않는다(Q10-675e A)",
    ).toHaveValue("2026 연말 회고");
  });

  test("prefilled_name_is_sent_in_the_create_request", async ({ page }) => {
    const api = await openStep3(page);
    await next(page).click();
    await expect(linkCard(page)).toBeVisible();
    await createButton(page).click();
    await expect.poll(() => api.callsTo("POST /seasons").length).toBe(1);
    expect(lastCreateBody(api).title).toBe("2026 연말 회고");
  });

  test("untouched_name_follows_every_set_change", async ({ page }) => {
    await openStep3(page);
    await expect(field(page)).toHaveValue("2026 연말 회고");
    await backToStep1(page);
    await chooseAndGo(page, "관계 회고");
    await expect(field(page)).toHaveValue("2026 관계 회고");
    await backToStep1(page);
    await chooseAndGo(page, "직접 짓기");
    await expect(field(page), "직접 짓기면 빈 칸").toHaveValue("");
    await backToStep1(page);
    await chooseAndGo(page, "연말 회고");
    await expect(field(page)).toHaveValue("2026 연말 회고");
  });

  const touches = [
    {
      id: "typed",
      touch: (page: Page) => typeAtEnd(page, " 모임"),
      want: "2026 연말 회고 모임",
    },
    {
      id: "cleared_by_x",
      touch: (page: Page) => nameClear(page).click(),
      want: "",
    },
    {
      id: "typed_then_restored",
      touch: async (page: Page) => {
        await typeAtEnd(page, "!");
        await page.keyboard.press("Backspace");
      },
      want: "2026 연말 회고",
    },
  ];
  for (const { id, touch, want } of touches) {
    test(`touched_name_${id}_stays_when_the_set_changes`, async ({ page }) => {
      await openStep3(page);
      await touch(page);
      await expect(field(page)).toHaveValue(want);
      await backToStep1(page);
      await chooseAndGo(page, "관계 회고");
      await expect(
        field(page),
        "손댄 이름은 세트를 바꿔도 그대로(값이 처음과 같아져도, 빈 칸이어도)",
      ).toHaveValue(want);
    });
  }
});

test.describe("year is the Seoul year when create opened", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  test("seoul_new_year_while_the_device_is_still_in_the_old_year_uses_the_seoul_year", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    // 서울 2027-01-01 00:30 = 로스앤젤레스 2026-12-31 07:30
    await page.clock.setSystemTime(new Date("2026-12-31T15:30:00Z"));
    await openStep1(page);
    await chooseAndGo(page, "연말 회고");
    await expect(field(page)).toHaveValue("2027 연말 회고");
  });
});

test.describe("year is the Seoul year, device ahead", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });
  test("device_in_the_new_year_while_seoul_is_still_in_the_old_year_uses_the_seoul_year", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    // 서울 2026-12-31 23:30 = 키리티마티(UTC+14) 2027-01-01 04:30
    await page.clock.setSystemTime(new Date("2026-12-31T14:30:00Z"));
    await openStep1(page);
    await chooseAndGo(page, "관계 회고");
    await expect(field(page)).toHaveValue("2026 관계 회고");
  });
});

test.describe("field behaviour", () => {
  test("pressing_the_field_puts_the_caret_at_the_end_without_selecting", async ({
    page,
  }) => {
    await openStep3(page);
    const caret = () =>
      field(page).evaluate((el) => {
        const i = el as HTMLInputElement;
        return [i.selectionStart, i.selectionEnd, i.value.length];
      });
    await field(page).click();
    await expect
      .poll(caret, { message: "마우스로 누름: 커서가 글 끝, 선택 없음" })
      .toEqual([10, 10, 10]);
    await page.getByRole("heading", { name: STEP3 }).click();
    await field(page).tap();
    await expect
      .poll(caret, { message: "손가락으로 누름: 커서가 글 끝, 선택 없음" })
      .toEqual([10, 10, 10]);
  });

  test("pressing_inside_the_prefilled_text_puts_the_caret_at_the_end_without_selecting", async ({
    page,
  }) => {
    // 칸 가운데(글 끝보다 오른쪽)를 누르면 브라우저 기본으로도 커서가 끝에 간다. 글 안쪽(앞쪽 글자 위)을 누른다
    await openStep3(page);
    const caret = () =>
      field(page).evaluate((el) => {
        const i = el as HTMLInputElement;
        return [i.selectionStart, i.selectionEnd, i.value.length];
      });
    const pad = await field(page).evaluate(
      (el) =>
        parseFloat(getComputedStyle(el).paddingLeft) +
        parseFloat(getComputedStyle(el).borderLeftWidth),
    );
    const f = await boxOf(field(page));
    const at = { x: pad + 6, y: f.height / 2 };
    await field(page).click({ position: at });
    await expect
      .poll(caret, {
        message: "마우스로 앞쪽 글자 위를 누름: 커서가 글 끝, 선택 없음",
      })
      .toEqual([10, 10, 10]);
    await page.getByRole("heading", { name: STEP3 }).click();
    await expect(field(page)).not.toBeFocused();
    await page.touchscreen.tap(f.x + at.x, f.y + at.y);
    await expect(field(page)).toBeFocused();
    await expect
      .poll(caret, {
        message: "손가락으로 앞쪽 글자 위를 누름: 커서가 글 끝, 선택 없음",
      })
      .toEqual([10, 10, 10]);
  });

  test("tabbing_into_the_field_puts_the_caret_at_the_end_without_selecting", async ({
    page,
  }) => {
    // 명세 "칸을 누름(포커스가 들어옴)": 키보드로 들어와도 같다(PM 12-22)
    await openStep3(page);
    await field(page).focus();
    await page.keyboard.press("Shift+Tab");
    await expect(field(page)).not.toBeFocused();
    let reached = false;
    for (let i = 0; i < 20 && !reached; i += 1) {
      await page.keyboard.press("Tab");
      reached = await field(page).evaluate(
        (el) => el === document.activeElement,
      );
    }
    expect(reached, "Tab으로 시즌 이름 칸에 닿는다").toBe(true);
    await expect
      .poll(
        () =>
          field(page).evaluate((el) => {
            const i = el as HTMLInputElement;
            return [i.selectionStart, i.selectionEnd, i.value.length];
          }),
        { message: "Tab으로 들어옴: 커서가 글 끝, 선택 없음" },
      )
      .toEqual([10, 10, 10]);
  });

  test("clear_button_shows_with_a_value_inside_the_field_and_is_48px", async ({
    page,
  }) => {
    await openStep3(page);
    await expect(nameClear(page)).toBeVisible();
    const b = await boxOf(nameClear(page));
    const f = await boxOf(field(page));
    expect(b.width, "누르는 영역 48×48").toBeGreaterThanOrEqual(47.5);
    expect(b.height).toBeGreaterThanOrEqual(47.5);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    expect(cx, "칸 안 오른쪽").toBeGreaterThan(f.x + f.width / 2);
    expect(cx).toBeLessThanOrEqual(f.x + f.width);
    expect(cy).toBeGreaterThanOrEqual(f.y);
    expect(cy).toBeLessThanOrEqual(f.y + f.height);
  });

  test("pressing_clear_empties_the_name_keeps_focus_in_the_field_and_asks_nothing", async ({
    page,
  }) => {
    await openStep3(page);
    await nameClear(page).click();
    await expect(field(page)).toHaveValue("");
    await expect(dialog(page), "확인이 없다").toHaveCount(0);
    await expect(field(page), "포커스는 칸에 남는다").toBeFocused();
    await expect(nameClear(page), "값이 없으면 × 없음").toHaveCount(0);
  });

  test("no_clear_button_when_empty_and_it_appears_after_typing", async ({
    page,
  }) => {
    await openStep3(page, "직접 짓기");
    await expect(field(page)).toHaveValue("");
    await expect(nameClear(page)).toHaveCount(0);
    await field(page).click();
    await page.keyboard.type("우");
    await expect(nameClear(page)).toBeVisible();
  });

  test("counter_is_hidden_up_to_30_and_shows_n_of_40_from_31_to_40", async ({
    page,
  }) => {
    await openStep3(page);
    await field(page).fill("가".repeat(30));
    await expect(anyCounter(page), "30자 이하: 수 표시 없음").toHaveCount(0);
    await page.keyboard.type("나");
    await expect(counterText(page, 31)).toBeVisible();
    await field(page).fill("가".repeat(40));
    await expect(counterText(page, 40)).toBeVisible();
    await field(page).fill("가".repeat(29));
    await expect(anyCounter(page)).toHaveCount(0);
  });

  test("typing_stops_at_40_without_an_error_line", async ({ page }) => {
    await openStep3(page);
    await field(page).fill("가".repeat(40));
    await field(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("나다");
    await expect(field(page)).toHaveValue("가".repeat(40));
    await expect(alertWith(page), "40자: 오류 줄이 없다").toHaveCount(0);
    await expect(counterText(page, 40)).toBeVisible();
  });

  test("pasting_more_than_40_keeps_the_first_40", async ({ page }) => {
    await openStep3(page);
    await field(page).fill("");
    const text = Array.from({ length: 45 }, (_v, i) =>
      String.fromCharCode(0xac00 + i),
    ).join("");
    await page.keyboard.insertText(text);
    await expect(field(page)).toHaveValue([...text].slice(0, 40).join(""));
  });

  test("emoji_count_one_each_so_the_21st_after_20_trees_goes_in", async ({
    page,
  }) => {
    await openStep3(page);
    await field(page).fill("");
    await page.keyboard.insertText("🎄".repeat(20));
    await expect(anyCounter(page), "🎄×20 = 20자: 수 표시 없음").toHaveCount(0);
    await page.keyboard.type("가");
    await expect(field(page), "21번째 글자가 더 들어간다").toHaveValue(
      `${"🎄".repeat(20)}가`,
    );
  });

  test("pasting_41_trees_keeps_40_trees_and_shows_40_of_40", async ({
    page,
  }) => {
    await openStep3(page);
    await field(page).fill("");
    await page.keyboard.insertText("🎄".repeat(41));
    await expect(field(page)).toHaveValue("🎄".repeat(40));
    await expect(counterText(page, 40)).toBeVisible();
  });

  test("counter_counts_leading_spaces_as_typed", async ({ page }) => {
    await openStep3(page);
    await field(page).fill("");
    await page.keyboard.insertText(`  ${"가".repeat(29)}`);
    await expect(
      counterText(page, 31),
      "수는 앞뒤 공백 포함 입력 그대로",
    ).toBeVisible();
  });

  test("counter_is_in_the_field_description_and_is_not_announced_live", async ({
    page,
  }) => {
    await openStep3(page);
    await field(page).fill("가".repeat(30));
    await expect(field(page)).not.toHaveAccessibleDescription(/\/\s*40/);
    await field(page).fill("가".repeat(31));
    await expect(
      field(page),
      "수가 보일 때 칸의 설명(aria-describedby)에 든다",
    ).toHaveAccessibleDescription(/31\s*\/\s*40/);
    const live = await counterText(page, 31).evaluate((el) => {
      for (let x: Element | null = el; x; x = x.parentElement) {
        if (x.hasAttribute("aria-live"))
          return `aria-live=${x.getAttribute("aria-live")}`;
        const role = x.getAttribute("role");
        if (role && ["status", "alert", "log"].includes(role))
          return `role=${role}`;
      }
      return null;
    });
    expect(live, "수 표시는 글자마다 읽지 않는다(aria-live 없음)").toBeNull();
  });

  test("counter_sits_under_the_field_on_the_right", async ({ page }) => {
    await openStep3(page);
    await field(page).fill("가".repeat(35));
    const c = await boxOf(counterText(page, 35));
    const f = await boxOf(field(page));
    expect(c.y, "칸 아래").toBeGreaterThanOrEqual(f.y + f.height - 1);
    expect(
      Math.abs(c.x + c.width - (f.x + f.width)),
      "오른쪽 끝을 맞춘다",
    ).toBeLessThanOrEqual(8);
  });

  test("empty_name_next_shows_the_error_under_the_field_on_the_left", async ({
    page,
  }) => {
    const api = await openStep3(page, "직접 짓기");
    await next(page).click();
    const err = alertWith(page);
    await expect(err).toHaveCount(1);
    await expect(err).toContainText(EMPTY_NAME_ERROR);
    await expect(field(page)).toHaveAttribute("aria-invalid", "true");
    const e = await boxOf(err);
    const f = await boxOf(field(page));
    expect(e.y, "칸 아래").toBeGreaterThanOrEqual(f.y + f.height - 1);
    expect(Math.abs(e.x - f.x), "왼쪽").toBeLessThanOrEqual(8);
    await expect(stepHeading(page, STEP3)).toBeVisible();
    expect(api.callsTo("POST /seasons")).toHaveLength(0);
  });

  test("spaces_only_is_the_same_as_empty", async ({ page }) => {
    await openStep3(page);
    await field(page).fill("   ");
    await next(page).click();
    await expect(alertWith(page)).toContainText(EMPTY_NAME_ERROR);
    await expect(stepHeading(page, STEP3)).toBeVisible();
  });

  test("no_hint_line_no_placeholder_and_prefilled_text_has_the_normal_color", async ({
    page,
  }) => {
    await openStep3(page);
    await expect(field(page)).not.toHaveAttribute("placeholder", /.*/);
    const text = await page.evaluate(() => document.body.innerText);
    expect(text, '"바꿔도 돼요" 같은 안내 줄이 없다').not.toMatch(
      /바꿔도|바꿀 수 있어요|고쳐도/,
    );
    const color = () =>
      field(page).evaluate((el) => getComputedStyle(el).color);
    const prefilled = await color();
    await typeAtEnd(page, "!");
    await page.keyboard.press("Backspace");
    await field(page).blur();
    expect(prefilled, "미리 채운 글은 다른 입력과 같은 글자색").toBe(
      await color(),
    );
  });
});

test.describe("quitting", () => {
  test("quit_on_step1_after_only_choosing_a_set_goes_to_the_season_tab_without_asking", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await openStep1(page);
    await setCard(page, "관계 회고").click();
    await quitButton(page).first().click();
    await expect(page).toHaveURL(/\/seasons\/?$/);
    await expect(
      dialog(page),
      "미리 채운 이름은 적은 내용이 아니다",
    ).toHaveCount(0);
  });

  test("a_touched_name_counts_as_written_when_quitting", async ({ page }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    await typeAtEnd(page, " 모임");
    await backToStep1(page);
    await quitButton(page).first().click();
    await expect(
      dialog(page),
      "손댄 이름은 적은 내용이다: 확인 시트",
    ).toBeVisible();
    await expect(page).toHaveURL(/\/seasons\/new/);
  });
});

test.describe("properties", () => {
  test("any_inserted_text_keeps_the_first_40_code_points_and_the_counter_shows_only_from_31", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openStep3(page);
    const chars = ["가", "a", " ", "🎄", "😀", "é", "한", "1"];
    await fc.assert(
      fc.asyncProperty(
        // size "max": 길이를 1–60에 고르게(기본 "small"은 10 안팎만 만든다)
        fc.array(fc.constantFrom(...chars), {
          minLength: 1,
          maxLength: 60,
          size: "max",
        }),
        async (xs) => {
          const s = xs.join("");
          await field(page).fill("");
          await field(page).focus();
          await page.keyboard.insertText(s);
          const want = [...s].slice(0, 40).join("");
          await expect(field(page)).toHaveValue(want);
          const n = codePoints(want);
          if (n >= 31) await expect(counterText(page, n)).toBeVisible();
          else await expect(anyCounter(page)).toHaveCount(0);
        },
      ),
      {
        numRuns: 20,
        seed: 675,
        // 경계: 30자, 31자, 이모지 40개, 이모지 41개
        examples: [
          [Array<string>(30).fill("가")],
          [Array<string>(31).fill("가")],
          [Array<string>(40).fill("🎄")],
          [Array<string>(41).fill("🎄")],
        ],
      },
    );
  });
});
