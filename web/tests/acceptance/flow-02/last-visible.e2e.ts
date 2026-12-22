// #420: 공개 전 링크 시즌 마당 글쓰기의 "나만 보기로 바꾸기" × 마지막 보이는 답.
// 공개 전에도 마지막 보이는 답은 나만 보기로 바꿀 수 없다. 누르면 확인 시트를 열지 않고 토스트 한 문장. 글쓰기에 머물고 글은 그대로.
// 고쳐 남기기는 된다. 보이는 답이 둘이면 하나는 바꿀 수 있고, 남은 하나가 마지막 보이는 답이 된다.
// 확인 시트를 연 사이 다른 기기에서 다른 보이는 답을 숨기면 서버가 409 last_visible_answer → 시트가 닫히고 같은 토스트, 글쓰기에 머묾.
// 명세: contracts/answers.md hide_problem·"마지막 보이는 답"(12-15 #420), requirements/shared-participant.md 수용 기준 1·3, 2-2, 2-4, P13·P16,
// flows 03-answer.md 3절 분기표 81·82줄·123줄, 02-yard-before.md 분기표 104줄. 토스트 문장은 P13(PM 12-15).
import { expect, test, type Page } from "@playwright/test";
import { myAnswerTextBox } from "../flow-01/helpers";
import { textOf } from "../my-answer/helpers";
import { installApi, nonContractPatchKeys, q, type FakeApi } from "./fake-api";
import {
  expectBackInYard,
  myAnswerRow,
  editRow,
  openSheet,
  openYard,
  paper,
  privateSheet,
  replaceText,
  saveButton,
  toast,
  toPrivateLink,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 거절 토스트(P13, PM 12-15). 공개 전후 같은 한 문장 */
const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";
/** 옛 문장(공개 후에만 맞던 말). 어디에도 나오지 않는다 */
const OLD_LAST_VISIBLE = /공개 뒤에는/;

const OLD = "뜨개 가게 2층 작업대";
const OTHER = "창문 열고 환기하기";
const NEW = "실 고르는 데만 한 시간";

const patches = (api: FakeApi) =>
  api
    .callsTo("PATCH /answers/{answer_id}")
    .map((c) => c.body as Record<string, unknown>);

async function openMyAnswer(page: Page, i: number): Promise<void> {
  if (!(await paper(page).isVisible())) {
    await editRow(page, (p) => myAnswerRow(p, q(i)));
  }
}

test.describe("last visible answer before reveal in the yard writer", () => {
  test("make_private_on_the_only_visible_answer_shows_the_toast_without_a_confirm_sheet", async ({
    page,
  }) => {
    const api = await installApi(page, {
      mine: [{ question: 0, body: OLD }],
      others: ["몽글"],
    });
    await openYard(page);
    await openMyAnswer(page, 0);
    await toPrivateLink(page).click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    // 글쓰기에 머묾, 글 그대로, 답은 그대로 남에게 보이는 답(12-22 #691: 바뀐 글 없이 링크를 누르면 내 답 읽기. 글 칸은 입력칸이거나 읽기 글 칸)
    await expect(myAnswerTextBox(page)).toBeVisible();
    await expect.poll(() => textOf(page)).toBe(OLD);
    expect(api.mine[0]?.is_private).toBe(false);
    await expect(toast(page, "이제 나만 봐요")).toHaveCount(0);
    expect(await toast(page, LAST_VISIBLE).innerText()).not.toMatch(
      /[0-9]|하나 남았/,
    );
    await expect(page.getByText(OLD_LAST_VISIBLE)).toHaveCount(0);
  });

  test("the_make_private_link_stays_for_the_last_visible_answer", async ({
    page,
  }) => {
    // 막힐 때 모양 B(12-10 대표 #207 10): 흐린 버튼을 두지 않고 누르면 이유를 토스트로
    await installApi(page, { mine: [{ question: 0, body: OLD }] });
    await openYard(page);
    await openMyAnswer(page, 0);
    await expect(toPrivateLink(page)).toBeVisible();
    await expect(toPrivateLink(page)).toBeEnabled();
    await expect(toPrivateLink(page)).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  test("edited_text_stays_in_the_writer_after_the_refusal_and_can_be_saved_as_an_edit", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: [{ question: 0, body: OLD }] });
    await openYard(page);
    await openMyAnswer(page, 0);
    await replaceText(page, NEW);
    await toPrivateLink(page).click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(paper(page)).toHaveValue(NEW);
    expect(api.mine[0]).toMatchObject({ body: OLD, is_private: false });
    // 고쳐 남기기는 된다(flows 03 81줄). 12-22 #691: 머리 알약은 "저장"
    await saveButton(page).click();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    await expectBackInYard(page);
    expect(api.mine[0]).toMatchObject({ body: NEW, is_private: false });
    const last = patches(api).at(-1) ?? {};
    expect(last["body"]).toBe(NEW);
    expect(last["is_private"]).not.toBe(true);
    expect(nonContractPatchKeys(last)).toEqual([]);
  });

  test("with_two_visible_answers_one_can_be_made_private_and_then_the_other_is_refused", async ({
    page,
  }) => {
    const api = await installApi(page, {
      mine: [
        { question: 0, body: OLD },
        { question: 1, body: OTHER },
      ],
    });
    await openYard(page);
    await openMyAnswer(page, 0);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    await expectBackInYard(page);
    expect(api.mine.map((a) => a.is_private)).toEqual([true, false]);
    // 남은 하나(질문 1)가 마지막 보이는 답
    await openSheet(page);
    await editRow(page, (p) => myAnswerRow(p, q(1)));
    await toPrivateLink(page).click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect.poll(() => textOf(page)).toBe(OTHER);
    expect(api.mine.map((a) => a.is_private)).toEqual([true, false]);
  });

  test("server_refusal_while_the_confirm_sheet_is_open_closes_the_sheet_and_shows_the_toast_in_the_writer", async ({
    page,
  }) => {
    const api = await installApi(page, {
      mine: [
        { question: 0, body: OLD },
        { question: 1, body: OTHER },
      ],
    });
    await openYard(page);
    await openMyAnswer(page, 0);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    // 시트를 연 사이 다른 기기에서 질문 1의 답을 나만 보기로 바꿨다(flows 03 82줄, Q0-169h)
    const other = api.mine[1];
    if (!other) throw new Error("질문 1의 답이 없다");
    other.is_private = true;
    await privateSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(myAnswerTextBox(page)).toBeVisible();
    await expect.poll(() => textOf(page)).toBe(OLD);
    await expect(toast(page, "이제 나만 봐요")).toHaveCount(0);
    expect(api.mine[0]?.is_private).toBe(false);
    expect(patches(api).filter((b) => b["is_private"] === true)).toHaveLength(
      1,
    );
  });
});
