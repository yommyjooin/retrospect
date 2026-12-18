// 남의 아지트 방 화면 배치 (가) 2차(#543): 방 크기는 시즌 수와 상관없이 같다, 목록 영역만 스크롤(방·머리·칸 머리·아래 탭 제자리, 문서 높이 = 화면 높이),
// 목록 영역 접근성(role=list, tabindex=0, 이름 "함께한 시즌", 카드마다 listitem), 목록 넘침일 때만 더 있다는 그림자,
// 시즌 하나 = 큰 카드(첫 질문·O의 답 줄, 시즌 요약 + 답 목록 두 요청), 시즌 여럿 = 작은 카드(질문·답 줄 없음, 다른 요청 없음),
// "더 보기"(next_cursor), 남의 아지트에는 흐린 그림이 없다.
// 명세: docs/design/flows/11-azit-diary.md "아지트 배치 (가) 2차: 공통과 내 아지트"(공통 상태 이름, 방 화면 공통 배치, 화면 폭 표),
// "배치 (가) 2차: 남의 아지트"(상태 이름, 방 화면, 큰 카드, 작은 카드, 남의 아지트 배치 경계). ❓Q11-543b 기본값 A(PM 판단 12-18).
// 방 높이 값은 그 프로젝트 창 크기에서 "방 높이 규칙"(❓Q11-543c 정함 B)대로 잰다. 경계와 짧은 화면은 room-height.e2e.ts, 1280은 wide.e2e.ts.
import { expect, test, type Page } from "@playwright/test";
import { dayLabel } from "../date-rule/date-label";
import {
  NOW,
  installApi,
  type FakeApi,
  type FakeApiOptions,
} from "../azit-visit/fake-api";
import { MY_BODY_B, SKY_BODY_A, roomPath } from "../azit-visit/helpers";
import {
  FIXED_VIEWPORT_SKIP,
  TOL,
  blurCountInDocument,
  boxOf,
  expectDocumentDoesNotScroll,
  expectListAreaBetweenHeaderAndTabs,
  expectShade,
  fixedBoxes,
  fixedProblems,
  fmt,
  listScroll,
  near,
  ownerRoom,
  roomColumnFor,
  roomHeightFor,
  sameBox,
  scrollListTo,
  tabBar,
  visitList,
  VISIT_LIST_NAME,
  waitFrames,
  type Box,
} from "./helpers";
import {
  ALL_QUESTIONS,
  O,
  O_BODY_A,
  O_BODY_C,
  O_BODY_R,
  QA,
  QC,
  REVEAL_XMAS,
  SEASON_OWNER,
  T_XMAS,
  manyWorld,
  nthSeason,
  oneWorld,
  ownerWithoutAnswersWorld,
  titleOf,
} from "./visit-world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 카드 링크: 접근 이름 "{시즌 이름}, {공개일}. {O 닉네임}의 답 보기"(flows 11 큰 카드·작은 카드 "누름"). 공개일 뒤 "에 열렸어요" 류는 받는다 */
function cardName(title: string, revealAt: string, owner = O): RegExp {
  return new RegExp(
    `^${escapeRe(title)}, ${escapeRe(dayLabel(revealAt, NOW))}[^.]*\\. ${escapeRe(owner)}의 답 보기$`,
  );
}
const card = (p: Page, title: string, revealAt: string, owner = O) =>
  visitList(p).getByRole("link", { name: cardName(title, revealAt, owner) });
const moreButton = (p: Page) =>
  p.getByRole("button", { name: "더 보기", exact: true });

/** 방 화면을 열고 목록 영역과 첫 카드가 보일 때까지 */
async function openVisit(
  page: Page,
  world: FakeApiOptions,
  firstTitle: string,
  nickname = O,
): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, ...world });
  await page.goto(roomPath(nickname));
  await waitVisit(page, firstTitle, nickname);
  return api;
}

/** 같은 가짜 서버의 세계를 바꾸고 방 화면을 다시 연다(시계·가로채기를 두 번 깔지 않는다) */
async function reopenVisit(
  page: Page,
  api: FakeApi,
  world: FakeApiOptions,
  firstTitle: string,
  nickname = O,
): Promise<void> {
  api.setWorld(world.seasons ?? [], world.owners ?? []);
  api.seasonsPageMax = world.seasonsPageMax ?? 100;
  await page.goto(roomPath(nickname));
  await waitVisit(page, firstTitle, nickname);
}

async function waitVisit(
  page: Page,
  firstTitle: string,
  nickname: string,
): Promise<void> {
  await expect(visitList(page)).toBeVisible();
  await expect(
    visitList(page).getByRole("link", {
      name: new RegExp(escapeRe(firstTitle)),
    }),
  ).toBeVisible();
  await expect(ownerRoom(page, nickname)).toBeVisible();
  await waitFrames(page);
}

test.describe("room size does not depend on the number of seasons", () => {
  test("room_has_the_same_box_with_one_season_and_with_many_seasons", async ({
    page,
  }) => {
    const api = await openVisit(page, oneWorld(), T_XMAS);
    const one = await boxOf(ownerRoom(page, O), "방(시즌 하나)");
    await reopenVisit(page, api, manyWorld(8), titleOf(0));
    const many = await boxOf(ownerRoom(page, O), "방(시즌 여럿)");
    expect(
      sameBox(one, many),
      `시즌 하나 ${fmt(one)} / 시즌 여럿 ${fmt(many)}`,
    ).toBe(true);
  });

  test("room_has_the_same_box_with_two_seasons_that_fit_and_with_eight_that_overflow", async ({
    page,
  }) => {
    const api = await openVisit(page, manyWorld(2), titleOf(0));
    const two = await boxOf(ownerRoom(page, O), "방(둘)");
    await reopenVisit(page, api, manyWorld(8), titleOf(0));
    const eight = await boxOf(ownerRoom(page, O), "방(여덟)");
    expect(sameBox(two, eight), `둘 ${fmt(two)} / 여덟 ${fmt(eight)}`).toBe(
      true,
    );
  });

  test("room_keeps_its_box_after_more_seasons_are_added_with_more", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(3, { seasonsPageMax: 1 }), titleOf(0));
    const before = await boxOf(ownerRoom(page, O), "방(첫 페이지)");
    await scrollListTo(visitList(page), "bottom");
    await moreButton(page).click();
    await expect(card(page, titleOf(1), nthSeason(1).revealAt)).toHaveCount(1);
    const after = await boxOf(ownerRoom(page, O), "방(더 보기 뒤)");
    expect(sameBox(before, after), `${fmt(before)} → ${fmt(after)}`).toBe(true);
  });

  test("room_height_and_width_follow_the_room_height_rule_for_this_screen_with_one_and_with_many_seasons", async ({
    page,
  }) => {
    const v = page.viewportSize();
    if (!v) throw new Error("창 크기가 없다");
    const height = roomHeightFor(v.width, v.height);
    const col = roomColumnFor(v.width);
    const api = await openVisit(page, oneWorld(), T_XMAS);
    for (const [what, world, first] of [
      ["시즌 하나", oneWorld(), T_XMAS],
      ["시즌 여럿", manyWorld(8), titleOf(0)],
    ] as const) {
      await reopenVisit(page, api, world, first);
      const b = await boxOf(ownerRoom(page, O), what);
      expect(
        near(b.height, height),
        `${what} 방 높이 ${b.height} / ${v.width}×${v.height} 명세 ${height}`,
      ).toBe(true);
      if (col) {
        expect(near(b.width, col.width), `${what} 방 폭 ${b.width}`).toBe(true);
        expect(near(b.x, col.x), `${what} 방 x ${b.x}`).toBe(true);
      }
    }
  });
});

test.describe("only the list area scrolls", () => {
  test("scrolling_the_list_to_the_end_keeps_the_head_room_list_header_and_tabs_in_place", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    const list = visitList(page);
    const before = await fixedBoxes(page, ownerRoom(page, O), list, O);
    expect(before.head, "머리에 O의 닉네임이 보인다").not.toBeNull();
    await scrollListTo(list, "bottom");
    expect(
      (await listScroll(list)).top,
      "목록 영역이 스크롤됐다",
    ).toBeGreaterThan(0);
    await expect(
      card(page, titleOf(7), nthSeason(7).revealAt),
    ).toBeInViewport();
    const after = await fixedBoxes(page, ownerRoom(page, O), list, O);
    expect(fixedProblems(before, after)).toEqual([]);
    await expectDocumentDoesNotScroll(page, "목록 끝까지 스크롤 뒤");
  });

  test("mouse_wheel_over_the_list_scrolls_the_list_and_not_the_document", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    const list = visitList(page);
    const room = await boxOf(ownerRoom(page, O), "방");
    const lb = await boxOf(list, "목록 영역");
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    await page.mouse.wheel(0, 400);
    await expect
      .poll(async () => (await listScroll(list)).top)
      .toBeGreaterThan(0);
    const after = await boxOf(ownerRoom(page, O), "방");
    expect(sameBox(room, after), `방 ${fmt(room)} → ${fmt(after)}`).toBe(true);
    await expectDocumentDoesNotScroll(page, "목록 위 휠 뒤");
  });

  test("mouse_wheel_over_the_room_does_not_scroll_the_document", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    const room = await boxOf(ownerRoom(page, O), "방");
    await page.mouse.move(room.x + room.width / 2, room.y + room.height / 2);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    const after = await boxOf(ownerRoom(page, O), "방");
    expect(sameBox(room, after), `방 ${fmt(room)} → ${fmt(after)}`).toBe(true);
    await expectDocumentDoesNotScroll(page, "방 위 휠 뒤");
  });

  test("document_is_exactly_the_screen_high_with_one_season_and_with_many", async ({
    page,
  }) => {
    const api = await openVisit(page, oneWorld(), T_XMAS);
    await expectDocumentDoesNotScroll(page, "시즌 하나");
    await reopenVisit(page, api, manyWorld(8), titleOf(0));
    await expectDocumentDoesNotScroll(page, "시즌 여럿");
  });

  test("list_area_runs_from_below_the_list_header_down_to_the_top_of_the_tabs", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    await expectListAreaBetweenHeaderAndTabs(
      page,
      visitList(page),
      ownerRoom(page, O),
    );
  });

  test("list_overflows_only_when_the_cards_are_taller_than_the_area", async ({
    page,
  }) => {
    const api = await openVisit(page, manyWorld(2), titleOf(0));
    const fit = await listScroll(visitList(page));
    expect(
      fit.scrollHeight,
      "두 카드는 영역 안에 든다(스크롤 없음)",
    ).toBeLessThanOrEqual(fit.clientHeight + TOL);
    await reopenVisit(page, api, manyWorld(8), titleOf(0));
    const over = await listScroll(visitList(page));
    expect(over.scrollHeight, "여덟 카드는 넘친다").toBeGreaterThan(
      over.clientHeight + TOL,
    );
  });
});

test.describe("list area accessibility", () => {
  test("list_area_is_a_focusable_list_named_after_its_header_with_a_listitem_per_card", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(5), titleOf(0));
    const list = visitList(page);
    await expect(list).toHaveCount(1);
    await expect(list).toHaveAttribute("tabindex", "0");
    await expect(list.getByRole("listitem")).toHaveCount(5);
    for (let i = 0; i < 5; i += 1) {
      await expect(
        // has는 listitem 안에서 찾는다: 목록을 다시 찾지 않고 링크만 본다
        list
          .getByRole("listitem")
          .filter({
            has: page.getByRole("link", {
              name: cardName(titleOf(i), nthSeason(i).revealAt),
            }),
          }),
        titleOf(i),
      ).toHaveCount(1);
    }
    // 칸 머리 글자 = 접근 이름
    await expect(
      page
        .getByText(VISIT_LIST_NAME, { exact: true })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });

  test("keyboard_focus_on_the_list_area_scrolls_it_with_page_down", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    const list = visitList(page);
    await list.focus();
    await expect(list).toBeFocused();
    await page.keyboard.press("PageDown");
    await expect
      .poll(async () => (await listScroll(list)).top)
      .toBeGreaterThan(0);
    await expectDocumentDoesNotScroll(page, "PageDown 뒤");
  });
});

test.describe("there-is-more shading", () => {
  test("overflowing_list_at_the_top_is_shaded_only_at_the_bottom_edge", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    await expectShade(
      page,
      visitList(page),
      { top: false, bottom: true },
      "맨 위",
    );
  });

  test("overflowing_list_at_the_bottom_is_shaded_only_at_the_top_edge", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    await scrollListTo(visitList(page), "bottom");
    await expectShade(
      page,
      visitList(page),
      { top: true, bottom: false },
      "맨 아래",
    );
  });

  test("overflowing_list_in_the_middle_is_shaded_at_both_edges", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(10), titleOf(0));
    await scrollListTo(visitList(page), "middle");
    await expectShade(
      page,
      visitList(page),
      { top: true, bottom: true },
      "가운데",
    );
  });

  test("list_that_fits_has_no_shading_at_either_edge", async ({ page }) => {
    await openVisit(page, manyWorld(2), titleOf(0));
    await expectShade(
      page,
      visitList(page),
      { top: false, bottom: false },
      "넘침 아님",
    );
  });

  test("shading_is_not_read_as_list_content", async ({ page }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    // 목록 안 listitem은 카드 수와 같고, 카드 밖에 읽히는 글이 없다(그림자·막대는 장식)
    await expect(visitList(page).getByRole("listitem")).toHaveCount(8);
    const stray = await visitList(page).evaluate((el) => {
      let t = (el as HTMLElement).innerText;
      for (const li of Array.from(el.querySelectorAll('[role="listitem"], li')))
        t = t.replace((li as HTMLElement).innerText, " ");
      return t.trim();
    });
    expect(stray, "목록 안 카드 밖에 읽히는 글").toBe("");
  });
});

test.describe("one season = big card", () => {
  test("one_season_shows_one_big_card_link_with_the_first_question_and_the_owners_answer", async ({
    page,
  }) => {
    await openVisit(page, oneWorld(), T_XMAS);
    const c = card(page, T_XMAS, REVEAL_XMAS);
    await expect(c).toHaveCount(1);
    await expect(visitList(page).getByRole("link")).toHaveCount(1);
    await expect(c).toContainText(T_XMAS);
    await expect(c).toContainText(dayLabel(REVEAL_XMAS, NOW));
    await expect(c).toContainText(`${O}의 답 보기`);
    await expect(c).toContainText(QA);
    await expect(c).toContainText(O_BODY_A);
  });

  test("big_card_question_is_the_first_in_yard_order_with_an_owner_answer_not_the_first_written", async ({
    page,
  }) => {
    // 가람은 QC를 먼저 썼고 QA를 나중에 썼다. 질문 순서로는 QA가 먼저다
    await openVisit(page, oneWorld(), T_XMAS);
    const c = card(page, T_XMAS, REVEAL_XMAS);
    await expect(c).toContainText(QA);
    await expect(c).toContainText(O_BODY_A);
    await expect(c).not.toContainText(QC);
    await expect(c).not.toContainText(O_BODY_C);
    await expect(c).not.toContainText(O_BODY_R);
  });

  test("big_card_skips_questions_the_owner_did_not_answer", async ({
    page,
  }) => {
    await openVisit(
      page,
      oneWorld([
        { by: O, q: 3, body: O_BODY_R, at: "2026-12-25T11:00:00Z" },
        { by: "하늘", q: 0, body: SKY_BODY_A, at: "2026-12-01T01:00:00Z" },
        { by: O, q: 2, body: O_BODY_C, at: "2026-12-10T01:00:00Z" },
      ]),
      T_XMAS,
    );
    const c = card(page, T_XMAS, REVEAL_XMAS);
    await expect(c).toContainText(QC);
    await expect(c).toContainText(O_BODY_C);
    await expect(c).not.toContainText(QA);
    await expect(c).not.toContainText(SKY_BODY_A);
  });

  test("big_card_shows_only_the_owners_answer_not_others_or_mine", async ({
    page,
  }) => {
    await openVisit(page, oneWorld(), T_XMAS);
    const c = card(page, T_XMAS, REVEAL_XMAS);
    await expect(c).toContainText(O_BODY_A);
    await expect(c).not.toContainText(SKY_BODY_A);
    await expect(c).not.toContainText(MY_BODY_B);
  });

  test("big_card_gets_question_and_answer_from_the_summary_and_the_owner_filtered_answer_list", async ({
    page,
  }) => {
    const api = await openVisit(page, oneWorld(), T_XMAS);
    await expect(card(page, T_XMAS, REVEAL_XMAS)).toContainText(O_BODY_A);
    const summary = api.callsTo("GET /invites/{code}/summary");
    const answers = api.callsTo("GET /invites/{code}/answers");
    expect(summary.length, "시즌 요약").toBeGreaterThanOrEqual(1);
    expect(answers.length, "답 목록").toBeGreaterThanOrEqual(1);
    for (const c of [...summary, ...answers])
      expect(decodeURIComponent(c.path)).toMatch(/7K3M-?Q9TD/);
    for (const c of answers)
      expect(c.query.getAll("author_nickname"), "O로 거른다").toEqual([O]);
  });

  test("big_card_for_an_owner_with_no_answer_shows_the_first_visible_question_and_no_answer_line", async ({
    page,
  }) => {
    await openVisit(page, ownerWithoutAnswersWorld(), T_XMAS, SEASON_OWNER);
    const c = card(page, T_XMAS, REVEAL_XMAS, SEASON_OWNER);
    await expect(c).toContainText(QA);
    for (const body of [O_BODY_A, O_BODY_C, O_BODY_R, SKY_BODY_A, MY_BODY_B])
      await expect(c).not.toContainText(body);
  });

  test("big_card_shows_title_day_and_view_link_before_the_question_and_answer_arrive", async ({
    page,
  }) => {
    const api = await installApi(page, { loggedIn: true, ...oneWorld() });
    api.on("GET /invites/{code}/summary", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 4000,
    }));
    api.on("GET /invites/{code}/answers", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 4000,
    }));
    await page.goto(roomPath(O));
    const c = card(page, T_XMAS, REVEAL_XMAS);
    await expect(c).toBeVisible({ timeout: 2500 });
    await expect(c).toContainText(`${O}의 답 보기`);
    await expect(c).not.toContainText(O_BODY_A);
    await expect(c).toContainText(O_BODY_A, { timeout: 8000 });
  });

  for (const [id, reply] of [
    ["503", { status: 503, body: { error: "unavailable" } }],
    ["network_drop", { status: 0, abort: true }],
  ] as const) {
    test(`big_card_summary_${id}_leaves_the_card_without_question_and_answer_and_without_an_error_line`, async ({
      page,
    }) => {
      const api = await installApi(page, { loggedIn: true, ...oneWorld() });
      api.on("GET /invites/{code}/summary", () => ({ ...reply }));
      await page.goto(roomPath(O));
      const c = card(page, T_XMAS, REVEAL_XMAS);
      await expect(c).toBeVisible();
      await expect
        .poll(() => api.callsTo("GET /invites/{code}/summary").length)
        .toBeGreaterThan(0);
      await page.waitForTimeout(800);
      for (const t of [...ALL_QUESTIONS, O_BODY_A, O_BODY_C])
        await expect(c).not.toContainText(t);
      await expect(page.getByText(/불러오지 못했/)).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "다시 시도하기", exact: true }),
      ).toHaveCount(0);
    });
  }

  test("tapping_the_big_card_opens_the_season_page", async ({ page }) => {
    await openVisit(page, oneWorld(), T_XMAS);
    await card(page, T_XMAS, REVEAL_XMAS).click();
    await expect
      .poll(() => decodeURIComponent(new URL(page.url()).pathname))
      .toBe(`/azit/${O}/7K3M-Q9TD`);
  });

  test("one_season_has_no_more_button", async ({ page }) => {
    const api = await openVisit(page, oneWorld(), T_XMAS);
    await page.waitForTimeout(500);
    await expect(moreButton(page)).toHaveCount(0);
    expect(api.callsTo("GET /azits/{nickname}")).toHaveLength(1);
  });
});

test.describe("many seasons = small cards", () => {
  test("two_seasons_show_small_cards_without_question_or_answer_lines", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(2), titleOf(0));
    for (let i = 0; i < 2; i += 1) {
      const c = card(page, titleOf(i), nthSeason(i).revealAt);
      await expect(c, titleOf(i)).toHaveCount(1);
      await expect(c).toContainText(titleOf(i));
      await expect(c).toContainText(dayLabel(nthSeason(i).revealAt, NOW));
      for (const q of ALL_QUESTIONS) await expect(c).not.toContainText(q);
      for (const a of nthSeason(i).answers ?? [])
        await expect(c).not.toContainText(a.body);
    }
  });

  test("small_card_is_one_link_64_high", async ({ page }) => {
    await openVisit(page, manyWorld(3), titleOf(0));
    const b: Box = await boxOf(
      card(page, titleOf(1), nthSeason(1).revealAt),
      "작은 카드",
    );
    expect(near(b.height, 64, 2), `작은 카드 높이 ${b.height}`).toBe(true);
    await expect(visitList(page).getByRole("link")).toHaveCount(3);
  });

  test("small_cards_make_no_request_other_than_the_azit", async ({ page }) => {
    const api = await openVisit(page, manyWorld(4), titleOf(0));
    await page.waitForTimeout(1000);
    expect(api.callsTo("GET /invites/{code}/summary"), "시즌 요약").toEqual([]);
    expect(api.callsTo("GET /invites/{code}/answers"), "답 목록").toEqual([]);
    expect(api.callsTo("GET /invites/{code}"), "시즌").toEqual([]);
  });

  test("one_season_with_a_next_cursor_is_many_and_shows_a_small_card", async ({
    page,
  }) => {
    const api = await openVisit(
      page,
      manyWorld(3, { seasonsPageMax: 1 }),
      titleOf(0),
    );
    const c = card(page, titleOf(0), nthSeason(0).revealAt);
    await expect(c).toHaveCount(1);
    await page.waitForTimeout(800);
    for (const q of ALL_QUESTIONS) await expect(c).not.toContainText(q);
    await expect(c).not.toContainText(nthSeason(0).answers?.[0]?.body ?? "");
    expect(api.callsTo("GET /invites/{code}/summary")).toEqual([]);
    expect(api.callsTo("GET /invites/{code}/answers")).toEqual([]);
  });

  test("tapping_a_small_card_opens_that_season_page", async ({ page }) => {
    await openVisit(page, manyWorld(3), titleOf(0));
    await card(page, titleOf(2), nthSeason(2).revealAt).click();
    await expect
      .poll(() => decodeURIComponent(new URL(page.url()).pathname))
      .toBe(`/azit/${O}/${nthSeason(2).code}`);
  });
});

test.describe("more", () => {
  test("azit_is_asked_with_limit_50", async ({ page }) => {
    const api = await openVisit(page, manyWorld(3), titleOf(0));
    expect(api.callsTo("GET /azits/{nickname}")[0]?.query.get("limit")).toBe(
      "50",
    );
  });

  test("more_button_appends_the_next_page_and_disappears_when_next_cursor_is_null", async ({
    page,
  }) => {
    const api = await openVisit(
      page,
      manyWorld(5, { seasonsPageMax: 2 }),
      titleOf(0),
    );
    const list = visitList(page);
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await scrollListTo(list, "bottom");
    await expect(moreButton(page)).toHaveCount(1);
    await moreButton(page).click();
    await expect(list.getByRole("listitem")).toHaveCount(4);
    expect(api.callsTo("GET /azits/{nickname}")[1]?.query.get("cursor")).toBe(
      "azit-p2",
    );
    await scrollListTo(list, "bottom");
    await moreButton(page).click();
    await expect(list.getByRole("listitem")).toHaveCount(5);
    await expect(moreButton(page)).toHaveCount(0);
    // 붙인 차례 = 서버 차례
    const names = await list
      .getByRole("link")
      .evaluateAll((els) => els.map((e) => e.textContent ?? ""));
    for (let i = 0; i < 5; i += 1)
      expect(names[i], `${i}번째`).toContain(titleOf(i));
  });

  test("more_button_has_no_number_and_is_really_reachable_at_the_end_of_the_list", async ({
    page,
  }) => {
    await openVisit(page, manyWorld(9, { seasonsPageMax: 7 }), titleOf(0));
    const list = visitList(page);
    await scrollListTo(list, "bottom");
    const more = moreButton(page);
    await expect(more).toBeInViewport();
    expect(await more.innerText()).not.toMatch(/\d/);
    // 아래 탭에 덮이지 않는다
    const mb = await boxOf(more, "더 보기");
    const tb = await boxOf(tabBar(page), "아래 탭");
    expect(mb.y + mb.height, "더 보기가 아래 탭 위에 있다").toBeLessThanOrEqual(
      tb.y + TOL,
    );
    await expectDocumentDoesNotScroll(page, "더 보기까지 스크롤 뒤");
  });

  test("more_page_that_is_empty_removes_the_button_and_adds_nothing", async ({
    page,
  }) => {
    const api = await openVisit(
      page,
      manyWorld(3, { seasonsPageMax: 2 }),
      titleOf(0),
    );
    api.on("GET /azits/{nickname}", (call, a) => {
      if (call.query.get("cursor") === null) return undefined;
      const base = a.defaultReply(call);
      return {
        ...base,
        body: { ...(base.body as object), seasons: [], next_cursor: null },
      };
    });
    const list = visitList(page);
    await scrollListTo(list, "bottom");
    await moreButton(page).click();
    await expect(moreButton(page)).toHaveCount(0);
    await expect(list.getByRole("listitem")).toHaveCount(2);
  });

  test("first_page_with_no_seasons_looks_like_not_visitable", async ({
    page,
  }) => {
    const api = await installApi(page, { loggedIn: true, ...manyWorld(2) });
    api.on("GET /azits/{nickname}", (call, a) => {
      const base = a.defaultReply(call);
      return {
        ...base,
        body: { ...(base.body as object), seasons: [], next_cursor: null },
      };
    });
    await page.goto(roomPath(O));
    await expect(page.getByText(/(볼|열|들어갈) 수 없/).first()).toBeVisible();
    await expect(ownerRoom(page, O)).toHaveCount(0);
    await expect(visitList(page)).toHaveCount(0);
  });
});

test.describe("no blur in someone elses azit", () => {
  test("room_with_one_season_has_no_blurred_picture", async ({ page }) => {
    await openVisit(page, oneWorld(), T_XMAS);
    await expect(card(page, T_XMAS, REVEAL_XMAS)).toContainText(O_BODY_A);
    expect(await blurCountInDocument(page)).toBe(0);
  });

  test("room_with_many_seasons_has_no_blurred_picture", async ({ page }) => {
    await openVisit(page, manyWorld(8), titleOf(0));
    expect(await blurCountInDocument(page)).toBe(0);
  });
});

test.describe("room keeps its size while loading and after a failure", () => {
  test("room_box_while_loading_and_after_a_503_equals_the_loaded_room", async ({
    page,
  }) => {
    test.skip(test.info().project.name === "chromium-360", FIXED_VIEWPORT_SKIP);
    const api = await openVisit(page, manyWorld(3), titleOf(0));
    const loaded = await boxOf(ownerRoom(page, O), "방(받은 뒤)");

    api.on("GET /azits/{nickname}", (call, a) => ({
      ...a.defaultReply(call),
      delayMs: 3000,
    }));
    await page.goto(roomPath(O));
    await expect(page.getByText(/불러오는 중/).first()).toBeVisible();
    const loading = await boxOf(ownerRoom(page, O), "방(불러오는 중)");
    expect(
      sameBox(loaded, loading),
      `받은 뒤 ${fmt(loaded)} / 불러오는 중 ${fmt(loading)}`,
    ).toBe(true);

    api.on("GET /azits/{nickname}", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await page.goto(roomPath(O));
    await expect(
      page.getByRole("button", { name: "다시 시도하기", exact: true }),
    ).toBeVisible();
    const failed = await boxOf(ownerRoom(page, O), "방(실패)");
    expect(
      sameBox(loaded, failed),
      `받은 뒤 ${fmt(loaded)} / 실패 ${fmt(failed)}`,
    ).toBe(true);
  });
});

test("tabs_stay_at_the_bottom_edge_of_the_screen_on_the_room_page", async ({
  page,
}) => {
  await openVisit(page, manyWorld(8), titleOf(0));
  const tb = await boxOf(tabBar(page), "아래 탭");
  const h = page.viewportSize()?.height ?? 0;
  expect(
    near(tb.y + tb.height, h, 1),
    `아래 탭 아래 끝 ${tb.y + tb.height} / 화면 높이 ${h}`,
  ).toBe(true);
});
