// #870: 공개 뒤 읽기 시트 [질문]의 내 답 카드는 고치기가 아니라 내 답 읽기로 연다(12-27 대표).
// 대표 원문: "그리고 공개일 이후에 질문 목록에서 내 글 눌렀을 때 수정하는 화면이 아니라 읽는 화면이 나와야 함"
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침" 펼침 표(내 답 있음 × 열린·닫힌 시즌, 한 질문에 내 답이 둘 이상,
// 공개일 질문 카드), 03-answer.md "글쓰기 모양 셋"(내 답 읽기), "글 칸을 눌러 고치기" 화면 표·3 나가기, "남긴 뒤 가는 곳"(공개 후 줄·기록).
// 여기에 없는 것: 카드의 자리·높이·차례(../feedback-714-w2/read-sheet-rows.e2e.ts), 지난 시즌(이름과 읽기 전용은 ../past-season-yard-293/my-answer.e2e.ts).
import { expect, test, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  q as qBefore,
} from "../flow-02/fake-api";
import {
  openSheet as openQuestionSheet,
  openYard as openYardBefore,
} from "../flow-02/helpers";
import {
  BODY,
  ME,
  REVEAL_QUESTION,
  SEEN_AT,
  installApi,
  q,
  standardSeeds,
  type FakeApi,
  type Question,
  type Seed,
} from "../flow-03/fake-api";
import {
  exactFoldRow,
  myCardWith,
  myCards,
  openReadSheet,
  openYard,
  readSheet,
  readTree,
  unfold,
} from "../flow-03/helpers";
import { flipBack } from "../flow-03-flip/helpers";
import { installAfter } from "../closed-season/helpers";
import { focusIsIn } from "../feedback-737/helpers";
import { markTourSeen } from "../tour-seen";
import {
  PRIVATE_LINE,
  answerWrites,
  appendText,
  browserBack,
  closeEdit,
  closeRead,
  countAsks,
  discardConfirm,
  discardSheet,
  editableFocused,
  expectChanged,
  expectEditMode,
  expectReadMode,
  mineRow,
  patches,
  readByline,
  saveIn,
  settled,
  tapToEdit,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const TAIL = " 그리고 하나 더";
const REVEAL_BODY = "조금 떨리고 많이 따뜻해요";
/** 내 답 카드의 접근 이름(07 펼침 표, PM 판단 12-27 #870). 열린·닫힌·지난 시즌이 같다 */
const MY_CARD_NAME = "내 답, 읽기";
const MY_PRIVATE_CARD_NAME = "나만 보는 답, 읽기";
const LATER = "목도리 말고 장갑도 떴다";

const withPrivateQ1 = (): Seed[] =>
  standardSeeds().map((s) =>
    s.by === ME && s.q === 1 ? { ...s, private: true } : s,
  );

/** 공개 후 읽는 사람(연출을 봄)의 읽기 시트 [질문]에서 이 질문 줄을 펼친다 */
async function openRow(
  page: Page,
  x: Question,
  seeds: Seed[] = standardSeeds(),
): Promise<FakeApi> {
  const api = await installApi(page, { seeds, revealSeenAt: SEEN_AT });
  await openYard(page);
  await openReadSheet(page);
  await unfold(page, x);
  return api;
}

/** 고쳐 남긴 뒤와 남기지 않고 닫은 뒤(PM 판단 12-27 #870): 글쓰기가 닫히고 읽기 시트, 초점은 이 카드, 그 줄은 펼친 채, 이 본문의 내 답 카드가 보인다 */
async function expectBackOnRow(
  page: Page,
  x: Question,
  body: string,
): Promise<void> {
  await expect(writer(page), "글쓰기가 닫힘").toHaveCount(0);
  await expect(readSheet(page), "읽기 시트로").toBeVisible();
  await expect(exactFoldRow(page, x, true), "줄은 펼친 채").toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(myCardWith(page, body)).toBeVisible();
  await expect
    .poll(() => focusIsIn(myCardWith(page, body)), {
      message: "초점은 이 내 답 카드",
    })
    .toBe(true);
}

/** 뒤로 한 번이면 시트가 닫히고 같은 마당이다(글쓰기가 기록 칸을 남기지 않았다) */
async function expectOneBackClosesTheSheet(
  page: Page,
  yard: string,
): Promise<void> {
  await browserBack(page);
  await expect(readSheet(page), "뒤로 한 번에 시트가 닫힘").toHaveCount(0);
  await expect(writer(page)).toHaveCount(0);
  await expect(readTree(page)).toBeVisible();
  expect(new URL(page.url()).pathname, "같은 마당").toBe(yard);
}

const LEAVE = {
  close_button: (page: Page) => closeRead(page).click(),
  esc: (page: Page) => page.keyboard.press("Escape"),
  browser_back: browserBack,
} as const;
type How = keyof typeof LEAVE;
const HOWS = Object.keys(LEAVE) as How[];

test.describe("my card opens my answer in read mode in an open season (07, #870)", () => {
  test("pressing_my_card_opens_read_mode_with_the_server_body_and_no_focus_in_the_text", async ({
    page,
  }) => {
    const api = await openRow(page, q(0));
    await myCardWith(page, BODY.meQ0).click();
    await expectReadMode(page, BODY.meQ0);
    // 여는 움직임이 끝난 뒤에도 저절로 고치기가 되지 않는다
    await settled(writer(page));
    await expectReadMode(page, BODY.meQ0);
    await expect(
      writer(page).getByText(readByline(ME), { exact: true }),
      "읽기 아래 줄",
    ).toBeVisible();
    await expect(
      writer(page).getByText(q(0).text).filter({ visible: true }).first(),
      "누른 카드의 질문",
    ).toBeVisible();
    await expect(flipBack(page), "넘겨보기가 아니다").toHaveCount(0);
    expect(answerWrites(api)).toHaveLength(0);
  });

  for (const key of ["Enter", "Space"] as const) {
    test(`pressing_my_card_with_${key.toLowerCase()}_opens_read_mode_too`, async ({
      page,
    }) => {
      await openRow(page, q(0));
      await myCardWith(page, BODY.meQ0).focus();
      await page.keyboard.press(key);
      await expectReadMode(page, BODY.meQ0);
      await settled(writer(page));
      expect(await editableFocused(page)).toBe(false);
    });
  }

  test("read_mode_from_my_card_is_the_same_screen_as_read_mode_from_the_question_sheet_before_reveal", async ({
    page,
    browser,
  }) => {
    // 같은 본문·질문 순서로 두 화면의 aria 스냅샷(역할·이름·글)을 견준다. 질문 글만 자리표로 바꾼다
    const shape = async (p: Page, question: string) => {
      await expectReadMode(p, BODY.meQ0);
      await settled(writer(p));
      return (await writer(p).ariaSnapshot()).replaceAll(question, "{질문}");
    };
    await openRow(page, q(0));
    const ctx = await browser.newContext({
      baseURL: new URL(page.url()).origin,
      timezoneId: "Asia/Seoul",
      locale: "ko-KR",
      viewport: page.viewportSize(),
    });
    try {
      const before = await ctx.newPage();
      await markTourSeen(before);
      await installBeforeApi(before, {
        mine: [
          { question: 0, body: BODY.meQ0 },
          { question: 1, body: BODY.meQ1 },
        ],
      });
      await openYardBefore(before);
      await openQuestionSheet(before);
      await mineRow(before, qBefore(0)).click();
      const want = await shape(before, qBefore(0).text);
      await myCardWith(page, BODY.meQ0).click();
      expect(await shape(page, q(0).text)).toBe(want);
    } finally {
      await ctx.close();
    }
  });

  test("my_private_card_opens_read_mode_with_the_leave_again_line_and_no_save", async ({
    page,
  }) => {
    const api = await openRow(page, q(1), withPrivateQ1());
    await myCardWith(page, BODY.meQ1).click();
    await expectReadMode(page, BODY.meQ1);
    await expect(writer(page).getByText(PRIVATE_LINE)).toBeVisible();
    await tapToEdit(page);
    await expectEditMode(page, BODY.meQ1);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("my_card_on_a_reveal_question_opens_read_mode", async ({ page }) => {
    await openRow(page, REVEAL_QUESTION, [
      ...standardSeeds(),
      { by: ME, q: "reveal", body: REVEAL_BODY, at: "2026-12-26T02:00:00Z" },
    ]);
    await myCardWith(page, REVEAL_BODY).click();
    await expectReadMode(page, REVEAL_BODY);
  });

  test("each_of_my_two_cards_on_one_question_opens_its_own_answer_in_read_mode", async ({
    page,
  }) => {
    const api = await openRow(page, q(0), [
      ...standardSeeds(),
      { by: ME, q: 0, body: LATER, at: "2026-12-09T01:00:00Z" },
    ]);
    await expect(myCards(page)).toHaveCount(2);
    for (const body of [BODY.meQ0, LATER]) {
      await myCardWith(page, body).click();
      await expectReadMode(page, body);
      await closeRead(page).click();
      await expectBackOnRow(page, q(0), body);
    }
    // 둘째 답을 고치면 둘째 답만 바뀐다
    await myCardWith(page, LATER).click();
    await expectReadMode(page, LATER);
    await tapToEdit(page);
    await appendText(page, TAIL);
    await saveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expectBackOnRow(page, q(0), `${LATER}${TAIL}`);
    expect(
      api.answers
        .filter((a) => a.by === ME && a.question_id === q(0).id)
        .map((a) => a.body)
        .sort(),
    ).toEqual([BODY.meQ0, `${LATER}${TAIL}`].sort());
  });
});

test.describe("the name of my card says what it opens (07, PM 12-27)", () => {
  test("my_card_is_named_read_my_answer_in_an_open_season", async ({ page }) => {
    await openRow(page, q(0));
    await expect(myCardWith(page, BODY.meQ0)).toHaveAccessibleName(
      MY_CARD_NAME,
    );
  });

  test("my_card_on_a_reveal_question_is_named_read_my_answer", async ({
    page,
  }) => {
    await openRow(page, REVEAL_QUESTION, [
      ...standardSeeds(),
      { by: ME, q: "reveal", body: REVEAL_BODY, at: "2026-12-26T02:00:00Z" },
    ]);
    await expect(myCardWith(page, REVEAL_BODY)).toHaveAccessibleName(
      MY_CARD_NAME,
    );
  });

  test("my_private_card_is_named_read_only_me_answer", async ({ page }) => {
    await openRow(page, q(1), withPrivateQ1());
    await expect(myCardWith(page, BODY.meQ1)).toHaveAccessibleName(
      MY_PRIVATE_CARD_NAME,
    );
  });

  test("my_cards_in_a_closed_season_have_the_same_names", async ({ page }) => {
    await installAfter(page, { closed: true, seeds: withPrivateQ1() });
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    await unfold(page, q(1));
    await expect(myCardWith(page, BODY.meQ0)).toHaveAccessibleName(
      MY_CARD_NAME,
    );
    await expect(myCardWith(page, BODY.meQ1)).toHaveAccessibleName(
      MY_PRIVATE_CARD_NAME,
    );
  });
});

test.describe("editing from read mode (03 글 칸을 눌러 고치기, 남긴 뒤 가는 곳)", () => {
  test("tapping_the_text_starts_editing_and_saving_returns_to_the_unfolded_row_with_focus_on_my_card", async ({
    page,
  }) => {
    const api = await openRow(page, q(0));
    const yard = new URL(page.url()).pathname;
    await myCardWith(page, BODY.meQ0).click();
    await expectReadMode(page, BODY.meQ0);
    await tapToEdit(page);
    await expectEditMode(page, BODY.meQ0);
    await appendText(page, TAIL);
    await expectChanged(page, `${BODY.meQ0}${TAIL}`);
    expect(answerWrites(api), "저장 전에는 보내지 않는다").toHaveLength(0);
    await saveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expectBackOnRow(page, q(0), `${BODY.meQ0}${TAIL}`);
    expect(patches(api).map((c) => c.body)).toEqual([
      { body: `${BODY.meQ0}${TAIL}` },
    ]);
    // 다시 누르면 새 본문의 내 답 읽기다(고치기로 이어지지 않는다)
    await myCardWith(page, `${BODY.meQ0}${TAIL}`).click();
    await expectReadMode(page, `${BODY.meQ0}${TAIL}`);
    await closeRead(page).click();
    await expectBackOnRow(page, q(0), `${BODY.meQ0}${TAIL}`);
    await expectOneBackClosesTheSheet(page, yard);
  });

  test("leaving_a_changed_edit_goes_to_read_mode_first_and_then_to_the_read_sheet", async ({
    page,
  }) => {
    const api = await openRow(page, q(0));
    await myCardWith(page, BODY.meQ0).click();
    await expectReadMode(page, BODY.meQ0);
    await tapToEdit(page);
    await appendText(page, TAIL);
    await closeEdit(page).click();
    await expect(discardSheet(page)).toBeVisible();
    await discardConfirm(page).click();
    await expectReadMode(page, BODY.meQ0);
    await closeRead(page).click();
    await expectBackOnRow(page, q(0), BODY.meQ0);
    expect(answerWrites(api)).toHaveLength(0);
  });
});

test.describe("leaving read mode (03 3 나가기)", () => {
  for (const how of HOWS) {
    for (const tapped of [false, true]) {
      const from = tapped ? "an_unchanged_edit" : "read_mode";
      test(`${how}_from_${from}_returns_to_the_unfolded_row_with_focus_on_my_card_without_asking_and_leaves_no_history_entry`, async ({
        page,
      }) => {
        const asks = countAsks(page);
        const api = await openRow(page, q(0));
        const yard = new URL(page.url()).pathname;
        await myCardWith(page, BODY.meQ0).click();
        await expectReadMode(page, BODY.meQ0);
        if (tapped) {
          await tapToEdit(page);
          await expectEditMode(page, BODY.meQ0);
        }
        await LEAVE[how](page);
        await expectBackOnRow(page, q(0), BODY.meQ0);
        expect(await asks(), "묻지 않는다").toBe(0);
        expect(answerWrites(api)).toHaveLength(0);
        await expectOneBackClosesTheSheet(page, yard);
      });
    }
  }

  test("opening_and_closing_my_card_three_times_still_needs_one_back_to_close_the_sheet", async ({
    page,
  }) => {
    await openRow(page, q(0));
    const yard = new URL(page.url()).pathname;
    for (const how of HOWS) {
      await myCardWith(page, BODY.meQ0).click();
      await expectReadMode(page, BODY.meQ0);
      await LEAVE[how](page);
      await expectBackOnRow(page, q(0), BODY.meQ0);
    }
    await expectOneBackClosesTheSheet(page, yard);
  });
});

test.describe("leaving my answer in a closed season (07, PM 12-27)", () => {
  for (const how of HOWS) {
    test(`${how}_in_a_closed_season_returns_to_the_unfolded_row_with_focus_on_my_card`, async ({
      page,
    }) => {
      const asks = countAsks(page);
      await installAfter(page, { closed: true });
      await openYard(page);
      await openReadSheet(page);
      const yard = new URL(page.url()).pathname;
      await unfold(page, q(0));
      await myCardWith(page, BODY.meQ0).click();
      await expectReadMode(page, BODY.meQ0, { editable: false });
      await LEAVE[how](page);
      await expectBackOnRow(page, q(0), BODY.meQ0);
      expect(await asks(), "묻지 않는다").toBe(0);
      await expectOneBackClosesTheSheet(page, yard);
    });
  }
});
