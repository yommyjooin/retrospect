// 공개 후 쓰기와 나만 보기(시안 6-1, 6-3, 6-4, 6-5): 읽기 시트 "쓰기" → 글쓰기(아래 줄 "{닉네임}로 남겨요 · …", 나만 보기 링크 없음) →
// 남기기 → 읽기 시트에 머묾 + "남겼어요"(12-24 #737 F4), 공개일 질문 글쓰기("공개일 질문" 표시), "내 답" → 고치기("나만 보기로 바꾸기") → 공개 후 확인 문장 →
// PATCH {"is_private": true} → 읽기 시트에 머묾 + "이제 나만 봐요", 장식 남음. 나만 보는 답 "저장"·"다시 남기기". 남기지 못함(흐름 02 3-4와 같음).
// 모두 연출을 지난 함께한 사람(viewer.reveal_seen: true)이다: 남겨도 연출이 다시 열리지 않는다(flows 6 "이미 본 사람이 공개 후 새 답을 남김").
// 명세: design/current/flow-03-reveal.md 6-1·6-3·6-4·6-5·"기존 시안과 다른 점"(6-1 아래 줄, 6-3)·"문구", flow-03-reveal.html(footHTML),
// docs/design/flows.md 3절(나만 보기와 다시 남기기, 빈 상태·오류), 6절 연출 분기표, 7절(누르는 곳 → 결과, 공개일 질문), 계약 answers.md.
import { expect, test, type Page } from "@playwright/test";
import { nonContractPatchKeys } from "../flow-02/fake-api";
import {
  BODY,
  ME,
  REVEAL_QUESTION,
  installApi,
  q,
  standardSeeds,
  type FakeApi,
  type Seed,
} from "./fake-api";
import {
  LEAVE_FAILED,
  UNSURE_LEAVE,
  PRIVATE_DESC_AFTER,
  PRIVATE_DESC_BEFORE,
  closeReadMode,
  closeWithoutEditing,
  closeWriter,
  leaveAgainLink,
  exactFoldRow,
  leaveButton,
  myCardWith,
  myOrnament,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  paper,
  privateSheet,
  readSheet,
  readTree,
  replaceText,
  saveButton,
  toPrivateLink,
  toast,
  unfold,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 글쓰기와 시트가 모두 닫혀 마당에 있다 */
async function expectBackInYard(page: Page): Promise<void> {
  await expect(paper(page)).toBeHidden();
  await expect(readSheet(page)).toBeHidden();
  await expect(readTree(page)).toBeVisible();
}

/** 12-24 #737 F4: 남긴 뒤 글쓰기만 닫히고 읽기 시트가 그대로 보인다. 이어서 그 시트를 보는 시험이 쓴다(트리를 다시 누르지 않는다) */
async function expectOnReadSheet(page: Page): Promise<void> {
  await expect(paper(page)).toBeHidden();
  await expect(readSheet(page), "남긴 뒤 읽기 시트에 머문다(#737 F4)").toBeVisible();
}

/**
 * 12-24 #737 F4(Q7-737d A, flows 07 "펼침" 표): 함께한 사람이 남기기·고쳐 저장에 성공하면 글쓰기만 닫히고 읽기 시트에 머문다.
 * 뒤로 한 번이 시트를 닫아 마당으로 간다. 그 뒤 마당을 보는 앞 판 시험이 이어 쓸 수 있게 마당까지 간다.
 */
async function expectOnReadSheetThenBackToYard(page: Page): Promise<void> {
  await expectOnReadSheet(page);
  await page.evaluate(() => history.back());
  await expectBackInYard(page);
}

/** 이 답의 PATCH 요청 본문들 */
function patchesOf(api: FakeApi): Record<string, unknown>[] {
  return api
    .callsTo("PATCH /answers/{answer_id}")
    .map((c) => c.body as Record<string, unknown>);
}

/** 기본 시즌 + 내 질문 1 답을 나만 보는 답으로 */
function withMyPrivateQ1(): Seed[] {
  return standardSeeds().map((s) =>
    s.by === ME && s.q === 1 ? { ...s, private: true } : s,
  );
}

test.describe("writing a new answer after reveal (6-1)", () => {
  test("write_line_opens_the_writer_with_the_after_reveal_footer_and_no_private_link", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, q(2));
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toBeFocused();
    await expect(page.getByText(q(2).text).first()).toBeVisible();
    await expect(closeWriter(page)).toBeVisible();
    // 12-06 3차 "털실로 남겨요"(앞 정함). "모두에게"는 함께하지 않은 사람에게 보이지 않아 쓰지 않는다(시안 "이번에 바꾼 것" 6-1)
    await expect(page.getByText(/털실로 남겨요/).first()).toBeVisible();
    expect(await page.locator("body").innerText()).not.toContain("모두에게");
    await expect(toPrivateLink(page)).toHaveCount(0);
  });

  test("leaving_a_new_answer_after_reveal_posts_it_and_stays_on_the_read_sheet_with_a_toast", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, q(2));
    await paper(page).fill("공개 뒤에 새로 남기는 답");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await expectOnReadSheetThenBackToYard(page);
    const posts = api.callsTo("POST /invites/{code}/answers");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({
      question_id: q(2).id,
      body: "공개 뒤에 새로 남기는 답",
    });
    // 연출을 이미 본 사람: 연출 본 기록을 다시 보내지 않아도 된다. 연출 화면(끝 장면 문구)이 열리지 않는다
    await expect(page.getByText("12월 25일, 공개됐어요")).toHaveCount(0);
  });

  test("the_new_answer_shows_at_the_top_of_its_question_and_the_row_now_says_my_answer_exists", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, q(2));
    await paper(page).fill("공개 뒤에 새로 남기는 답");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await expectOnReadSheet(page);
    await expect(exactFoldRow(page, q(2), true)).toBeVisible();
    await unfold(page, q(2));
    const mine = myCardWith(page, "공개 뒤에 새로 남기는 답");
    await expect(mine).toContainText("공개 뒤에 새로 남기는 답");
    await expect(mine).toContainText("12월 26일");
  });

  test("leaving_twice_quickly_posts_once", async ({ page }) => {
    const api = await installApi(page);
    api.on("POST /invites/{code}/answers", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 800,
    }));
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, q(2));
    await paper(page).fill("한 번만");
    await leaveButton(page).click();
    await leaveButton(page)
      .click({ timeout: 500 })
      .catch(() => undefined);
    await expect(toast(page, "남겼어요")).toBeVisible();
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(1);
  });

  for (const kind of ["server-error", "network-cut"] as const) {
    test(`leave_failure_after_reveal_keeps_the_writer_text_and_shows_the_band_${kind}`, async ({
      page,
    }) => {
      // 시안 6-1 오류 칸 "남기지 못함: 흐름 02 3-4와 같음"
      const api = await installApi(page);
      api.on("POST /invites/{code}/answers", () =>
        kind === "server-error"
          ? { status: 500, body: { error: "unavailable" } }
          : { status: 0, abort: true },
      );
      await openYard(page);
      await openReadSheet(page);
      await openWriteLine(page, q(2));
      await paper(page).fill("남기지 못할 글");
      await leaveButton(page).click();
      // 12-26 #454 acceptance-change: 끊김은 W-454f 문장. 앞 판은 둘 다 LEAVE_FAILED
      await expect(
        page.getByText(kind === "server-error" ? LEAVE_FAILED : UNSURE_LEAVE),
      ).toBeVisible();
      await expect(paper(page)).toHaveValue("남기지 못할 글");
      await expect(toast(page, "남겼어요")).toHaveCount(0);
    });
  }
});

test.describe("writing the reveal question (6-3)", () => {
  test("reveal_question_writer_marks_it_as_the_reveal_question_and_posts_to_it", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, REVEAL_QUESTION);
    await expect(paper(page)).toBeVisible();
    // 시안 6-3: 질문 줄의 구역 표시 자리에 "공개일 질문"(글자)
    await expect(
      page.getByText("공개일 질문", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(REVEAL_QUESTION.text).first()).toBeVisible();
    await paper(page).fill("조금 떨리고 많이 따뜻해요");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    const posts = api.callsTo("POST /invites/{code}/answers");
    expect(posts[0]?.body).toEqual({
      question_id: REVEAL_QUESTION.id,
      body: "조금 떨리고 많이 따뜻해요",
    });
  });

  test("my_reveal_question_answer_appears_in_the_reveal_card", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openWriteLine(page, REVEAL_QUESTION);
    await paper(page).fill("조금 떨리고 많이 따뜻해요");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await expectOnReadSheet(page);
    await expect(exactFoldRow(page, REVEAL_QUESTION, true)).toBeVisible();
    await unfold(page, REVEAL_QUESTION);
    await expect(myCardWith(page, "조금 떨리고 많이 따뜻해요")).toBeVisible();
  });
});

test.describe("only me after reveal (6-4, 6-5)", () => {
  test("my_card_opens_the_editor_filled_with_the_private_link", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await expect(paper(page)).toHaveValue(BODY.meQ0);
    // 12-22 #691: 바뀐 글 없음이면 × 이름 "닫기", 바뀐 글이 생기면 "고치지 않고 내 답으로 돌아가기"
    await expect(closeReadMode(page)).toBeVisible();
    await expect(closeWithoutEditing(page)).toHaveCount(0);
    await expect(toPrivateLink(page)).toBeVisible();
    await replaceText(page, "고쳐 쓰는 목도리 이야기");
    await expect(closeWithoutEditing(page)).toBeVisible();
    await expect(toPrivateLink(page)).toBeVisible();
  });

  test("private_confirm_after_reveal_uses_the_after_reveal_sentence", async ({
    page,
  }) => {
    // 12-06 9차 40: 공개 후 설명 "이 답에 남은 한마디도 …"
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await toPrivateLink(page).click();
    const sheet = privateSheet(page);
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByText(PRIVATE_DESC_AFTER, { exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByText(PRIVATE_DESC_BEFORE, { exact: true }),
    ).toHaveCount(0);
    await expect(
      sheet.getByRole("button", { name: "나만 보기", exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: "그대로 두기", exact: true }),
    ).toBeVisible();
  });

  test("keeping_it_as_is_sends_nothing", async ({ page }) => {
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await toPrivateLink(page).click();
    await privateSheet(page)
      .getByRole("button", { name: "그대로 두기", exact: true })
      .click();
    await expect(privateSheet(page)).toBeHidden();
    expect(patchesOf(api)).toHaveLength(0);
  });

  test("confirming_only_me_patches_is_private_and_stays_on_the_read_sheet_with_my_ornament_kept", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await toPrivateLink(page).click();
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    // 12-24 대표 Q3-737c B: 나만 보기도 연 시트에 머문다(앞 판: 마당)
    await expectOnReadSheetThenBackToYard(page);
    const patches = patchesOf(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["is_private"]).toBe(true);
    expect(nonContractPatchKeys(patches[0])).toEqual([]);
    // 12-05: 나만 보기를 해도 장식은 남는다(시안 6-5)
    await expect(myOrnament(page, ME)).toBeVisible();
  });

  test("after_only_me_the_row_and_my_card_show_the_only_me_state", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await toPrivateLink(page).click();
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    await expectOnReadSheet(page);
    // #714: 줄 이름은 그대로 "{질문}, 내 답 있음"(나만 보는 답도 내 답), 내 카드에 "나만 보는 답"
    await expect(exactFoldRow(page, q(0), true)).toBeVisible();
    await unfold(page, q(0));
    await expect(myCardWith(page, BODY.meQ0)).toContainText("나만 보는 답");
  });

  test("editing_my_answer_after_reveal_patches_the_body_only", async ({
    page,
  }) => {
    // 12-04 Q3-4: 공개 후 고쳐 남기기 됨. 요청 {"body"}(is_private true 없음)
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await replaceText(page, "고쳐 남기는 목도리 이야기");
    // 12-22 #691 Q3-691a B: 고칠 때 머리 알약은 "저장"
    await expect(leaveButton(page)).toHaveCount(0);
    await saveButton(page).click();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    const patches = patchesOf(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["body"]).toBe("고쳐 남기는 목도리 이야기");
    expect(patches[0]?.["is_private"]).not.toBe(true);
    expect(nonContractPatchKeys(patches[0])).toEqual([]);
  });

  test("my_private_answer_opens_with_save_and_leave_again_after_reveal", async ({
    page,
  }) => {
    await installApi(page, { seeds: withMyPrivateQ1() });
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(1), BODY.meQ1);
    await expect(paper(page)).toHaveValue(BODY.meQ1);
    // 12-22 #691: 머리 "저장"은 바뀐 글이 있을 때만
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, "혼자 고쳐 둔 아침 이야기");
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toBeVisible();
    await expect(toPrivateLink(page)).toHaveCount(0);
  });

  test("leaving_my_private_answer_again_after_reveal_patches_is_private_false", async ({
    page,
  }) => {
    const api = await installApi(page, { seeds: withMyPrivateQ1() });
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(1), BODY.meQ1);
    await leaveAgainLink(page).click();
    await expect(toast(page, "다시 남겼어요")).toBeVisible();
    const patches = patchesOf(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["is_private"]).toBe(false);
    expect(nonContractPatchKeys(patches[0])).toEqual([]);
    await expectOnReadSheet(page);
    await expect(exactFoldRow(page, q(1), true)).toBeVisible();
    await unfold(page, q(1));
    await expect(myCardWith(page, BODY.meQ1)).not.toContainText("나만 보는 답");
  });

  test("saving_my_private_answer_after_reveal_keeps_it_private", async ({
    page,
  }) => {
    const api = await installApi(page, { seeds: withMyPrivateQ1() });
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(1), BODY.meQ1);
    await replaceText(page, "혼자 고쳐 둔 아침 이야기");
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    const patches = patchesOf(api);
    expect(patches[0]?.["body"]).toBe("혼자 고쳐 둔 아침 이야기");
    expect(patches[0]?.["is_private"]).not.toBe(false);
    expect(nonContractPatchKeys(patches[0])).toEqual([]);
  });
});
