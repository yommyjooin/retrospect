// 공개 후 마당 15명 이하(시안 2-1·2-2·2-5·2-6·2-7): "공개 완료" 칩, 얼굴 장식(공개 전 참여자만, 48px, 가나다순), 내 장식 "(나)",
// 누르면 이름표 → 한 번 더 → 사람별 넘겨보기로 들어감(넘겨보기 안은 ② 몫), 모두 나만 보는 사람은 "아직 남겨 둔 답이 없어요",
// 마당 머리(←·공유, 주인 "관리", 처음 온 사람은 없음), 첫 진입 안내, 공개일 질문 말풍선.
// 모든 테스트는 viewer.reveal_seen: true(연출을 지난 상태)다. reveal_seen: false의 동작은 ③ 몫이라 보지 않는다.
// 명세: design/current/flow-03-reveal.md 2-1–2-7·"기존 시안과 다른 점"·"토큰과 부품" 접근성, flow-03-reveal.html(aria-label),
// docs/design/flows.md 0-5·0-6·7절(마당 구성, 누르는 곳 → 결과, 분기표), #201 대표 결정(summary.ornament_roster).
import { expect, test, type Page } from "@playwright/test";
import { expectReallyVisible } from "../visible";
import {
  BODY,
  FIFTEEN,
  ME,
  OWNER,
  PRE_CHANGE_ROSTER,
  ROSTER_OTHERS,
  fifteenSeeds,
  installApi,
  seedsWithoutMe,
} from "./fake-api";
import {
  HINT_OWNER,
  HINT_READ,
  NAME_TAG_LINE,
  NO_SHARED_ANSWER,
  RQ_BUBBLE,
  anyNameTag,
  backButton,
  beforeChip,
  closeReadSheet,
  faceOrnaments,
  inviteButtons,
  manageButton,
  myOrnament,
  nameTag,
  openReadSheet,
  openYard,
  ornament,
  outsiderTree,
  readSheet,
  readTree,
  reenter,
  revealedChip,
  statusAppears,
  wholeDom,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 누름 영역 48px(규칙 그대로). 소수점 자리 레이아웃에서 48px 요소의 상자가 47.99993… 으로 읽히는 것만 받는다(1/100px 아래 오차) */
const TAP_MIN = 48 - 0.01;

/** 이름표를 닫는 "빈 곳": 누르지 않는 장면 위 글(공개 완료 칩) */
async function tapEmpty(page: Page): Promise<void> {
  await revealedChip(page).click({ force: true });
}

/** 장식 버튼들의 이름(문서 순서) 중 명단에 든 것 */
async function ornamentOrder(
  page: Page,
  names: readonly string[],
): Promise<string[]> {
  // 접근성 트리(aria 스냅샷)의 버튼 이름을 읽는 순서대로
  const snap = await page.locator("body").ariaSnapshot();
  const all = [...snap.matchAll(/- button "([^"]+)"/g)].map((m) =>
    (m[1] ?? "").replace(/\s*\(나\)$/, ""),
  );
  const want = new Set(names);
  return all.filter((n) => want.has(n));
}

test.describe("yard after reveal for a person who answered before reveal (2-1)", () => {
  test("yard_shows_the_revealed_chip_and_no_countdown_chip", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await expect(revealedChip(page)).toBeVisible();
    await expect(beforeChip(page)).toHaveCount(0);
  });

  test("tree_is_named_read_everyones_answers_for_a_reader", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await expect(readTree(page)).toHaveCount(1);
    await expect(outsiderTree(page)).toHaveCount(0);
  });

  test("every_roster_name_has_exactly_one_ornament_and_mine_reads_na", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    for (const name of ROSTER_OTHERS)
      await expect(ornament(page, name), name).toHaveCount(1);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    // 남의 장식에는 "(나)"가 없다
    for (const name of ROSTER_OTHERS)
      await expect(myOrnament(page, name), name).toHaveCount(0);
  });

  test("post_reveal_participant_and_answerless_owner_get_no_ornament", async ({
    page,
  }) => {
    // flows 0-5: 공개 후 참여·답 없음(시즌 주인 포함)은 트리 얼굴 장식에 나오지 않는다
    await installApi(page);
    await openYard(page);
    await expect(ornament(page, "다온")).toHaveCount(0);
    await expect(ornament(page, OWNER)).toHaveCount(0);
  });

  test("a_person_with_only_private_answers_has_no_ornament", async ({
    page,
  }) => {
    // 12-15 #420 A(12-05 Q6-8을 덮음): 명단은 공개 전에 만든 보이는 답으로 정한다. 나만 보는 답만 있는 몽글은 장식이 없다
    await installApi(page);
    await openYard(page);
    await expect(ornament(page, "가람")).toHaveCount(1);
    await expect(ornament(page, "몽글")).toHaveCount(0);
  });

  test("a_person_in_a_roster_fixed_before_the_change_keeps_the_ornament", async ({
    page,
  }) => {
    // P10: 12-15 배포 전에 이미 고정된 명단은 바꾸지 않는다(07-after-reveal.md 195줄)
    await installApi(page, { roster: [...PRE_CHANGE_ROSTER] });
    await openYard(page);
    await expect(ornament(page, "몽글")).toHaveCount(1);
  });

  test("ornaments_are_at_least_48px_tap_targets", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    for (const loc of [
      ...ROSTER_OTHERS.map((n) => ornament(page, n)),
      myOrnament(page, ME),
    ]) {
      const box = await loc.boundingBox();
      expect(box, "bounding box").not.toBeNull();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
    }
  });

  test("ornaments_are_read_in_ganada_order_even_when_the_roster_comes_unsorted", async ({
    page,
  }) => {
    // 시안 "토큰과 부품" 접근성: 함께한 사람에게 장식 Tab 순서는 가나다순. 가짜 API는 명단을 거꾸로 준다
    await installApi(page);
    await openYard(page);
    const names = [ME, ...ROSTER_OTHERS];
    const order = await ornamentOrder(page, names);
    expect(order).toEqual([...names].sort());
  });

  test("fifteen_people_is_still_the_small_season_shape_with_fifteen_tappable_ornaments", async ({
    page,
  }) => {
    // flows 0-6: 15명 이하 = 트리에 모두, 장식을 누른다. 경계 15명
    await installApi(page, { seeds: fifteenSeeds() });
    await openYard(page);
    for (const name of FIFTEEN)
      await expect(ornament(page, name), name).toHaveCount(1);
    await expect(myOrnament(page, ME)).toHaveCount(1);
  });
});

test.describe("tapping an ornament (2-2)", () => {
  test("tapping_an_ornament_shows_its_name_tag_with_the_one_more_tap_line", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await ornament(page, "가람").click();
    const tag = nameTag(page, "가람");
    await expect(tag).toBeVisible();
    // #408: 장면 위 이름표가 정말 보인다(장면에 잘리거나 덮이지 않음)
    await expectReallyVisible(tag);
    await expect(tag).toContainText("가람");
    await expect(tag).toContainText(NAME_TAG_LINE);
    // 이름표만: 읽기 시트가 열리지 않는다
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("my_name_tag_shows_my_nickname_with_na", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await myOrnament(page, ME).click();
    const tag = nameTag(page, ME);
    await expect(tag).toBeVisible();
    await expectReallyVisible(tag);
    await expect(tag).toContainText(/털실\s*\(나\)/);
  });

  test("only_one_name_tag_is_open_at_a_time", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await ornament(page, "가람").click();
    await expect(nameTag(page, "가람")).toBeVisible();
    // 열린 이름표가 다른 장식 위에 겹칠 수 있다(장식 자리는 명단 수에 따라 바뀐다). 누름 대상이 그 장식이 되게 요소에 직접 보낸다
    await ornament(page, "하늘").dispatchEvent("click");
    await expect(nameTag(page, "하늘")).toBeVisible();
    await expect(anyNameTag(page)).toHaveCount(1);
  });

  test("tapping_empty_space_closes_the_name_tag", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await ornament(page, "가람").click();
    await expect(nameTag(page, "가람")).toBeVisible();
    await tapEmpty(page);
    await expect(anyNameTag(page)).toHaveCount(0);
  });

  test("tapping_the_same_ornament_again_enters_that_persons_answers", async ({
    page,
  }) => {
    // flows 7 "누르는 곳 → 결과": 이름표 → 한 번 더 → 사람별 넘겨보기. 넘겨보기 모양은 ② 몫이라 그 사람의 답이 보이는 것까지만 본다
    await installApi(page);
    await openYard(page);
    await ornament(page, "가람").click();
    await expect(nameTag(page, "가람")).toBeVisible();
    await ornament(page, "가람").click({ force: true });
    await expect(
      page.getByText(new RegExp(`${BODY.garamQ0}|${BODY.garamQ1}`)).first(),
    ).toBeVisible();
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("tapping_the_name_tag_enters_that_persons_answers", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await ornament(page, "하늘").click();
    await nameTag(page, "하늘").click();
    await expect(
      page.getByText(new RegExp(`${BODY.skyQ0}|${BODY.skyQ2}`)).first(),
    ).toBeVisible();
  });

  test("ornament_of_a_person_whose_answers_are_all_private_leads_to_no_answers_yet", async ({
    page,
  }) => {
    // flows 0-5, 시안 2-2 오류 칸 "공개된 답 없음 = 4-6": "아직 남겨 둔 답이 없어요".
    // 12-15 #420 뒤에는 배포 전에 고정된 명단(P10)에서만 생긴다
    await installApi(page, { roster: [...PRE_CHANGE_ROSTER] });
    await openYard(page);
    await ornament(page, "몽글").click();
    await nameTag(page, "몽글").click();
    await expect(page.getByText(NO_SHARED_ANSWER).first()).toBeVisible();
    const dom = await wholeDom(page);
    expect(dom).not.toContain(BODY.monglQ0);
    expect(dom).not.toContain(BODY.monglQ1);
  });
});

test.describe("yard head and other viewers (2-5, 2-6)", () => {
  test("logged_in_yard_head_has_back_and_one_invite_share_button", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await expect(backButton(page)).toBeVisible();
    await expect(inviteButtons(page)).toHaveCount(1);
    await expect(manageButton(page)).toHaveCount(0);
  });

  test("owner_yard_head_has_manage_next_to_share", async ({ page }) => {
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    await openYard(page);
    await expect(manageButton(page)).toBeVisible();
    await expect(inviteButtons(page)).toHaveCount(1);
    await expect(backButton(page)).toBeVisible();
  });

  test("answerless_owner_reads_and_has_no_ornament_of_their_own", async ({
    page,
  }) => {
    // flows 7 분기표 "시즌 주인: 답이 없어도 읽는다", 0-5 "답 없음(시즌 주인 포함): 장식 안 나옴"
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    await openYard(page);
    await expect(readTree(page)).toBeVisible();
    await expect(myOrnament(page, OWNER)).toHaveCount(0);
    for (const name of ROSTER_OTHERS)
      await expect(ornament(page, name), name).toHaveCount(1);
  });

  test("post_reveal_participant_sees_real_ornaments_but_none_of_their_own", async ({
    page,
  }) => {
    // 다온 시점: 공개 후에 처음 남긴 사람(flows 7 분기표 "공개 후 참여")
    await installApi(page, { nickname: "다온" });
    await openYard(page);
    await expect(myOrnament(page, "다온")).toHaveCount(0);
    await expect(ornament(page, "다온")).toHaveCount(0);
    await expect(ornament(page, ME)).toHaveCount(1);
  });

  test("first_visitor_yard_has_no_back_no_share_and_only_random_face_ornaments", async ({
    page,
  }) => {
    // 시안 2-5: ←·공유·아래 탭 없음. 장식은 무작위 얼굴(aria-label "얼굴 장식"), 닉네임 없음
    await installApi(page, { loggedIn: false, seeds: seedsWithoutMe() });
    await openYard(page, outsiderTree);
    await expect(revealedChip(page)).toBeVisible();
    await expect(backButton(page)).toHaveCount(0);
    await expect(inviteButtons(page)).toHaveCount(0);
    await expect(faceOrnaments(page).first()).toBeVisible();
    for (const name of [ME, ...ROSTER_OTHERS])
      await expect(ornament(page, name), name).toHaveCount(0);
  });
});

test.describe("first entry hint after reveal (flows 7 마당 구성)", () => {
  test("a_reader_with_answers_gets_the_read_hint_once_and_not_on_later_entries", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    let seen = await statusAppears(page, HINT_READ);
    await reenter(page);
    seen = (await statusAppears(page, HINT_READ)) || seen;
    expect(seen, "공개 후 처음 한 번").toBe(true);
    await reenter(page);
    expect(await statusAppears(page, HINT_READ, 3500), "세 번째 진입").toBe(
      false,
    );
  });

  test("an_answerless_owner_gets_the_read_and_leave_hint_on_every_entry", async ({
    page,
  }) => {
    // flows 7 Q7-18 표 "답 없는 시즌 주인": 들어올 때마다
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    await openYard(page);
    await reenter(page);
    expect(await statusAppears(page, HINT_OWNER), "두 번째 진입").toBe(true);
    await reenter(page);
    expect(await statusAppears(page, HINT_OWNER), "세 번째 진입").toBe(true);
  });
});

test.describe("reveal question bubble (2-7)", () => {
  test("closing_the_reading_sheet_the_first_time_shows_the_reveal_question_bubble", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await closeReadSheet(page);
    expect(await statusAppears(page, RQ_BUBBLE)).toBe(true);
  });

  test("the_reveal_question_bubble_shows_only_once", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await closeReadSheet(page);
    expect(await statusAppears(page, RQ_BUBBLE)).toBe(true);
    await openReadSheet(page);
    await closeReadSheet(page);
    expect(await statusAppears(page, RQ_BUBBLE, 2500), "두 번째 닫기").toBe(
      false,
    );
  });

  test("the_owner_also_gets_the_reveal_question_bubble", async ({ page }) => {
    // flows 7 공개일 질문 "알림": 함께한 사람(시즌 주인 포함)에게만
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    await openYard(page);
    await openReadSheet(page);
    await closeReadSheet(page);
    expect(await statusAppears(page, RQ_BUBBLE)).toBe(true);
  });
});
