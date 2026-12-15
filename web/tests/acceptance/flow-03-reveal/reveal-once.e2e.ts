// 공개일 연출은 사람마다 한 번(flows 06 "본 기록은 연출을 연 순간 남는다"), 연출 중 브라우저 뒤로 가기(대표 결정 12-11, PR #286 댓글:
// 연출을 닫고 이전 화면으로, 건너뛰기와 같지 않다), 본 기록 요청 실패(Q6-12), 다시 보기(읽기 시트 맨 아래, 함께한 사람·시즌 주인만,
// 같은 장면, 본 기록은 그대로), 새로 온 사람(함께하지 않은 사람)은 첫 진입에 연출 없음 → 답을 처음 남기면 바로 연출(12-06 11차 1, 시안 6-2A–6-2D).
// 명세: docs/design/flows/06-reveal.md 확정된 규칙·연출 분기표, 07-after-reveal.md 읽기 시트 맨 아래, reveal-spec.md 3·5·7절, 시안 1-7·3-9·6-2A–6-2D.
import { expect, test } from "@playwright/test";
import {
  OWNER,
  SEEN_AT,
  installApi,
  q,
  seedsWithoutMe,
} from "../flow-03/fake-api";
import {
  comesBefore,
  leaveButton,
  openReadSheet,
  openYard,
  outsiderTree,
  paper,
  questionsTab,
  readSheet,
  readTree,
  reenter,
  revealCard,
  toast,
  writeChip,
} from "../flow-03/helpers";
import {
  SEEN_POST,
  YARD_PATH,
  advance,
  appearsWithin,
  askStatus,
  endTitle,
  freeze,
  laterButton,
  leaveEndToYard,
  mixedEntry,
  myLightButton,
  openRevealing,
  replayButton,
  skipButton,
  stepUntil,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 누름 영역 48px(규칙 그대로). 소수점 자리 레이아웃에서 48px 요소의 상자가 47.99993… 으로 읽히는 것만 받는다(1/100px 아래 오차) */
const TAP_MIN = 48 - 0.01;

const FRESH = { revealSeenAt: null } as const;
/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음, 연출 본 기록 없음) */
const OUTSIDER = { seeds: seedsWithoutMe(), revealSeenAt: null } as const;

test.describe("once per person (flows 06 본 기록)", () => {
  test("opening_the_reveal_sends_the_seen_record_once_before_any_tap", async ({
    page,
  }) => {
    const api = await installApi(page, FRESH);
    await openRevealing(page);
    await expect.poll(() => api.callsTo(SEEN_POST).length).toBe(1);
    expect(api.revealSeenAt).not.toBeNull();
  });

  test("after_watching_to_the_end_the_next_entry_goes_straight_to_the_yard", async ({
    page,
  }) => {
    const api = await installApi(page, FRESH);
    await openRevealing(page);
    await skipButton(page).click();
    await leaveEndToYard(page);
    await reenter(page);
    expect(await appearsWithin(skipButton(page), 2_000), "건너뛰기").toBe(
      false,
    );
    await expect(endTitle(page)).toHaveCount(0);
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
  });

  test("closing_the_page_in_the_middle_of_the_reveal_still_counts_as_seen", async ({
    page,
  }) => {
    // 12-06 12차: 연출 중 앱을 닫아도 다음 진입에 다시 보지 않는다
    const api = await installApi(page, FRESH);
    await openRevealing(page);
    await expect.poll(() => api.callsTo(SEEN_POST).length).toBe(1);
    await reenter(page);
    expect(await appearsWithin(skipButton(page), 2_000), "건너뛰기").toBe(
      false,
    );
    await expect(endTitle(page)).toHaveCount(0);
  });

  test("a_person_who_already_saw_it_on_another_device_gets_no_reveal", async ({
    page,
  }) => {
    const api = await installApi(page, { revealSeenAt: SEEN_AT });
    await openYard(page);
    expect(await appearsWithin(skipButton(page), 2_000)).toBe(false);
    await expect(endTitle(page)).toHaveCount(0);
    expect(api.callsTo(SEEN_POST)).toHaveLength(0);
  });

  test("when_the_seen_record_fails_the_reveal_still_plays_and_comes_again_next_entry", async ({
    page,
  }) => {
    // Q6-12: 기록 요청 실패는 화면에 알리지 않고 끝까지. 다음 진입에 다시 본다. 자동으로 다시 보내지 않는다
    const api = await installApi(page, FRESH);
    api.on(SEEN_POST, () => ({ status: 500, body: { error: "internal" } }));
    await openRevealing(page);
    await expect.poll(() => api.callsTo(SEEN_POST).length).toBe(1);
    await skipButton(page).click();
    await expect(endTitle(page)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
    await page.reload();
    await expect(skipButton(page)).toBeVisible();
  });
});

test.describe("browser back during the reveal (대표 결정 12-11)", () => {
  test("back_during_the_reveal_closes_it_and_returns_to_the_screen_before_the_yard", async ({
    page,
  }) => {
    // 연출을 닫고 이전 화면으로. 건너뛰기와 같지 않다(끝 장면을 보이지 않는다).
    // PM 기본값 1(#298 댓글): 브라우저 기록 그대로, 첫 연출의 이전 화면은 마당에 들어오기 전 화면
    const api = await installApi(page, FRESH);
    await page.goto("/");
    await page.goto(YARD_PATH);
    await expect(skipButton(page)).toBeVisible();
    await page.goBack();
    await expect(skipButton(page)).toBeHidden();
    await expect
      .poll(() => new URL(page.url()).pathname, "마당 앞 화면")
      .toBe("/");
    expect(await appearsWithin(endTitle(page), 1_500), "끝 장면").toBe(false);
    await expect(askStatus(page)).toHaveCount(0);
    await expect(myLightButton(page)).toHaveCount(0);
    // 본 기록은 열 때 남았다
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
  });

  test("after_closing_the_reveal_with_back_the_next_entry_has_no_reveal", async ({
    page,
  }) => {
    const api = await installApi(page, FRESH);
    await page.goto("/");
    await page.goto(YARD_PATH);
    await expect(skipButton(page)).toBeVisible();
    await page.goBack();
    await expect(skipButton(page)).toBeHidden();
    await page.goto(YARD_PATH);
    await expect(readTree(page)).toBeVisible();
    expect(await appearsWithin(skipButton(page), 2_000), "건너뛰기").toBe(
      false,
    );
    await expect(endTitle(page)).toHaveCount(0);
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
  });

  test("back_during_a_replay_closes_it_and_returns_to_the_reading_sheet", async ({
    page,
  }) => {
    // PM 기본값 1(#298 댓글): 다시 보기에서 뒤로 가기는 읽기 시트(칸 그대로)
    await installApi(page, { revealSeenAt: SEEN_AT });
    await openYard(page);
    await openReadSheet(page);
    await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
    await replayButton(page).click();
    await expect(skipButton(page)).toBeVisible();
    await page.goBack();
    await expect(skipButton(page)).toBeHidden();
    expect(await appearsWithin(endTitle(page), 1_500), "끝 장면").toBe(false);
    await expect(readSheet(page)).toBeVisible();
    await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(new RegExp(`${YARD_PATH}`));
  });
});

test.describe("replay from the reading sheet (시안 3-9·1-7)", () => {
  test("replay_button_sits_below_the_reveal_question_card_for_a_participant", async ({
    page,
  }) => {
    await installApi(page, { revealSeenAt: SEEN_AT });
    await openYard(page);
    await openReadSheet(page);
    await expect(replayButton(page)).toBeVisible();
    expect(await comesBefore(revealCard(page), replayButton(page))).toBe(true);
    const box = await replayButton(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
  });

  test("an_answerless_owner_also_has_the_replay_button", async ({ page }) => {
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
      revealSeenAt: SEEN_AT,
    });
    await openYard(page);
    await openReadSheet(page);
    await expect(replayButton(page)).toBeVisible();
  });

  test("replay_closes_the_sheet_and_plays_the_same_reveal_with_skip_and_the_ask", async ({
    page,
  }) => {
    const api = await installApi(page, { revealSeenAt: SEEN_AT });
    await openYard(page);
    await openReadSheet(page);
    await replayButton(page).click();
    await expect(readSheet(page)).toBeHidden();
    await expect(skipButton(page)).toBeVisible();
    await expect(endTitle(page)).toHaveCount(0);
    await freeze(page);
    expect(
      await stepUntil(page, askStatus(page), 10_000),
      "탭 안내",
    ).not.toBeNull();
    await skipButton(page).click();
    await advance(page, 500);
    await expect(endTitle(page)).toBeVisible();
    await expect(mixedEntry(page)).toBeVisible();
    await expect(laterButton(page)).toBeVisible();
    // 본 기록은 바뀌지 않는다
    expect(api.revealSeenAt).toBe(SEEN_AT);
    // PM 기본값 3(#298 댓글): 다시 보기는 본 기록 요청을 보내지 않는다
    expect(api.callsTo(SEEN_POST)).toHaveLength(0);
  });

  test("replay_with_reduced_motion_starts_at_the_end_scene", async ({
    page,
  }) => {
    const api = await installApi(page, { revealSeenAt: SEEN_AT });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openYard(page);
    await openReadSheet(page);
    await replayButton(page).click();
    await expect(endTitle(page)).toBeVisible();
    await expect(skipButton(page)).toHaveCount(0);
    await expect(askStatus(page)).toHaveCount(0);
    expect(api.revealSeenAt).toBe(SEEN_AT);
    // PM 기본값 3(#298 댓글): 다시 보기는 본 기록 요청을 보내지 않는다
    expect(api.callsTo(SEEN_POST)).toHaveLength(0);
  });

  test("after_a_replay_later_returns_to_the_yard_and_the_next_entry_has_no_reveal", async ({
    page,
  }) => {
    const api = await installApi(page, { revealSeenAt: SEEN_AT });
    await openYard(page);
    await openReadSheet(page);
    await replayButton(page).click();
    await skipButton(page).click();
    await leaveEndToYard(page);
    await reenter(page);
    expect(await appearsWithin(skipButton(page), 2_000)).toBe(false);
    expect(api.revealSeenAt).toBe(SEEN_AT);
    // PM 기본값 3(#298 댓글): 다시 보기는 본 기록 요청을 보내지 않는다
    expect(api.callsTo(SEEN_POST)).toHaveLength(0);
  });
});

test.describe("a newcomer sees the reveal right after the first answer (12-06 11차 1)", () => {
  test("newcomer_first_entry_after_reveal_has_no_reveal_and_sends_no_seen_record", async ({
    page,
  }) => {
    const api = await installApi(page, OUTSIDER);
    await openYard(page, outsiderTree);
    expect(await appearsWithin(skipButton(page), 2_000)).toBe(false);
    await expect(endTitle(page)).toHaveCount(0);
    expect(api.callsTo(SEEN_POST)).toHaveLength(0);
  });

  test("leaving_the_first_answer_opens_the_reveal_at_once_without_the_ask_or_my_light", async ({
    page,
  }) => {
    const api = await installApi(page, OUTSIDER);
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await paper(page).fill("공개 뒤에 처음 남기는 답");
    await leaveButton(page).click();
    await expect(skipButton(page)).toBeVisible();
    await expect.poll(() => api.callsTo(SEEN_POST).length).toBe(1);
    await freeze(page);
    const seenAsk: number[] = [];
    const t = await stepUntil(page, endTitle(page), 11_000, 100, async (ms) => {
      if (
        (await askStatus(page).isVisible()) ||
        (await myLightButton(page).isVisible())
      )
        seenAsk.push(ms);
    });
    expect(t, "끝 장면").not.toBeNull();
    expect(seenAsk, "안내·내 불빛 버튼이 보인 때(ms)").toEqual([]);
    await expect(mixedEntry(page)).toBeVisible();
  });

  test("later_from_the_first_answer_reveal_returns_to_the_yard_with_the_left_toast", async ({
    page,
  }) => {
    // 시안 6-2C: 마당 + 토스트 "남겼어요"
    await installApi(page, OUTSIDER);
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await paper(page).fill("공개 뒤에 처음 남기는 답");
    await leaveButton(page).click();
    await skipButton(page).click();
    await laterButton(page).click();
    await expect(readTree(page)).toBeVisible();
    await expect(toast(page, "남겼어요")).toBeVisible();
  });

  test("after_the_first_answer_reveal_the_sheet_gets_the_replay_button_and_reentry_has_no_reveal", async ({
    page,
  }) => {
    // 시안 6-2D, 13차 8: 남기고 연출을 처음 본 뒤 버튼이 생긴다
    const api = await installApi(page, OUTSIDER);
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await expect(replayButton(page)).toHaveCount(0);
    await writeChip(page, q(0)).click();
    await paper(page).fill("공개 뒤에 처음 남기는 답");
    await leaveButton(page).click();
    await skipButton(page).click();
    await leaveEndToYard(page);
    await openReadSheet(page);
    await expect(replayButton(page)).toBeVisible();
    await reenter(page);
    expect(await appearsWithin(skipButton(page), 2_000)).toBe(false);
    expect(api.callsTo(SEEN_POST)).toHaveLength(1);
  });
});
