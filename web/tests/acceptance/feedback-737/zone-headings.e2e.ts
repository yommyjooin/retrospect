// #737 F3: 공개 전 질문 시트 [질문]은 질문 줄을 구역별로 묶는다. 찬 구역마다 머리글(픽셀 아이콘 + 글자) 하나.
// 명세: docs/design/flows/02-yard-before.md "질문 시트의 구역 머리글 (12-24 #737 F3)"(상태 이름, 규칙 표, 시험할 문장 1–7, 절대 일어나지 않는다),
// 질문 시트 표 "순서"(구역 순서 다음 구역 안 position), 계약 seasons InviteSeason.questions[].zone.
// 대표(12-03·12-04): "질문 시트의 구역 머리글: 3번(작은 픽셀 아이콘 + 글자, 색 없음 — 지난날 모래시계 / 오늘 해 / 다가올 날 별)".
// 시즌은 모의 예시 시즌과 같은 대표 질문 11개(02 "모의 API 예시 시즌의 질문")를 흐름 02 가짜 API에 넣는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  paper,
  peopleTab,
  questionSheet,
  questionsTab,
} from "../flow-02/helpers";
import {
  OWNER_QUESTIONS,
  REVEAL_DAY_TEXT,
  ZONES,
  ZONE_LABEL,
  comesBefore,
  escapeRe,
  ownerQuestions,
  questionRow,
  seedMine,
  useQuestions,
  zoneHeading,
  type Zone,
  type ZonedQuestion,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function openWith(
  page: Page,
  questions: ZonedQuestion[],
  o: { participant?: boolean } = {},
): Promise<void> {
  const api = await installBeforeApi(page, { others: ["가람", "눈오리"] });
  useQuestions(api, questions);
  if (o.participant) {
    const first = questions.find((x) => x.answer_phase === "before_reveal");
    if (first) seedMine(api, first, "뜨개질로 만든 목도리");
  }
  await openYard(page);
  await openSheet(page);
  await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
}

const beforeOnly = (qs: ZonedQuestion[]) =>
  qs.filter((x) => x.answer_phase === "before_reveal");
const ofZone = (qs: ZonedQuestion[], z: Zone) =>
  beforeOnly(qs).filter((x) => x.zone === z);
const anyZoneHeading = (p: Page) =>
  questionSheet(p).getByRole("heading", {
    name: new RegExp(`^(${Object.values(ZONE_LABEL).join("|")})$`),
  });

/** 이 머리글 아래(다음 머리글 전) 질문 줄이 정확히 rows다: 문서 차례로 본다 */
async function expectRowsUnder(
  page: Page,
  z: Zone,
  rows: ZonedQuestion[],
  next: Locator | null,
): Promise<void> {
  const h = zoneHeading(page, z);
  for (const x of rows) {
    const row = questionRow(page, x);
    await expect(row, `${ZONE_LABEL[z]}: ${x.text}`).toHaveCount(1);
    expect(
      await comesBefore(h, row),
      `"${ZONE_LABEL[z]}" 머리글이 "${x.text}"보다 앞`,
    ).toBe(true);
    if (next)
      expect(
        await comesBefore(row, next),
        `"${x.text}"는 다음 머리글보다 앞`,
      ).toBe(true);
  }
  // 구역 안 순서 = position 오름차순
  for (let i = 1; i < rows.length; i += 1) {
    const a = rows[i - 1];
    const b = rows[i];
    if (!a || !b) continue;
    expect(
      await comesBefore(questionRow(page, a), questionRow(page, b)),
      `${a.position} → ${b.position}`,
    ).toBe(true);
  }
}

test.describe("zone headings in the question sheet (F3)", () => {
  // 시험할 문장 1
  test("three_headings_in_past_present_future_order_with_five_three_three_rows_under_them", async ({
    page,
  }) => {
    const qs = ownerQuestions();
    await openWith(page, qs);
    await expect(anyZoneHeading(page), "머리글 3개").toHaveCount(3);
    for (const z of ZONES) await expect(zoneHeading(page, z)).toHaveCount(1);
    expect(
      await comesBefore(
        zoneHeading(page, "past"),
        zoneHeading(page, "present"),
      ),
      "지난날 → 오늘",
    ).toBe(true);
    expect(
      await comesBefore(
        zoneHeading(page, "present"),
        zoneHeading(page, "future"),
      ),
      "오늘 → 다가올 날",
    ).toBe(true);
    expect(ofZone(qs, "past").map((x) => x.position)).toEqual([1, 2, 3, 4, 5]);
    expect(ofZone(qs, "present").map((x) => x.position)).toEqual([6, 7, 8]);
    expect(ofZone(qs, "future").map((x) => x.position)).toEqual([9, 10, 11]);
    await expectRowsUnder(
      page,
      "past",
      ofZone(qs, "past"),
      zoneHeading(page, "present"),
    );
    await expectRowsUnder(
      page,
      "present",
      ofZone(qs, "present"),
      zoneHeading(page, "future"),
    );
    await expectRowsUnder(page, "future", ofZone(qs, "future"), null);
  });

  test("the_first_heading_comes_after_the_one_line_note", async ({ page }) => {
    await openWith(page, ownerQuestions());
    const note = questionSheet(page).getByText("하나만 남겨도 괜찮아요.", {
      exact: true,
    });
    await expect(note).toBeVisible();
    expect(await comesBefore(note, zoneHeading(page, "past"))).toBe(true);
  });

  // 시험할 문장 2
  test("each_heading_is_a_heading_with_one_unnamed_18px_icon_and_no_number", async ({
    page,
  }) => {
    await openWith(page, ownerQuestions());
    for (const z of ZONES) {
      const h = zoneHeading(page, z);
      await expect(
        h,
        `${ZONE_LABEL[z]}: 제목 역할, 이름은 글자 그대로(아이콘은 이름이 없다)`,
      ).toHaveAccessibleName(ZONE_LABEL[z]);
      expect(await h.innerText(), "숫자 없음").not.toMatch(/\d/);
      const icons = await h.evaluate((el: HTMLElement) => {
        // 아이콘: 머리글 안(또는 머리글만 감싼 바로 위 요소 안)의 글 없는 그림 중 14–22px 정사각에 가까운 것
        const parent = el.parentElement;
        const scope: HTMLElement =
          parent && parent.innerText.trim() === el.innerText.trim()
            ? parent
            : el;
        const out: {
          x: number;
          y: number;
          w: number;
          h: number;
          hidden: boolean;
        }[] = [];
        for (const c of Array.from(scope.querySelectorAll("*"))) {
          const hidden =
            !!c.closest('[aria-hidden="true"]') || c.getAttribute("alt") === "";
          if (
            !hidden &&
            !["svg", "img", "canvas"].includes(c.tagName.toLowerCase())
          )
            continue;
          if ((c as HTMLElement).innerText?.trim()) continue;
          const r = c.getBoundingClientRect();
          if (r.width < 14 || r.width > 22 || Math.abs(r.width - r.height) > 2)
            continue;
          const same = out.some(
            (y) =>
              Math.abs(y.x - r.left) < 0.5 &&
              Math.abs(y.y - r.top) < 0.5 &&
              Math.abs(y.w - r.width) < 0.5,
          );
          if (!same)
            out.push({ x: r.left, y: r.top, w: r.width, h: r.height, hidden });
        }
        return out;
      });
      expect(icons.length, `${ZONE_LABEL[z]}: 아이콘 1개`).toBe(1);
      for (const ic of icons) {
        expect(ic.hidden, "아이콘은 화면 읽기 이름이 없다(aria-hidden)").toBe(
          true,
        );
        expect(
          Math.abs(ic.w - 18),
          `아이콘 18px(지금 ${ic.w})`,
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  test("each_zone_row_list_is_named_by_its_heading", async ({ page }) => {
    // 접근성 줄: 구역마다 질문 줄 목록은 그 머리글을 이름으로 쓴다
    const qs = ownerQuestions();
    await openWith(page, qs);
    for (const z of ZONES) {
      const group = questionSheet(page)
        .getByRole("list", { name: ZONE_LABEL[z], exact: true })
        .or(
          questionSheet(page).getByRole("group", {
            name: ZONE_LABEL[z],
            exact: true,
          }),
        )
        .or(
          questionSheet(page).getByRole("region", {
            name: ZONE_LABEL[z],
            exact: true,
          }),
        );
      await expect(group, `"${ZONE_LABEL[z]}" 이름의 묶음`).toHaveCount(1);
      for (const x of ofZone(qs, z))
        await expect(
          group.getByRole("button", {
            name: new RegExp(`^${escapeRe(x.text)},`),
          }),
        ).toHaveCount(1);
    }
  });

  // 시험할 문장 3: 다가올 날 질문을 모두 보관한 시즌(보관한 질문은 초대 응답에 없다) → 빈 구역
  test("a_zone_whose_questions_are_all_archived_has_no_heading", async ({
    page,
  }) => {
    const qs = ownerQuestions().filter((x) => x.zone !== "future");
    await openWith(page, qs);
    await expect(zoneHeading(page, "future")).toHaveCount(0);
    await expect(zoneHeading(page, "past")).toHaveCount(1);
    await expect(zoneHeading(page, "present")).toHaveCount(1);
    await expect(questionSheet(page).getByText("질문이 없어요")).toHaveCount(0);
  });

  // 시험할 문장 4
  test("a_season_with_only_one_present_question_shows_one_present_heading_and_one_row", async ({
    page,
  }) => {
    const all = ownerQuestions();
    const only = all
      .filter((x) => x.zone === "present")
      .slice(0, 1)
      .map((x) => ({ ...x, position: 1 }));
    const reveal = all
      .filter((x) => x.answer_phase === "after_reveal")
      .map((x) => ({ ...x, position: 2 }));
    await openWith(page, [...only, ...reveal]);
    await expect(anyZoneHeading(page)).toHaveCount(1);
    await expect(zoneHeading(page, "present")).toHaveCount(1);
    await expect(
      questionSheet(page).getByRole("button", { name: /, (쓰기|내 답 보기)$/ }),
    ).toHaveCount(1);
  });

  test("zone_order_wins_over_position_and_position_orders_rows_inside_a_zone", async ({
    page,
  }) => {
    // 순서 = 구역 순서(지난날 → 오늘 → 다가올 날) 다음 구역 안 position. position이 섞여 있어도 묶음은 구역 차례다
    const base = ownerQuestions();
    const mixed: ZonedQuestion[] = [
      { ...(base[8] as ZonedQuestion), position: 1 },
      { ...(base[5] as ZonedQuestion), position: 2 },
      { ...(base[0] as ZonedQuestion), position: 3 },
      { ...(base[9] as ZonedQuestion), position: 4 },
      { ...(base[1] as ZonedQuestion), position: 5 },
      { ...(base[11] as ZonedQuestion), position: 6 },
    ];
    await openWith(page, mixed);
    expect(
      await comesBefore(
        zoneHeading(page, "past"),
        zoneHeading(page, "present"),
      ),
    ).toBe(true);
    expect(
      await comesBefore(
        zoneHeading(page, "present"),
        zoneHeading(page, "future"),
      ),
    ).toBe(true);
    await expectRowsUnder(
      page,
      "past",
      [mixed[2], mixed[4]] as ZonedQuestion[],
      zoneHeading(page, "present"),
    );
    await expectRowsUnder(
      page,
      "present",
      [mixed[1]] as ZonedQuestion[],
      zoneHeading(page, "future"),
    );
    await expectRowsUnder(
      page,
      "future",
      [mixed[0], mixed[3]] as ZonedQuestion[],
      null,
    );
  });

  // 시험할 문장 5
  test("the_people_tab_has_no_zone_words", async ({ page }) => {
    await openWith(page, ownerQuestions(), { participant: true });
    await peopleTab(page).click();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
    const panel = questionSheet(page)
      .getByRole("tabpanel")
      .filter({ visible: true });
    await expect(panel.getByText("가람").first()).toBeVisible();
    const text = await panel.innerText();
    for (const z of ZONES)
      expect(text, `[함께한 사람]에 "${ZONE_LABEL[z]}" 없음`).not.toContain(
        ZONE_LABEL[z],
      );
    await expect(anyZoneHeading(page).filter({ visible: true })).toHaveCount(0);
  });

  // 시험할 문장 6
  test("the_reveal_day_question_is_not_in_the_before_reveal_list", async ({
    page,
  }) => {
    await openWith(page, ownerQuestions());
    await expect(questionSheet(page).getByText(REVEAL_DAY_TEXT)).toHaveCount(0);
    await expect(
      questionSheet(page).getByRole("button", { name: /, (쓰기|내 답 보기)$/ }),
    ).toHaveCount(OWNER_QUESTIONS.length);
  });

  // 시험할 문장 7
  test("pressing_a_heading_does_nothing", async ({ page }) => {
    await openWith(page, ownerQuestions());
    for (const z of ZONES) {
      const h = zoneHeading(page, z);
      await h.scrollIntoViewIfNeeded();
      await h.click();
      await expect(
        paper(page),
        `"${ZONE_LABEL[z]}"를 눌러도 글쓰기가 열리지 않는다`,
      ).toHaveCount(0);
      await expect(questionSheet(page)).toBeVisible();
      await expect(h.getByRole("button")).toHaveCount(0);
      expect(
        await h.getAttribute("aria-expanded"),
        "접기·펼치기 없음",
      ).toBeNull();
    }
  });

  test("headings_have_no_colored_chip_background", async ({ page }) => {
    // 절대: 머리글에 색 칩이 쓰인다
    await openWith(page, ownerQuestions());
    for (const z of ZONES) {
      const bg = await zoneHeading(page, z).evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      expect(
        bg === "transparent" || /rgba\(\d+,\s*\d+,\s*\d+,\s*0\)/.test(bg),
        `${ZONE_LABEL[z]} 바탕 ${bg}`,
      ).toBe(true);
    }
  });
});
