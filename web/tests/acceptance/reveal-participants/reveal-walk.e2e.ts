// 이슈 #679: 공개일 연출(처음 한 번, 다시 보기)에서 걸어오는 사람은 summary.participants다(서버 모양, ornament_roster 없음).
// 운영(0.7.0)에서는 사람이 걸어오지 않고 트리 별만 켜졌다(걸어올 사람 0명인 짧은 연출).
// 연출 장면의 사람은 aria-hidden이라(reveal-spec 8절) 걸어오는 사람 수를 직접 세지 못한다. 그래서 공개 이름으로 보이는 것을 본다:
//   - 내가 걸어오는 사람 안에 있으면 4단계 안내 "트리에 불을 켜 볼까요?"와 버튼 "내 불빛을 트리에 걸기"가 나온다(reveal-spec 1·2절).
//   - 걸어오는 사람이 있으면 끝 장면은 2.2초 안에 오지 않는다(0명이면 약 2초, reveal-spec 7절).
//   - 끝 장면의 내 장식에 칸 고리(12-22 #714 R1-C, ../feedback-714-scene [data-me-ring]. 앞 판 "나" 글자 표), 끝 장면 뒤 마당의 얼굴 수 = participants 수.
// 시계는 ③과 같다: 연출이 열리면 page.clock을 멈추고 민다(../flow-03-reveal/README.md "시계").
import { expect, test } from "@playwright/test";
import { ME, SEEN_AT } from "../flow-03/fake-api";
import {
  myOrnament,
  openReadSheet,
  openYard,
  ornament,
  readSheet,
  readTree,
} from "../flow-03/helpers";
import {
  advance,
  askStatus,
  crowdSeeds,
  endTitle,
  freeze,
  laterButton,
  myLightButton,
  openRevealing,
  replayButton,
  skipButton,
  stepUntil,
} from "../flow-03-reveal/helpers";
import {
  OTHER,
  OWNER_VIEW,
  PARTICIPANT_VIEW,
  expectServerShaped,
  faceButtonCount,
  installServerShaped,
} from "./helpers";
import { expectMeRing } from "../feedback-714-scene/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.afterEach(({ page }) => {
  expectServerShaped(page);
});

const FRESH_OWNER = { ...OWNER_VIEW, revealSeenAt: null };
const FRESH_PARTICIPANT = { ...PARTICIPANT_VIEW, revealSeenAt: null };

test.describe("first reveal in a two person season (owner's report 12-22)", () => {
  test("the_first_reveal_for_the_owner_is_not_the_short_reveal_with_nobody_walking", async ({
    page,
  }) => {
    await installServerShaped(page, FRESH_OWNER);
    await openRevealing(page);
    await freeze(page);
    expect(
      await stepUntil(page, endTitle(page), 2_200, 50),
      "2.2초 안의 끝 장면(걸어올 사람 0명인 연출)",
    ).toBeNull();
  });

  test("the_first_reveal_for_the_owner_walks_me_in_and_asks_me_to_light_the_tree", async ({
    page,
  }) => {
    await installServerShaped(page, FRESH_OWNER);
    await openRevealing(page);
    await freeze(page);
    expect(
      await stepUntil(page, askStatus(page), 10_000),
      "4단계 안내",
    ).not.toBeNull();
    await expect(myLightButton(page)).toBeVisible();
  });

  test("the_first_reveal_for_the_other_participant_also_asks_me_to_light_the_tree", async ({
    page,
  }) => {
    await installServerShaped(page, FRESH_PARTICIPANT);
    await openRevealing(page);
    await freeze(page);
    expect(
      await stepUntil(page, askStatus(page), 10_000),
      "4단계 안내",
    ).not.toBeNull();
    await expect(myLightButton(page)).toBeVisible();
  });

  test("the_first_reveal_end_scene_rings_my_face", async ({ page }) => {
    await installServerShaped(page, FRESH_OWNER);
    await openRevealing(page);
    await skipButton(page).click();
    await expect(endTitle(page)).toBeVisible();
    await expectMeRing(page);
  });

  test("after_the_first_reveal_the_yard_has_a_face_for_each_of_the_two_participants", async ({
    page,
  }) => {
    await installServerShaped(page, FRESH_OWNER);
    await openRevealing(page);
    await skipButton(page).click();
    await expect(endTitle(page)).toBeVisible();
    await laterButton(page).click();
    await expect(readTree(page)).toBeVisible();
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(ornament(page, OTHER)).toHaveCount(1);
    expect(await faceButtonCount(page, [ME, OTHER])).toBe(2);
  });
});

test.describe("replay (reveal-spec 7절 다시 보기 = 첫 연출과 같다)", () => {
  test("the_replay_in_a_two_person_season_walks_me_in_and_asks_again", async ({
    page,
  }) => {
    await installServerShaped(page, { ...OWNER_VIEW, revealSeenAt: SEEN_AT });
    await openYard(page);
    await openReadSheet(page);
    await replayButton(page).click();
    await expect(readSheet(page)).toBeHidden();
    await expect(skipButton(page)).toBeVisible();
    await freeze(page);
    expect(
      await stepUntil(page, endTitle(page), 2_200, 50),
      "2.2초 안의 끝 장면(걸어올 사람 0명인 연출)",
    ).toBeNull();
    expect(
      await stepUntil(page, askStatus(page), 10_000),
      "4단계 안내",
    ).not.toBeNull();
    await expect(myLightButton(page)).toBeVisible();
  });

  test("the_replay_end_scene_marks_my_face_and_the_yard_after_it_keeps_both_faces", async ({
    page,
  }) => {
    await installServerShaped(page, { ...OWNER_VIEW, revealSeenAt: SEEN_AT });
    await openYard(page);
    await openReadSheet(page);
    await replayButton(page).click();
    await expect(skipButton(page)).toBeVisible();
    await skipButton(page).click();
    await expect(endTitle(page)).toBeVisible();
    await expectMeRing(page);
    await laterButton(page).click();
    await expect(readTree(page)).toBeVisible();
    expect(await faceButtonCount(page, [ME, OTHER])).toBe(2);
  });
});

test.describe("sixteen or more participants in the reveal", () => {
  test("with_twenty_one_participants_the_reveal_is_not_empty_and_ends_with_my_face_ringed", async ({
    page,
  }) => {
    // 20명 + 답 없는 주인 = 21명(mid). 걸어오는 사람은 눈길 열 명(reveal-spec 6-3). 내가 그 열 명 안에 서는지는
    // 명세에 없어 안내 단계는 보지 않는다(README 모호한 점)
    await installServerShaped(page, {
      seeds: crowdSeeds(20),
      revealSeenAt: null,
    });
    await openRevealing(page);
    await freeze(page);
    expect(
      await stepUntil(page, endTitle(page), 2_200, 50),
      "2.2초 안의 끝 장면(걸어올 사람 0명인 연출)",
    ).toBeNull();
    await skipButton(page).click();
    await advance(page, 500);
    await expect(endTitle(page)).toBeVisible();
    await expectMeRing(page);
  });
});
