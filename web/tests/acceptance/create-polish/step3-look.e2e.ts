// #675 1절: 3단계 "공개일 · 시즌 이름"의 모양과 2단계·관리 "+ 질문 더하기".
// 명세: flows 10 "3단계 모양"(누르는 상자의 그림자, 질문 다듬기 줄의 그림자, 칩 자리, 질문 더하기 단추, 3개일 때, 0개일 때,
// 2단계 "질문 더하기"), "공개일 질문 목록"(편집 모드가 없다), flows 05 확정 표("작은 보조 버튼 '+ 질문 더하기'").
// 대표 12-22 #675 "1절 R2"와 공개일 질문 묶음 안 B.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi, q } from "../flow-04/fake-api";
import {
  REVEAL_CHIP,
  REVEAL_Q_YEAR_END,
  STEP3,
  YEAR_END,
  addQuestionButton,
  dialog,
  manageRow,
  questionCard,
  stepHeading,
  toStep2,
  toStep3,
} from "../flow-04/helpers";
import { boxOf, editButton } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DATE_TEXT = "12월 25일 금요일";
const TIME_TEXT = "저녁 7시";
const REVEAL_HEAD = "공개일 질문";
const addReveal = (p: Page) =>
  p.getByRole("button", { name: "질문 더하기", exact: true });

/**
 * 글 anchor가 든 줄 상자의 모든 요소(::before·::after 포함)의 box-shadow와 filter drop-shadow.
 * 줄 상자 = anchor 글 요소에서 위로, 다른 anchor 글을 담기 전까지 올라간 가장 큰 조상. 그 상자와 자손 모두를 본다.
 */
async function rowShadows(
  page: Page,
  anchor: string,
  others: string[],
): Promise<string[]> {
  const el = page.getByText(anchor).first();
  await expect(el).toBeVisible();
  return el.evaluate((node, o) => {
    let box: Element = node;
    while (box.parentElement) {
      const t = box.parentElement.textContent ?? "";
      if (o.some((x) => t.includes(x))) break;
      box = box.parentElement;
    }
    const out: string[] = [];
    for (const e of [box, ...Array.from(box.querySelectorAll("*"))]) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(e, pseudo);
        if (cs.boxShadow && cs.boxShadow !== "none")
          out.push(`${e.tagName}${pseudo ?? ""} ${cs.boxShadow}`);
        if (/drop-shadow/.test(cs.filter))
          out.push(`${e.tagName}${pseudo ?? ""} ${cs.filter}`);
      }
    }
    return out;
  }, others);
}

test.describe("step 3 look", () => {
  test("step3_date_time_and_reveal_question_boxes_have_no_shadow", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    const anchors = [DATE_TEXT, TIME_TEXT, REVEAL_Q_YEAR_END, REVEAL_HEAD];
    for (const a of [DATE_TEXT, TIME_TEXT, REVEAL_Q_YEAR_END]) {
      const shadows = await rowShadows(
        page,
        a,
        anchors.filter((x) => x !== a),
      );
      expect(
        shadows,
        `3단계 누르는 상자는 평평하다(box-shadow none): ${a}`,
      ).toEqual([]);
    }
  });

  // 12-22 system.md 3절 "모든 카드 그림자 없음"(#691 조각 A)이 앞 "질문 다듬기 줄의 그림자 그대로"를 덮는다
  test("step2_question_rows_have_no_shadow", async ({ page }) => {
    await installApi(page, { loggedIn: true });
    await toStep2(page);
    const texts = YEAR_END.map((x) => x.text);
    const [first, ...rest] = texts as [string, ...string[]];
    const shadows = await rowShadows(page, first, [...rest, "지난날", "오늘"]);
    expect(shadows, "질문 다듬기 줄(질문 카드)은 그림자 없음(system.md 3절)").toEqual([]);
  });

  test("reveal_chip_sits_on_the_reveal_heading_line_to_its_right", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    const head = await boxOf(
      page.getByText(REVEAL_HEAD, { exact: true }).first(),
    );
    const chip = await boxOf(
      page.getByText(REVEAL_CHIP, { exact: true }).first(),
    );
    expect(chip.x, "칩은 머리글 바로 옆(오른쪽)").toBeGreaterThanOrEqual(
      head.x + head.width - 0.5,
    );
    const hc = head.y + head.height / 2;
    const cc = chip.y + chip.height / 2;
    expect(Math.abs(hc - cc), "같은 줄").toBeLessThanOrEqual(
      Math.max(head.height, chip.height) / 2,
    );
    await expect(
      page.getByRole("button", { name: new RegExp(REVEAL_CHIP) }),
      "칩은 누르지 않는다",
    ).toHaveCount(0);
  });

  test("reveal_chip_stays_inside_a_320px_screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    const head = await boxOf(
      page.getByText(REVEAL_HEAD, { exact: true }).first(),
    );
    const chip = await boxOf(
      page.getByText(REVEAL_CHIP, { exact: true }).first(),
    );
    expect(
      chip.x + chip.width,
      "칩이 화면 밖으로 나가지 않는다",
    ).toBeLessThanOrEqual(320.5);
    const sameLine =
      Math.abs(head.y + head.height / 2 - (chip.y + chip.height / 2)) <=
      Math.max(head.height, chip.height) / 2;
    expect(
      sameLine || chip.y >= head.y + head.height - 0.5,
      "같은 줄이거나 머리글 아래로 접힌다",
    ).toBe(true);
  });

  test("reveal_add_is_a_small_left_aligned_48px_button_below_the_rows_named_without_plus", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    const btn = addReveal(page);
    await expect(
      btn,
      '읽는 이름은 정확히 "질문 더하기"("+"는 읽지 않는다)',
    ).toHaveCount(1);
    await expect(btn).toContainText("+");
    await expectSmallAddButton(btn, questionCard(page, REVEAL_Q_YEAR_END));
  });

  test("reveal_add_is_gone_with_three_questions_and_no_sentence_replaces_it", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    const before = await page.evaluate(() => document.body.innerText);
    for (const t of ["둘째 공개일 질문은?", "셋째 공개일 질문은?"]) {
      await addReveal(page).click();
      await dialog(page).getByRole("textbox").fill(t);
      await dialog(page)
        .getByRole("button", { name: /^(더하기|저장|이대로 두기)$/ })
        .click();
      await expect(dialog(page)).toHaveCount(0);
    }
    await expect(addReveal(page), "3개면 단추가 없다").toHaveCount(0);
    const after = await page.evaluate(() => document.body.innerText);
    const newLines = after
      .split("\n")
      .map((x) => x.trim())
      .filter(
        (x) =>
          x !== "" &&
          !before.includes(x) &&
          !["둘째 공개일 질문은?", "셋째 공개일 질문은?"].includes(x),
      );
    expect(newLines, "대신하는 문장도 없다").toEqual([]);
  });

  test("reveal_zero_shows_only_the_heading_chip_and_button", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    await questionCard(page, REVEAL_Q_YEAR_END).click();
    await dialog(page).getByRole("button", { name: /빼기/ }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(
      page.getByText(REVEAL_Q_YEAR_END, { exact: true }),
    ).toHaveCount(0);
    const head = await boxOf(
      page.getByText(REVEAL_HEAD, { exact: true }).first(),
    );
    const btn = await boxOf(addReveal(page));
    const between = await page.evaluate(
      ({ top, bottom, chip, head: h }) => {
        const out: string[] = [];
        const walker = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT,
        );
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = (n.textContent ?? "").trim();
          if (!t || t === chip || t === h) continue;
          const r = document.createRange();
          r.selectNodeContents(n);
          const b = r.getBoundingClientRect();
          if (b.height > 0 && b.top >= top && b.bottom <= bottom) out.push(t);
        }
        return out;
      },
      {
        top: head.y + head.height - 1,
        bottom: btn.y + 1,
        chip: REVEAL_CHIP,
        head: REVEAL_HEAD,
      },
    );
    expect(between, "0개: 머리글 + 칩 + 단추만(빈 목록 문장 없음)").toEqual([]);
  });

  test("reveal_question_list_has_no_edit_mode", async ({ page }) => {
    await installApi(page, { loggedIn: true });
    await toStep3(page);
    await expect(stepHeading(page, STEP3)).toBeVisible();
    await expect(
      editButton(page),
      "공개일 질문 목록은 편집 모드가 없다",
    ).toHaveCount(0);
  });
});

/** 작은 보조 버튼: 높이 48(±1), 내용 폭(줄보다 좁다), 왼쪽 정렬(줄 왼쪽과 ±2), 줄 아래 */
async function expectSmallAddButton(btn: Locator, row: Locator): Promise<void> {
  const b = await boxOf(btn);
  const r = await boxOf(row);
  expect(b.height, "높이 48").toBeGreaterThanOrEqual(47);
  expect(b.height, "높이 48").toBeLessThanOrEqual(49);
  expect(b.width, "내용 폭(줄 폭보다 좁다)").toBeLessThan(r.width * 0.75);
  expect(Math.abs(b.x - r.x), "왼쪽 정렬").toBeLessThanOrEqual(2);
  expect(b.y, "줄들 아래").toBeGreaterThanOrEqual(r.y + r.height - 0.5);
}

test.describe("question tidying add button", () => {
  test("step2_add_question_is_the_same_small_button", async ({ page }) => {
    await installApi(page, { loggedIn: true });
    await toStep2(page);
    await expect(addQuestionButton(page)).toHaveCount(1);
    await expect(addQuestionButton(page)).toContainText("+");
    await expectSmallAddButton(
      addQuestionButton(page),
      questionCard(page, YEAR_END.at(-1)?.text ?? ""),
    );
  });

  test("manage_add_question_is_the_same_small_button", async ({ page }) => {
    const api = await installApi(page, {
      loggedIn: true,
      seasons: [
        {
          questions: [
            q("지난날 질문은?", "past"),
            q("오늘 질문은?", "present"),
          ],
        },
      ],
    });
    await page.goto(`/i/${api.season.invite_code}/manage`);
    await expect(
      page.getByRole("heading", { name: "시즌 관리" }),
    ).toBeVisible();
    await manageRow(page, "질문").click();
    await expect(
      page.getByRole("heading", { name: "질문 목록", exact: true }),
    ).toBeVisible();
    await expect(addQuestionButton(page)).toContainText("+");
    await expectSmallAddButton(
      addQuestionButton(page),
      questionCard(page, "오늘 질문은?"),
    );
  });
});
