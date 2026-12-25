// 12-22 #691 고치기(바뀐 글 있음)의 보내는 중·실패·빈 글(03 "글 칸을 눌러 고치기" 5·6·9, 문구 20·21·22).
// 새 답 쓰기는 낱말·문장이 그대로다(반례: "남기기", "남기지 못했어요. 다시 남겨 주세요.", "한 줄만 적어도 남길 수 있어요").
// 409 season_closed·question_archived·404·401은 다른 파일이 본다(closed-season/, diary/, replace-confirm-401.e2e.ts).
import { expect, test, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  q,
  type FakeApi,
} from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import { twoFrames } from "../answer-menu/places";
import {
  EMPTY_LEAVE,
  EMPTY_SAVE,
  LEAVE_FAILED_LINE,
  SAVE_FAILED,
  SAVING,
  expectChanged,
  leaveIn,
  mineRow,
  moreIn,
  newRow,
  paper,
  patches,
  privateMineRow,
  saveIn,
  tapToEdit,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
const EDITED = "고쳐 쓴 목도리 이야기";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
const PRIVATE_Q0 = [
  { question: 0, body: MY_Q0, is_private: true },
  { question: 1, body: MY_Q1 },
];

async function openChanged(
  page: Page,
  o: { private?: boolean } = {},
): Promise<FakeApi> {
  const api = await installBeforeApi(page, {
    mine: o.private ? PRIVATE_Q0 : TWO_VISIBLE,
  });
  await openYard(page);
  await openSheet(page);
  await (o.private ? privateMineRow(page, q(0)) : mineRow(page, q(0))).click();
  await tapToEdit(page);
  await paper(page).fill(EDITED);
  await expectChanged(page, EDITED);
  return api;
}

/** PATCH를 잡아 두었다가 release()로 기본 동작을 보낸다 */
function holdPatch(api: FakeApi): () => void {
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  api.on("PATCH /answers/{answer_id}", async () => {
    await gate;
    return undefined;
  });
  return release;
}

/** 머리 알약이 "저장 중"인가: 보이는 글자 또는 이름에 "저장 중", 아니면 aria-busy(문구 20 "저장 중(aria-busy)") */
async function pillShowsSaving(page: Page): Promise<boolean> {
  const head = writer(page).getByRole("button", { name: /저장/ });
  const n = await head.count();
  for (let i = 0; i < n; i += 1) {
    const b = head.nth(i);
    const text = `${(await b.innerText()).trim()} ${(await b.getAttribute("aria-label")) ?? ""}`;
    if (text.includes(SAVING)) return true;
    if ((await b.getAttribute("aria-busy")) === "true") return true;
  }
  return (await writer(page).getByText(SAVING).count()) > 0;
}

test.describe("saving an edit (03 #691 6 보내는 중)", () => {
  test("while_saving_the_pill_says_saving_and_a_double_press_sends_once", async ({
    page,
  }) => {
    const api = await openChanged(page);
    const release = holdPatch(api);
    const pill = saveIn(page);
    await pill.click();
    await expect.poll(() => patches(api).length).toBe(1);
    await expect
      .poll(() => pillShowsSaving(page), { message: '알약 "저장 중"(문구 20)' })
      .toBe(true);
    // 두 번째 누름(같은 자리의 알약)
    await writer(page)
      .getByRole("button", { name: /저장/ })
      .first()
      .click({ force: true });
    await twoFrames(page);
    expect(patches(api), "두 번 눌러도 한 번만 보낸다").toHaveLength(1);
    await expect(moreIn(page), "보내는 중에 ⋯로 바뀌지 않는다").toHaveCount(0);
    release();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    expect(patches(api)).toHaveLength(1);
  });

  test("while_saving_the_text_box_does_not_take_input_and_keeps_focus", async ({
    page,
  }) => {
    const api = await openChanged(page);
    const release = holdPatch(api);
    await saveIn(page).click();
    await expect.poll(() => patches(api).length).toBe(1);
    await paper(page).focus();
    await page.keyboard.type("가나다");
    await twoFrames(page);
    await expect(paper(page), "보내는 동안 글을 받지 않는다").toHaveValue(
      EDITED,
    );
    expect(
      (patches(api)[0]?.body as Record<string, unknown> | undefined)?.["body"],
    ).toBe(EDITED);
    release();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
  });
});

test.describe("save failure of an edit (03 #691 6, 문구 22)", () => {
  for (const f of [
    { id: "server_500", reply: { status: 500, body: { error: "internal" } } },
    {
      id: "server_503",
      reply: { status: 503, body: { error: "unavailable" } },
    },
    { id: "disconnected", reply: { status: 0, abort: true } },
  ] as const) {
    test(`${f.id}_shows_the_save_failed_band_keeps_the_text_and_the_pill_and_a_second_press_saves`, async ({
      page,
    }) => {
      const api = await openChanged(page);
      api.on("PATCH /answers/{answer_id}", () => ({ ...f.reply }));
      await saveIn(page).click();
      await expect(page.getByText(SAVE_FAILED, { exact: true })).toBeVisible();
      await expect(
        page.getByText(LEAVE_FAILED_LINE, { exact: true }),
        '고칠 때는 "남기지 못했어요" 띠가 아니다',
      ).toHaveCount(0);
      await expect(toastExactly(page, "고쳐 남겼어요")).toHaveCount(0);
      // 알약 그대로(다시 누를 수 있음), 글 그대로, 다시 글을 받는다
      await expectChanged(page, EDITED, { focused: false });
      await expect(paper(page)).toBeEditable();
      api.overrides.delete("PATCH /answers/{answer_id}");
      await saveIn(page).click();
      await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
      expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(
        EDITED,
      );
    });
  }

  test("save_failure_of_a_private_answer_shows_the_same_save_failed_band", async ({
    page,
  }) => {
    const api = await openChanged(page, { private: true });
    api.on("PATCH /answers/{answer_id}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await saveIn(page).click();
    await expect(page.getByText(SAVE_FAILED, { exact: true })).toBeVisible();
    await expect(
      page.getByText(LEAVE_FAILED_LINE, { exact: true }),
    ).toHaveCount(0);
    await expect(paper(page)).toHaveValue(EDITED);
  });

  test("counterexample_new_answer_failure_keeps_the_leave_failed_band", async ({
    page,
  }) => {
    // 새 답 쓰기의 띠는 그대로(문구 22 판단)
    const api = await installBeforeApi(page, { mine: [] });
    api.on("POST /invites/{code}/answers", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await paper(page).fill("새로 쓰는 글");
    await expect(saveIn(page), '새 답 쓰기는 "저장"이 아니다').toHaveCount(0);
    await leaveIn(page).click();
    await expect(
      page.getByText(LEAVE_FAILED_LINE, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(SAVE_FAILED, { exact: true })).toHaveCount(0);
  });
});

test.describe("empty text in an edit (03 #691 9, 문구 21)", () => {
  for (const c of [
    { id: "visible", private: false },
    { id: "private", private: true },
  ]) {
    test(`emptying_a_${c.id}_answer_shows_the_save_pill_and_pressing_it_says_one_line_is_enough_to_save_without_sending`, async ({
      page,
    }) => {
      const api = await openChanged(page, { private: c.private });
      await paper(page).fill("");
      await expect(saveIn(page), "글을 모두 지우면 바뀐 글 있음").toBeVisible();
      await expect(moreIn(page)).toHaveCount(0);
      await saveIn(page).click();
      await expect(toastExactly(page, EMPTY_SAVE)).toBeVisible();
      await expect(toastExactly(page, EMPTY_LEAVE)).toHaveCount(0);
      await twoFrames(page);
      expect(patches(api), "보내지 않는다").toHaveLength(0);
    });
  }

  test("counterexample_empty_new_answer_says_one_line_is_enough_to_leave", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, { mine: [] });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await leaveIn(page).click();
    await expect(toastExactly(page, EMPTY_LEAVE)).toBeVisible();
    await expect(toastExactly(page, EMPTY_SAVE)).toHaveCount(0);
    expect(
      api.calls.filter(
        (c) => c.method === "POST" && c.path.endsWith("/answers"),
      ),
    ).toHaveLength(0);
  });
});
