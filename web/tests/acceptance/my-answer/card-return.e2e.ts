// #870 QA 반려(12-28): 내 답 카드에서 연 글쓰기에서 읽기 시트로 돌아온 뒤의 줄과 초점.
// 명세: docs/design/flows/07-after-reveal.md "[질문] 칸: 접힌 줄과 펼침" 표 아래 두 문장(연 답이 그사이 없어짐 / 되돌리기는 돌아온 때 한 번만),
// "읽기 시트 [질문]의 구역 머리글" 접힘 기억, 03-answer.md "남긴 뒤 가는 곳"(공개 후 줄), 경계 표 404, "지운 뒤".
// 답이 남아 있는 채 닫는 길은 card-opens-read.e2e.ts가 본다.
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  REVEAL_QUESTION,
  SEEN_AT,
  q,
  standardSeeds,
  type FakeApi,
  type Question,
  type Seed,
} from "../flow-03/fake-api";
import {
  REPLAY,
  foldRow,
  myCardWith,
  myCards,
  openReadSheet,
  openWriteLine,
  openYard,
  readSheet,
  readTree,
  unfold,
} from "../flow-03/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { focusIsIn } from "../feedback-737/helpers";
import {
  DELETED,
  GONE,
  installLinkAfter,
  openDeleteWindow,
  windowConfirm,
} from "../madang-delete/fixtures";
import { hold } from "../past-season-yard-293/helpers";
import {
  answerWrites,
  appendText,
  browserBack,
  closeRead,
  deviceHas,
  discardConfirm,
  discardSheet,
  expectChanged,
  expectEditMode,
  expectReadMode,
  leaveIn,
  paper,
  saveIn,
  settled,
  tapToEdit,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const LATER = "목도리 말고 장갑도 떴다";
const NEW_BODY = "공개 뒤에 새로 남기는 답";
const REVEAL_BODY = "조금 떨리고 많이 따뜻해요";
const LIST = "GET /invites/{code}/answers";

const twoOnQ0 = (): Seed[] => [
  ...standardSeeds(),
  { by: ME, q: 0, body: LATER, at: "2026-12-09T01:00:00Z" },
];

/** 공개 후 읽는 사람(연출을 봄)의 읽기 시트 */
async function openSheet(
  page: Page,
  seeds: Seed[] = standardSeeds(),
): Promise<FakeApi> {
  const { api } = await installLinkAfter(page, {
    seeds,
    revealSeenAt: SEEN_AT,
  });
  await openYard(page);
  await openReadSheet(page);
  return api;
}

/** 이 줄을 펼쳐 내 답 카드를 누른다 → 내 답 읽기 */
async function openCard(page: Page, x: Question, body: string): Promise<void> {
  await unfold(page, x);
  await myCardWith(page, body).click();
  await expectReadMode(page, body);
}

/** 내 답 카드를 열었다가 남기지 않고 닫는다 → 줄은 펼친 채, 초점은 그 카드 */
async function openAndCloseCard(
  page: Page,
  x: Question,
  body: string,
): Promise<void> {
  await openCard(page, x, body);
  await closeRead(page).click();
  await expect(writer(page)).toHaveCount(0);
  await expectRow(page, x, true);
  await expect.poll(() => focusIsIn(myCardWith(page, body))).toBe(true);
}

const expectRow = (page: Page, x: Question, open: boolean) =>
  expect(foldRow(page, x), `${x.text} 펼침`).toHaveAttribute(
    "aria-expanded",
    String(open),
  );

/** 다른 기기에서 이 답을 지웠다(서버에 답이 없다) */
function goneElsewhere(api: FakeApi, body: string): void {
  const i = api.answers.findIndex((a) => a.by === ME && a.body === body);
  if (i < 0) throw new Error(`서버에 없는 답: ${body}`);
  api.answers.splice(i, 1);
}

/** 다른 기기에서 이 답을 지우고 같은 질문에 새 답을 남겼다(답 id가 다르다) */
function replacedElsewhere(api: FakeApi, body: string, next: string): void {
  const i = api.answers.findIndex((a) => a.by === ME && a.body === body);
  const old = api.answers[i];
  if (!old) throw new Error(`서버에 없는 답: ${body}`);
  api.answers[i] = { ...old, id: randomUUID(), body: next };
}

const confirmDelete = async (page: Page): Promise<void> => {
  await openDeleteWindow(page);
  await windowConfirm(page).click();
};

interface GoneCase {
  name: string;
  seeds: () => Seed[];
  body: string;
  /** 같은 질문에 남는 내 답 */
  left: string[];
  act: (page: Page, api: FakeApi) => Promise<void>;
  said: string;
}

const GONE_CASES: GoneCase[] = [
  {
    name: "deleting_my_only_answer_on_the_question",
    seeds: standardSeeds, // 질문 1에 보이는 내 답이 하나 더 있어 지울 수 있다
    body: BODY.meQ0,
    left: [],
    act: confirmDelete,
    said: DELETED,
  },
  {
    name: "deleting_the_first_of_my_two_answers",
    seeds: twoOnQ0,
    body: BODY.meQ0,
    left: [LATER],
    act: confirmDelete,
    said: DELETED,
  },
  {
    name: "deleting_the_second_of_my_two_answers",
    seeds: twoOnQ0,
    body: LATER,
    left: [BODY.meQ0],
    act: confirmDelete,
    said: DELETED,
  },
  {
    name: "saving_an_answer_that_is_gone_404",
    seeds: standardSeeds,
    body: BODY.meQ0,
    left: [],
    act: async (page, api) => {
      await tapToEdit(page);
      await appendText(page, " 그리고 하나 더");
      goneElsewhere(api, BODY.meQ0);
      await saveIn(page).click();
    },
    said: GONE,
  },
  {
    name: "deleting_an_answer_that_is_gone_404",
    seeds: standardSeeds,
    body: BODY.meQ0,
    left: [],
    act: async (page, api) => {
      await openDeleteWindow(page);
      goneElsewhere(api, BODY.meQ0);
      await windowConfirm(page).click();
    },
    said: GONE,
  },
];

test.describe("the answer I opened is gone (07, PM 12-28)", () => {
  for (const c of GONE_CASES) {
    test(`${c.name}_returns_to_the_unfolded_row_with_focus_on_the_row_head_even_after_the_list_reloads`, async ({
      page,
    }) => {
      const api = await openSheet(page, c.seeds());
      await openCard(page, q(0), c.body);
      // 목록을 다시 받는 응답을 붙잡아, 돌아온 뒤에 오게 한다
      const list = hold(api, LIST);
      await c.act(page, api);
      await expect(
        page.getByText(c.said, { exact: true }).filter({ visible: true }).first(),
      ).toBeVisible();
      await expect.poll(list.count, "목록을 다시 받는다").toBeGreaterThan(0);
      const reloaded = page.waitForResponse(
        (r) =>
          r.request().method() === "GET" &&
          /\/invites\/[^/]+\/answers$/.test(new URL(r.url()).pathname),
      );
      list.release();
      await (await reloaded).finished();
      await expect(writer(page), "글쓰기가 닫힘").toHaveCount(0);
      await expect(readSheet(page), "읽기 시트로").toBeVisible();
      await expect(myCardWith(page, c.body), "없어진 답의 카드").toHaveCount(0);
      await expect(myCards(page)).toHaveCount(c.left.length);
      for (const body of c.left)
        await expect(myCardWith(page, body)).toBeVisible();
      await settled(readSheet(page));
      await expectRow(page, q(0), true);
      await expect(foldRow(page, q(0)), "초점은 이 줄의 머리").toBeFocused();
    });
  }
});

test.describe("what I fold or unfold after coming back wins (07, PM 12-28)", () => {
  /** "공개일 연출 다시 보기" → 브라우저 뒤로 → 읽기 시트 */
  async function replayAndBack(page: Page): Promise<void> {
    await readSheet(page)
      .getByRole("button", { name: REPLAY, exact: true })
      .click();
    await expect(skipButton(page), "연출이 열림").toBeVisible();
    await expect(readSheet(page)).toHaveCount(0);
    await browserBack(page);
    await expect(readSheet(page)).toBeVisible();
    await settled(readSheet(page));
  }

  for (const c of [
    { name: "the_row_i_folded_stays_folded", q0: false, q1: false },
    {
      name: "the_row_i_folded_stays_folded_and_the_other_row_i_unfolded_stays_unfolded",
      q0: false,
      q1: true,
    },
    {
      name: "the_row_i_left_unfolded_and_the_other_row_i_unfolded_both_stay_unfolded",
      q0: true,
      q1: true,
    },
  ]) {
    test(`after_the_reveal_replay_${c.name}`, async ({ page }) => {
      await openSheet(page);
      await openAndCloseCard(page, q(0), BODY.meQ0);
      if (!c.q0) await foldRow(page, q(0)).click();
      if (c.q1) await unfold(page, q(1));
      await expectRow(page, q(0), c.q0);
      await expectRow(page, q(1), c.q1);
      await replayAndBack(page);
      await expectRow(page, q(0), c.q0);
      await expectRow(page, q(1), c.q1);
      await expectRow(page, q(2), false);
    });
  }

  test("after_the_reveal_replay_rows_i_unfolded_by_hand_stay_as_i_left_them_without_ever_opening_my_card", async ({
    page,
  }) => {
    // 질문 0은 펼쳤다 접고, 질문 1·2는 펼친 채 떠난다
    await openSheet(page);
    for (const x of [q(0), q(1), q(2)]) await unfold(page, x);
    await foldRow(page, q(0)).click();
    await expectRow(page, q(0), false);
    await replayAndBack(page);
    await expectRow(page, q(0), false);
    await expectRow(page, q(1), true);
    await expectRow(page, q(2), true);
  });

  for (const opened of [false, true]) {
    test(`after_the_reveal_replay_the_focus_is_on_the_replay_button_${opened ? "after_closing_my_card" : "without_ever_opening_my_card"}`, async ({
      page,
    }) => {
      await openSheet(page);
      if (opened) await openAndCloseCard(page, q(0), BODY.meQ0);
      await replayAndBack(page);
      await expect(
        readSheet(page).getByRole("button", { name: REPLAY, exact: true }),
        "초점은 연 단추",
      ).toBeFocused();
    });
  }
});

test.describe("coming back touches only the row I left (07)", () => {
  test("closing_my_reveal_question_answer_keeps_the_today_group_folded", async ({
    page,
  }) => {
    await openSheet(page, [
      ...standardSeeds(),
      { by: ME, q: "reveal", body: REVEAL_BODY, at: "2026-12-26T02:00:00Z" },
    ]);
    const today = readSheet(page)
      .getByRole("heading", { name: "오늘", exact: true })
      .getByRole("button");
    await today.click();
    await expect(today).toHaveAttribute("aria-expanded", "false");
    await openAndCloseCard(page, REVEAL_QUESTION, REVEAL_BODY);
    await settled(readSheet(page));
    await expect(today, "접은 구역은 접힌 채").toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("a_new_answer_after_reading_my_other_answer_gets_the_focus_on_its_own_card", async ({
    page,
  }) => {
    await openSheet(page);
    await openAndCloseCard(page, q(0), BODY.meQ0);
    await foldRow(page, q(0)).click();
    await openWriteLine(page, q(2));
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).click();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expectRow(page, q(2), true);
    await expect
      .poll(() => focusIsIn(myCardWith(page, NEW_BODY)), {
        message: "초점은 새 내 답 카드",
      })
      .toBe(true);
  });

  test("closing_and_reopening_the_sheet_brings_no_row_back", async ({
    page,
  }) => {
    await openSheet(page);
    await openAndCloseCard(page, q(0), BODY.meQ0);
    await browserBack(page);
    await expect(readSheet(page)).toHaveCount(0);
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await settled(readSheet(page));
    for (const x of [q(0), q(1), q(2)]) await expectRow(page, x, false);
    await expect(myCards(page)).toHaveCount(0);
  });

  test("jumping_back_two_entries_from_read_mode_to_the_yard_and_opening_the_sheet_anew_brings_no_row_back", async ({
    page,
  }) => {
    await openSheet(page);
    await openCard(page, q(0), BODY.meQ0);
    await page.evaluate(() => history.go(-2));
    await expect(writer(page)).toHaveCount(0);
    await expect(readSheet(page)).toHaveCount(0);
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await settled(readSheet(page));
    for (const x of [q(0), q(1), q(2)]) await expectRow(page, x, false);
    await expect(myCards(page)).toHaveCount(0);
  });
});

test.describe("read mode brought back by the browser history (07 펼침 표, 03 되살리는 것은 새로고침과 뒤로·앞으로)", () => {
  const forward = (page: Page) => page.evaluate(() => history.forward());
  const CLOSE = {
    close_button: (page: Page) => closeRead(page).click(),
    browser_back: browserBack,
  } as const;
  const HOWS = ["close_button", "browser_back"] as const;

  /** 글쓰기가 닫히고 읽기 시트, 줄은 펼친 채, 초점은 이 카드 */
  async function expectOnCard(page: Page, x: Question, body: string) {
    await expect(writer(page), "글쓰기가 닫힘").toHaveCount(0);
    await expect(readSheet(page)).toBeVisible();
    await expectRow(page, x, true);
    await expect(myCardWith(page, body)).toBeVisible();
    await settled(readSheet(page));
    await expect
      .poll(() => focusIsIn(myCardWith(page, body)), {
        message: "초점은 이 내 답 카드",
      })
      .toBe(true);
  }

  for (const how of HOWS) {
    test(`read_mode_reopened_by_forward_and_closed_by_${how}_returns_to_the_unfolded_row_with_focus_on_my_card`, async ({
      page,
    }) => {
      await openSheet(page);
      await openAndCloseCard(page, q(0), BODY.meQ0);
      await forward(page);
      await expectReadMode(page, BODY.meQ0);
      await CLOSE[how](page);
      await expectOnCard(page, q(0), BODY.meQ0);
    });
  }

  test("read_mode_of_my_second_answer_reopened_by_forward_returns_the_focus_to_that_second_card", async ({
    page,
  }) => {
    await openSheet(page, twoOnQ0());
    await openAndCloseCard(page, q(0), LATER);
    await forward(page);
    await expectReadMode(page, LATER);
    await closeRead(page).click();
    await expectOnCard(page, q(0), LATER);
  });

  test("going_forward_and_closing_again_and_again_always_returns_the_focus_to_my_card", async ({
    page,
  }) => {
    await openSheet(page);
    await openAndCloseCard(page, q(0), BODY.meQ0);
    for (const how of HOWS) {
      await forward(page);
      await expectReadMode(page, BODY.meQ0);
      await CLOSE[how](page);
      await expectOnCard(page, q(0), BODY.meQ0);
    }
  });

  for (const how of HOWS) {
    test(`after_jumping_back_two_entries_while_editing_and_leaving_the_edit_closing_read_mode_by_${how}_returns_the_focus_to_my_card`, async ({
      page,
    }) => {
      const api = await openSheet(page);
      await openCard(page, q(0), BODY.meQ0);
      await tapToEdit(page);
      await appendText(page, " 그리고 하나 더");
      await expectChanged(page, `${BODY.meQ0} 그리고 하나 더`);
      await page.evaluate(() => history.go(-2));
      await expect(discardSheet(page), "묻는다").toBeVisible();
      await discardConfirm(page).click();
      await expectReadMode(page, BODY.meQ0);
      await CLOSE[how](page);
      await expectOnCard(page, q(0), BODY.meQ0);
      expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
    });
  }

  // 아래 두 길: PM 판단 12-30. 읽기가 어떻게 열렸든 닫으면 그 답의 줄은 펼친 채, 초점은 그 카드
  for (const c of [
    { name: "my_answer", seeds: standardSeeds, body: BODY.meQ0 },
    { name: "my_second_answer", seeds: twoOnQ0, body: LATER },
  ]) {
    for (const how of HOWS) {
      test(`read_mode_of_${c.name}_reloaded_and_closed_by_${how}_returns_to_the_unfolded_row_with_focus_on_that_card`, async ({
        page,
      }) => {
        await openSheet(page, c.seeds());
        await openCard(page, q(0), c.body);
        await page.reload();
        await expectReadMode(page, c.body);
        await CLOSE[how](page);
        await expectOnCard(page, q(0), c.body);
      });
    }
  }

  for (const how of HOWS) {
    test(`read_mode_reopened_by_going_forward_twice_from_the_yard_and_closed_by_${how}_returns_to_the_unfolded_row_with_focus_on_my_card`, async ({
      page,
    }) => {
      await openSheet(page);
      await openAndCloseCard(page, q(0), BODY.meQ0);
      await browserBack(page);
      await expect(readSheet(page)).toHaveCount(0);
      await expect(readTree(page)).toBeVisible();
      await forward(page);
      await expect(readSheet(page)).toBeVisible();
      await settled(readSheet(page));
      // 시트를 닫았다 연 것이라 여기서는 되돌릴 줄이 없다
      await expectRow(page, q(0), false);
      await forward(page);
      await expectReadMode(page, BODY.meQ0);
      await CLOSE[how](page);
      await expectOnCard(page, q(0), BODY.meQ0);
    });
  }
});

// QA 3차 F1. 새 답은 다른 답이다: 옛 답을 고치던 글로 채우지 않고(03 "남은 고치기 저장분", "두 기기") 서버 본문을 읽기로 연다
test.describe("the answer I was on was deleted and left again on another device, then I reload", () => {
  const AGAIN = "다른 기기에서 새로 남긴 답";
  const ADDED = " 그리고 하나 더";
  /** 화면이 멈추면 여기까지만 기다린다 */
  const LIMIT = 5_000;

  const CASES: { name: string; act: (page: Page) => Promise<void> }[] = [
    { name: "reading", act: async () => {} },
    {
      name: "editing_with_the_text_put_back",
      act: async (page) => {
        await tapToEdit(page);
        await appendText(page, ADDED);
        await expect.poll(() => deviceHas(page, ADDED)).toBe(true);
        await paper(page).fill(BODY.meQ0);
        await expectEditMode(page, BODY.meQ0);
        await expect.poll(() => deviceHas(page, ADDED)).toBe(false);
      },
    },
    {
      name: "editing_with_changed_text",
      act: async (page) => {
        await tapToEdit(page);
        await appendText(page, ADDED);
        await expectChanged(page, `${BODY.meQ0}${ADDED}`);
        await expect.poll(() => deviceHas(page, ADDED)).toBe(true);
      },
    },
  ];

  for (const c of CASES) {
    test(`${c.name}_opens_the_new_answer_in_read_mode_and_closing_returns_to_its_card`, async ({
      page,
    }) => {
      test.setTimeout(25_000);
      const api = await openSheet(page);
      await openCard(page, q(0), BODY.meQ0);
      await c.act(page);
      replacedElsewhere(api, BODY.meQ0, AGAIN);
      await page.reload({ waitUntil: "commit", timeout: LIMIT });
      await expect(
        writer(page).getByText(AGAIN).or(paper(page)).first(),
        "화면이 멈추지 않고 글쓰기가 열린다",
      ).toBeVisible({ timeout: LIMIT });
      await expectReadMode(page, AGAIN);
      // 고치기도 새 답의 글로 시작한다. 옛 답을 고치던 글이 들어오지 않는다
      await tapToEdit(page);
      await expectEditMode(page, AGAIN);
      await closeRead(page).click();
      await expect(writer(page)).toHaveCount(0);
      await expect(readSheet(page)).toBeVisible();
      await expectRow(page, q(0), true);
      await expect(myCards(page)).toHaveCount(1);
      await expect
        .poll(() => focusIsIn(myCardWith(page, AGAIN)), {
          message: "초점은 새 답의 카드",
        })
        .toBe(true);
      expect(answerWrites(api), "아무것도 보내지 않는다").toHaveLength(0);
    });
  }
});
