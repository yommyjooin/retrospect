// 마당 내 답 지우기(#525): 같은 답을 다이어리와 마당에서 지울 때 확인 창이 같다(부품 한 벌, 절대 3).
// 그리고 다이어리 쪽 바뀜 C-525a(다이어리 지우기 확인 창도 공개 후 한마디 판정을 한다)와 다이어리 404 문장(W8 "이 답은 이제 없어요").
// 명세: docs/design/flows/03-answer.md "내 답 읽기의 [지우기]" 상태 이름 표("답 지우기 확인 창"·"한마디 판정"·"기념품 판정"), "확인 창",
// "코드 차이" C-525a, 문구 my-answer-read-edit-copy.md "#525"(W5c deleteLineWithComments, W8 answerGone 다이어리와 함께 바꿈).
// 같은 페이지·같은 서버 상태: 혼자 시즌(공개 후) 마당 가짜(fixtures.ts installSolo)가 GET /me/diary로 같은 답을 다이어리에도 준다.
// 다이어리만 보는 테스트는 다이어리 가짜(../diary/fake-api.ts)를 쓰고 한마디 경로만 덮어쓰기(api.on)로 더한다.
import { expect, test, type Page } from "@playwright/test";
import { received } from "../azit-tab/fake-api";
import { AZIT_TAB_ON } from "../azit-tab/helpers";
import {
  book,
  chooseAction,
  cover,
  deleteSheet,
  diaryAnswer,
  diaryHeading,
  DIARY_PATH,
  openDiary,
  Q1,
  Q2,
  QB2,
  ROW_DELETE,
  T_YEAR_END,
  yearEnd,
} from "../diary/helpers";
import type { FakeApi as DiaryApi } from "../diary/fake-api";
import {
  CONFIRM,
  GONE,
  installSolo,
  keepsakeLine,
  KEEP,
  LINE,
  LINE_WITH_COMMENTS,
  openDeleteWindow,
  openMineAfter,
  soloQ,
  TITLE,
  windowSnapshot,
} from "./fixtures";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "혼자 적어 둔 올해의 작은 기쁨";
const MY_Q1 = "링크 때 남긴 아침 이야기";

/** 확인 창의 판정 둘이 끝날 때까지(한마디 문장과 기념품 줄이 보인다) */
async function bothLines(page: Page): Promise<void> {
  const w = deleteSheet(page);
  await expect(w.getByText(LINE_WITH_COMMENTS, { exact: true })).toBeVisible();
  if (AZIT_TAB_ON)
    await expect(w.getByText(keepsakeLine(), { exact: true })).toBeVisible();
}

test.describe("diary and yard show the same window for the same answer (절대 3)", () => {
  test("same_answer_has_the_same_title_line_keepsake_line_and_buttons_in_the_diary_and_the_yard", async ({
    page,
  }) => {
    const s = await installSolo(page, {
      revealed: true,
      seeds: [
        { q: 0, body: MY_Q0 },
        { q: 1, body: MY_Q1 },
      ],
    });
    s.d.comments.set(s.idOf(0), [
      { by: "솔방울", body: "다시 읽어도 좋다", mine: true },
    ]);
    s.d.azit = () => [received(2026, s.idOf(0))];
    const question = soloQ(s, 0).text;

    // 다이어리
    await page.goto(DIARY_PATH);
    await expect(diaryHeading(page)).toBeVisible();
    await cover(page, s.d.yard.title).click();
    await expect(diaryAnswer(page, question)).toBeVisible();
    await chooseAction(page, question, ROW_DELETE);
    await expect(deleteSheet(page)).toBeVisible();
    await bothLines(page);
    const inDiary = await windowSnapshot(page);
    await deleteSheet(page)
      .getByRole("button", { name: KEEP, exact: true })
      .click();
    await expect(deleteSheet(page)).toHaveCount(0);

    // 마당
    await openMineAfter(page, soloQ(s, 0), { path: `/i/${s.code}` });
    await openDeleteWindow(page);
    await bothLines(page);
    const inYard = await windowSnapshot(page);

    expect(inYard, "마당 창 = 다이어리 창").toEqual(inDiary);
    expect(inYard.text).toContain(TITLE);
    expect(inYard.text).toContain(LINE_WITH_COMMENTS);
    expect(inYard.text).not.toContain(LINE);
    if (AZIT_TAB_ON) expect(inYard.text).toContain(keepsakeLine());
    expect(inYard.buttons).toEqual(expect.arrayContaining([KEEP, CONFIRM]));
    expect(s.d.deletes(), "보기만 했다").toEqual([]);
  });
});

/** 다이어리 가짜의 답 하나에 한마디 경로를 덮는다(계약 comments: 공개 전 409 not_revealed, 공개 후 200 {"items"}) */
function commentsOn(
  api: DiaryApi,
  question: string,
  o: { revealed: boolean; items: number },
): void {
  const a = api.answer(question);
  api.on(`GET /answers/${a.id}/comments`, () =>
    o.revealed
      ? {
          status: 200,
          body: {
            items: Array.from({ length: o.items }, (_, i) => ({
              id: `d0000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
              answer_id: a.id,
              author_nickname: "귤껍질",
              author_icon: {
                skin: 3,
                hair_style: 0,
                hair_color: 6,
                headwear: 0,
                headwear_color: 3,
                accessory: 0,
                accessory_color: 4,
                outfit_color: 5,
                scarf_color: 6,
              },
              created_at: "2026-12-05T03:00:00Z",
              body: "책 이야기 좋았어요",
              is_mine: false,
              is_hidden: false,
            })),
          },
        }
      : { status: 409, body: { error: "not_revealed" } },
  );
}

test.describe("diary delete window does the comment judgment too (C-525a)", () => {
  test("diary_after_reveal_answer_with_comments_shows_the_comment_line", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [book()] });
    commentsOn(api, QB2, { revealed: true, items: 1 });
    await chooseAction(page, QB2, ROW_DELETE);
    await expect(deleteSheet(page)).toBeVisible();
    await expect(
      deleteSheet(page).getByText(LINE_WITH_COMMENTS, { exact: true }),
    ).toBeVisible();
    await expect(
      deleteSheet(page).getByText(LINE, { exact: true }),
    ).toHaveCount(0);
    expect(
      api.calls.some(
        (c) =>
          c.method === "GET" &&
          c.path === `/answers/${api.answer(QB2).id}/comments`,
      ),
    ).toBe(true);
  });

  test("diary_after_reveal_answer_without_comments_shows_the_plain_line", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [book()] });
    commentsOn(api, QB2, { revealed: true, items: 0 });
    await chooseAction(page, QB2, ROW_DELETE);
    await expect
      .poll(
        () =>
          api.calls.filter((c) => /^\/answers\/[^/]+\/comments$/.test(c.path))
            .length,
      )
      .toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await expect(
      deleteSheet(page).getByText(LINE, { exact: true }),
    ).toBeVisible();
    await expect(
      deleteSheet(page).getByText(LINE_WITH_COMMENTS, { exact: true }),
    ).toHaveCount(0);
  });

  test("diary_before_reveal_sends_no_comments_request", async ({ page }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] }, T_YEAR_END);
    await chooseAction(page, Q2, ROW_DELETE);
    await expect(
      deleteSheet(page).getByText(LINE, { exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(800);
    expect(
      api.calls.filter((c) => /^\/answers\/[^/]+\/comments$/.test(c.path)),
    ).toEqual([]);
  });
});

test.describe("diary 404 sentence (W8)", () => {
  test("diary_delete_of_an_answer_gone_on_another_device_says_this_answer_is_gone_now", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    api.on("DELETE /answers/{answer_id}", (_c, a) => {
      const s = a.season(T_YEAR_END);
      s.answers.splice(s.answers.indexOf(a.answer(Q2)), 1);
      return { status: 404, body: { error: "not_found" } };
    });
    await chooseAction(page, Q2, ROW_DELETE);
    await deleteSheet(page)
      .getByRole("button", { name: CONFIRM, exact: true })
      .click();
    await expect(
      page
        .getByText(new RegExp(`^\\s*${GONE}\\s*$`))
        .filter({ visible: true })
        .first(),
      '"이 답은 이제 없어요"',
    ).toBeVisible();
    await expect(page.getByText("이 답은 이미 없어요")).toHaveCount(0);
    await expect(diaryAnswer(page, Q1)).toBeVisible();
  });
});
