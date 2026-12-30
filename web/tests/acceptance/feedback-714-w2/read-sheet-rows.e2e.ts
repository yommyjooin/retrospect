// #714 2차 17·18·19: 읽는 사람(함께한 사람·시즌 주인) 읽기 시트 [질문]의 접힌 줄과 펼침.
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침 (12-22 #714)"(접힌 줄 표·펼침 표·공개일 질문 카드),
// "누르는 곳 → 결과"("질문 줄 오른쪽 '쓰기'/'내 답'" 없앰, "읽기 시트 [질문] 질문 줄(접힘)", "공개일 질문 카드"),
// "함께하지 않은 사람의 읽기 시트"(바뀌지 않음), 시안 design/explorations/1222-714/azit-714-r5.md 1–2절.
// 대표 원문(12-22 밤): "내답이랑 쓰기 버튼 둘 다 있으니까 너무 이상하네".
// 가짜 API는 흐름 03 ①(../flow-03/fake-api.ts), 닫힌 시즌은 ../closed-season/helpers.ts installAfter.
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  FIFTEEN,
  ME,
  REVEAL_QUESTION,
  installApi,
  q,
  standardSeeds,
  type Seed,
} from "../flow-03/fake-api";
import {
  answerCards,
  comesBefore,
  exactFoldRow,
  foldRow,
  myCards,
  myCardWith,
  openReadSheet,
  openYard,
  outsiderTree,
  privateChip,
  readSheet,
  readTree,
  revealCard,
  toast,
  unfold,
  writeChip,
  writeLines,
} from "../flow-03/helpers";
import { installAfter } from "../closed-season/helpers";
import {
  closeNew,
  expectChanged,
  expectEditMode,
  expectReadMode,
  leaveIn,
  paper,
  tapToEdit,
} from "../my-answer/helpers";
import { stackFaces, stackShape } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 남의 답 카드(넘겨 읽기). 글에 "(나)"가 든 내 카드는 뺀다 */
const othersCards = (p: Page) =>
  answerCards(p).filter({ hasNotText: /\(나\)/ });

/** 남은 줄 오른쪽 칩 이름("{질문}, 쓰기"·"{질문}, 내 답 보기"·"{질문}, 나만 보는 내 답 보기") */
const CHIP_NAME = /, (쓰기|내 답 보기|나만 보는 내 답 보기)$/;

/** 기본 시즌 + 질문 2에 남 n명을 더 둔다(FIFTEEN 앞에서부터). 질문 2에는 원래 하늘 한 사람 */
function withOthersOnQ2(n: number): Seed[] {
  return [
    ...standardSeeds(),
    ...FIFTEEN.slice(0, n).map((by, i) => ({
      by,
      q: 2,
      body: `${by}의 배우고 싶은 것`,
      at: new Date(
        Date.parse("2026-12-10T00:00:00Z") + i * 60_000,
      ).toISOString(),
    })),
  ];
}

/** 기본 시즌 + 질문 0에 남 n명을 더 둔다. 질문 0에는 원래 나·하늘·가람·눈오리(몽글은 나만 보는 답이라 빠짐) */
function withOthersOnQ0(n: number): Seed[] {
  return [
    ...standardSeeds(),
    ...FIFTEEN.slice(0, n).map((by, i) => ({
      by,
      q: 0,
      body: `${by}가 웃은 일`,
      at: new Date(
        Date.parse("2026-12-10T00:00:00Z") + i * 60_000,
      ).toISOString(),
    })),
  ];
}

const MY_REVEAL_BODY = "조금 떨리고 많이 따뜻해요";
function withMyRevealAnswer(): Seed[] {
  return [
    ...standardSeeds(),
    { by: ME, q: "reveal", body: MY_REVEAL_BODY, at: "2026-12-26T02:00:00Z" },
    {
      by: "가람",
      q: "reveal",
      body: "가람도 따뜻해요",
      at: "2026-12-26T01:00:00Z",
    },
  ];
}

async function openSheet(page: Page): Promise<void> {
  await openYard(page);
  await openReadSheet(page);
  await expect(foldRow(page, q(0))).toBeVisible();
}

/** 글쓰기와 시트가 모두 닫혀 마당에 있다 */
async function expectBackInYard(page: Page): Promise<void> {
  await expect(paper(page)).toBeHidden();
  await expect(readSheet(page)).toBeHidden();
  await expect(readTree(page)).toBeVisible();
}

/**
 * 12-24 #737 F4(Q7-737d A, flows 07 "펼침" 표): 함께한 사람이 남기기·고쳐 저장에 성공하면 글쓰기만 닫히고 읽기 시트에 머문다.
 * 뒤로 한 번이 시트를 닫아 마당으로 간다. 그 뒤 마당을 보는 앞 판 시험이 이어 쓸 수 있게 마당까지 간다.
 */
async function expectOnReadSheetThenBackToYard(page: Page): Promise<void> {
  await expect(paper(page)).toBeHidden();
  await expect(readSheet(page), "남긴 뒤 읽기 시트에 머문다(#737 F4)").toBeVisible();
  await page.evaluate(() => history.back());
  await expectBackInYard(page);
}

test.describe("folded question row (17)", () => {
  test("folded_rows_have_no_write_or_my_answer_chip_and_no_my_answer_preview", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    await expect(
      readSheet(page).getByRole("button", { name: CHIP_NAME }),
      "읽는 사람 시트에는 칩이 없다",
    ).toHaveCount(0);
    for (const body of [BODY.meQ0, BODY.meQ1]) {
      await expect(
        readSheet(page).getByText(body).filter({ visible: true }),
        `접힌 줄에 내 답 미리보기 없음: ${body}`,
      ).toHaveCount(0);
    }
  });

  test("folded_row_name_is_the_question_or_question_comma_my_answer_exists", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    await expect(exactFoldRow(page, q(0), true)).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(exactFoldRow(page, q(1), true)).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(exactFoldRow(page, q(2), false)).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    // 반례: 내 답이 있는 줄이 질문 글만의 이름이 아니다, 내 답이 없는 줄에 "내 답 있음"이 붙지 않는다
    await expect(exactFoldRow(page, q(0), false)).toHaveCount(0);
    await expect(exactFoldRow(page, q(2), true)).toHaveCount(0);
  });

  test("the_face_stack_is_aria_hidden_so_the_row_name_carries_no_people_or_count", async ({
    page,
  }) => {
    await installApi(page, { seeds: withOthersOnQ2(6) });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(2), false));
    expect(shape.hidden, "얼굴 묶음은 aria-hidden").toBe(true);
    await expect(exactFoldRow(page, q(2), false)).toHaveAccessibleName(
      q(2).text,
    );
  });

  test("six_people_on_a_question_show_six_faces_and_no_plus_badge", async ({
    page,
  }) => {
    // 질문 2: 하늘 + 다섯 = 여섯
    await installApi(page, { seeds: withOthersOnQ2(5) });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(2), false));
    expect(shape.faces).toBe(6);
    expect(shape.badge, "6명 이하는 +n 없음").toBe("");
    expect(shape.kinds).not.toContain("me");
  });

  test("seven_people_on_a_question_show_five_faces_and_plus_two", async ({
    page,
  }) => {
    // 경계: 7명이면 5 + "+2"(n = 사람 수 − 5, 늘 2 이상)
    await installApi(page, { seeds: withOthersOnQ2(6) });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(2), false));
    expect(shape.faces).toBe(5);
    expect(shape.badge).toBe("+2");
  });

  test("twelve_people_with_me_show_me_first_four_others_and_plus_seven", async ({
    page,
  }) => {
    // 시안 r5 예: 12명(나 포함) = 나 + 4 + "+7". 질문 0: 나·하늘·가람·눈오리 + 여덟
    await installApi(page, { seeds: withOthersOnQ0(8) });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(0), true));
    expect(shape.faces).toBe(5);
    expect(shape.kinds[0], "내 얼굴이 맨 앞").toBe("me");
    expect(shape.kinds.filter((k) => k === "me")).toHaveLength(1);
    expect(shape.badge).toBe("+7");
  });

  test("with_six_people_including_me_all_six_faces_show_with_mine_first", async ({
    page,
  }) => {
    // 질문 0: 나·하늘·가람·눈오리 + 둘 = 여섯
    await installApi(page, { seeds: withOthersOnQ0(2) });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(0), true));
    expect(shape.faces).toBe(6);
    expect(shape.kinds).toEqual([
      "me",
      "other",
      "other",
      "other",
      "other",
      "other",
    ]);
    expect(shape.badge).toBe("");
  });

  test("fifteen_people_show_five_faces_and_plus_ten", async ({ page }) => {
    // 나 + 열넷 = 열다섯
    const seeds: Seed[] = [
      { by: ME, q: 0, body: BODY.meQ0, at: "2026-12-02T01:00:00Z" },
      ...FIFTEEN.map((by, i) => ({
        by,
        q: 0,
        body: `${by}가 웃은 일`,
        at: new Date(
          Date.parse("2026-12-10T00:00:00Z") + i * 60_000,
        ).toISOString(),
      })),
    ];
    await installApi(page, { seeds });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(0), true));
    expect(shape.faces).toBe(5);
    expect(shape.kinds[0]).toBe("me");
    expect(shape.badge).toBe("+10");
  });

  test("a_person_with_two_answers_on_one_question_counts_once", async ({
    page,
  }) => {
    // 질문 2: 하늘 둘(원래 하나 + 하나 더) + 다섯 = 여섯 사람. 답 일곱이어도 "+n"이 없다(답 개수가 아니라 사람 수)
    const seeds: Seed[] = [
      ...withOthersOnQ2(5),
      {
        by: "하늘",
        q: 2,
        body: "하늘은 뜨개도 배우고 싶어요",
        at: "2026-12-11T00:00:00Z",
      },
    ];
    await installApi(page, { seeds });
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(2), false));
    expect(shape.faces).toBe(6);
    expect(shape.badge).toBe("");
  });

  test("a_question_i_did_not_answer_has_no_face_of_mine", async ({ page }) => {
    await installApi(page);
    await openSheet(page);
    const shape = await stackShape(exactFoldRow(page, q(2), false));
    expect(shape.faces, "질문 2는 하늘 한 사람").toBe(1);
    expect(shape.kinds).toEqual(["other"]);
  });

  test("my_private_answer_puts_my_face_first_on_my_screen_and_the_row_says_my_answer_exists", async ({
    page,
  }) => {
    // 접힌 줄 표 "얼굴 묶음에 드는 사람": 내 나만 보는 답도 내 화면에서는 든다
    const seeds = standardSeeds().map((s) =>
      s.by === ME && s.q === 1 ? { ...s, private: true } : s,
    );
    await installApi(page, { seeds });
    await openSheet(page);
    const row = exactFoldRow(page, q(1), true);
    await expect(row).toBeVisible();
    const shape = await stackShape(row);
    expect(shape.kinds[0]).toBe("me");
  });

  test("a_question_without_answers_has_no_face_stack_or_placeholder", async ({
    page,
  }) => {
    // 공개일 질문에 답이 아무도 없다(기본 시즌). 빈칸·점선·"아직" 없음
    await installApi(page);
    await openSheet(page);
    const row = exactFoldRow(page, REVEAL_QUESTION, false);
    await expect(row).toBeVisible();
    await expect(stackFaces(row)).toHaveCount(0);
    await expect(row.locator("[data-face-stack]")).toHaveCount(0);
    expect(await row.innerText()).not.toMatch(/아직/);
  });
});

test.describe("unfolded question row in an open season (18)", () => {
  test("my_card_is_at_the_top_of_the_unfolded_row_as_one_button_of_at_least_48px", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    await unfold(page, q(0));
    const mine = myCardWith(page, BODY.meQ0);
    await expect(mine).toHaveCount(1);
    await expect(mine).toBeVisible();
    await expect(answerCards(page).first()).toBeVisible();
    expect(
      await comesBefore(mine, othersCards(page).first()),
      "내 카드가 남의 카드보다 위",
    ).toBe(true);
    const box = await mine.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
    await expect(
      writeLines(page),
      "내 답이 있는 줄에는 쓰기 줄이 없다",
    ).toHaveCount(0);
  });

  test("pressing_my_card_in_an_open_season_opens_my_answer_in_read_mode_not_edit", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    await unfold(page, q(0));
    await myCardWith(page, BODY.meQ0).click();
    // #870 acceptance-change(12-27 대표): 앞 판은 곧바로 고치기. 이제 내 답 읽기(입력칸에 포커스 없음, 머리 ⋯). 넘겨보기가 아니다
    await expectReadMode(page, BODY.meQ0);
    await expect(
      page.getByRole("button", { name: "다음 답", exact: true }),
    ).toHaveCount(0);
  });

  test("saving_an_edit_opened_from_my_card_patches_the_body_and_stays_on_the_read_sheet_with_a_toast", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openSheet(page);
    await unfold(page, q(0));
    await myCardWith(page, BODY.meQ0).click();
    await expectReadMode(page, BODY.meQ0);
    await tapToEdit(page);
    await expectEditMode(page, BODY.meQ0);
    await paper(page).fill(`${BODY.meQ0} 그리고 하나 더`);
    await expectChanged(page, `${BODY.meQ0} 그리고 하나 더`);
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expectOnReadSheetThenBackToYard(page);
    await expect(
      page.getByRole("status").filter({ hasText: /\S/ }).first(),
    ).toBeVisible();
    const patches = api
      .callsTo("PATCH /answers/{answer_id}")
      .map((c) => c.body);
    expect(patches).toEqual([{ body: `${BODY.meQ0} 그리고 하나 더` }]);
  });

  test("my_private_card_opens_the_same_read_mode_and_a_tap_edits_it", async ({ page }) => {
    const seeds = standardSeeds().map((s) =>
      s.by === ME && s.q === 1 ? { ...s, private: true } : s,
    );
    await installApi(page, { seeds });
    await openSheet(page);
    await unfold(page, q(1));
    const mine = myCardWith(page, BODY.meQ1);
    await expect(mine).toContainText("나만 보는 답");
    await mine.click();
    // #870 acceptance-change(12-27 대표): 나만 보는 답도 읽기로 열고 글 칸을 눌러 고친다
    await expectReadMode(page, BODY.meQ1);
    await tapToEdit(page);
    await expectEditMode(page, BODY.meQ1);
  });

  test("two_answers_of_mine_on_one_question_are_both_on_top_in_written_order_and_each_edits_itself", async ({
    page,
  }) => {
    const later = "목도리 말고 장갑도 떴다";
    await installApi(page, {
      seeds: [
        ...standardSeeds(),
        { by: ME, q: 0, body: later, at: "2026-12-09T01:00:00Z" },
      ],
    });
    await openSheet(page);
    await unfold(page, q(0));
    await expect(myCards(page)).toHaveCount(2);
    await expect(myCards(page).nth(0)).toContainText(BODY.meQ0);
    await expect(myCards(page).nth(1)).toContainText(later);
    expect(
      await comesBefore(myCards(page).nth(1), othersCards(page).first()),
    ).toBe(true);
    await myCards(page).nth(1).click();
    // #870 acceptance-change(12-27 대표): 읽기로 열고, 글 칸을 누르면 그 답을 고친다
    await expectReadMode(page, later);
    await tapToEdit(page);
    await expectEditMode(page, later);
  });

  test("a_row_without_my_answer_ends_with_the_write_line_below_others_cards", async ({
    page,
  }) => {
    await installApi(page, { seeds: withOthersOnQ2(2) });
    await openSheet(page);
    await unfold(page, q(2));
    await expect(writeLines(page)).toHaveCount(1);
    await expect(writeLines(page)).toBeVisible();
    await expect(myCards(page)).toHaveCount(0);
    const others = othersCards(page);
    await expect(others).toHaveCount(3);
    expect(
      await comesBefore(others.last(), writeLines(page)),
      "쓰기 줄이 남의 카드 목록 맨 아래",
    ).toBe(true);
    const box = await writeLines(page).boundingBox();
    expect(box?.height ?? 0, "쓰기 줄 높이 48").toBeGreaterThanOrEqual(47.5);
  });

  test("pressing_the_write_line_opens_a_new_paper_writer_for_that_question", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    await unfold(page, q(2));
    await expect(writeLines(page)).toHaveCount(1);
    await writeLines(page).click();
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue("");
    await expect(paper(page)).toBeEditable();
    await expect(closeNew(page), "새 답 쓰기의 ×").toBeVisible();
    await expect(
      page.getByText(q(2).text).filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test("leaving_from_the_write_line_posts_to_that_question_and_stays_on_the_read_sheet_with_a_toast", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openSheet(page);
    await unfold(page, q(2));
    await expect(writeLines(page)).toHaveCount(1);
    await writeLines(page).click();
    await paper(page).fill("공개 뒤에 새로 남기는 답");
    await leaveIn(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await expectOnReadSheetThenBackToYard(page);
    expect(
      api.callsTo("POST /invites/{code}/answers").map((c) => c.body),
    ).toEqual([{ question_id: q(2).id, body: "공개 뒤에 새로 남기는 답" }]);
  });

  test("after_leaving_the_new_answer_the_row_says_my_answer_exists_and_my_card_is_on_top", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    await unfold(page, q(2));
    await expect(writeLines(page)).toHaveCount(1);
    await writeLines(page).click();
    await paper(page).fill("공개 뒤에 새로 남기는 답");
    await leaveIn(page).click();
    await expectOnReadSheetThenBackToYard(page);
    await openReadSheet(page);
    await expect(exactFoldRow(page, q(2), true)).toBeVisible();
    await unfold(page, q(2));
    await expect(myCardWith(page, "공개 뒤에 새로 남기는 답")).toBeVisible();
    await expect(writeLines(page)).toHaveCount(0);
  });

  test("no_chip_appears_in_a_readers_sheet_when_rows_are_unfolded", async ({
    page,
  }) => {
    await installApi(page);
    await openSheet(page);
    for (const x of [q(0), q(1), q(2), REVEAL_QUESTION]) await unfold(page, x);
    await expect(
      readSheet(page).getByRole("button", { name: CHIP_NAME }),
    ).toHaveCount(0);
  });

  test("an_answerless_owner_gets_the_write_line_on_every_unfolded_row_and_no_my_card", async ({
    page,
  }) => {
    // 시즌 주인(답 없음)도 읽는 사람이다. 줄마다 "이 질문에 답 쓰기"
    await installApi(page, {
      viewerIsOwner: true,
      seeds: standardSeeds().filter((s) => s.by !== ME),
    });
    await openSheet(page);
    for (const x of [q(0), q(1), q(2)]) {
      await expect(exactFoldRow(page, x, false), x.text).toBeVisible();
      await unfold(page, x);
      await expect(writeLines(page), x.text).toHaveCount(1);
      await foldRowClose(page, x);
    }
    await expect(myCards(page)).toHaveCount(0);
  });
});

/** 펼친 줄을 접는다 */
async function foldRowClose(
  page: Page,
  x: typeof REVEAL_QUESTION,
): Promise<void> {
  const row = foldRow(page, x);
  if ((await row.getAttribute("aria-expanded")) === "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
}

test.describe("unfolded question row in a closed season (18)", () => {
  test("pressing_my_card_in_a_closed_season_opens_my_answer_read_only", async ({
    page,
  }) => {
    await installAfter(page, { closed: true });
    await openSheet(page);
    await unfold(page, q(0));
    const mine = myCardWith(page, BODY.meQ0);
    await expect(mine).toBeVisible();
    await mine.click();
    await expectReadMode(page, BODY.meQ0, { editable: false });
  });

  test("a_row_without_my_answer_in_a_closed_season_has_no_write_line", async ({
    page,
  }) => {
    await installAfter(page, { closed: true });
    await openSheet(page);
    await unfold(page, q(2));
    await expect(answerCards(page).first()).toBeVisible();
    await expect(writeLines(page)).toHaveCount(0);
    await expect(
      readSheet(page).getByRole("button", { name: CHIP_NAME }),
    ).toHaveCount(0);
  });

  test("closed_season_folded_rows_keep_the_same_names_and_faces", async ({
    page,
  }) => {
    await installAfter(page, { closed: true });
    await openSheet(page);
    await expect(exactFoldRow(page, q(0), true)).toBeVisible();
    await expect(exactFoldRow(page, q(2), false)).toBeVisible();
    const shape = await stackShape(exactFoldRow(page, q(0), true));
    expect(shape.kinds[0]).toBe("me");
  });
});

test.describe("reveal question card follows the same rules (18)", () => {
  test("reveal_question_card_with_my_answer_shows_my_card_on_top_that_opens_read_mode", async ({
    page,
  }) => {
    await installApi(page, { seeds: withMyRevealAnswer() });
    await openSheet(page);
    await expect(exactFoldRow(page, REVEAL_QUESTION, true)).toBeVisible();
    await unfold(page, REVEAL_QUESTION);
    const mine = revealCard(page)
      .getByRole("button")
      .filter({ hasText: /\(나\)/ });
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText(MY_REVEAL_BODY);
    expect(
      await comesBefore(
        mine,
        revealCard(page)
          .getByRole("button", { name: /,\s*넘겨 읽기$/ })
          .filter({ hasNotText: /\(나\)/ })
          .first(),
      ),
    ).toBe(true);
    await expect(
      revealCard(page).getByRole("button", { name: /이 질문에 답 쓰기/ }),
    ).toHaveCount(0);
    await mine.click();
    // #870 acceptance-change(12-27 대표)
    await expectReadMode(page, MY_REVEAL_BODY);
    await tapToEdit(page);
    await expectEditMode(page, MY_REVEAL_BODY);
  });

  test("reveal_question_card_without_my_answer_shows_the_write_line_that_posts_to_it", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openSheet(page);
    await unfold(page, REVEAL_QUESTION);
    const line = revealCard(page).getByRole("button", {
      name: /이 질문에 답 쓰기/,
    });
    await expect(line).toHaveCount(1);
    await expect(
      revealCard(page).getByRole("button", { name: CHIP_NAME }),
    ).toHaveCount(0);
    await line.click();
    await paper(page).fill("공개일에 남기는 마음");
    await leaveIn(page).click();
    await expect(paper(page)).toBeHidden();
    expect(
      api.callsTo("POST /invites/{code}/answers").map((c) => c.body),
    ).toEqual([
      { question_id: REVEAL_QUESTION.id, body: "공개일에 남기는 마음" },
    ]);
  });

  test("reveal_question_card_in_a_closed_season_has_no_write_line", async ({
    page,
  }) => {
    await installAfter(page, { closed: true });
    await openSheet(page);
    await unfold(page, REVEAL_QUESTION);
    await expect(foldRow(page, REVEAL_QUESTION)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(
      revealCard(page).getByRole("button", { name: /이 질문에 답 쓰기/ }),
    ).toHaveCount(0);
    await expect(
      revealCard(page).getByRole("button", { name: CHIP_NAME }),
    ).toHaveCount(0);
  });
});

test.describe("non-readers keep the chips (19)", () => {
  test("a_logged_in_outsiders_reading_sheet_keeps_write_chips_and_has_no_face_stack_or_write_line", async ({
    page,
  }) => {
    await installApi(page, { nickname: "솜사탕", seeds: standardSeeds() });
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await expect(writeChip(page, q(0))).toBeVisible();
    await expect(writeChip(page, q(2))).toBeVisible();
    await expect(readSheet(page).locator("[data-face-stack]")).toHaveCount(0);
    await expect(writeLines(page)).toHaveCount(0);
  });

  test("a_person_with_only_private_answers_keeps_the_my_answer_chip", async ({
    page,
  }) => {
    // 나만 보는 답만 있는 사람(0-1)은 읽는 사람이 아니다: 펼침이 없고 "내 답" 칩이 그대로다
    const seeds = standardSeeds().map((s) =>
      s.by === ME ? { ...s, private: true } : s,
    );
    await installApi(page, { seeds });
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await expect(privateChip(page, q(0))).toBeVisible();
    await expect(privateChip(page, q(1))).toBeVisible();
    await expect(writeChip(page, q(2))).toBeVisible();
    await expect(exactFoldRow(page, q(0), true)).toHaveCount(0);
    await expect(readSheet(page).locator("[data-face-stack]")).toHaveCount(0);
  });
});
