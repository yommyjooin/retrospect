// 공개 전 마당의 둘러보기 말풍선(#462): 트리 → 눈길 위 사람 → 공개일 칩, 차례로 하나씩, 건너뛰기·Esc·알겠어요, 기기에 한 번.
// 명세: docs/design/flows/02-yard-before.md "둘러보기 말풍선"(공개 전 판이 가리키는 것, 언제 뜨나 1–5, 넘기기와 건너뛰기, 다시 뜨지 않는 조건과 저장,
// 사람에 따라, 다른 것과 겹칠 때, 접근성 1–7), 00-common-states.md Q0-8 둘러보기 줄, ❓Q2-462a·b·c 기본값 A(PM 12-16), 확정 문구(PM 브리핑 12-16).
// 가짜 API: 로그인한 사람은 ../flow-02/fake-api.ts(공개 전 링크 시즌), 처음 온 사람은 ../flow-01/fake-api.ts, 시즌 주인은 ../flow-04/fake-api.ts.
import { expect, test, type Page } from "@playwright/test";
import { installApi as installFlow01 } from "../flow-01/fake-api";
import { installApi as installOwner } from "../flow-04/fake-api";
import { installApi } from "../flow-02/fake-api";
import { markTourSeen } from "../tour-seen";
import { expectReallyVisible } from "../visible";
import {
  HINT,
  YARD_PATH,
  backButton,
  openYard,
  personBubble,
  pinDeviceClock,
  questionSheet,
  SAME_YEAR_BEFORE_REVEAL,
  statusWith,
  tree,
  waitingPeople,
} from "../flow-02/helpers";
import {
  BEFORE,
  blockStorageWrites,
  expectBubble,
  expectLastButtons,
  expectMiddleButtons,
  expectNoTourFor,
  gotItButton,
  nextButton,
  skipButton,
  tabOutOf,
  tour,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OTHERS = ["몽글", "눈오리", "가람"];
/** 함께한 사람(보이는 답 하나): 초대 말풍선 대상이 아니라 이 기기 첫 진입에 둘러보기가 뜬다(사람에 따라 표) */
const PARTICIPANT = { mine: [{ question: 0, body: "뜨개질" }], others: OTHERS };

/** 함께한 사람으로 마당에 들어와 첫 말풍선(트리)이 뜰 때까지 */
async function enterAsParticipant(page: Page, others = OTHERS) {
  // #717: 닉네임 말풍선의 공개일 글자("12월 25일")가 실제 날짜에 따라 "2027년 12월 25일"로 바뀌지 않게 기기·서버 시계와 공개일을 고정한다
  await pinDeviceClock(page);
  const api = await installApi(page, {
    ...SAME_YEAR_BEFORE_REVEAL,
    tourSeen: false,
    mine: [{ question: 0, body: "뜨개질" }],
    others,
  });
  await openYard(page);
  await expectBubble(page, BEFORE.tree);
  return api;
}

async function reenter(page: Page): Promise<void> {
  await page.reload();
  await expect(tree(page)).toBeVisible();
}

test.describe("order and buttons", () => {
  test("participant_first_entry_shows_tree_then_person_then_chip_one_at_a_time", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await expectMiddleButtons(page);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.personFront);
    await expectMiddleButtons(page);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.chip);
    await expectLastButtons(page);
    await gotItButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    await expect(questionSheet(page)).toHaveCount(0);
  });

  test("bubbles_stay_until_pressed_and_do_not_fade_by_themselves", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await page.waitForTimeout(4_000);
    await expectBubble(page, BEFORE.tree);
  });

  test("tour_shows_no_step_count_dots_or_progress", async ({ page }) => {
    await enterAsParticipant(page);
    for (let i = 0; i < 3; i += 1) {
      expect(await tour(page).innerText()).not.toMatch(/\d/);
      await expect(page.getByRole("progressbar")).toHaveCount(0);
      if (i < 2) await nextButton(page).click();
    }
  });

  test("without_another_pressable_person_the_tour_is_tree_then_chip", async ({
    page,
  }) => {
    await enterAsParticipant(page, []);
    await expectMiddleButtons(page);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.chip);
    await expectLastButtons(page);
  });

  test("tour_bubble_text_is_really_visible_on_the_scene", async ({ page }) => {
    await enterAsParticipant(page);
    // 장면에 잘리거나 덮이지 않는다(testing.md 7절)
    await expectReallyVisible(tour(page).getByText(BEFORE.tree));
  });
});

test.describe("presses go to the bubble, not under it", () => {
  test("pressing_the_tree_on_a_non_last_bubble_shows_the_next_bubble_and_opens_nothing", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await tree(page).click({ force: true });
    await expectBubble(page, BEFORE.personFront);
    await expect(questionSheet(page)).toHaveCount(0);
  });

  test("pressing_a_person_on_a_non_last_bubble_shows_the_next_bubble_not_the_person_bubble", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await page
      .getByRole("button", { name: "몽글", exact: true })
      .click({ force: true });
    await expectBubble(page, BEFORE.personFront);
    await expect(personBubble(page, "몽글")).toBeHidden();
    // 대조(#717): 둘러보기를 닫은 뒤 같은 사람을 누르면 닉네임 말풍선이 뜬다. 위 toBeHidden이 그 말풍선을 실제로 찾는 셀렉터라는 증거
    await skipButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    await page
      .getByRole("button", { name: "몽글", exact: true })
      .click({ force: true });
    await expect(personBubble(page, "몽글")).toBeVisible();
  });

  test("pressing_the_tree_on_the_last_bubble_ends_the_tour_and_opens_the_question_sheet", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await nextButton(page).click();
    await nextButton(page).click();
    await expectBubble(page, BEFORE.chip);
    await tree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    await expect(tour(page)).toHaveCount(0);
  });

  test("pressing_a_head_button_ends_the_tour_and_does_what_the_button_does", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await backButton(page).click();
    await expect.poll(() => new URL(page.url()).pathname).not.toBe(YARD_PATH);
    await expect(tour(page)).toHaveCount(0);
  });
});

test.describe("skip, escape, got it, keyboard", () => {
  test("skip_ends_the_tour_at_once_and_opens_nothing", async ({ page }) => {
    await enterAsParticipant(page);
    await skipButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    await expect(questionSheet(page)).toHaveCount(0);
    await expectNoTourFor(page, 1_500);
  });

  test("skip_on_the_second_bubble_also_ends_the_tour", async ({ page }) => {
    await enterAsParticipant(page);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.personFront);
    await skipButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    await expect(page.getByText(BEFORE.chip)).toHaveCount(0);
  });

  for (const [id, presses] of [
    ["first", 0],
    ["last", 2],
  ] as const) {
    test(`escape_ends_the_tour_on_the_${id}_bubble_and_opens_nothing`, async ({
      page,
    }) => {
      await enterAsParticipant(page);
      for (let i = 0; i < presses; i += 1) await nextButton(page).click();
      await page.keyboard.press("Escape");
      await expect(tour(page)).toHaveCount(0);
      await expect(questionSheet(page)).toHaveCount(0);
    });
  }

  test("focus_goes_to_the_next_button_enter_and_space_advance_and_enter_on_the_last_ends_with_focus_on_the_tree", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await expect(nextButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expectBubble(page, BEFORE.personFront);
    await expect(nextButton(page)).toBeFocused();
    await page.keyboard.press("Space");
    await expectBubble(page, BEFORE.chip);
    await expect(gotItButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tour(page)).toHaveCount(0);
    // 키보드 누름은 아래로 지나가지 않는다(접근성 3), 끝나면 포커스는 트리(접근성 6)
    await expect(questionSheet(page)).toHaveCount(0);
    await expect(tree(page)).toBeFocused();
  });

  test("got_it_ends_the_tour_and_focus_goes_to_the_tree", async ({ page }) => {
    await enterAsParticipant(page);
    await nextButton(page).click();
    await nextButton(page).click();
    await gotItButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    await expect(tree(page)).toBeFocused();
  });

  test("tabbing_out_of_the_bubble_ends_the_tour_without_trapping_focus", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    const t = tour(page);
    expect(await tabOutOf(page, t), "포커스를 가두지 않는다").toBe(true);
    await expect(tour(page)).toHaveCount(0);
  });
});

test.describe("shown once per device (Q2-462b A, Q2-462c A)", () => {
  test("reloading_while_the_first_bubble_is_up_does_not_show_the_tour_again", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await reenter(page);
    await expectNoTourFor(page);
  });

  test("a_finished_tour_does_not_show_again_on_later_entries", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    await skipButton(page).click();
    await reenter(page);
    await expectNoTourFor(page);
    await page.goto("/");
    await page.goto(YARD_PATH);
    await expect(tree(page)).toBeVisible();
    await expectNoTourFor(page);
  });

  test("the_seen_mark_is_per_device_not_per_season", async ({ page }) => {
    // 시즌 주인의 혼자 시즌 둘. 첫 시즌에서 둘러보기를 보면 다른 시즌에서는 뜨지 않는다
    const api = await installOwner(page, {
      tourSeen: false,
      loggedIn: true,
      seasons: [
        { visibility: "private", code: "AAAA-2222", title: "첫 시즌" },
        { visibility: "private", code: "BBBB-3333", title: "둘째 시즌" },
      ],
    });
    await page.goto(`/i/${api.owned[0]?.invite_code}`);
    await expectBubble(page, BEFORE.tree);
    await skipButton(page).click();
    await page.goto(`/i/${api.owned[1]?.invite_code}`);
    await expect(page.getByRole("button", { name: /^트리: / })).toBeVisible();
    await expectNoTourFor(page);
  });

  test("when_the_device_storage_cannot_be_written_the_tour_is_not_shown", async ({
    page,
  }) => {
    await blockStorageWrites(page);
    await installApi(page, { ...PARTICIPANT, tourSeen: false });
    await openYard(page);
    await expectNoTourFor(page, 4_000);
    await reenter(page);
    await expectNoTourFor(page);
  });
});

test.describe("device mark keys (web-client.md 5절, #462)", () => {
  test("showing_the_first_bubble_writes_seen_tour_before_and_not_seen_tour_after", async ({
    page,
  }) => {
    await enterAsParticipant(page);
    const keys = await page.evaluate(() => ({
      before: localStorage.getItem("seen:tour-before"),
      after: localStorage.getItem("seen:tour-after"),
    }));
    expect(keys.before).not.toBeNull();
    expect(keys.after).toBeNull();
  });

  test("a_device_that_already_has_seen_tour_before_gets_no_before_tour", async ({
    page,
  }) => {
    // 미리 적은 키(../tour-seen.ts, 있는 인수 테스트가 쓰는 방법)로 둘러보기가 뜨지 않는다
    await markTourSeen(page);
    await installApi(page, { ...PARTICIPANT, tourSeen: false });
    await openYard(page);
    await expectNoTourFor(page);
  });
});

test.describe("who sees what (사람에 따라)", () => {
  test("first_time_visitor_sees_only_the_invite_bubble_and_the_tour_on_the_next_entry_with_a_back_figure", async ({
    page,
  }) => {
    // ❓Q2-462a A: 초대 말풍선이 뜨는 진입에는 둘러보기가 없다
    await installFlow01(page, {
      tourSeen: false,
      loggedIn: false,
      nickname: null,
      otherNicknames: OTHERS,
    });
    await page.goto(YARD_PATH);
    await expect(tree(page)).toBeVisible();
    await expect(statusWith(page, /답을 하나 남겨 주세요/)).toBeVisible();
    await expectNoTourFor(page, 2_000);
    // 초대 말풍선의 누름은 트리로 지나간다(그대로)
    await tree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(questionSheet(page)).toBeHidden();
    await reenter(page);
    await expectBubble(page, BEFORE.tree);
    await nextButton(page).click();
    // 함께하지 않은 사람에게 차례 2는 뒷모습: 닉네임 없이 "답을 하나 남기면 누구인지 보여요"
    await expectBubble(page, BEFORE.personBack);
    for (const name of OTHERS)
      expect(await tour(page).innerText()).not.toContain(name);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.chip);
  });

  test("logged_in_person_without_answers_gets_the_tour_on_the_entry_after_the_invite_bubble_and_no_entry_hint", async ({
    page,
  }) => {
    await installApi(page, { tourSeen: false, others: OTHERS });
    await openYard(page);
    await expect(statusWith(page, /답을 하나 남겨 주세요/)).toBeVisible();
    await expect(tour(page)).toHaveCount(0);
    await tree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await reenter(page);
    await expectBubble(page, BEFORE.tree);
    await expect(waitingPeople(page).first()).toBeVisible();
    // 둘러보기가 뜨는 진입에는 첫 진입 안내가 없다(끝난 뒤에도)
    await expect(statusWith(page, HINT)).toHaveCount(0);
    await skipButton(page).click();
    await page.waitForTimeout(3_000);
    await expect(statusWith(page, HINT)).toHaveCount(0);
  });

  test("person_with_only_a_private_answer_gets_the_tour_on_the_first_entry_with_a_back_figure", async ({
    page,
  }) => {
    // 초대 말풍선 없음(P8) → 둘러보기. 차례 2는 뒷모습
    await installApi(page, {
      tourSeen: false,
      mine: [{ question: 0, body: "비밀", is_private: true }],
      others: OTHERS,
    });
    await openYard(page);
    await expectBubble(page, BEFORE.tree);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.personBack);
  });

  test("solo_season_owner_gets_tree_then_chip", async ({ page }) => {
    const api = await installOwner(page, {
      tourSeen: false,
      loggedIn: true,
      seasons: [{ visibility: "private" }],
    });
    await page.goto(`/i/${api.season.invite_code}`);
    await expectBubble(page, BEFORE.tree);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.chip);
    await expectLastButtons(page);
  });
});
