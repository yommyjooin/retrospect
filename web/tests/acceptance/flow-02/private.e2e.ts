// 나만 보기: 확인 시트(4-3, 공개 전 문장), 이제 나만 봐요(4-4), 질문 줄 이름(4-5), 나만 보는 답 글쓰기(4-6: 머리 "저장", 아래 줄 "다시 남기기",
// 빈 채로 저장), 나만 보기로 저장했어요(4-6B), 다시 남겼어요(4-7).
// 명세: design/current/flow-02-before.md 4-3–4-7·"문구" 40–43, docs/design/flows.md 3절 분기표·"나만 보기와 다시 남기기",
// 계약 contracts/answers.md(#76 3덩어리, #181: AnswerItem.is_private, PATCH /answers/{answer_id} {"body"?, "is_private"?}).
// 나만 보기 = {"is_private": true}, 저장 = {"body"}, 다시 남기기 = {"body", "is_private": false}. 화면은 계약 키만 보낸다(#190).
import { expect, test, type Page } from "@playwright/test";
import { myAnswerTextBox } from "../flow-01/helpers";
import { textOf } from "../my-answer/helpers";
import { installApi, nonContractPatchKeys, q, type FakeApi } from "./fake-api";
import {
  PRIVATE_DESC_AFTER,
  PRIVATE_DESC_BEFORE,
  closeWithoutEditing,
  expectBackInYard,
  leaveAgainLink,
  leaveButton,
  meButton,
  myAnswerRow,
  editRow,
  openSheet,
  openYard,
  paper,
  privateRow,
  privateSheet,
  replaceText,
  saveButton,
  toPrivateLink,
  toast,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OLD = "뜨개 가게 2층 작업대";
const NEW = "실 고르는 데만 한 시간";
/** 질문 1의 보이는 답. 질문 0의 답이 마지막 보이는 답이 아니게 둔다(12-15 #420: 마지막 보이는 답은 공개 전에도 나만 보기 안 됨, last-visible.e2e.ts) */
const KEEP = "창문 열고 환기하기";
const TWO_VISIBLE = [
  { question: 0, body: OLD },
  { question: 1, body: KEEP },
];

function patchBodies(api: FakeApi): Record<string, unknown>[] {
  return api
    .callsTo("PATCH /answers/{answer_id}")
    .map((c) => c.body as Record<string, unknown>);
}

async function openPrivateSheet(page: Page): Promise<void> {
  await openYard(page);
  await editRow(page, (p) => myAnswerRow(p, q(0)));
  await toPrivateLink(page).click();
  await expect(privateSheet(page)).toBeVisible();
}

test.describe("make my answer private (4-3, 4-4, 4-5)", () => {
  test("confirm_sheet_asks_with_the_before_reveal_sentence_and_two_buttons", async ({
    page,
  }) => {
    await installApi(page, { mine: TWO_VISIBLE });
    await openPrivateSheet(page);
    const sheet = privateSheet(page);
    await expect(
      sheet.getByText("이 답을 나만 볼까요?", { exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByText(PRIVATE_DESC_BEFORE, { exact: true }),
    ).toBeVisible();
    await expect(sheet.getByText(PRIVATE_DESC_AFTER)).toHaveCount(0);
    await expect(
      sheet.getByRole("button", { name: "나만 보기", exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: "그대로 두기", exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: "닫기", exact: true }),
    ).toBeVisible();
    // "내리기"·"보관"은 쓰지 않는다(12-04)
    expect(await sheet.innerText()).not.toMatch(/내리기|보관/);
  });

  for (const [id, name] of [
    ["keep_as_is", "그대로 두기"],
    ["close", "닫기"],
  ] as const) {
    test(`confirm_sheet_${id}_changes_nothing_and_returns_to_the_writer`, async ({
      page,
    }) => {
      const api = await installApi(page, { mine: TWO_VISIBLE });
      await openPrivateSheet(page);
      await privateSheet(page)
        .getByRole("button", { name, exact: true })
        .click();
      await expect(privateSheet(page)).toBeHidden();
      // 12-22 #691: 바뀐 글 없이 링크를 누르면 포커스가 빠져 내 답 읽기다. 글 칸은 입력칸이거나 읽기 글 칸
      await expect(myAnswerTextBox(page)).toBeVisible();
      await expect.poll(() => textOf(page)).toBe(OLD);
      expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
      expect(api.mine[0]?.is_private).toBe(false);
    });
  }

  test("choosing_private_sends_is_private_true_and_returns_to_the_yard_with_now_only_me", async ({
    page,
  }) => {
    const api = await installApi(page, {
      mine: TWO_VISIBLE,
      others: ["몽글"],
    });
    const id = api.mine[0]?.id;
    await openPrivateSheet(page);
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    await expectBackInYard(page);
    await expect(privateSheet(page)).toHaveCount(0);
    const patches = api.callsTo("PATCH /answers/{answer_id}");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.path).toBe(`/answers/${id}`);
    const body = patchBodies(api)[0] ?? {};
    expect(body["is_private"]).toBe(true);
    // 나만 보기에 지금 글(body)이 같이 가도 된다(❓Q3-12 B). 그 밖의 키는 보내지 않는다
    expect(nonContractPatchKeys(body)).toEqual([]);
    if ("body" in body) expect(body["body"]).toBe(OLD);
    expect(api.mine[0]?.is_private).toBe(true);
    // 4-4: 내 사람은 눈길에 남는다
    await expect(meButton(page, "털실")).toHaveCount(1);
  });

  test("after_making_it_private_the_row_keeps_the_my_answer_chip_with_the_private_name", async ({
    page,
  }) => {
    await installApi(page, { mine: TWO_VISIBLE });
    await openPrivateSheet(page);
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    await openSheet(page);
    await expect(privateRow(page, q(0))).toBeVisible();
    await expect(privateRow(page, q(0))).toContainText("내 답");
    await expect(myAnswerRow(page, q(0))).toHaveCount(0);
  });

  test("double_tapping_private_sends_one_request", async ({ page }) => {
    const api = await installApi(page, { mine: TWO_VISIBLE });
    api.on("PATCH /answers/{answer_id}", async (call, self) => {
      await new Promise((r) => setTimeout(r, 800));
      return self.defaultReply(call);
    });
    await openPrivateSheet(page);
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .dblclick();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    await page.waitForTimeout(300);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(1);
  });
});

test.describe("private answer writer (4-6, 4-6B, 4-7)", () => {
  // 질문 1에 보이는 답을 두어 함께한 사람으로 둔다(12-15 #420. 나만 보는 답만 있는 사람은 private-only.e2e.ts)
  const PRIVATE = [
    { question: 0, body: OLD, is_private: true },
    { question: 1, body: KEEP },
  ];

  test("private_answer_edit_shows_save_in_the_head_only_after_a_change_and_leave_again_in_one_line", async ({
    page,
  }) => {
    await installApi(page, { mine: PRIVATE });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await expect(paper(page)).toHaveValue(OLD);
    // 12-22 #691: 바뀐 글 없음이면 알약 없음, × "닫기"
    await expect(saveButton(page)).toHaveCount(0);
    await expect(closeWithoutEditing(page)).toHaveCount(0);
    await expect(page.getByText(/나만 보는 답이에요\s*·/)).toBeVisible();
    await replaceText(page, NEW);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(closeWithoutEditing(page)).toBeVisible();
    await expect(page.getByText(/나만 보는 답이에요\s*·/)).toBeVisible();
    await expect(leaveAgainLink(page)).toBeVisible();
    await expect(toPrivateLink(page)).toHaveCount(0);
  });

  test("leave_again_link_sits_right_after_the_private_line_on_the_same_line", async ({
    page,
  }) => {
    await installApi(page, { mine: PRIVATE });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    const link = await leaveAgainLink(page).boundingBox();
    if (!link) throw new Error("다시 남기기 링크가 없다");
    // "나만 보는 답이에요 ·" 글의 마지막 줄 상자(글 노드의 Range)
    const text = await page.evaluate(() => {
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const v = n.textContent ?? "";
        if (!v.includes("나만 보는 답이에요")) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        const rects = Array.from(r.getClientRects()).filter((x) => x.width > 0);
        const last = rects.at(-1);
        if (last)
          return { right: last.right, top: last.top, bottom: last.bottom };
      }
      return null;
    });
    if (!text) throw new Error('"나만 보는 답이에요" 글이 없다');
    // 한 덩어리(12-06 2차): 링크는 글 바로 뒤(줄 오른쪽 끝이 아님), 같은 줄
    expect(link.x - text.right, "글과 링크 사이").toBeLessThanOrEqual(16);
    expect(link.x - text.right).toBeGreaterThanOrEqual(-1);
    expect(link.y).toBeLessThan(text.bottom);
    expect(link.y + link.height).toBeGreaterThan(text.top);
    // 링크 누름 영역 48px(시안 "원칙 점검")
    expect(link.height).toBeGreaterThanOrEqual(48);
  });

  test("save_keeps_it_private_with_the_new_text_and_says_saved_as_private", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: PRIVATE });
    const id = api.mine[0]?.id;
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await replaceText(page, NEW);
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    await expectBackInYard(page);
    const patches = api.callsTo("PATCH /answers/{answer_id}");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.path).toBe(`/answers/${id}`);
    const body = patchBodies(api)[0] ?? {};
    expect(body["body"]).toBe(NEW);
    // 나만 보는 채로: 저장은 {"body"}다. is_private: false를 보내면 다시 남기기다
    expect(body["is_private"]).not.toBe(false);
    expect(nonContractPatchKeys(body)).toEqual([]);
    expect(api.mine[0]?.is_private).toBe(true);
    await openSheet(page);
    await expect(privateRow(page, q(0))).toBeVisible();
  });

  test("saving_empty_shows_the_save_toast_stays_and_sends_nothing", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: PRIVATE });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await paper(page).fill("");
    await saveButton(page).click();
    await expect(toast(page, "한 줄만 적어도 저장할 수 있어요")).toBeVisible();
    await expect(paper(page)).toBeVisible();
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });

  test("double_tapping_save_sends_one_request", async ({ page }) => {
    const api = await installApi(page, { mine: PRIVATE });
    api.on("PATCH /answers/{answer_id}", async (call, self) => {
      await new Promise((r) => setTimeout(r, 800));
      return self.defaultReply(call);
    });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await replaceText(page, NEW);
    await saveButton(page).dblclick();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    await page.waitForTimeout(300);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(1);
  });

  test("leave_again_sends_the_text_with_is_private_false_and_says_left_again", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: PRIVATE, others: ["몽글"] });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await replaceText(page, NEW);
    await leaveAgainLink(page).click();
    await expect(toast(page, "다시 남겼어요")).toBeVisible();
    await expectBackInYard(page);
    const patches = patchBodies(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ body: NEW, is_private: false });
    expect(nonContractPatchKeys(patches[0])).toEqual([]);
    expect(api.mine[0]?.is_private).toBe(false);
    await expect(meButton(page, "털실")).toHaveCount(1);
    await openSheet(page);
    await expect(myAnswerRow(page, q(0))).toBeVisible();
    await expect(privateRow(page, q(0))).toHaveCount(0);
  });

  test("private_then_leave_again_round_trip_ends_as_a_shown_answer", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: TWO_VISIBLE });
    await openPrivateSheet(page);
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    await editRow(page, (p) => privateRow(p, q(0)));
    await expect(
      saveButton(page),
      "바뀐 글 없음: 알약 없음(12-22 #691)",
    ).toHaveCount(0);
    await leaveAgainLink(page).click();
    await expect(toast(page, "다시 남겼어요")).toBeVisible();
    const bodies = patchBodies(api);
    expect(bodies[0]?.["is_private"]).toBe(true);
    expect(bodies.at(-1)?.["is_private"]).toBe(false);
    for (const b of bodies) expect(nonContractPatchKeys(b)).toEqual([]);
    expect(api.mine[0]?.is_private).toBe(false);
  });
});
