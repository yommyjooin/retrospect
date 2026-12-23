// 12-22 #691 내 아지트 안내 말풍선의 한 번 재생, 멈춤 단추가 보이는 조건, 도구 알약 크기, 말풍선 글 가운데 정렬.
// 명세: docs/design/flows/11-azit-diary.md "안내 말풍선의 한 번 재생 (12-22 #691)"(시간표, "들어올 때" 경계표, 시험 문장
// "나타난 뒤 5초 시점과 10초 시점의 글과 위치가 같다"), "분기표: 내 아지트"(12-22 줄), "말풍선 단추 자리 (12-21 #644)"·"멈춤 (#593)"의
// 12-22 보이는 조건, 크기 줄(도구 알약 36/48, 그림자 없음), "말풍선(내 아지트)" 글 정렬. requirements/azit.md 12-22 줄. 대표 원문 flows 16-B Q11-691a.
// 시계: 글 바뀜(4초)은 가짜 시계(page.clock)로 잰다. 흔들림(2.4초 주기 2번)은 CSS 애니메이션일 수 있어 가짜 시계와 실제 시간을 함께 넘긴다
// (README "테스트 방식"). 가짜 API = ../azit-bubble/world.ts(→ ../azit-tab/fake-api.ts).
import { expect, test } from "@playwright/test";
import { received, upcoming } from "../azit-tab/fake-api";
import { AZIT_TAB_ON, tabLink } from "../azit-tab/helpers";
import { COPY, STEP_MS } from "../azit-bubble/copy";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import {
  addButton,
  anyBadge,
  editButton,
  expectFirstShown,
  expectShown,
  expectStays,
  field,
  freezeClock,
  myRoom,
  openMine,
  openVisit,
  pauseBadge,
  prepareMine,
  saveButton,
  sheet,
  shownTexts,
  textMotion,
} from "../azit-bubble/world";
import {
  centerProblem,
  runFromAppearance,
  seedHintKey,
  shadowsIn,
  sinceAppearance,
  snapshot,
  staysEachStep,
  visibleFaceHeight,
  waitRealUntil,
  watchAppearance,
  watchAppearanceFromStart,
} from "./world";
import { LOADING_SEEN, LOADING_SPOKEN, spokenHas, visibleTextsMatching } from "../feedback-714/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ context }) => {
  await useNormalBubbleEdition(context);
});

const XMAS = "2026-12-25T19:00:00+09:00";
const B1 = "오늘은 뜨개 하는 날";
const B2 = "귤 까먹는 중";
const B3 = "놀러 와 줘서 고마워";
const GUIDES = [COPY.keepsakeGuide, COPY.writeGuide];
const ALL = [B1, B2, B3, ...GUIDES];

/** 흔들린다고 보는 세로 폭(px, 시안 3px) / 서 있다고 보는 폭 */
const MOVING = 1;
const STILL = 0.5;

// ---------------------------------------------------------------------------------------------------------------
test.describe("guide bubble plays once (12-22 #691 Q11-691a A)", () => {
  test("two_guides_show_the_keepsake_guide_until_4s_then_change_once_to_the_write_guide_and_never_back", async ({
    page,
  }) => {
    // 시간표: 0초 기념품 안내, 4.0–4.3초 쓰기 안내로 바뀜, 4.8초 뒤 쓰기 안내에 서 있다(다시 바뀌지 않는다)
    await prepareMine(page, { bubbles: [], keepsakes: [] });
    await watchAppearanceFromStart(page, COPY.keepsakeGuide);
    // 지켜보기가 그리기마다 배치를 재서 글꼴 요청이 load 전에 나간다. load(글꼴)까지 기다리면 4초가 지난다. 방 그림으로 기다린다
    await page.goto("/azit", { waitUntil: "commit" });
    await expect(myRoom(page)).toBeVisible();
    await expectFirstShown(page, ALL, COPY.keepsakeGuide, "0초");
    await freezeClock(page);
    // 0초 = 브라우저가 적은 나타난 때. 시험이 알아채고 멈춘 때가 아니다(느린 WebKit에서 그 틈이 0.4초를 넘었다, PR #720 CI)
    await runFromAppearance(page, COPY.keepsakeGuide, 3_600);
    await expectStays(page, ALL, COPY.keepsakeGuide, "4초 전", 300);
    await page.clock.runFor(800);
    await expectShown(page, ALL, COPY.writeGuide, "4초 뒤");
    for (const n of [1, 2, 3, 4]) {
      await page.clock.runFor(STEP_MS);
      await expectStays(page, ALL, COPY.writeGuide, `바뀐 뒤 ${n * 4}초`, 300);
    }
  });

  for (const [id, keepsakes, first] of [
    ["two-guides", [], COPY.keepsakeGuide],
    ["write-guide-only-received", [received(2025)], COPY.writeGuide],
    ["write-guide-only-upcoming", [upcoming(XMAS)], COPY.writeGuide],
  ] as const) {
    test(`guide_text_and_position_are_the_same_at_5s_and_10s_after_it_appears_${id}`, async ({
      page,
    }) => {
      // 명세 시험 문장: "나타난 뒤 5초 시점과 10초 시점의 글과 위치가 같다". 모든 움직임이 5초 전에 끝난다
      await openMine(page, { bubbles: [], keepsakes: [...keepsakes] });
      await expectFirstShown(page, ALL, first, "0초");
      const t0 = Date.now();
      await freezeClock(page);
      await page.clock.runFor(5_000);
      await waitRealUntil(t0 + 5_000);
      const at5 = await snapshot(page, ALL);
      await page.clock.runFor(5_000);
      await waitRealUntil(t0 + 10_000);
      const at10 = await snapshot(page, ALL);
      expect(at5.texts, "5초: 쓰기 안내에 서 있다").toEqual([COPY.writeGuide]);
      expect(at10.texts, "10초: 같은 글").toEqual([COPY.writeGuide]);
      expect(at5.range, "5초: 흔들림이 끝났다").toBeLessThan(STILL);
      expect(at10.range, "10초: 서 있다").toBeLessThan(STILL);
      expect(Math.abs(at10.y - at5.y), "5초와 10초의 세로 자리").toBeLessThan(
        STILL,
      );
      expect(Math.abs(at10.x - at5.x), "5초와 10초의 가로 자리").toBeLessThan(
        STILL,
      );
    });
  }

  test("the_guide_bobs_while_it_plays", async ({ page }) => {
    // 0초 흔들림 시작. 2.4초 주기 위아래 3px. 나타난 뒤 2초 안을 잰다(가짜 시계는 멈추지 않는다)
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expectFirstShown(page, ALL, COPY.writeGuide);
    expect(
      await textMotion(page, COPY.writeGuide, 2_000),
      "한 번 재생 동안 흔들린다",
    ).toBeGreaterThanOrEqual(MOVING);
  });

  test("the_bob_stops_at_its_rest_position_where_reduced_motion_shows_the_same_guide", async ({
    page,
    context,
  }) => {
    // "흔들림은 2번째 주기 끝에서 선다. 주기 중간에서 끊지 않는다"(제자리 = 흔들림 0px 자리). 움직임 줄이기 화면의 같은 안내 자리와 비교한다
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    await expectFirstShown(page, ALL, COPY.writeGuide);
    const t0 = Date.now();
    await freezeClock(page);
    await page.clock.runFor(5_000);
    await waitRealUntil(t0 + 5_200);
    const played = await snapshot(page, ALL);
    const still = await context.newPage();
    await still.emulateMedia({ reducedMotion: "reduce" });
    await openMine(still, { bubbles: [], keepsakes: [received(2025)] });
    await expectShown(still, ALL, COPY.writeGuide);
    const rest = await snapshot(still, ALL);
    expect(played.texts).toEqual([COPY.writeGuide]);
    expect(played.range, "재생 뒤 서 있다").toBeLessThan(STILL);
    expect(
      Math.abs(played.y - rest.y),
      "선 자리 = 흔들림 0px 자리",
    ).toBeLessThan(STILL);
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('when the guide plays (12-22 #691 "들어올 때")', () => {
  for (const id of ["reload", "tab-away-and-back", "back"] as const) {
    test(`redrawing_the_room_plays_the_guide_again_from_the_keepsake_guide_${id}`, async ({
      page,
    }) => {
      test.skip(
        id !== "reload" && !AZIT_TAB_ON,
        "AZIT_TAB_ON 꺼짐: 아지트 탭이 없다",
      );
      await openMine(page, { bubbles: [], keepsakes: [] });
      await expectFirstShown(page, ALL, COPY.keepsakeGuide);
      await freezeClock(page);
      await page.clock.runFor(STEP_MS + 400);
      await expectShown(page, ALL, COPY.writeGuide, "한 번 재생 끝");
      await page.clock.resume();
      if (id === "reload") await page.reload();
      else {
        await tabLink(page, "더보기").click();
        await expect.poll(() => new URL(page.url()).pathname).toBe("/more");
        if (id === "back") await page.goBack();
        else await tabLink(page, "아지트").click();
      }
      await expect(myRoom(page)).toBeVisible();
      await expectFirstShown(
        page,
        ALL,
        COPY.keepsakeGuide,
        "다시 그린 뒤 처음부터",
      );
      await freezeClock(page);
      await page.clock.runFor(STEP_MS + 400);
      await expectShown(page, ALL, COPY.writeGuide, "다시 한 번 바뀐다");
    });
  }

  test("pressing_the_azit_tab_again_does_not_replay_the_guide", async ({
    page,
  }) => {
    test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐: 아지트 탭이 없다");
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    await freezeClock(page);
    await page.clock.runFor(STEP_MS + 400);
    await expectShown(page, ALL, COPY.writeGuide, "한 번 재생 끝");
    await tabLink(page, "아지트").click();
    await expectStays(page, ALL, COPY.writeGuide, "같은 탭 다시 누름 뒤", 600);
    await staysEachStep(page, ALL, COPY.writeGuide, "다시 누른 뒤");
  });

  test("the_play_starts_when_the_guide_appears_after_loading_not_when_the_room_opens", async ({
    page,
  }) => {
    // "안 보이는 동안 시간을 쓰지 않는다": 불러오는 동안(사람 위 자리 비움) 흐른 시간은 재생에 들지 않는다
    const { api } = await prepareMine(page, { bubbles: [], keepsakes: [] });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const base = api.overrides.get("GET /me/azit");
    let asked = 0;
    api.on("GET /me/azit", async (call, a) => {
      asked += 1;
      await gate;
      return base?.(call, a);
    });
    await page.goto("/azit");
    await expect(myRoom(page)).toBeVisible();
    // #714 R1: 보이는 글은 없다. 방 요청(GET /me/azit)이 붙잡힌 것과 화면 읽기 "불러오는 중"으로 기다린다
    await expect.poll(() => asked, { message: "GET /me/azit 붙잡음" }).toBeGreaterThan(0);
    await expect.poll(() => spokenHas(page, LOADING_SPOKEN), { message: "불러오는 중(화면 읽기)" }).toBe(true);
    expect(await visibleTextsMatching(page, LOADING_SEEN), "보이는 불러오기 글 없음").toEqual([]);
    await page.clock.runFor(3_500);
    await expectStays(page, ALL, null, "불러오는 중", 300);
    // 기준점은 브라우저가 적은 나타난 때다. 시험이 늦게 알아챈 때가 아니다(느린 러너에서 4초 전 창이 4초를 넘었다, CI #708)
    await watchAppearance(page, COPY.keepsakeGuide);
    release();
    await expectFirstShown(page, ALL, COPY.keepsakeGuide, "나타난 때가 0초");
    await expect
      .poll(() => sinceAppearance(page, COPY.keepsakeGuide), {
        message: "브라우저가 보인 때를 적었다",
      })
      .not.toBeNull();
    await freezeClock(page);
    const since = await sinceAppearance(page, COPY.keepsakeGuide);
    if (since === null) throw new Error("나타난 때를 적지 못했다");
    expect(since, "시계를 멈춘 때가 나타난 뒤 3.6초 안").toBeLessThan(3_600);
    await page.clock.runFor(3_600 - since);
    await expectStays(page, ALL, COPY.keepsakeGuide, "나타난 뒤 4초 전", 300);
    await page.clock.runFor(800);
    await expectShown(page, ALL, COPY.writeGuide, "나타난 뒤 4초");
  });

  test("with_slow_fonts_the_guide_shows_the_keepsake_guide_as_soon_as_the_room_is_ready_and_counts_from_there", async ({
    page,
  }) => {
    // "0초 = 나타난 때": 글꼴 파일이 늦어도 말풍선을 글꼴 준비 뒤로 미루지 않는다(12-22 #691 QA 반려).
    // 글꼴 요청을 2.5초 늦춘다. 기념품 안내는 글꼴이 오기 전에 보여야 하고, 4초는 그때부터 센다
    const FONT_DELAY_MS = 2_500;
    let fontRequests = 0;
    let fontsServed = false;
    await page.route(/\.woff2?(\?.*)?$/, async (route) => {
      fontRequests += 1;
      await new Promise((r) => setTimeout(r, FONT_DELAY_MS));
      fontsServed = true;
      await route.continue();
    });
    await prepareMine(page, { bubbles: [], keepsakes: [] });
    await watchAppearanceFromStart(page, COPY.keepsakeGuide);
    // 지켜보기가 그리기마다 배치를 재서 글꼴 요청이 load 전에 나간다. load(글꼴)까지 기다리면 4초가 지난다. 방 그림으로 기다린다
    await page.goto("/azit", { waitUntil: "commit" });
    await expect(myRoom(page)).toBeVisible();
    await expectFirstShown(page, ALL, COPY.keepsakeGuide, "글꼴이 오기 전");
    expect(fontsServed, "글꼴이 아직 오지 않은 때 보였다").toBe(false);
    await freezeClock(page);
    await runFromAppearance(page, COPY.keepsakeGuide, 3_600);
    await expectStays(page, ALL, COPY.keepsakeGuide, "나타난 뒤 4초 전", 300);
    await page.clock.runFor(800);
    await expectShown(page, ALL, COPY.writeGuide, "나타난 뒤 4초");
    await page.clock.resume();
    expect(
      fontRequests,
      "이 시험은 글꼴 요청이 있어야 뜻이 있다",
    ).toBeGreaterThan(0);
  });

  test("hovering_the_guide_mid_play_holds_the_text_change_but_the_bob_still_ends_and_leaving_continues", async ({
    page,
  }) => {
    // "재생 중 마우스가 말풍선 위(잠깐 멈춤)": 글 바뀜 시간을 세지 않는다. 흔들림은 그대로 2번 뒤 선다. 나가면 남은 시간 뒤 쓰기 안내
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    const t0 = Date.now();
    await freezeClock(page);
    const [shown] = await shownTexts(page, [COPY.keepsakeGuide]);
    if (!shown) throw new Error("기념품 안내가 보이지 않는다");
    await page.mouse.move(
      shown.box.x + shown.box.width / 2,
      shown.box.y + shown.box.height / 2,
    );
    await page.clock.runFor(8_000);
    await waitRealUntil(t0 + 5_200);
    const held = await snapshot(page, ALL, 600);
    expect(held.texts, "마우스가 있는 동안 기념품 안내").toEqual([
      COPY.keepsakeGuide,
    ]);
    expect(
      held.range,
      "흔들림은 잠깐 멈춤과 상관없이 2번 뒤 선다",
    ).toBeLessThan(STILL);
    await page.mouse.move(1, 1);
    await page.clock.runFor(STEP_MS + 400);
    await expectShown(page, ALL, COPY.writeGuide, "나간 뒤 남은 시간");
  });

  test("opening_the_sheet_mid_play_and_closing_it_empty_does_not_bring_the_guide_back", async ({
    page,
  }) => {
    // "재생 중 쓰기 시트가 열림": 시트 멈춤, 닫으면 쓰기 안내 숨김이 있음(목록 빔) → 기념품 목록 없음이면 기념품 안내만 서 있다
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    await editButton(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await page.mouse.move(1, 1);
    await expectShown(page, ALL, COPY.keepsakeGuide, "닫은 뒤");
    await freezeClock(page);
    await staysEachStep(
      page,
      ALL,
      COPY.keepsakeGuide,
      "다시 재생하지 않는다",
      3,
    );
    expect(
      await textMotion(page, COPY.keepsakeGuide, 1_200),
      "흔들리지 않는다",
    ).toBeLessThan(STILL);
  });

  test("turning_reduced_motion_on_mid_play_stands_on_the_shown_text_and_stops_the_bob", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    await page.emulateMedia({ reducedMotion: "reduce" });
    // 화면이 바뀐 설정을 받은 뒤에 시계를 넘긴다: 흔들림이 멎은 것을 먼저 본다(브라우저는 다음 그리기 때 바뀜을 알린다)
    await expect
      .poll(() => textMotion(page, COPY.keepsakeGuide, 600), {
        message: "흔들림이 멎는다",
      })
      .toBeLessThan(STILL);
    await freezeClock(page);
    await staysEachStep(page, ALL, COPY.keepsakeGuide, "켜진 뒤 그 글에 선다");
  });

  test("turning_reduced_motion_off_while_viewing_does_not_replay_the_guide", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectShown(page, ALL, COPY.keepsakeGuide);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await freezeClock(page);
    await staysEachStep(
      page,
      ALL,
      COPY.keepsakeGuide,
      "꺼져도 지금 글에 서 있다",
    );
    expect(
      await textMotion(page, COPY.keepsakeGuide, 1_200),
      "흔들림이 새로 시작되지 않는다",
    ).toBeLessThan(STILL);
    await expect(anyBadge(page)).toHaveCount(0);
  });
});

test.describe("guide bubble with reduced motion (12-22 #691)", () => {
  test.use({ reducedMotion: "reduce" });

  for (const [id, keepsakes, stand] of [
    ["two-guides", [], COPY.keepsakeGuide],
    ["write-guide-only", [received(2025)], COPY.writeGuide],
  ] as const) {
    test(`reduced_motion_the_guide_does_not_play_and_stands_on_its_first_text_${id}`, async ({
      page,
    }) => {
      await openMine(page, { bubbles: [], keepsakes: [...keepsakes] });
      await expectShown(page, ALL, stand);
      expect(
        await textMotion(page, stand, 1_500),
        "흔들리지 않는다",
      ).toBeLessThan(STILL);
      await freezeClock(page);
      await staysEachStep(page, ALL, stand, "움직임 줄이기");
      await expect(anyBadge(page)).toHaveCount(0);
    });
  }
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("pause button shows only for two or more saved bubbles (12-22 #691)", () => {
  for (const [id, bubbles, keepsakes, hint, first] of [
    ["two-guides", [], [], false, COPY.keepsakeGuide],
    ["write-guide-only", [], [received(2025)], false, COPY.writeGuide],
    ["hint-hidden-keepsake-guide-alone", [], [], true, COPY.keepsakeGuide],
    ["hint-hidden-empty-spot", [], [received(2025)], true, null],
    ["one-bubble", [B1], [], false, B1],
  ] as const) {
    test(`pause_button_is_absent_and_the_edit_button_stays_${id}`, async ({
      page,
    }) => {
      if (hint) await seedHintKey(page, "1");
      await openMine(page, {
        bubbles: [...bubbles],
        keepsakes: [...keepsakes],
      });
      if (first === null) {
        await expect(page.getByRole("listitem").first()).toBeVisible();
        await expectStays(page, ALL, null, "사람 위 비움", 600);
      } else await expectShown(page, ALL, first);
      await expect(editButton(page)).toHaveCount(1);
      await expect(anyBadge(page), "멈춤 단추는 목록 여럿일 때만").toHaveCount(
        0,
      );
    });
  }

  for (const [id, bubbles, hint] of [
    ["two-bubbles", [B1, B2], false],
    ["three-bubbles", [B1, B2, B3], false],
    ["three-bubbles-with-hint-hidden", [B1, B2, B3], true],
  ] as const) {
    test(`pause_button_is_shown_for_two_or_more_saved_bubbles_${id}`, async ({
      page,
    }) => {
      if (hint) await seedHintKey(page, "1");
      await openMine(page, { bubbles: [...bubbles], keepsakes: [] });
      await expectShown(page, ALL, B1);
      await expect(pauseBadge(page)).toHaveCount(1);
      await expect(editButton(page)).toHaveCount(1);
    });
  }

  test("saving_two_bubbles_in_an_empty_azit_brings_the_pause_button_on_the_same_screen", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    await expect(anyBadge(page)).toHaveCount(0);
    await editButton(page).click();
    const s = sheet(page);
    await expect(s).toBeVisible();
    await field(s, 0).fill(B1);
    await addButton(s).click();
    await field(s, 1).fill(B2);
    await saveButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expectShown(page, ALL, B1);
    await expect(pauseBadge(page), "여럿이 되면 멈춤 단추").toHaveCount(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("tool pills (12-22 #691, system.md 5-1)", () => {
  test("edit_and_pause_buttons_show_a_36px_pill_inside_a_48px_press_area_without_shadow", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [B1, B2, B3], keepsakes: [] });
    await expectShown(page, ALL, B1);
    await page.mouse.move(1, 1);
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    for (const [b, what] of [
      [editButton(page), "말풍선 편집"],
      [pauseBadge(page), "정지"],
    ] as const) {
      const box = await b.boundingBox();
      if (!box) throw new Error(`${what} 상자가 없다`);
      expect(
        box.height,
        `${what} 누르는 영역 높이 48 이상`,
      ).toBeGreaterThanOrEqual(47.5);
      expect(
        box.width,
        `${what} 누르는 영역 너비 48 이상`,
      ).toBeGreaterThanOrEqual(47.5);
      const face = await visibleFaceHeight(b);
      expect(face, `${what} 보이는 면(배경·테두리)`).not.toBeNull();
      expect(
        Math.abs((face ?? 0) - 36),
        `${what} 보이는 높이 36(지금 ${face})`,
      ).toBeLessThanOrEqual(1);
      expect(await shadowsIn(b), `${what} 그림자 없음`).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe('bubble text is centered (12-22 designer "예")', () => {
  const LONG = "눈 오는 날엔 붕어빵이랑 군고구마";

  for (const [id, bubbles, keepsakes, text] of [
    ["my-one-line-bubble", [B2], [], B2],
    ["my-long-bubble", [LONG], [], LONG],
    ["write-guide", [], [received(2025)], COPY.writeGuide],
    ["keepsake-guide", [], [], COPY.keepsakeGuide],
  ] as const) {
    test(`my_azit_bubble_text_is_centered_horizontally_and_vertically_${id}`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openMine(page, {
        bubbles: [...bubbles],
        keepsakes: [...keepsakes],
      });
      await expectShown(page, [...ALL, LONG], text);
      expect(await centerProblem(page, text)).toBe("ok");
    });
  }

  test("visited_azit_bubble_text_is_centered_horizontally_and_vertically", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openVisit(page, [LONG]);
    await expectShown(page, [LONG], LONG);
    expect(await centerProblem(page, LONG)).toBe("ok");
  });
});
