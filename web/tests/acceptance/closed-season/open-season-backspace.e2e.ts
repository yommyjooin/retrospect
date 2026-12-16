// #439 반례: 열린 시즌(다시 연 시즌 포함)의 내 답 글쓰기는 보통 입력칸이다. 키보드로 글자를 치고 Backspace를 누르면
// 글자가 지워지고, 글쓰기는 그대로 열려 있다(뒤로 가기가 되지 않는다).
// 닫힌 시즌의 읽기 전용 칸에서 Backspace를 막는 처리(#439, WebKit은 편집이 없는 Backspace를 뒤로 가기로 보낸다)를
// 모든 시즌에 적용한 구현은 이 파일에서 실패한다. 닫힌 시즌 쪽은 helpers.ts expectReadOnlyWriter가 본다.
// 명세: flows 03-answer.md 3절(열린 시즌 "내 답 고치기"는 편집할 수 있는 글쓰기, 닫힌 시즌 × 내 답 열기 줄과 대비),
// 계약 answers.md ⑤b("다시 열면 그다음 요청부터 200"), seasons.md InviteSeason.closed.
// 입력은 키보드(page.keyboard)로 한다. 한글 IME 차이를 피하려고 ASCII 글자를 친다.
import { expect, test, type Page } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import { openMyAnswerEditor } from "../flow-01/helpers";
import {
  myAnswerRow,
  openSheet,
  openYard,
  paper,
  questionSheet,
} from "../flow-02/helpers";
import { BODY, q as q3, REVEAL_QUESTION } from "../flow-03/fake-api";
import {
  myAnswerChip,
  openReadSheet,
  openYard as openYardAfter,
  readSheet,
  readTree,
  revealCard,
} from "../flow-03/helpers";
import {
  closedMyAnswerRow,
  expectQuestionTextShown,
  expectReadOnlyWriter,
  expectWriterShown,
  installAfter,
  installBefore,
  setSeasonClosed,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OTHERS = ["몽글", "눈오리"];
const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const READER = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: "창문을 열고 숨을 크게 쉬기" },
];
/** 끝에 칠 ASCII 글자. Backspace 한 번 뒤에는 앞 글자만 남는다 */
const TYPED = "xy";

/** 공개 전 질문 시트를 열고 질문 줄 셋이 정말 보이는 것을 먼저 확인한다 */
async function openSheetAndSeeRows(page: Page): Promise<void> {
  await openYard(page);
  await openSheet(page);
  for (const i of [0, 1, 2])
    await expectQuestionTextShown(questionSheet(page), q(i).text);
}

/** 공개 후 읽기 시트를 열고 질문 글 넷이 정말 보이는 것을 먼저 확인한다 */
async function openReadSheetAndSeeRows(page: Page): Promise<void> {
  await openYardAfter(page, readTree);
  await openReadSheet(page, readTree);
  for (const x of [q3(0), q3(1), q3(2)])
    await expectQuestionTextShown(readSheet(page), x.text);
  await expectQuestionTextShown(revealCard(page), REVEAL_QUESTION.text);
}

/**
 * 열린 글쓰기(본문 serverBody)에서: 커서를 끝에 두고 키보드로 TYPED를 친 뒤 Backspace 한 번.
 * 친 글자 중 마지막 하나만 지워지고, 글쓰기는 같은 주소에서 그대로 열려 있다(뒤로 가기 없음).
 */
async function expectBackspaceDeletesInOpenWriter(
  page: Page,
  serverBody: string,
): Promise<void> {
  await expectWriterShown(page);
  await expect(paper(page)).toHaveValue(serverBody);
  await expect(paper(page), "열린 시즌 입력칸은 편집할 수 있다").toBeEditable();
  await paper(page).focus();
  // 커서 자리만 끝으로 옮긴다(값은 바꾸지 않는다)
  await paper(page).evaluate((el) => {
    const t = el as HTMLTextAreaElement;
    t.setSelectionRange(t.value.length, t.value.length);
  });
  const urlBefore = page.url();
  await page.keyboard.type(TYPED);
  await expect(paper(page), "친 글자가 들어간다").toHaveValue(
    serverBody + TYPED,
  );
  await page.keyboard.press("Backspace");
  await expect(paper(page), "Backspace는 끝 글자 하나만 지운다").toHaveValue(
    serverBody + TYPED.slice(0, -1),
  );
  // 뒤로 가기가 없었다: 글쓰기가 같은 주소에서 그대로 열려 있다
  await expect(page).toHaveURL(urlBefore);
  await expectWriterShown(page);
  await expect(paper(page)).toBeFocused();
  // 한 번 더 눌러도 지우기만 한다(친 글자가 모두 지워지고 서버 본문으로 돌아온다)
  await page.keyboard.press("Backspace");
  await expect(paper(page)).toHaveValue(serverBody);
  await expect(page).toHaveURL(urlBefore);
  await expectWriterShown(page);
}

test.describe("open season writer: backspace deletes text and keeps the writer open (#439 counterexamples)", () => {
  test("backspace_deletes_the_typed_letter_in_my_shared_answer_writer_before_reveal_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, { closed: false, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await expectBackspaceDeletesInOpenWriter(page, MY_Q0);
  });

  test("backspace_deletes_the_typed_letter_in_my_shared_answer_writer_in_a_reopened_season", async ({
    page,
  }) => {
    // 같은 사람이 닫힌 시즌에서는 읽기 전용(Backspace에도 그대로), 시즌 주인이 다시 연 뒤에는 지워진다
    const api = await installBefore(page, {
      closed: true,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyWriter(page, MY_Q0);
    setSeasonClosed(api, false); // 시즌 주인이 다시 열었다. 다시 들어온다
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await expectBackspaceDeletesInOpenWriter(page, MY_Q0);
  });

  test("backspace_deletes_the_typed_letter_in_my_shared_answer_writer_after_reveal_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false });
    await openReadSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerChip(page, q3(0)));
    await expectBackspaceDeletesInOpenWriter(page, BODY.meQ0);
  });
});
