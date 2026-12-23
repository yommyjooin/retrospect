// #714 6 → #714 2차 17·18(12-22 밤): 읽는 사람(함께한 사람·시즌 주인) 읽기 시트 [질문]에는 "내 답"·"쓰기" 칩이 없다. 접혀도 펼쳐도 없다.
// 앞 판(Q7-714e A "내 답 칩은 접힌 줄에만")을 바꿨다(acceptance-change). 대표 원문(12-22 밤): "내답이랑 쓰기 버튼 둘 다 있으니까 너무 이상하네".
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침 (12-22 #714)", "누르는 곳 → 결과"("질문 줄 오른쪽 '쓰기'/'내 답'" 없앰),
// 17-conflicts C-714f. 자세한 시험(얼굴 묶음·펼침 표·닫힌 시즌)은 ../feedback-714-w2/read-sheet-rows.e2e.ts.
// 함께하지 않은 사람의 읽기 시트(칩 그대로)는 ../flow-03/outsider.e2e.ts와 ../feedback-714-w2/read-sheet-rows.e2e.ts "non-readers".
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  REVEAL_QUESTION,
  installApi,
  q,
  standardSeeds,
  type Question,
  type Seed,
} from "../flow-03/fake-api";
import {
  answerCards,
  comesBefore,
  exactFoldRow,
  foldRow,
  myCardWith,
  myCards,
  openReadSheet,
  openYard,
  readSheet,
  revealCard,
  unfold,
  writeLines,
} from "../flow-03/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 남의 답 카드(넘겨 읽기). 글에 "(나)"가 든 내 카드는 뺀다 */
const othersCards = (p: Page) =>
  answerCards(p).filter({ hasNotText: /\(나\)/ });

/** 질문 줄 칩 이름 셋(흐름 02·03 공개 이름) */
const CHIP_NAME = /, (쓰기|내 답 보기|나만 보는 내 답 보기)$/;
const anyChip = (p: Page) =>
  readSheet(p).getByRole("button", { name: CHIP_NAME });

async function fold(page: Page, x: Question) {
  const row = foldRow(page, x);
  if ((await row.getAttribute("aria-expanded")) === "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
}

async function openSheet(page: Page) {
  await openYard(page);
  await openReadSheet(page);
  await expect(foldRow(page, q(0))).toBeVisible();
}

test("a_readers_folded_row_with_my_answer_has_no_chip_and_its_name_says_my_answer_exists", async ({
  page,
}) => {
  await installApi(page);
  await openSheet(page);
  await expect(exactFoldRow(page, q(0), true)).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(anyChip(page)).toHaveCount(0);
});

test("unfolding_the_row_shows_my_card_at_the_top_and_still_no_chip", async ({
  page,
}) => {
  await installApi(page);
  await openSheet(page);
  await unfold(page, q(0));
  const mine = myCardWith(page, BODY.meQ0);
  await expect(mine).toHaveCount(1);
  await expect(answerCards(page).first()).toBeVisible();
  expect(await comesBefore(mine, othersCards(page).first())).toBe(true);
  await expect(anyChip(page)).toHaveCount(0);
});

test("folding_the_row_again_brings_no_chip_back", async ({ page }) => {
  await installApi(page);
  await openSheet(page);
  await unfold(page, q(0));
  await fold(page, q(0));
  await expect(exactFoldRow(page, q(0), true)).toBeVisible();
  await expect(anyChip(page)).toHaveCount(0);
});

test("a_row_without_my_answer_has_no_write_chip_and_shows_the_write_line_when_unfolded", async ({
  page,
}) => {
  await installApi(page);
  await openSheet(page);
  await expect(exactFoldRow(page, q(2), false)).toBeVisible();
  await expect(anyChip(page)).toHaveCount(0);
  await unfold(page, q(2));
  await expect(writeLines(page)).toHaveCount(1);
  await expect(myCards(page)).toHaveCount(0);
});

test("a_private_answer_row_has_no_chip_folded_or_unfolded", async ({
  page,
}) => {
  // 질문 1의 내 답을 나만 보는 답으로 둔다(질문 0은 보이는 답이라 나는 함께한 사람)
  const seeds: Seed[] = standardSeeds().map((x) =>
    x.by === ME && x.q === 1 ? { ...x, private: true } : x,
  );
  await installApi(page, { seeds });
  await openSheet(page);
  await expect(anyChip(page), "접힌 줄").toHaveCount(0);
  await unfold(page, q(1));
  await expect(myCardWith(page, BODY.meQ1)).toContainText("나만 보는 답");
  await expect(anyChip(page), "펼친 줄").toHaveCount(0);
  await fold(page, q(1));
  await expect(anyChip(page), "다시 접은 줄").toHaveCount(0);
});

test("the_reveal_question_card_with_my_answer_has_no_chip_and_my_card_on_top", async ({
  page,
}) => {
  const body = "조금 떨리고 많이 따뜻해요";
  const seeds: Seed[] = [
    ...standardSeeds(),
    { by: ME, q: "reveal", body, at: "2026-12-26T02:00:00Z" },
  ];
  await installApi(page, { seeds });
  await openSheet(page);
  await expect(
    revealCard(page).getByRole("button", { name: CHIP_NAME }),
  ).toHaveCount(0);
  await unfold(page, REVEAL_QUESTION);
  await expect(
    revealCard(page).getByRole("button").filter({ hasText: /\(나\)/ }),
  ).toContainText(body);
  await expect(
    revealCard(page).getByRole("button", { name: CHIP_NAME }),
  ).toHaveCount(0);
});

test("the_reveal_question_card_without_my_answer_has_no_write_chip_and_shows_the_write_line", async ({
  page,
}) => {
  await installApi(page);
  await openSheet(page);
  await expect(
    revealCard(page).getByRole("button", { name: CHIP_NAME }),
  ).toHaveCount(0);
  await unfold(page, REVEAL_QUESTION);
  await expect(
    revealCard(page).getByRole("button", { name: /이 질문에 답 쓰기/ }),
  ).toHaveCount(1);
});
