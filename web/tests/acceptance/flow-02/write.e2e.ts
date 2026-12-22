// 글쓰기: 새 답(3-1), 닉네임 전(3-2, 흐름 01 5-1로 가는 데까지), 남겼어요(3-3), 남기지 못했어요(3-4), 빈 채로 남기기(3-5),
// 고쳐 남기기(4-1 내 답이 채워져 열림·"고치지 않고 닫기"·2000자, 4-2 고쳐 남겼어요).
// #479: "내 답"은 내 답 읽기를 연다. #691: 고치기는 글 칸을 누른 뒤다(editRow). 바뀐 글이 있을 때만 머리 알약 "저장"
// (보이는 답도, Q3-691a B). 바뀐 글 없이 닫으면 글쓰기가 닫힌다(Q3-691d A).
// 명세: design/current/flow-02-before.md 3-1–3-5·4-1·4-2·"문구", docs/design/flows.md 3절(화면 순서, 분기표, 빈 상태·로딩·오류),
// contracts/answers.md(POST /invites/{code}/answers, PATCH /answers/{answer_id} {"body"}).
import { expect, test } from "@playwright/test";
import { SAVE_FAILED } from "../my-answer/helpers";
import { installApi, nonContractPatchKeys, q } from "./fake-api";
import {
  LEAVE_FAILED,
  closeReadMode,
  closeWithoutEditing,
  closeWriter,
  editButton,
  expectBackInYard,
  leaveButton,
  meButton,
  myAnswerRow,
  nicknameField,
  editRow,
  openRow,
  openSheet,
  openYard,
  paper,
  replaceText,
  saveButton,
  toPrivateLink,
  toast,
  waitingPeople,
  writeRow,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OLD = "뜨개 가게 2층 작업대";
const NEW = "뜨개 가게 작업대, 이번엔 두 시간";
const BODY = "창문을 열고 숨을 크게 쉰다";

test.describe("writing a new answer (3-1, 3-3, 3-5)", () => {
  test("new_answer_writer_has_write_close_leave_and_my_nickname_line_without_private_link", async ({
    page,
  }) => {
    await installApi(page, { mine: [{ question: 0, body: OLD }] });
    await openYard(page);
    await openRow(page, (p) => writeRow(p, q(2)));
    await expect(paper(page)).toHaveValue("");
    await expect(paper(page)).toBeFocused();
    await expect(closeWriter(page)).toBeVisible();
    await expect(leaveButton(page)).toBeVisible();
    await expect(
      page.getByText("털실로 남겨요", { exact: true }),
    ).toBeVisible();
    // "나만 보기로 바꾸기"는 고치기일 때만(flows 3 화면 순서 6)
    await expect(toPrivateLink(page)).toHaveCount(0);
  });

  test("first_answer_in_the_season_says_left_and_turns_the_snow_path_into_named_people", async ({
    page,
  }) => {
    const api = await installApi(page, { others: ["몽글", "가람"] });
    await openYard(page);
    await expect(waitingPeople(page)).toHaveCount(2);
    await openRow(page, (p) => writeRow(p, q(0)));
    await paper(page).pressSequentially(BODY);
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await expectBackInYard(page);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(1);
    expect(api.mine[0]?.body).toBe(BODY);
    // 3-3: 내 사람이 서고, 다른 사람이 앞모습·닉네임으로 바뀐다(12-05 Q0-7)
    await expect(meButton(page, "털실")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "몽글", exact: true }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "가람", exact: true }),
    ).toHaveCount(1);
    await expect(waitingPeople(page)).toHaveCount(0);
  });

  test("after_leaving_the_row_offers_my_answer_instead_of_write", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openRow(page, (p) => writeRow(p, q(0)));
    await paper(page).pressSequentially(BODY);
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await openSheet(page);
    await expect(myAnswerRow(page, q(0))).toBeVisible();
    await expect(writeRow(page, q(0))).toHaveCount(0);
  });

  test("leaving_empty_shows_a_toast_and_stays_without_a_request", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openYard(page);
    await openRow(page, (p) => writeRow(p, q(0)));
    await leaveButton(page).click();
    await expect(toast(page, "한 줄만 적어도 남길 수 있어요")).toBeVisible();
    await expect(paper(page)).toBeVisible();
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });
});

test.describe("writing before naming (3-2)", () => {
  test("without_a_nickname_the_line_says_name_when_leaving_and_leaving_opens_naming", async ({
    page,
  }) => {
    const api = await installApi(page, { nickname: null });
    await openYard(page);
    await openRow(page, (p) => writeRow(p, q(0)));
    await expect(
      page.getByText("남길 때 닉네임을 지어요", { exact: true }),
    ).toBeVisible();
    await paper(page).pressSequentially(BODY);
    await leaveButton(page).click();
    // 흐름 01 5-1 닉네임 짓기로 간다(세부는 흐름 01 테스트 몫)
    await expect(nicknameField(page)).toBeVisible();
    await expect(toast(page, "남겼어요")).toHaveCount(0);
    expect(api.mine).toHaveLength(0);
  });
});

test.describe("leaving fails (3-4)", () => {
  for (const [id, reply] of [
    ["server_error", { status: 500, body: { error: "unavailable" } }],
    ["network_cut", { status: 0, abort: true }],
  ] as const) {
    test(`new_answer_${id}_shows_the_banner_and_keeps_the_text`, async ({
      page,
    }) => {
      const api = await installApi(page);
      let fail = true;
      api.on("POST /invites/{code}/answers", () => (fail ? reply : undefined));
      await openYard(page);
      await openRow(page, (p) => writeRow(p, q(0)));
      await paper(page).pressSequentially(BODY);
      await leaveButton(page).click();
      await expect(page.getByText(LEAVE_FAILED)).toBeVisible();
      await expect(paper(page)).toHaveValue(BODY);
      await expect(toast(page, "남겼어요")).toHaveCount(0);
      // 따로 다시 시도 버튼 없이 머리 "남기기"를 다시 누른다(flows 3)
      fail = false;
      await leaveButton(page).click();
      await expect(toast(page, "남겼어요")).toBeVisible();
      expect(api.mine[0]?.body).toBe(BODY);
    });
  }

  test("editing_my_answer_fails_with_the_save_failed_banner_and_keeps_the_edit", async ({
    page,
  }) => {
    // 12-22 #691 문구 22: 고칠 때 실패 띠는 "저장하지 못했어요. 다시 해 주세요." 새 답 쓰기의 띠는 그대로
    const api = await installApi(page, { mine: [{ question: 0, body: OLD }] });
    api.on("PATCH /answers/{answer_id}", () => ({
      status: 500,
      body: { error: "unavailable" },
    }));
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await replaceText(page, NEW);
    await saveButton(page).click();
    await expect(page.getByText(SAVE_FAILED)).toBeVisible();
    await expect(page.getByText(LEAVE_FAILED)).toHaveCount(0);
    await expect(paper(page)).toHaveValue(NEW);
    await expect(toast(page, "고쳐 남겼어요")).toHaveCount(0);
    expect(api.mine[0]?.body).toBe(OLD);
  });
});

test.describe("editing my answer (4-1, 4-2)", () => {
  test("my_answer_edit_opens_filled_with_focus_and_shows_the_save_pill_and_edit_line_only_after_a_change", async ({
    page,
  }) => {
    // 03 #691 화면 표: 고치기(바뀐 글 없음)은 머리 ⋯·읽기 아래 줄 그대로, 바뀐 글 있음이면 알약 "저장"·고치기 아래 줄
    await installApi(page, { mine: [{ question: 0, body: OLD }] });
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await expect(paper(page)).toHaveValue(OLD);
    await expect(paper(page)).toBeFocused();
    await expect(closeReadMode(page)).toBeVisible();
    await expect(closeWriter(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(
      page.getByText("털실 이름으로 남긴 답이에요", { exact: true }),
    ).toBeVisible();
    await expect(toPrivateLink(page)).toBeVisible();
    await replaceText(page, NEW);
    await expect(closeWithoutEditing(page)).toBeVisible();
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(
      page.getByText("털실로 남겨요", { exact: true }),
    ).toBeVisible();
    await expect(toPrivateLink(page)).toBeVisible();
  });

  test("editing_stops_at_2000_characters_without_a_remaining_count", async ({
    page,
  }) => {
    const start = "a".repeat(1995);
    await installApi(page, { mine: [{ question: 0, body: start }] });
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await paper(page).press("End");
    await page.keyboard.insertText("b".repeat(10));
    await expect
      .poll(async () => (await paper(page).inputValue()).length)
      .toBe(2000);
    expect(await page.evaluate(() => document.body.innerText)).not.toMatch(
      /2,?000|\d+\s*자/,
    );
  });

  test("closing_without_editing_sends_nothing_and_closes_the_writer", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: [{ question: 0, body: OLD }] });
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    // 12-22 Q3-691d A "2. 닫는다": 바뀐 글 없이 닫기 ×("닫기")를 누르면 글쓰기가 닫힌다
    await expect(closeWithoutEditing(page)).toHaveCount(0);
    await closeReadMode(page).click();
    await expect(paper(page)).toBeHidden();
    await expect(editButton(page)).toHaveCount(0);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });

  test("saving_an_edit_patches_the_body_and_says_edited", async ({ page }) => {
    const api = await installApi(page, { mine: [{ question: 0, body: OLD }] });
    const id = api.mine[0]?.id;
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await replaceText(page, NEW);
    await saveButton(page).click();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    await expectBackInYard(page);
    const patches = api.callsTo("PATCH /answers/{answer_id}");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.path).toBe(`/answers/${id}`);
    const body = patches[0]?.body as Record<string, unknown>;
    expect(body["body"]).toBe(NEW);
    // 고쳐 남기기는 {"body"}다. is_private: true를 보내면 나만 보기다. 계약 키만 보낸다(#190)
    expect(body["is_private"]).not.toBe(true);
    expect(nonContractPatchKeys(body)).toEqual([]);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    // 다시 열면 고친 글
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await expect(paper(page)).toHaveValue(NEW);
  });

  test("my_person_stays_on_the_path_after_editing", async ({ page }) => {
    await installApi(page, {
      mine: [{ question: 0, body: OLD }],
      others: ["몽글"],
    });
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await replaceText(page, NEW);
    await saveButton(page).click();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    await expect(meButton(page, "털실")).toHaveCount(1);
  });

  test("saving_an_emptied_edit_shows_the_save_toast_and_sends_nothing", async ({
    page,
  }) => {
    // 12-22 #691 문구 21: 고칠 때는 보이는 답도 "한 줄만 적어도 저장할 수 있어요"
    const api = await installApi(page, { mine: [{ question: 0, body: OLD }] });
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await paper(page).fill("");
    await saveButton(page).click();
    await expect(toast(page, "한 줄만 적어도 저장할 수 있어요")).toBeVisible();
    await expect(toast(page, "한 줄만 적어도 남길 수 있어요")).toHaveCount(0);
    await expect(paper(page)).toBeVisible();
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });

  test("double_tapping_save_on_an_edit_sends_one_request", async ({ page }) => {
    const api = await installApi(page, { mine: [{ question: 0, body: OLD }] });
    api.on("PATCH /answers/{answer_id}", async (call, self) => {
      await new Promise((r) => setTimeout(r, 800));
      return self.defaultReply(call);
    });
    await openYard(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await replaceText(page, NEW);
    await saveButton(page).dblclick();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    await page.waitForTimeout(300);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(1);
  });
});
