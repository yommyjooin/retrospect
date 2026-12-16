// #479: "내 답"을 누르면 종이 글쓰기가 내 답 읽기 모양으로 열린다.
// 명세: docs/design/flows/03-answer.md "내 답 읽기와 고치기"(글쓰기 모양 셋, 내 답 읽기의 아래 줄과 링크, "절대 일어나지 않는다"),
// 분기표 "× '내 답'을 누름", "× 나만 보는 답 열기", "닫힌 시즌 × 내 답 열기", 화면 순서 1·2, 분기표 "글쓰기·로그인 중 새로고침",
// 02-yard-before.md "'내 답'을 누름", 07-after-reveal.md 질문 줄 "쓰기"/"내 답"·나만 보는 답만 있는 사람·칩 접근 이름,
// 요구사항 my-answer-read-edit.md "내 답 읽기". 문구 docs/content/my-answer-read-edit-copy.md 3·6·7b·8a, PM 판단(rowPrivate "보기").
// 모양 design/current/my-answer-479.md 1절(읽기 글 칸이 textarea가 아니어도 받는다, helpers.ts textBox).
// 테스트하지 않는 것: 혼자 시즌(README "모호한 점"), 마지막 보이는 답의 나만 보기 토스트(flow-02/last-visible.e2e.ts가 본다).
import { expect, test } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  privateSheet,
  questionSheet,
} from "../flow-02/helpers";
import {
  installApi as installAfterApi,
  BODY,
  ME,
  SEEN_AT,
  q as qAfter,
  seedsWithoutMe,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openRevealedYard,
  outsiderTree,
  readSheet,
} from "../flow-03/helpers";
import { installAfter, installBefore } from "../closed-season/helpers";
import {
  PRIVATE_LINE,
  answerWrites,
  closeRead,
  countAsks,
  editButton,
  expectReadMode,
  leaveAgainIn,
  leaveIn,
  mineChip,
  mineRow,
  patches,
  privateMineChip,
  privateMineRow,
  readByline,
  saveIn,
  textBox,
  textOf,
  toPrivateIn,
  toastExactly,
  writer,
  writerHasEditableField,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
/** 보이는 답 둘(질문 0의 답이 마지막 보이는 답이 아니게, #420) */
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
const PRIVATE_Q0 = [
  { question: 0, body: MY_Q0, is_private: true },
  { question: 1, body: MY_Q1 },
];

test.describe("read mode before reveal (03 내 답 읽기, 02)", () => {
  test("my_answer_opens_in_read_mode_with_the_server_body_focus_on_close_and_the_edit_button", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await expect(
      writer(page).getByText(readByline("털실"), { exact: true }),
      "아래 줄(문구 3)",
    ).toBeVisible();
    await expect(
      toPrivateIn(page),
      '보이는 답 × 링크 시즌: "나만 보기로 바꾸기"',
    ).toBeVisible();
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("my_answer_row_is_named_view_my_answer_and_the_old_edit_name_is_gone", async ({
    page,
  }) => {
    await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await expect(mineRow(page, q(0))).toBeVisible();
    await expect(mineRow(page, q(1))).toBeVisible();
    await expect(
      questionSheet(page).getByRole("button", { name: /내 답 고치기$/ }),
    ).toHaveCount(0);
  });

  test("typing_or_tapping_the_text_in_read_mode_does_not_change_it_or_start_editing", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await textBox(page).click();
    await page.keyboard.type("눈사람 ");
    await page.keyboard.press("Enter");
    await textBox(page).dblclick();
    await page.keyboard.type("x");
    expect(await textOf(page), "글이 바뀌지 않는다").toBe(MY_Q0);
    expect(
      await writerHasEditableField(page),
      "글을 눌러도 고치기로 바뀌지 않는다",
    ).toBe(false);
    await expect(editButton(page)).toBeVisible();
    await expect(leaveIn(page)).toHaveCount(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("read_mode_close_returns_to_the_question_sheet_without_asking_or_sending", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    const asks = countAsks(page);
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await closeRead(page).click();
    await expect(writer(page)).toHaveCount(0);
    await expect(questionSheet(page), "연 곳(질문 시트)으로").toBeVisible();
    expect(await asks()).toBe(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("esc_in_read_mode_closes_it_like_the_close_button", async ({ page }) => {
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    const asks = countAsks(page);
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await page.keyboard.press("Escape");
    await expect(writer(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    expect(await asks()).toBe(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("reload_in_read_mode_reopens_read_mode_with_the_server_body", async ({
    page,
  }) => {
    // 03 분기표 "글쓰기·로그인 중 새로고침": 내 답 읽기는 내 답 읽기로(서버 본문)
    await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await page.reload();
    await expectReadMode(page, MY_Q0);
  });

  test("read_mode_shows_the_body_another_device_left_after_reloading", async ({
    page,
  }) => {
    // 03 "두 기기": 다른 기기에서 고쳐 남긴 뒤 "내 답"을 열면 새 본문(불러온 때 기준)
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    const mine = api.mine.find((a) => a.question_id === q(0).id);
    if (!mine) throw new Error("내 답이 없다");
    mine.body = "다른 기기에서 고쳐 남긴 새 글";
    await closeRead(page).click();
    await page.reload();
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, "다른 기기에서 고쳐 남긴 새 글");
  });

  test("private_answer_opens_in_read_mode_with_the_private_line_the_edit_button_and_no_private_link", async ({
    page,
  }) => {
    await installBeforeApi(page, { mine: PRIVATE_Q0 });
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await expect(writer(page).getByText(PRIVATE_LINE)).toBeVisible();
    await expect(toPrivateIn(page)).toHaveCount(0);
  });

  test("make_private_from_read_mode_sends_is_private_true_without_a_body", async ({
    page,
  }) => {
    // 03 "내 답 읽기의 아래 줄과 링크": 본문 없이 보낸다({"is_private": true}). "글쓰기 모양별 저장": 내 답 읽기 × 나만 보기
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await toPrivateIn(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ is_private: true });
    expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(MY_Q0);
  });

  test("leave_again_from_private_read_mode_sends_is_private_false_without_a_body", async ({
    page,
  }) => {
    // 03: "다시 남기기"를 누르면 서버 본문 그대로 다시 남긴다({"is_private": false}). 마당 + 토스트 "다시 남겼어요"
    const api = await installBeforeApi(page, { mine: PRIVATE_Q0 });
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
    await leaveAgainIn(page).click();
    await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
    const sent = patches(api);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ is_private: false });
    expect(api.mine.find((a) => a.question_id === q(0).id)?.is_private).toBe(
      false,
    );
  });
});

test.describe("read mode in a closed season has no edit button (03 닫힌 시즌 × 내 답 열기, #426)", () => {
  test("closed_season_my_answer_opens_read_mode_without_the_edit_button", async ({
    page,
  }) => {
    const api = await installBefore(page, { closed: true, mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0, { withEdit: false });
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("closed_season_private_answer_opens_read_mode_without_edit_save_or_leave_again", async ({
    page,
  }) => {
    await installBefore(page, { closed: true, mine: PRIVATE_Q0 });
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0, { withEdit: false });
    await expect(saveIn(page)).toHaveCount(0);
    await expect(leaveAgainIn(page)).toHaveCount(0);
  });

  test("counterexample_reopened_season_my_answer_has_the_edit_button", async ({
    page,
  }) => {
    await installBefore(page, { closed: false, mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, MY_Q0);
  });
});

test.describe('read mode after reveal (07 질문 줄 "내 답", 03)', () => {
  test("after_reveal_my_answer_chip_opens_read_mode_with_the_edit_button_in_an_open_season", async ({
    page,
  }) => {
    const api = await installAfterApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openRevealedYard(page);
    await openReadSheet(page);
    await mineChip(page, qAfter(0)).click();
    await expectReadMode(page, BODY.meQ0);
    await expect(
      readSheet(page).getByRole("button", { name: /내 답 고치기$/ }),
    ).toHaveCount(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("after_reveal_closed_season_my_answer_opens_read_mode_without_the_edit_button", async ({
    page,
  }) => {
    await installAfter(page, {
      closed: true,
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    await openRevealedYard(page);
    await openReadSheet(page);
    await mineChip(page, qAfter(0)).click();
    await expectReadMode(page, BODY.meQ0, { withEdit: false });
  });

  test("after_reveal_private_only_person_opens_private_read_mode_with_the_edit_button", async ({
    page,
  }) => {
    // 07 "내 답이 있는 질문 줄(나만 보는 답만 있는 사람)": 내 답 읽기(아래 줄 "나만 보는 답이에요 · 다시 남기기"), 열린 시즌이면 [고치기]
    const seeds = [
      ...seedsWithoutMe(),
      {
        by: ME,
        q: 0,
        body: BODY.meQ0,
        at: "2026-12-02T01:00:00Z",
        private: true,
      },
    ];
    await installAfterApi(page, { seeds, revealSeenAt: null });
    await openRevealedYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await privateMineChip(page, qAfter(0)).click();
    await expectReadMode(page, BODY.meQ0);
    await expect(writer(page).getByText(PRIVATE_LINE)).toBeVisible();
  });
});
