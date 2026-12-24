// #737 F3: 공개 전 질문 시트 [질문]은 질문 줄을 구역별로 묶는다. 찬 구역마다 머리글(픽셀 아이콘 + 글자) 하나.
// 명세: docs/design/flows/02-yard-before.md "질문 시트의 구역 머리글 (12-24 #737 F3)"(상태 이름, 규칙 표, "접기와 펴기", 시험할 문장 1–13, 절대 일어나지 않는다),
// 12-24 대표(#737 댓글) "답하기에는 소제목, 마당에는 표시 안함. 그리고 소제목 누르면 접히도록 해줘"(3271039e).
// 질문 시트 표 "순서"(구역 순서 다음 구역 안 position), 계약 seasons InviteSeason.questions[].zone.
// 대표(12-03·12-04): "질문 시트의 구역 머리글: 3번(작은 픽셀 아이콘 + 글자, 색 없음 — 지난날 모래시계 / 오늘 해 / 다가올 날 별)".
// 시즌은 모의 예시 시즌과 같은 대표 질문 11개(02 "모의 API 예시 시즌의 질문")를 흐름 02 가짜 API에 넣는다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  type FakeApi,
} from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  paper,
  peopleTab,
  questionSheet,
  questionsTab,
  tree,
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
  zoneButton,
  zoneHeading,
  type Zone,
  type ZonedQuestion,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function openWith(
  page: Page,
  questions: ZonedQuestion[],
  o: { participant?: boolean } = {},
): Promise<FakeApi> {
  const api = await installBeforeApi(page, { others: ["가람", "눈오리"] });
  useQuestions(api, questions);
  if (o.participant) {
    const first = questions.find((x) => x.answer_phase === "before_reveal");
    if (first) seedMine(api, first, "뜨개질로 만든 목도리");
  }
  await openYard(page);
  await openSheet(page);
  await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
  return api;
}

const beforeOnly = (qs: ZonedQuestion[]) =>
  qs.filter((x) => x.answer_phase === "before_reveal");
const ofZone = (qs: ZonedQuestion[], z: Zone) =>
  beforeOnly(qs).filter((x) => x.zone === z);
/** 질문 시트 머리의 닫기 */
const closeButton = (p: Page) =>
  questionSheet(p).getByRole("button", { name: "닫기", exact: true });

/** 보이는 질문 줄 모두(쓰기·내 답) */
const allRows = (p: Page) =>
  questionSheet(p).getByRole("button", {
    name: /, (쓰기|내 답 보기|나만 보는 내 답 보기)$/,
  });

/** 초점이 이 요소이거나 그 안에 있다 */
const focusInside = (l: Locator) =>
  l.evaluate(
    (el) =>
      el === document.activeElement || el.contains(document.activeElement),
  );

/** localStorage·sessionStorage의 모든 키와 값 */
const storageSnapshot = (page: Page) =>
  page.evaluate(() => {
    const dump = (st: Storage) => {
      const o: Record<string, string> = {};
      for (let i = 0; i < st.length; i += 1) {
        const k = st.key(i);
        if (k !== null) o[k] = st.getItem(k) ?? "";
      }
      return o;
    };
    return { local: dump(localStorage), session: dump(sessionStorage) };
  });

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
      // 구역 아이콘 1개 + (있으면) 오른쪽 끝 펼침 표시 1개. 가장 왼쪽 것이 구역 아이콘이다(README 모호한 점)
      icons.sort((a, b) => a.x - b.x);
      expect(
        icons.length,
        `${ZONE_LABEL[z]}: 구역 아이콘 1개(+ 펼침 표시 0–1개)`,
      ).toBeGreaterThanOrEqual(1);
      expect(icons.length).toBeLessThanOrEqual(2);
      for (const ic of icons) {
        expect(ic.hidden, "아이콘은 화면 읽기 이름이 없다(aria-hidden)").toBe(
          true,
        );
      }
      const zoneIcon = icons[0];
      expect(
        Math.abs((zoneIcon?.w ?? 0) - 18),
        `구역 아이콘 18px(지금 ${zoneIcon?.w})`,
      ).toBeLessThanOrEqual(1);
      // 머리글은 heading이고, 그 안에 이름이 구역 이름인 단추가 1개
      await expect(h.getByRole("button")).toHaveCount(1);
      await expect(zoneButton(page, z)).toHaveCount(1);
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
  test("at_first_all_three_zone_buttons_are_expanded_and_all_eleven_rows_show", async ({
    page,
  }) => {
    await openWith(page, ownerQuestions());
    for (const z of ZONES) {
      await expect(zoneButton(page, z)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      const controls = await zoneButton(page, z).getAttribute("aria-controls");
      expect(controls, `${ZONE_LABEL[z]}: aria-controls`).toBeTruthy();
      await expect(
        page.locator(`[id="${controls ?? ""}"]`),
        "aria-controls가 가리키는 목록이 있다",
      ).toHaveCount(1);
    }
    await expect(allRows(page)).toHaveCount(OWNER_QUESTIONS.length);
  });

  // 시험할 문장 8
  test("pressing_past_collapses_only_its_rows_keeps_focus_and_opens_no_writer_then_pressing_again_expands", async ({
    page,
  }) => {
    const qs = ownerQuestions();
    await openWith(page, qs);
    const b = zoneButton(page, "past");
    await b.click();
    await expect(b).toHaveAttribute("aria-expanded", "false");
    for (const x of ofZone(qs, "past"))
      await expect(questionRow(page, x), x.text).toHaveCount(0);
    for (const x of [...ofZone(qs, "present"), ...ofZone(qs, "future")])
      await expect(questionRow(page, x), x.text).toBeVisible();
    await expect(allRows(page)).toHaveCount(6);
    await expect(b, "초점은 그 단추에 남는다").toBeFocused();
    await expect(paper(page), "글쓰기가 열리지 않는다").toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    await b.click();
    await expect(b).toHaveAttribute("aria-expanded", "true");
    for (const x of ofZone(qs, "past"))
      await expect(questionRow(page, x), x.text).toBeVisible();
    await expect(b).toBeFocused();
  });

  test("pressing_a_heading_never_opens_the_writer", async ({ page }) => {
    // 절대: 머리글을 누르면 글쓰기가 열린다
    await openWith(page, ownerQuestions());
    for (const z of ZONES) {
      await zoneButton(page, z).click();
      await expect(paper(page), ZONE_LABEL[z]).toHaveCount(0);
      await zoneButton(page, z).click();
      await expect(paper(page), ZONE_LABEL[z]).toHaveCount(0);
    }
  });

  test("collapsing_keeps_the_heading_in_place_and_the_sheet_height_the_same", async ({
    page,
  }) => {
    // "누른 뒤 자리": 누른 머리글이 화면에서 같은 자리, 시트 높이는 바뀌지 않는다
    await openWith(page, ownerQuestions());
    const b = zoneButton(page, "present");
    await b.scrollIntoViewIfNeeded();
    const before = await b.boundingBox();
    const sheetBefore = await questionSheet(page).boundingBox();
    await b.click();
    await expect(b).toHaveAttribute("aria-expanded", "false");
    await expect
      .poll(async () => {
        const a = await b.boundingBox();
        return Math.abs((a?.y ?? -999) - (before?.y ?? 0));
      })
      .toBeLessThanOrEqual(1);
    const sheetAfter = await questionSheet(page).boundingBox();
    expect(
      Math.abs((sheetAfter?.height ?? -1) - (sheetBefore?.height ?? 0)),
    ).toBeLessThanOrEqual(1);
  });

  test("each_heading_button_is_at_least_48px_high", async ({ page }) => {
    // "누르는 곳": 머리글 줄 전체, 높이 48 이상
    await openWith(page, ownerQuestions());
    for (const z of ZONES) {
      const box = await zoneButton(page, z).boundingBox();
      expect(box?.height ?? 0, ZONE_LABEL[z]).toBeGreaterThanOrEqual(47.5);
    }
  });

  // 시험할 문장 9
  test("keyboard_enter_collapses_space_expands_and_tab_skips_collapsed_rows", async ({
    page,
    browserName,
  }) => {
    // WebKit은 기본 설정에서 Tab이 단추를 건너뛴다(Safari "Tab으로 각 항목 강조" 꺼짐). 단추까지 도는 키는 Option+Tab이다.
    // 같은 순서를 같은 기대로 보려고 WebKit에서는 그 키를 누른다.
    const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
    const shiftTab = browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab";
    const qs = ownerQuestions();
    await openWith(page, qs);
    const b = zoneButton(page, "present");
    await b.focus();
    await page.keyboard.press("Enter");
    await expect(b).toHaveAttribute("aria-expanded", "false");
    await expect(b).toBeFocused();
    // 접힌 구역의 질문 줄로 Tab이 가지 않는다: 다음 Tab은 "다가올 날" 단추(오늘 줄을 건너뜀)
    await page.keyboard.press(tab);
    await expect(
      zoneButton(page, "future"),
      "Tab은 접힌 오늘 줄을 건너뛴다",
    ).toBeFocused();
    await page.keyboard.press(shiftTab);
    await expect(b).toBeFocused();
    await page.keyboard.press("Space");
    await expect(b).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press(tab);
    const firstPresent = ofZone(qs, "present")[0];
    if (!firstPresent) throw new Error("오늘 질문 없음");
    await expect
      .poll(() => focusInside(questionRow(page, firstPresent)), {
        message: "편 뒤 Tab은 오늘 첫 줄로",
      })
      .toBe(true);
  });

  // 시험할 문장 10
  test("a_collapsed_zone_stays_collapsed_after_closing_and_reopening_the_sheet_and_visiting_the_people_tab", async ({
    page,
  }) => {
    await openWith(page, ownerQuestions(), { participant: true });
    await zoneButton(page, "past").click();
    await expect(zoneButton(page, "past")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await closeButton(page).click();
    await expect(questionSheet(page)).toHaveCount(0);
    await openSheet(page);
    await expect(
      zoneButton(page, "past"),
      "시트를 닫았다 열어도 접힌 채",
    ).toHaveAttribute("aria-expanded", "false");
    await expect(zoneButton(page, "present")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await peopleTab(page).click();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
    await questionsTab(page).click();
    await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(
      zoneButton(page, "past"),
      "[함께한 사람]에 다녀와도 접힌 채",
    ).toHaveAttribute("aria-expanded", "false");
  });

  test("a_collapsed_zone_stays_collapsed_after_opening_and_closing_the_writer", async ({
    page,
  }) => {
    const qs = ownerQuestions();
    await openWith(page, qs);
    await zoneButton(page, "past").click();
    const x = ofZone(qs, "present")[0];
    if (!x) throw new Error("오늘 질문 없음");
    await questionRow(page, x).click();
    await expect(paper(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(paper(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    await expect(zoneButton(page, "past")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  // 시험할 문장 11
  test("after_a_reload_every_zone_is_expanded_and_the_collapse_is_not_stored_on_the_device", async ({
    page,
  }) => {
    await openWith(page, ownerQuestions());
    const before = await storageSnapshot(page);
    await zoneButton(page, "past").click();
    await expect(zoneButton(page, "past")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    const after = await storageSnapshot(page);
    expect(
      after,
      "접힘 값을 localStorage·sessionStorage에 적지 않는다",
    ).toEqual(before);
    await page.reload();
    await expect(tree(page)).toBeVisible();
    if ((await questionSheet(page).count()) === 0) await openSheet(page);
    for (const z of ZONES)
      await expect(zoneButton(page, z), ZONE_LABEL[z]).toHaveAttribute(
        "aria-expanded",
        "true",
      );
  });

  // 시험할 문장 12
  test("the_yard_scene_before_reveal_has_no_zone_words", async ({ page }) => {
    await openWith(page, ownerQuestions());
    await closeButton(page).click();
    await expect(questionSheet(page)).toHaveCount(0);
    await expect(tree(page)).toBeVisible();
    const text = await page.locator("body").innerText();
    for (const z of ZONES)
      expect(text, `마당에 "${ZONE_LABEL[z]}" 없음`).not.toContain(
        ZONE_LABEL[z],
      );
    await expect(
      page.getByRole("heading", {
        name: new RegExp(`^(${Object.values(ZONE_LABEL).join("|")})$`),
      }),
    ).toHaveCount(0);
  });

  // 시험할 문장 13
  test("heading_and_button_names_have_no_number_even_after_an_answer_arrives_in_a_collapsed_zone", async ({
    page,
  }) => {
    const qs = ownerQuestions();
    const api = await openWith(page, qs);
    await zoneButton(page, "past").click();
    const x = ofZone(qs, "past")[1];
    if (!x) throw new Error("지난날 질문 없음");
    // 다른 기기에서 남김: 서버에만 생기고, 시트를 닫았다 열어 다시 받는다
    seedMine(api, x, "다른 기기에서 남긴 답");
    await closeButton(page).click();
    await openSheet(page);
    await expect(zoneButton(page, "past")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    for (const z of ZONES) {
      const name = await zoneButton(page, z).evaluate(
        (el) => (el as HTMLElement).innerText,
      );
      expect(name, `${ZONE_LABEL[z]} 단추 글자에 숫자 없음`).not.toMatch(/\d/);
      await expect(zoneButton(page, z)).toHaveAccessibleName(ZONE_LABEL[z]);
      await expect(zoneHeading(page, z)).toHaveAccessibleName(ZONE_LABEL[z]);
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
