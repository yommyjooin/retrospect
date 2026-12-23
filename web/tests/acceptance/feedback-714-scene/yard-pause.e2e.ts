// #714 16b: 살아 있는 마당의 멈춤 단추(WCAG 2.2.2). PM 판단 Q7-714n A(flows 07 "❓Q7-714n" A: 사건·눈을 함께 멈춘다,
// 다시 누를 때까지 그 방문 동안, 48px, 자리는 designer). 이름(대표 12-23 "마당 pause 버튼은 "정지" "재생" 으로"):
// 움직일 때 "정지", 멈춘 뒤 "재생". 이름이 바뀌는 방식이라 aria-pressed는 쓰지 않는다(PM 12-22·12-23).
// 단추는 역할·이름으로 찾는다(자리는 보지 않는다). 시간은 페이지 시계로만 옮긴다. 구현 코드를 보지 않았다.
import { expect, test } from "@playwright/test";
import {
  LIVING,
  PAUSE_NAME,
  PLAY_NAME,
  livingHashes,
  pauseButton,
  playButton,
  runUntilVisible,
  shot,
  untilLivingChanges,
  viewportClip,
} from "./helpers";
import { BIG, openYardFrozen } from "./yard";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });
test.describe.configure({ timeout: 180_000 });

const WATCH_MS = 45_000;
/** 첫 진입 안내·반짝 점이 끝난 뒤 */
const SETTLED = 8_000;

test("the_after_reveal_yard_has_a_stop_button_at_least_48px_without_aria_pressed", async ({ page }) => {
  await openYardFrozen(page, BIG);
  await runUntilVisible(page, pauseButton(page));
  await expect(pauseButton(page)).toHaveCount(1);
  await expect(playButton(page)).toHaveCount(0);
  const b = await pauseButton(page).boundingBox();
  if (!b) throw new Error("정지 단추 상자가 없다");
  expect(b.width, "누르는 폭").toBeGreaterThanOrEqual(48);
  expect(b.height, "누르는 높이").toBeGreaterThanOrEqual(48);
  expect(await pauseButton(page).getAttribute("aria-pressed"), "이름이 바뀌는 방식: aria-pressed 없음").toBeNull();
});

test("pressing_stop_holds_the_living_yard_and_the_name_becomes_play", async ({ page }) => {
  await openYardFrozen(page, BIG);
  const clip = await viewportClip(page);
  expect(await untilLivingChanges(page, clip, WATCH_MS), "누르기 전에는 바뀐다").not.toBeNull();
  await pauseButton(page).click();
  await expect(playButton(page)).toHaveCount(1);
  await expect(pauseButton(page)).toHaveCount(0);
  expect(await playButton(page).getAttribute("aria-pressed")).toBeNull();
  await page.clock.runFor(500);
  const hashes = await livingHashes(page, clip, WATCH_MS, 500);
  expect(new Set(hashes).size, `멈춘 동안 ${LIVING} 그림이 같다`).toBe(1);
});

test("while_stopped_two_measured_pictures_of_the_whole_yard_are_the_same", async ({ page }) => {
  // Q7-714n A "사건·눈을 함께 멈춘다". 브리핑 "누르면 움직임이 멈추고(두 번 잰 그림이 같음)": 마당 화면 전체를 잰다(README 모호한 점 L5)
  await openYardFrozen(page, BIG);
  await page.clock.runFor(SETTLED);
  await pauseButton(page).click();
  await expect(playButton(page)).toHaveCount(1);
  await page.mouse.move(1, 1);
  await page.clock.runFor(1_000);
  const clip = await viewportClip(page);
  const a = await shot(page, clip, "", { scale: "css" });
  await page.clock.runFor(7_000);
  const b = await shot(page, clip, "", { scale: "css" });
  await page.clock.runFor(16_000);
  const c = await shot(page, clip, "", { scale: "css" });
  expect(b, "멈춘 뒤 1초와 8초").toBe(a);
  expect(c, "멈춘 뒤 1초와 24초").toBe(a);
});

test("pressing_play_resumes_the_living_yard_and_the_name_returns_to_stop", async ({ page }) => {
  await openYardFrozen(page, BIG);
  await pauseButton(page).click();
  await expect(playButton(page)).toHaveCount(1);
  await page.clock.runFor(SETTLED);
  await playButton(page).click();
  await expect(pauseButton(page)).toHaveCount(1);
  await expect(playButton(page)).toHaveCount(0);
  const clip = await viewportClip(page);
  expect(await untilLivingChanges(page, clip, WATCH_MS), "다시 누르면 이어진다").not.toBeNull();
});

test("the_stop_button_works_from_the_keyboard_and_keeps_focus_when_its_name_changes", async ({ page }) => {
  await openYardFrozen(page, BIG);
  await pauseButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(playButton(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(pauseButton(page)).toBeFocused();
});

test("the_stop_lasts_for_the_visit_and_a_new_visit_moves_again", async ({ page }) => {
  // "다시 누를 때까지(그 방문 동안)": 새로 열면 움직인다
  await openYardFrozen(page, BIG);
  await pauseButton(page).click();
  await expect(playButton(page)).toHaveCount(1);
  await page.reload();
  await runUntilVisible(page, pauseButton(page));
  await expect(playButton(page)).toHaveCount(0);
  const clip = await viewportClip(page);
  expect(await untilLivingChanges(page, clip, WATCH_MS), `새 방문은 움직인다(${PAUSE_NAME}/${PLAY_NAME})`).not.toBeNull();
});
