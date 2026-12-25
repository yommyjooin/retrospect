// #479 회귀 막기: "쓰기"로 연 새 답 쓰기는 지금 그대로다.
// 명세: docs/design/flows/03-answer.md "글쓰기 모양 셋" 새 답 쓰기 줄(입력칸, 키보드 열림, 기기 저장분이 있으면 채운다),
// "쓰던 글 저장"(닫을 때 묻지 않는다, 글은 기기에 남는다, 다시 열면 채운다), 17-conflicts.md C-479a("새 답 쓰기는 Q3-3 그대로"),
// 요구사항 my-answer-read-edit.md "새 답 쓰기(바뀌지 않음)".
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import {
  installApi as installAfterApi,
  SEEN_AT,
  q as qAfter,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openWriteLine,
  openYard as openRevealedYard,
  readSheet,
} from "../flow-03/helpers";
import {
  answerWrites,
  closeNew,
  countAsks,
  deviceHas,
  discardSheet,
  editButton,
  escInWriter,
  leaveIn,
  saveIn,
  newRow,
  paper,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DRAFT = "털실 고르는 데만 한 시간";
const MINE = [
  { question: 0, body: "뜨개질로 만든 목도리를 선물한 날" },
  { question: 1, body: "창문 열고 환기하기" },
];

async function expectNewAnswerWriter(page: Page, value = ""): Promise<void> {
  await expect(writer(page)).toBeVisible();
  await expect(paper(page)).toBeEditable();
  await expect(paper(page), "입력칸에 포커스(키보드 열림)").toBeFocused();
  await expect(paper(page)).toHaveValue(value);
  await expect(leaveIn(page), '머리 "남기기"').toBeVisible();
  await expect(
    saveIn(page),
    '새 답 쓰기는 "저장"이 아니다(12-22 대표 "처음 낼 때 단추는 남기기.")',
  ).toHaveCount(0);
  await expect(closeNew(page)).toBeVisible();
  await expect(editButton(page), "[고치기] 없음").toHaveCount(0);
}

test.describe("new answer before reveal stays as it was (03 새 답 쓰기, Q3-3)", () => {
  test("write_row_opens_a_new_answer_writer_with_focus_in_the_field", async ({
    page,
  }) => {
    await installBeforeApi(page, { mine: MINE });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(2)).click();
    await expectNewAnswerWriter(page);
  });

  for (const how of ["close", "esc"] as const) {
    test(`${how}_on_a_new_answer_with_text_does_not_ask_keeps_it_on_the_device_and_refills_it`, async ({
      page,
    }) => {
      const api = await installBeforeApi(page, { mine: MINE });
      const asks = countAsks(page);
      await openYard(page);
      await openSheet(page);
      await newRow(page, q(2)).click();
      await paper(page).pressSequentially(DRAFT);
      await expect
        .poll(() => deviceHas(page, DRAFT), { timeout: 5_000 })
        .toBe(true);
      if (how === "close") await closeNew(page).click();
      else await escInWriter(page);
      await expect(writer(page)).toHaveCount(0);
      await expect(discardSheet(page)).toHaveCount(0);
      expect(await asks(), "닫을 때 묻지 않는다").toBe(0);
      await expect(questionSheet(page)).toBeVisible();
      expect(await deviceHas(page, DRAFT), "글은 기기에 남는다").toBe(true);
      expect(answerWrites(api)).toHaveLength(0);
      await newRow(page, q(2)).click();
      await expectNewAnswerWriter(page, DRAFT);
    });
  }

  test("new_answer_draft_survives_a_reload_and_is_refilled", async ({
    page,
  }) => {
    await installBeforeApi(page, { mine: MINE });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(2)).click();
    await paper(page).pressSequentially(DRAFT);
    await expect
      .poll(() => deviceHas(page, DRAFT), { timeout: 5_000 })
      .toBe(true);
    await page.reload();
    if (!(await writer(page).isVisible())) {
      if (!(await questionSheet(page).isVisible())) await openSheet(page);
      await newRow(page, q(2)).click();
    }
    await expect(paper(page)).toHaveValue(DRAFT);
    await expect(paper(page)).toBeEditable();
    await expect(editButton(page)).toHaveCount(0);
  });

  test("leaving_a_new_answer_posts_it_and_clears_the_device_text", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, { mine: MINE });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(2)).click();
    await paper(page).pressSequentially(DRAFT);
    await leaveIn(page).click();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    const writes = answerWrites(api);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.method).toBe("POST");
    expect(await deviceHas(page, DRAFT)).toBe(false);
  });
});

test.describe("new answer after reveal stays as it was (03 새 답 쓰기, 07)", () => {
  test("after_reveal_write_line_opens_a_new_answer_writer_with_focus_and_close_keeps_the_text", async ({
    page,
  }) => {
    const api = await installAfterApi(page, {
      seeds: standardSeeds(),
      revealSeenAt: SEEN_AT,
    });
    const asks = countAsks(page);
    await openRevealedYard(page);
    await openReadSheet(page);
    // #714: 읽는 사람은 칩 대신 펼친 줄 맨 아래 "이 질문에 답 쓰기"
    await openWriteLine(page, qAfter(2));
    await expectNewAnswerWriter(page);
    await paper(page).pressSequentially(DRAFT);
    await expect
      .poll(() => deviceHas(page, DRAFT), { timeout: 5_000 })
      .toBe(true);
    await closeNew(page).click();
    await expect(writer(page)).toHaveCount(0);
    await expect(readSheet(page)).toBeVisible();
    expect(await asks()).toBe(0);
    expect(await deviceHas(page, DRAFT), "글은 기기에 남는다").toBe(true);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    await openWriteLine(page, qAfter(2));
    await expectNewAnswerWriter(page, DRAFT);
  });
});
