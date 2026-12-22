// 12-22 #691 쓰기 안내 숨김: 쓰기 시트가 닫힐 때 저장된 말풍선 목록이 빔이면 이 기기에 `seen:azit-bubble-hint`를 적고 쓰기 안내를 숨긴다.
// 명세: docs/design/flows/11-azit-diary.md "쓰기 안내 숨김 (12-22 #691)"(숨기는 때, 닫힘 네 가지, 들지 않는 것, 숨는 것, 숨긴 뒤 보이는 것,
// 바뀌는 때, 알림, 다시 보이는 때, 저장, 키를 적지 못함, 401, 움직임 줄이기, 두 탭, 같은 기기 다른 계정, 네트워크, 남의 방),
// "분기표: 내 아지트"(쓰기 안내 숨김 있음/없음 줄), 경계(#644) 표, requirements/azit.md "쓰기 안내 숨김". 시안 design/explorations/1222-azit 3절 ①.
// 가짜 API = ../azit-bubble/world.ts(내 아지트), 로그아웃·다른 계정은 ../diary/accounts.ts(../azit-tab/logout.e2e.ts와 같은 방식).
import { expect, test, type Page } from "@playwright/test";
import {
  installApi as installDiaryApi,
  type FakeApi as DiaryApi,
} from "../diary/fake-api";
import { DIARY_PATH, diaryHeading } from "../diary/helpers";
import {
  addAccounts,
  logInAsB,
  logOutFromMore,
  type Accounts,
} from "../diary/accounts";
import { received, upcoming } from "../azit-tab/fake-api";
import { AZIT_PATH, AZIT_TAB_ON } from "../azit-tab/helpers";
import { COPY, STEP_MS } from "../azit-bubble/copy";
import {
  useHiddenBubbleEdition,
  useNormalBubbleEdition,
} from "../azit-bubble/hidden-edition";
import {
  PUT_KEY,
  anyBadge,
  clickBubble,
  closeButton,
  editButton,
  expectFirstShown,
  expectShown,
  expectStays,
  field,
  freezeClock,
  liveRegionText,
  myRoom,
  openMine,
  openVisit,
  prepareMine,
  removeButton,
  saveButton,
  sheet,
  textMotion,
} from "../azit-bubble/world";
import { HINT_KEY, blockHintKeyWrite, hintValue, seedHintKey } from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const XMAS = "2026-12-25T19:00:00+09:00";
const B1 = "오늘은 뜨개 하는 날";
const B2 = "귤 까먹는 중";
const GUIDES = [COPY.keepsakeGuide, COPY.writeGuide];
const ALL = [B1, B2, "지울 말", "저장 못 한 말", ...GUIDES];
const STILL = 0.5;

/** 숨긴 뒤 기념품 목록 없음: 기념품 안내만 서 있다(돌지 않음, 흔들리지 않음) */
async function expectKeepsakeGuideAlone(
  page: Page,
  why: string,
): Promise<void> {
  await page.mouse.move(1, 1);
  await expectShown(page, ALL, COPY.keepsakeGuide, why);
  await expect(
    page.getByText(COPY.writeGuide, { exact: true }),
    `${why}: 쓰기 안내 없음`,
  ).toHaveCount(0);
  await freezeClock(page);
  await page.clock.runFor(STEP_MS * 2 + 400);
  await expectStays(page, ALL, COPY.keepsakeGuide, `${why} 8초 뒤`, 300);
  await page.clock.resume();
}

/** 빈 아지트(기념품 목록 없음)를 열고 말풍선 편집 단추로 시트를 연다 */
async function openEmptySheet(page: Page) {
  const m = await openMine(page, { bubbles: [], keepsakes: [] });
  await expectFirstShown(page, ALL, COPY.keepsakeGuide);
  await editButton(page).click();
  const s = sheet(page);
  await expect(s).toBeVisible();
  return { ...m, s };
}

// ---------------------------------------------------------------------------------------------------------------
test.describe("closing the sheet with an empty list hides the write guide (12-22 #691)", () => {
  test.beforeEach(async ({ context }) => {
    await useNormalBubbleEdition(context);
  });

  for (const how of ["close-button", "escape"] as const) {
    test(`closing_without_saving_writes_the_hide_key_and_leaves_only_the_keepsake_guide_${how}`, async ({
      page,
    }) => {
      // ① 닫기(닫기 단추·Esc). 숨는 것은 쓰기 안내 하나. 닫힌 그 화면에서 바로 바뀐다(다시 그리지 않음)
      const { s, api } = await openEmptySheet(page);
      const calls = api.calls.length;
      expect(await hintValue(page), "열기만으로는 적지 않는다").toBeNull();
      if (how === "close-button") await closeButton(s).click();
      else await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);
      await expect
        .poll(() => hintValue(page), "기기 키를 적는다")
        .not.toBeNull();
      await expectKeepsakeGuideAlone(page, "닫은 뒤");
      expect(api.calls.length, "숨김은 요청을 보내지 않는다").toBe(calls);
    });
  }

  test("saving_only_an_empty_field_closes_without_a_request_and_hides_the_write_guide", async ({
    page,
  }) => {
    // ② 빈 칸만 있는 채 저장(바뀐 것 없음이라 요청 없이 닫힘)
    const { s, api } = await openEmptySheet(page);
    await saveButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    expect(api.callsTo(PUT_KEY)).toEqual([]);
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await expectKeepsakeGuideAlone(page, "빈 칸 저장 뒤");
  });

  test("saving_zero_bubbles_successfully_hides_the_write_guide_and_still_shows_the_cleared_toast", async ({
    page,
  }) => {
    // ③ 모든 칸을 지운 뒤 저장 성공(0개 저장, "비웠어요" 토스트는 그대로)
    await openMine(page, { bubbles: ["지울 말"], keepsakes: [] });
    await expectShown(page, ALL, "지울 말");
    await editButton(page).click();
    const s = sheet(page);
    await expect(s).toBeVisible();
    await removeButton(s, 0).click();
    await saveButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(
      page.getByText(COPY.clearedToast, { exact: true }),
    ).toBeVisible();
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await expectKeepsakeGuideAlone(page, "0개 저장 뒤");
  });

  test("closing_after_a_failed_save_keeps_the_list_empty_and_hides_the_write_guide", async ({
    page,
  }) => {
    // ④ 저장 실패 뒤 닫기(저장된 목록이 그대로 빔, planner 판단)
    const { s, api } = await openEmptySheet(page);
    api.on(PUT_KEY, () => ({ status: 503, body: { error: "unavailable" } }));
    await field(s, 0).fill("저장 못 한 말");
    await saveButton(s).click();
    await expect(s.getByText(COPY.saveFailed, { exact: true })).toBeVisible();
    await closeButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await expectKeepsakeGuideAlone(page, "실패 뒤 닫기");
  });

  test("opening_the_sheet_by_pressing_the_guide_and_closing_it_empty_hides_the_same_way", async ({
    page,
  }) => {
    // "시트를 어느 길로 열었는지(안내 말풍선·말풍선 편집 단추)와 상관없다"
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    await clickBubble(page, COPY.keepsakeGuide);
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await expectKeepsakeGuideAlone(page, "안내로 연 시트를 닫은 뒤");
  });

  for (const [id, keepsakes] of [
    ["upcoming-only", [upcoming(XMAS)]],
    ["received", [received(2025)]],
  ] as const) {
    test(`with_keepsakes_closing_empty_clears_the_spot_above_me_and_keeps_the_edit_button_${id}`, async ({
      page,
    }) => {
      // 숨긴 뒤: 기념품 목록 없음이 아니면 사람 위 자리를 비운다. 말풍선 편집 단추는 있다. 멈춤 단추는 없다
      await openMine(page, { bubbles: [], keepsakes: [...keepsakes] });
      await expectShown(page, ALL, COPY.writeGuide);
      await editButton(page).click();
      await expect(sheet(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);
      await page.mouse.move(1, 1);
      await expectStays(page, ALL, null, "사람 위 비움", 600);
      await expect(editButton(page)).toHaveCount(1);
      await expect(anyBadge(page)).toHaveCount(0);
    });
  }

  test("hiding_adds_no_toast_no_sentence_and_no_announcement", async ({
    page,
  }) => {
    const { s } = await openEmptySheet(page);
    await closeButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await expectShown(page, ALL, COPY.keepsakeGuide);
    expect(
      (await liveRegionText(page)).replace(/[|\s]/g, ""),
      "알림 자리에 글이 없다",
    ).toBe("");
    await expect(
      page.getByText(COPY.clearedToast, { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText(COPY.savedToast, { exact: true })).toHaveCount(
      0,
    );
  });

  test("reduced_motion_closing_empty_also_hides_the_write_guide", async ({
    page,
  }) => {
    // 움직임 줄이기 켜짐: 쓰기 안내 글을 보지 못했어도 같은 규칙(planner 판단)
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { s } = await openEmptySheet(page);
    await closeButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => hintValue(page)).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("closing the sheet with bubbles writes nothing (12-22 #691)", () => {
  test.beforeEach(async ({ context }) => {
    await useNormalBubbleEdition(context);
  });

  test("saving_one_bubble_successfully_does_not_write_the_hide_key", async ({
    page,
  }) => {
    const { s } = await openEmptySheet(page);
    await field(s, 0).fill(B1);
    await saveButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expectShown(page, ALL, B1);
    expect(await hintValue(page)).toBeNull();
  });

  test("closing_the_sheet_over_an_existing_list_does_not_write_the_hide_key", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [B1], keepsakes: [] });
    await expectShown(page, ALL, B1);
    await editButton(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expectShown(page, ALL, B1);
    expect(await hintValue(page)).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("the hide key decides the write guide on this device (12-22 #691)", () => {
  test.beforeEach(async ({ context }) => {
    await useNormalBubbleEdition(context);
  });

  test("without_the_hide_key_the_empty_azit_plays_the_two_guides", async ({
    page,
  }) => {
    await seedHintKey(page, null);
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectFirstShown(page, ALL, COPY.keepsakeGuide);
    await freezeClock(page);
    await page.clock.runFor(STEP_MS + 400);
    await expectShown(page, ALL, COPY.writeGuide);
  });

  for (const [id, value] of [
    ["json-mark", JSON.stringify({ v: 1, seenAt: "2026-12-22T00:00:00.000Z" })],
    ["any-value", "x"],
  ] as const) {
    test(`with_the_hide_key_and_no_keepsakes_only_the_keepsake_guide_stands_still_${id}`, async ({
      page,
    }) => {
      // 값은 아무거나(있으면 숨김 있음). 기념품 안내만: 돌지 않음, 흔들리지 않음
      await seedHintKey(page, value);
      await openMine(page, { bubbles: [], keepsakes: [] });
      await expectShown(page, ALL, COPY.keepsakeGuide);
      expect(
        await textMotion(page, COPY.keepsakeGuide, 1_500),
        "흔들리지 않는다",
      ).toBeLessThan(STILL);
      await expectKeepsakeGuideAlone(page, "숨김 있음");
      await expect(editButton(page)).toHaveCount(1);
      await expect(anyBadge(page)).toHaveCount(0);
    });
  }

  test("with_the_hide_key_pressing_the_lone_keepsake_guide_does_nothing", async ({
    page,
  }) => {
    // 분기표 "빔 × 쓰기 안내 숨김 있음" 누르면: 아무 일 없음(단추가 아니다). 쓰는 길은 말풍선 편집 단추
    await seedHintKey(page, "1");
    const { api } = await openMine(page, { bubbles: [], keepsakes: [] });
    await expectShown(page, ALL, COPY.keepsakeGuide);
    await clickBubble(page, COPY.keepsakeGuide);
    await page.waitForTimeout(600);
    await expect(sheet(page), "시트가 열리지 않는다").toHaveCount(0);
    expect(api.callsTo(PUT_KEY)).toEqual([]);
    await editButton(page).click();
    await expect(sheet(page), "편집 단추는 시트를 연다").toBeVisible();
  });

  for (const [id, keepsakes] of [
    ["upcoming-only", [upcoming(XMAS)]],
    ["received", [received(2025)]],
  ] as const) {
    test(`with_the_hide_key_and_keepsakes_the_spot_above_me_is_empty_${id}`, async ({
      page,
    }) => {
      await seedHintKey(page, "1");
      await openMine(page, { bubbles: [], keepsakes: [...keepsakes] });
      await expect(page.getByRole("listitem").first()).toBeVisible();
      await expectStays(page, ALL, null, "사람 위 비움", 600);
      await expect(editButton(page)).toHaveCount(1);
      await expect(anyBadge(page)).toHaveCount(0);
    });
  }

  for (const [id, bubbles] of [
    ["one-bubble", [B1]],
    ["two-bubbles", [B1, B2]],
  ] as const) {
    test(`the_hide_key_does_not_touch_saved_bubbles_${id}`, async ({
      page,
    }) => {
      // 분기표 "하나"·"여럿": 쓰기 안내 숨김과 상관없다
      await seedHintKey(page, "1");
      await openMine(page, { bubbles: [...bubbles], keepsakes: [] });
      await expectShown(page, ALL, B1);
      if (bubbles.length > 1) {
        await freezeClock(page);
        await page.clock.runFor(STEP_MS + 400);
        await expectShown(page, ALL, B2, "여럿은 그대로 돈다");
      }
    });
  }

  test("after_hiding_saving_bubbles_then_clearing_them_again_keeps_the_write_guide_hidden", async ({
    page,
  }) => {
    // "다시 보이는 때: 이 기기에서는 다시 보이지 않는다. 말풍선을 저장했다가 다시 모두 지워도 다시 보이지 않는다"
    await seedHintKey(page, "1");
    await openMine(page, { bubbles: [], keepsakes: [] });
    await expectShown(page, ALL, COPY.keepsakeGuide);
    await editButton(page).click();
    let s = sheet(page);
    await expect(s).toBeVisible();
    await field(s, 0).fill(B1);
    await saveButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expectShown(page, ALL, B1);
    await editButton(page).click();
    s = sheet(page);
    await expect(s).toBeVisible();
    await removeButton(s, 0).click();
    await saveButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    await expectKeepsakeGuideAlone(page, "다시 모두 지운 뒤");
    await page.reload();
    await expect(myRoom(page)).toBeVisible();
    await expectKeepsakeGuideAlone(page, "새로고침 뒤에도");
  });

  test("the_hide_key_survives_a_reload", async ({ page }) => {
    const { s } = await openEmptySheet(page);
    await page.keyboard.press("Escape");
    await expect(s).toHaveCount(0);
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await page.reload();
    await expect(myRoom(page)).toBeVisible();
    await expectKeepsakeGuideAlone(page, "새로고침 뒤");
  });

  test("when_the_hide_key_cannot_be_written_the_guide_hides_on_this_screen_and_comes_back_after_redrawing", async ({
    page,
  }) => {
    // "키를 적지 못함(저장소 막힘·가득 참)": 이 화면에서는 숨긴다. 방을 새로 그리면 다시 보인다(planner 판단)
    await blockHintKeyWrite(page);
    const { s } = await openEmptySheet(page);
    await closeButton(s).click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await hintValue(page)).toBeNull();
    await expectKeepsakeGuideAlone(page, "적지 못해도 이 화면에서는 숨김");
    await page.reload();
    await expect(myRoom(page)).toBeVisible();
    await expectFirstShown(page, ALL, COPY.keepsakeGuide, "새로고침 뒤");
    await freezeClock(page);
    await page.clock.runFor(STEP_MS + 400);
    await expectShown(
      page,
      ALL,
      COPY.writeGuide,
      "다시 그리면 쓰기 안내가 다시 보인다",
    );
  });

  test("unauthorized_401_on_save_does_not_write_the_hide_key_and_goes_to_the_first_address", async ({
    page,
  }) => {
    // "`401`로 시트가 닫힘: 키를 적지 않는다. 웹 첫 주소로 간다(12절)"
    const { s, api } = await openEmptySheet(page);
    await field(s, 0).fill(B1);
    api.loggedIn = false;
    await saveButton(s).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/");
    expect(await hintValue(page)).toBeNull();
  });

  test("another_tab_hides_the_write_guide_only_after_it_redraws_the_room", async ({
    page,
    context,
  }) => {
    // 두 탭(같은 기기): 한 탭에서 숨기면 다른 탭은 방을 새로 그릴 때 숨는다. 열린 화면은 그대로
    const other = await context.newPage();
    await prepareMine(other, { bubbles: [], keepsakes: [] });
    await other.goto(AZIT_PATH);
    await expect(myRoom(other)).toBeVisible();
    await expectFirstShown(other, ALL, COPY.keepsakeGuide, "다른 탭");
    await freezeClock(other);
    await other.clock.runFor(STEP_MS + 400);
    await expectShown(other, ALL, COPY.writeGuide, "다른 탭은 쓰기 안내까지");
    const { s } = await openEmptySheet(page);
    await page.keyboard.press("Escape");
    await expect(s).toHaveCount(0);
    await expect.poll(() => hintValue(page)).not.toBeNull();
    await expectStays(
      other,
      ALL,
      COPY.writeGuide,
      "열린 다른 탭은 그대로",
      600,
    );
    await other.clock.resume();
    await other.reload();
    await expect(myRoom(other)).toBeVisible();
    await expectKeepsakeGuideAlone(other, "다른 탭을 새로 그린 뒤");
  });

  test("the_visited_room_ignores_the_hide_key", async ({ page }) => {
    // 남의 방: 상관없다(안내 말풍선이 없다). 말풍선 여럿은 그대로 돈다
    await seedHintKey(page, "1");
    await openVisit(page, ["가람의 첫 말", "겨울엔 붕어빵"]);
    await expectShown(
      page,
      ["가람의 첫 말", "겨울엔 붕어빵", ...GUIDES],
      "가람의 첫 말",
    );
    await expect(page.getByText(COPY.writeGuide, { exact: true })).toHaveCount(
      0,
    );
  });
});

test("hidden_edition_never_writes_the_hide_key", async ({ page }) => {
  // 숨김 판: 쓰기 시트가 없어 생기지 않는다. 키를 적지 않는다(읽지 않음은 화면으로 볼 수 없다). 보통 판 도우미와 함께 쓰지 않는다
  await useHiddenBubbleEdition(page);
  await openMine(page, { bubbles: [], keepsakes: [] });
  await expectShown(page, ALL, COPY.keepsakeGuide);
  await expect(editButton(page)).toHaveCount(0);
  expect(await hintValue(page)).toBeNull();
});

// ---------------------------------------------------------------------------------------------------------------
test.describe("logout clears the hide key (12-22 #691)", () => {
  async function setUpAccounts(
    page: Page,
  ): Promise<{ api: DiaryApi; acc: Accounts }> {
    const api = await installDiaryApi(page, { loggedIn: true, seasons: [] });
    const acc: Accounts = { who: "A", bDiaryCalls: 0 };
    addAccounts(api, acc);
    api.on("GET /me/azit", () =>
      acc.who === null
        ? undefined
        : {
            status: 200,
            body: {
              nickname: acc.who === "A" ? "털실" : "솔방울",
              icon: null,
              keepsakes: [],
              bubbles: [],
            },
          },
    );
    return { api, acc };
  }

  test("logout_removes_the_hide_key_and_the_next_account_on_this_device_sees_the_write_guide", async ({
    page,
    context,
  }) => {
    test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책): 아지트 탭이 없다");
    await useNormalBubbleEdition(context);
    const { acc } = await setUpAccounts(page);
    await page.goto(DIARY_PATH);
    await expect(diaryHeading(page)).toBeVisible();
    await page.evaluate(
      ([k, shelf]) => {
        localStorage.setItem(k, "1");
        localStorage.setItem(
          shelf,
          JSON.stringify({ v: 1, seenAt: new Date().toISOString() }),
        );
      },
      [HINT_KEY, "seen:furniture-bookshelf"] as const,
    );
    await logOutFromMore(page);
    await expect.poll(() => hintValue(page), "로그아웃 때 지운다").toBeNull();
    await logInAsB(page, acc);
    await page.evaluate(
      (shelf) =>
        localStorage.setItem(
          shelf,
          JSON.stringify({ v: 1, seenAt: new Date().toISOString() }),
        ),
      "seen:furniture-bookshelf",
    );
    await page.goto(AZIT_PATH);
    await expect(myRoom(page)).toBeVisible();
    await expect(
      page.getByText(COPY.writeGuide, { exact: true }),
      "다음 계정은 쓰기 안내를 본다",
    ).toBeVisible({ timeout: 8_000 });
  });
});
