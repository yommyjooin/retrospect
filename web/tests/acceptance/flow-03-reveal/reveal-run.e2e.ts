// 공개일 연출이 흐르는 모양(시안 1-1–1-6, reveal-spec 1–5절, flows 06 연출 분기표):
// 건너뛰기는 1단계부터 끝 장면 직전까지 늘, 누르면 끝 장면. 4단계 안내 + 5.0초 무반응 = 탭과 같은 결과. 화면 탭 = 다음 단계.
// 움직임 줄이기면 열자마자 끝 장면. 내 사람이 없으면 안내·내 불빛 단계가 없다. 공개 전 참여 0명이면 걸어옴·불빛 없이 약 2초.
// 모든 테스트의 계정은 아직 연출을 보지 않았다(revealSeenAt: null). 시계는 연출이 열린 뒤 멈추고 직접 민다(helpers "시계").
// 명세: docs/design/flows/06-reveal.md 연출 분기표, PR #286 docs/design/reveal-spec.md 1·2·3·4·5·7절, design/current/flow-03-reveal.md 1-x.
import { expect, test } from "@playwright/test";
import { OWNER, installApi, seedsWithoutMe } from "../flow-03/fake-api";
import {
  advance,
  askStatus,
  endTitle,
  freeze,
  laterButton,
  mixedEntry,
  myLightButton,
  openRevealing,
  revealScene,
  skipButton,
  stepUntil,
  SEEN_POST,
  YARD_PATH,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 누름 영역 48px(규칙 그대로). 소수점 자리 레이아웃에서 48px 요소의 상자가 47.99993… 으로 읽히는 것만 받는다(1/100px 아래 오차) */
const TAP_MIN = 48 - 0.01;

/** 연출을 아직 보지 않은 공개 전 참여자(털실) */
const FRESH = { revealSeenAt: null } as const;
/** 공개 전 답이 없는 시즌 주인(남은 공개 전 참여) */
const ANSWERLESS_OWNER = {
  viewerIsOwner: true,
  nickname: OWNER,
  seeds: seedsWithoutMe(),
  revealSeenAt: null,
} as const;

/** 장면 빈 곳(장면 왼쪽 위 모서리 안쪽)을 한 번 누른다. 내 사람·건너뛰기·끝 버튼 밖 */
async function tapScene(page: import("@playwright/test").Page): Promise<void> {
  await revealScene(page).click({ position: { x: 12, y: 12 }, force: true });
}

test.describe("skip is always there until the end scene (reveal-spec 3)", () => {
  test("skip_is_visible_at_every_moment_from_the_first_stage_until_the_end_scene_and_hidden_on_it", async ({
    page,
  }) => {
    await installApi(page, FRESH);
    await openRevealing(page);
    await expect(endTitle(page)).toHaveCount(0);
    await freeze(page);
    const missing: number[] = [];
    // 아무것도 누르지 않으면 4단계의 5초까지 기다려 총 15.5초 안쪽(reveal-spec 1절). 한도는 16.5초
    const t = await stepUntil(page, endTitle(page), 16_500, 100, async (ms) => {
      if (!(await skipButton(page).isVisible())) missing.push(ms);
    });
    expect(t, "아무것도 누르지 않아도 끝 장면이 온다").not.toBeNull();
    expect(missing, "건너뛰기가 없던 때(ms)").toEqual([]);
    await advance(page, 500);
    await expect(skipButton(page)).toBeHidden();
    await expect(mixedEntry(page)).toBeVisible();
    await expect(laterButton(page)).toBeVisible();
  });

  test("pressing_skip_in_the_first_stage_goes_straight_to_the_end_scene_with_focus_on_read_one_by_one", async ({
    page,
  }) => {
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    await skipButton(page).click();
    await advance(page, 500);
    await expect(endTitle(page)).toBeVisible();
    await expect(askStatus(page)).toHaveCount(0);
    await expect(myLightButton(page)).toHaveCount(0);
    await expect(skipButton(page)).toBeHidden();
    await expect(mixedEntry(page)).toBeFocused();
  });

  test("pressing_skip_during_the_ask_stage_goes_to_the_end_scene_without_the_my_light_stage", async ({
    page,
  }) => {
    // reveal-spec 2절 "4단계 중 건너뛰기: 끝 장면으로 간다. 5단계를 보이지 않는다"
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
    await skipButton(page).click();
    await advance(page, 100);
    await expect(endTitle(page)).toBeVisible();
    await expect(askStatus(page)).toHaveCount(0);
    await expect(myLightButton(page)).toHaveCount(0);
  });

  test("escape_does_not_close_or_skip_the_reveal", async ({ page }) => {
    // reveal-spec 3절 "연출 중 Esc: 닫지 않는다"
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    await page.keyboard.press("Escape");
    await advance(page, 100);
    await expect(skipButton(page)).toBeVisible();
    await expect(endTitle(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${YARD_PATH}$`));
  });
});

test.describe("the ask stage and five seconds (reveal-spec 2)", () => {
  test("the_ask_stage_shows_the_ask_and_puts_focus_on_my_light_button", async ({
    page,
  }) => {
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
    await expect(myLightButton(page)).toBeVisible();
    await expect(myLightButton(page)).toBeFocused();
    const box = await myLightButton(page).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(60);
  });

  test("the_ask_stays_just_before_five_seconds_and_moves_on_by_itself_just_after", async ({
    page,
  }) => {
    // 단계 시작 뒤 5.0초 동안 아무 탭·키도 없으면 탭과 같은 결과. 걸음 50ms라 시작은 지금보다 0–50ms 앞이다:
    // 4.75초를 더 밀면 4.75–4.80초(전), 0.5초를 더 밀면 5.25–5.30초(후)
    const api = await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
    const seenAtAsk = api.callsTo(SEEN_POST).length;
    await advance(page, 4_750);
    await expect(askStatus(page), "5초 전").toBeVisible();
    await expect(myLightButton(page)).toBeVisible();
    await advance(page, 500);
    await expect(askStatus(page), "5초 후").toBeHidden();
    await expect(myLightButton(page)).toBeHidden();
    // 탭과 같이 이어져 끝 장면까지(5 내 불빛 1.0 + 6 모두의 불빛 2.5 + 7 별 1.4 = 4.9초)
    expect(await stepUntil(page, endTitle(page), 6_000, 100)).not.toBeNull();
    await expect(mixedEntry(page)).toBeVisible();
    // "놓쳤다"는 상태가 없다: 본 기록은 연 순간 한 번뿐, 안내 뒤로 다시 보내지 않는다
    expect(seenAtAsk).toBe(1);
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
    expect(api.revealSeenAt).not.toBeNull();
  });

  test("tapping_my_light_moves_on_at_once_and_reaches_the_same_end_scene", async ({
    page,
  }) => {
    const api = await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
    const seenAtAsk = api.callsTo(SEEN_POST).length;
    await myLightButton(page).click();
    await advance(page, 100);
    await expect(askStatus(page)).toBeHidden();
    expect(await stepUntil(page, endTitle(page), 6_000, 100)).not.toBeNull();
    await expect(mixedEntry(page)).toBeVisible();
    await expect(laterButton(page)).toBeVisible();
    expect(seenAtAsk).toBe(1);
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
  });

  for (const key of ["Enter", "Space"] as const) {
    test(`pressing_${key.toLowerCase()}_on_my_light_is_the_same_as_a_tap`, async ({
      page,
    }) => {
      await installApi(page, FRESH);
      await openRevealing(page);
      await freeze(page);
      expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
      await expect(myLightButton(page)).toBeFocused();
      await page.keyboard.press(key);
      await advance(page, 100);
      await expect(askStatus(page)).toBeHidden();
    });
  }
});

test.describe("focus when the ask stage ends (reveal-spec 2 포커스)", () => {
  test("when_the_ask_ends_by_itself_focus_moves_from_my_light_to_skip", async ({
    page,
  }) => {
    // 단계가 끝나면 포커스가 내 사람 버튼에 있었을 때만 "건너뛰기"로 옮긴다
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
    await expect(myLightButton(page)).toBeFocused();
    await advance(page, 5_250);
    await expect(askStatus(page)).toBeHidden();
    await expect(skipButton(page)).toBeFocused();
  });

  test("when_the_ask_ends_by_enter_focus_moves_to_skip", async ({ page }) => {
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 10_000)).not.toBeNull();
    await expect(myLightButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await advance(page, 100);
    await expect(askStatus(page)).toBeHidden();
    await expect(skipButton(page)).toBeFocused();
  });
});

test.describe("tapping the screen fast-forwards (flows 06 화면 탭)", () => {
  test("tapping_the_scene_each_stage_reaches_the_end_scene_well_before_the_full_run", async ({
    page,
  }) => {
    // 탭마다 지금 단계를 끝내고 다음으로. 기다리기만 하면 15.5초 안쪽, 탭하면 그보다 훨씬 빨리(한 단계에 0.1초씩 밀며 탭)
    await installApi(page, FRESH);
    await openRevealing(page);
    await freeze(page);
    let elapsed = 0;
    for (let i = 0; i < 12 && !(await endTitle(page).isVisible()); i += 1) {
      if (await myLightButton(page).isVisible())
        await myLightButton(page).click();
      else await tapScene(page);
      await advance(page, 100);
      elapsed += 100;
    }
    await expect(endTitle(page)).toBeVisible();
    expect(elapsed).toBeLessThan(5_000);
  });
});

test.describe("reduced motion (reveal-spec 5)", () => {
  test("with_reduced_motion_the_reveal_opens_on_the_end_scene_with_no_skip_and_no_ask", async ({
    page,
  }) => {
    const api = await installApi(page, FRESH);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(YARD_PATH);
    await expect(endTitle(page)).toBeVisible();
    await expect(mixedEntry(page)).toBeVisible();
    await expect(mixedEntry(page)).toBeFocused();
    await expect(skipButton(page)).toHaveCount(0);
    await expect(askStatus(page)).toHaveCount(0);
    await expect(myLightButton(page)).toHaveCount(0);
    // 본 기록은 그대로 연 순간 남긴다
    await expect.poll(() => api.callsTo(SEEN_POST).length).toBe(1);
  });
});

test.describe("answerless owners in the reveal (flows 06 분기표, #679 PM 기본)", () => {
  test("an_answerless_owner_gets_the_reveal_with_the_ask_and_my_light_stage", async ({
    page,
  }) => {
    // #679 PM 기본(대표 답 대기): 걸어오는 사람 = summary.participants라 답 없는 시즌 주인도 자기 사람이 있다.
    // reveal-spec 1절 "내 사람이 있으면 4·5단계". 앞 판(공개 전 답 없는 함께한 사람은 4·5단계 없음)과 다르다(README 모호한 점)
    await installApi(page, ANSWERLESS_OWNER);
    await openRevealing(page);
    await freeze(page);
    expect(
      await stepUntil(page, askStatus(page), 10_000),
      "4단계 안내",
    ).not.toBeNull();
    await expect(myLightButton(page)).toBeVisible();
  });

  test("an_owner_alone_in_the_season_still_walks_in_so_the_reveal_is_not_the_short_empty_one", async ({
    page,
  }) => {
    // #679 PM 기본(대표 답 대기): 걸어오는 사람 = summary.participants. 아무도 답하지 않은 시즌에도 시즌 주인은 함께한 사람이라
    // 혼자 걸어온다(reveal-spec 7절 "혼자(1명)"). 앞 판의 "공개 전 참여 0명 = 약 2초"(걸어옴 없음)는 participants가 빈 때뿐이고,
    // 볼 수 있는 계정에게는 생기지 않는다. 걸어옴(끝 0.3초 포함)이 있으면 끝 장면은 2.2초 안에 오지 않는다
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: [],
      revealSeenAt: null,
    });
    await openRevealing(page);
    await freeze(page);
    const early = await stepUntil(page, endTitle(page), 2_200, 50);
    expect(early, "2.2초 안의 끝 장면(걸어옴 없는 짧은 연출)").toBeNull();
    expect(
      await stepUntil(page, askStatus(page), 10_000),
      "4단계 안내(혼자 걸어온 내 사람)",
    ).not.toBeNull();
  });
});
