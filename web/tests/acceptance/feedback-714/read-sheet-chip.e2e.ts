// #714 6: 읽기 시트 [질문]의 "내 답" 칩은 접힌 줄에만 있다(docs/design/flows/07-after-reveal.md "누르는 곳" 표 "질문 줄 오른쪽 '쓰기'/'내 답'",
// Q7-714e 시험 문장). 대표 원문(12-22): "답을 열었을 때 내 답도 보이는데 '내답' 버튼도 있어서 이상한것 같아..." → "접힌 줄에만 (추천)".
// 시험 문장(A): 내 보이는 답이 있는 질문 줄이 접혀 있으면 "내 답" 칩이 보인다. 그 줄을 펼치면 칩이 보이지 않고, 펼친 목록 맨 위에 "(나)" 답 카드가 있다.
// 다시 접으면 칩이 보인다. 나만 보는 답도 같다. 공개일 질문 카드는 답 목록에 내 답 카드가 있으면 칩이 없다(PM 판단 12-22).
// 셀렉터는 흐름 03 공개 이름(../flow-03/helpers.ts): 칩 "{질문}, 내 답 보기"·"{질문}, 나만 보는 내 답 보기", 펼침 줄 = 질문 글(aria-expanded).
import { expect, test, type Page } from "@playwright/test";
import {
  ME,
  REVEAL_QUESTION,
  installApi,
  q,
  standardSeeds,
  type Question,
  type Seed,
} from "../flow-03/fake-api";
import {
  answerCard,
  answerCards,
  foldRow,
  myAnswerChip,
  openReadSheet,
  openYard,
  privateChip,
  readSheet,
  revealCard,
  unfold,
  writeChip,
} from "../flow-03/helpers";
import { openMyAnswerEditor } from "../flow-01/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MINE_FIRST = new RegExp(`^${ME}\\s*\\(나\\)`);

async function fold(page: Page, x: Question) {
  const row = foldRow(page, x);
  if ((await row.getAttribute("aria-expanded")) === "true") await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "false");
}

test("a_folded_row_with_my_answer_shows_the_my_answer_chip", async ({
  page,
}) => {
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await expect(foldRow(page, q(0))).toHaveAttribute("aria-expanded", "false");
  await expect(myAnswerChip(page, q(0))).toBeVisible();
});

test("unfolding_the_row_hides_the_my_answer_chip_and_my_card_is_at_the_top", async ({
  page,
}) => {
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(0));
  await expect(myAnswerChip(page, q(0)), "펼치면 칩이 없다").toBeHidden();
  await expect(
    answerCards(page).first(),
    "펼친 목록 맨 위에 내 답 카드",
  ).toHaveAccessibleName(MINE_FIRST);
  await expect(answerCard(page, ME)).toHaveCount(1);
});

test("folding_the_row_again_brings_the_my_answer_chip_back", async ({
  page,
}) => {
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(0));
  await expect(myAnswerChip(page, q(0))).toBeHidden();
  await fold(page, q(0));
  await expect(
    myAnswerChip(page, q(0)),
    "접으면 칩이 다시 보인다",
  ).toBeVisible();
});

test("unfolding_one_row_keeps_the_chip_on_my_other_folded_row", async ({
  page,
}) => {
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(0));
  await expect(myAnswerChip(page, q(0))).toBeHidden();
  await expect(foldRow(page, q(1))).toHaveAttribute("aria-expanded", "false");
  await expect(
    myAnswerChip(page, q(1)),
    "접힌 다른 줄은 칩 그대로",
  ).toBeVisible();
});

test("the_chip_on_a_folded_row_still_opens_my_answer_reading", async ({
  page,
}) => {
  // 고치기 길(#479)은 접힌 줄의 칩에 남는다: 펼쳤다 접은 뒤에도 칩을 누르면 내 답 읽기가 열린다
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(0));
  await fold(page, q(0));
  // 칩 → 내 답 읽기 → 글 칸 누름 → 고치기(12-22 #691). 흐름 01 손잡이로 고치기까지 간다
  await openMyAnswerEditor(page, myAnswerChip(page, q(0)));
});

test("a_row_without_my_answer_keeps_its_write_chip_when_unfolded", async ({
  page,
}) => {
  // 반례: 칩 숨김은 "내 답" 칩만이다. 내 답이 없는 질문 2의 "쓰기"는 펼쳐도 그대로
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, q(2));
  await expect(writeChip(page, q(2))).toBeVisible();
});

test("a_private_answer_row_also_shows_its_chip_only_when_folded", async ({
  page,
}) => {
  // 나만 보는 답도 같다(Q7-714e 시험 문장). 질문 1의 내 답을 나만 보는 답으로 둔다(질문 0은 보이는 답이라 나는 함께한 사람)
  const seeds: Seed[] = standardSeeds().map((x) =>
    x.by === ME && x.q === 1 ? { ...x, private: true } : x,
  );
  await installApi(page, { seeds });
  await openYard(page);
  await openReadSheet(page);
  await expect(privateChip(page, q(1)), "접힌 줄").toBeVisible();
  await unfold(page, q(1));
  await expect(privateChip(page, q(1)), "펼치면 칩이 없다").toBeHidden();
  await expect(myAnswerChip(page, q(1))).toHaveCount(0);
  await fold(page, q(1));
  await expect(privateChip(page, q(1)), "접으면 다시").toBeVisible();
});

test("the_reveal_question_card_has_no_my_answer_chip_while_my_card_is_in_its_list", async ({
  page,
}) => {
  // 공개일 질문 카드: 답 목록에 내 답 카드가 있으면 "내 답" 칩이 없다(PM 판단 12-22, Q7-714e A와 같은 뜻)
  const seeds: Seed[] = [
    ...standardSeeds(),
    {
      by: ME,
      q: "reveal",
      body: "조금 떨리고 많이 따뜻해요",
      at: "2026-12-26T02:00:00Z",
    },
  ];
  await installApi(page, { seeds });
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, REVEAL_QUESTION);
  await expect(
    revealCard(page)
      .getByRole("button", { name: /,\s*넘겨 읽기$/ })
      .first(),
  ).toHaveAccessibleName(MINE_FIRST);
  await expect(
    myAnswerChip(page, REVEAL_QUESTION),
    "목록에 내 답 카드가 있으면 칩 없음",
  ).toBeHidden();
});

test("the_reveal_question_card_keeps_write_when_i_have_no_answer_there", async ({
  page,
}) => {
  // 내 답이 없으면 "쓰기"는 그대로(07 "공개일 질문 카드" 줄)
  await installApi(page);
  await openYard(page);
  await openReadSheet(page);
  await expect(writeChip(page, REVEAL_QUESTION)).toBeVisible();
  await unfold(page, REVEAL_QUESTION);
  await expect(writeChip(page, REVEAL_QUESTION)).toBeVisible();
  await expect(readSheet(page)).toBeVisible();
});
