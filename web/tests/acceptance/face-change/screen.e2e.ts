// 프로필 수정 화면(#487, 12-17 대표 결정): 머리·두 영역의 모양(4가지 조합 중 고칠 것 있음 셋),
// 12-21 #644 C1: 얼굴 시트 한 장(고르기 단계 → 확인 단계, flows 12 "프로필 수정 C1"·화면 순서 3·스크린리더 "얼굴 시트"), 얼굴 성공 뒤 머묾/더보기, 두 항목을 잇달아 고치기.
// 명세: flows 12-more.md "프로필 수정 화면 순서" 1–6, "두 항목을 잇달아 고치기", "경계 상황"(닉네임을 적은 채 얼굴을 먼저 바꿈),
// "스크린리더", 계약 answers GET /me/profile·POST /me/icon-candidates·PUT /me/icon(커밋 9a0d6cf), 문구 face-change-copy.md 1·2·4·5·6절.
import { expect, test, type Page } from "@playwright/test";
import { findSmallTouchTargets } from "../../e2e/principles";
import { escapeRe, lookWordsUpToOutfit } from "../flow-01/helpers";
import { batch, candidate, installProfileApi, ME, OLD_ICON } from "./fake-api";
import {
  anyProfileEntry,
  backButton,
  backToPickButton,
  confirmFace,
  confirmTitle,
  COPY,
  currentFaceImg,
  exactly,
  expectDrawnFrom,
  expectFaceLocked,
  expectFaceOpen,
  expectNewFace,
  expectNicknameLocked,
  expectNicknameOpen,
  expectNoMoreCalls,
  faceButton,
  findBigFace,
  lockedLines,
  MORE_PATH,
  newFaceImg,
  nicknameButton,
  nicknameField,
  onceLines,
  openProfileEdit,
  oldStopFaceButton,
  otherFaceButton,
  pathname,
  pickTitle,
  profileLink,
  profileTitle,
  PROFILE_PATH,
  sendNickname,
  sheet,
  sheetCancel,
  sheetClose,
  sheetConfirm,
  startFaceChoosing,
  statusWith,
  submitFaceButton,
  tapOutside,
  toFaceSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FIRST = candidate(0, 0);
const SECOND = candidate(0, 1);
const undoButton = (p: Page) =>
  p.getByRole("button", { name: COPY.undo, exact: true });

test.describe("profile edit screen", () => {
  test("both_changeable_shows_title_back_face_button_and_nickname_field_without_the_nickname_button", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await expect(profileTitle(page)).toBeVisible();
    await expect(backButton(page)).toBeVisible();
    await expectFaceOpen(page, OLD_ICON);
    await expectNicknameOpen(page, ME);
    // 12-17 #542: 칸에 지금 닉네임이 차 있으니 처음에는 "닉네임 바꾸기"가 없다(꺼진 버튼으로도 두지 않는다)
    await expect(nicknameButton(page)).toHaveCount(0);
    await expect(onceLines(page)).toHaveCount(2);
    await expect(lockedLines(page)).toHaveCount(0);
  });

  test("face_only_changeable_shows_the_face_button_and_the_nickname_as_locked_text", async ({
    page,
  }) => {
    await openProfileEdit(page, { nicknameTickets: 0 });
    await expectFaceOpen(page);
    await expectNicknameLocked(page, ME);
    await expect(onceLines(page)).toHaveCount(1);
    await expect(lockedLines(page)).toHaveCount(1);
  });

  test("nickname_only_changeable_shows_the_field_and_the_face_as_locked", async ({
    page,
  }) => {
    await openProfileEdit(page, { iconTickets: 0 });
    await expectFaceLocked(page, OLD_ICON);
    await expectNicknameOpen(page, ME);
    await expect(onceLines(page)).toHaveCount(1);
    await expect(lockedLines(page)).toHaveCount(1);
  });

  test("locked_face_picture_is_an_image_not_a_button_and_pressing_it_does_nothing", async ({
    page,
  }) => {
    const api = await openProfileEdit(page, { iconTickets: 0 });
    await expectFaceLocked(page, OLD_ICON);
    await currentFaceImg(page).click();
    await expect(submitFaceButton(page)).toHaveCount(0);
    await expect(otherFaceButton(page)).toHaveCount(0);
    await expect(faceButton(page)).toHaveCount(0);
    await expectNoMoreCalls(page, api, "POST /me/icon-candidates", 0, 800);
  });

  test("face_button_is_named_only_change_face_by_aria_label_without_visible_text_or_face_parts", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await expect(faceButton(page)).toHaveAccessibleName(
      exactly(COPY.faceButton),
    );
    await expect(faceButton(page)).toHaveAttribute(
      "aria-label",
      COPY.faceButton,
    );
    expect((await faceButton(page).innerText()).trim()).toBe("");
    // 그림과 배지는 aria-hidden: 버튼 안에 이름 있는 그림이 없고, 지금 얼굴의 부위 설명을 읽지 않는다
    await expect(faceButton(page).getByRole("img")).toHaveCount(0);
    await expect(faceButton(page)).not.toHaveAccessibleName(
      new RegExp(escapeRe(lookWordsUpToOutfit(OLD_ICON))),
    );
    // 따로 있던 글자 버튼이 없다: 이름에 "얼굴 바꾸기"가 든 버튼은 하나
    await expect(page.getByRole("button", { name: /얼굴 바꾸기/ })).toHaveCount(
      1,
    );
  });

  test("face_button_draws_the_current_face_inside_it", async ({ page }) => {
    await openProfileEdit(page);
    await expectFaceOpen(page, OLD_ICON);
  });

  test("title_gets_the_first_focus", async ({ page }) => {
    await openProfileEdit(page);
    await expect(profileTitle(page)).toBeFocused();
  });

  test("face_area_is_above_the_nickname_area", async ({ page }) => {
    await openProfileEdit(page);
    const a = await faceButton(page).boundingBox();
    const b = await nicknameField(page).boundingBox();
    if (!a || !b) throw new Error("상자가 없다");
    expect(a.y < b.y, "얼굴 영역이 닉네임 영역보다 위").toBe(true);
  });

  test("face_button_and_nickname_field_are_described_by_the_one_time_line", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await expect(faceButton(page)).toHaveAccessibleDescription(COPY.onceLine);
    await expect(nicknameField(page)).toHaveAccessibleDescription(
      COPY.onceLine,
    );
  });

  test("opening_the_screen_asks_for_the_profile_but_not_for_face_candidates", async ({
    page,
  }) => {
    const api = await installProfileApi(page);
    await page.goto(MORE_PATH);
    await expect(profileLink(page, ME)).toBeVisible();
    const before = api.callsTo("GET /me/profile").length;
    await profileLink(page, ME).click();
    await expect(faceButton(page)).toBeVisible();
    expect(api.callsTo("GET /me/profile").length).toBeGreaterThan(before);
    await expectNoMoreCalls(page, api, "POST /me/icon-candidates", 0, 800);
  });

  test("while_the_profile_loads_both_areas_are_empty_and_buttons_are_off", async ({
    page,
  }) => {
    const api = await installProfileApi(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("GET /me/profile", async () => {
      await gate;
      return undefined;
    });
    await page.goto(PROFILE_PATH);
    // 불러오는 중에 머리를 그릴지는 정하지 않았다. 그려진 버튼·칸이 있으면 꺼져 있어야 한다
    await page.waitForTimeout(1_000);
    expect(pathname(page)).toBe(PROFILE_PATH);
    for (const loc of [faceButton(page), nicknameButton(page)]) {
      const n = await loc.count();
      for (let i = 0; i < n; i += 1) await expect(loc.nth(i)).toBeDisabled();
    }
    const fields = await nicknameField(page).count();
    for (let i = 0; i < fields; i += 1) {
      await expect(nicknameField(page).nth(i)).not.toBeEditable();
    }
    await expect(currentFaceImg(page)).toHaveCount(0);
    release();
    await expectFaceOpen(page);
    await expectNicknameOpen(page, ME);
  });

  test("back_returns_to_more_without_asking_drops_what_was_typed_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    // 12-21 #644 C1: 얼굴은 시트에서 고른다. 시트를 열어 다른 얼굴을 본 뒤 닫고 ←
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await sheetClose(page).click();
    await expect(sheet(page)).toHaveCount(0);
    await backButton(page).click();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(sheet(page)).toHaveCount(0);
    await expect(profileLink(page, ME)).toBeVisible();
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
    expect(api.iconTickets).toBe(1);
    expect(api.nicknameTickets).toBe(1);
    // 다시 열면 적던 값은 없다
    await profileLink(page, ME).click();
    await expectNicknameOpen(page, ME);
    await expect(newFaceImg(page)).toHaveCount(0);
  });

  test("screen_and_sheet_touch_targets_are_at_least_48px", async ({ page }) => {
    await openProfileEdit(page);
    expect(await findSmallTouchTargets(page)).toEqual([]);
    await startFaceChoosing(page);
    expect(await findSmallTouchTargets(page)).toEqual([]);
    await toFaceSheet(page);
    expect(await findSmallTouchTargets(page)).toEqual([]);
  });
});

test.describe("face sheet pick step (12-21 #644 C1)", () => {
  test("face_button_opens_one_modal_face_sheet_on_the_pick_step_and_asks_for_candidates_then", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(0);
    await startFaceChoosing(page);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
    expect(pathname(page), "주소 그대로").toBe(PROFILE_PATH);
    const s = sheet(page);
    await expect(s).toHaveCount(1);
    await expect(s).toHaveAttribute("aria-modal", "true");
    await expect(s, "접근 이름 = 지금 단계의 제목").toHaveAccessibleName(
      COPY.pickTitle,
    );
    await expectNewFace(page, FIRST);
    await expect(s.getByRole("button", { name: COPY.otherFace, exact: true })).toBeEnabled();
    await expect(s.getByRole("button", { name: COPY.submitFace, exact: true })).toBeEnabled();
    await expect(sheetClose(page)).toBeVisible();
    // 옛 같은 화면 고르기의 "그만두기"는 없다
    await expect(oldStopFaceButton(page)).toHaveCount(0);
    // 첫 화면은 시트 뒤에 그대로 있다(닉네임 칸이 없어지지 않는다)
    await expect(nicknameField(page)).toHaveCount(1);
  });

  test("pick_step_title_gets_the_focus_when_the_sheet_opens", async ({ page }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await expect(pickTitle(page)).toBeFocused();
  });

  test("while_candidates_load_the_new_face_spot_is_empty_and_the_change_button_is_off", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("POST /me/icon-candidates", async () => {
      await gate;
      return undefined;
    });
    await faceButton(page).click();
    await expect(sheet(page)).toHaveCount(1);
    await expect(submitFaceButton(page)).toBeVisible();
    await expect(newFaceImg(page)).toHaveCount(0);
    await expect(submitFaceButton(page)).toBeDisabled();
    release();
    await expectNewFace(page, FIRST);
    await expect(submitFaceButton(page)).toBeEnabled();
  });

  test("new_face_is_not_the_current_face", async ({ page }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await expect(
      page.getByRole("img", {
        name: new RegExp(
          `^\\s*${escapeRe(COPY.newFacePrefix)}.*${escapeRe(lookWordsUpToOutfit(OLD_ICON))}`,
        ),
      }),
    ).toHaveCount(0);
  });

  test("other_face_shows_the_next_candidate_and_sends_no_change", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await expect(sheet(page)).toHaveCount(1);
    await expect(pickTitle(page)).toBeVisible();
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    expect(api.iconTickets).toBe(1);
  });

  test("other_face_change_is_announced_with_the_new_face_name", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    const live = page.locator(
      '[aria-live="polite"], [aria-live="assertive"], [role="status"]',
    );
    await expect(
      live.filter({
        hasText: new RegExp(
          `${escapeRe(COPY.newFacePrefix)}.*${escapeRe(lookWordsUpToOutfit(SECOND))}`,
        ),
      }),
    ).not.toHaveCount(0);
  });

  test("after_all_eight_candidates_other_face_asks_for_new_candidates", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    for (let j = 1; j < 8; j += 1) {
      await otherFaceButton(page).click();
      await expectNewFace(page, candidate(0, j));
    }
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
    await otherFaceButton(page).click();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(1, 0));
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
  });

  const pickCloses = [
    ["close_button", async (p: Page) => sheetClose(p).click()],
    ["escape", async (p: Page) => p.keyboard.press("Escape")],
    ["outside", async (p: Page) => tapOutside(p)],
    ["browser_back", async (p: Page) => p.goBack()],
  ] as const;
  for (const [id, close] of pickCloses) {
    test(`pick_step_${id}_closes_the_sheet_keeps_the_current_face_and_sends_nothing`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      await startFaceChoosing(page);
      await otherFaceButton(page).click();
      await expectNewFace(page, SECOND);
      await close(page);
      await expect(sheet(page)).toHaveCount(0);
      expect(pathname(page)).toBe(PROFILE_PATH);
      await expectFaceOpen(page, OLD_ICON);
      await expect(newFaceImg(page)).toHaveCount(0);
      await expectNoMoreCalls(page, api, "PUT /me/icon", 0, 500);
      expect(api.iconTickets).toBe(1);
    });
  }

  test("closing_the_pick_step_returns_the_focus_to_the_face_button", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await sheetClose(page).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(faceButton(page)).toBeFocused();
  });

  test("reopening_the_sheet_shows_the_received_candidates_from_the_first_without_asking_again", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await otherFaceButton(page).click();
    await expectNewFace(page, candidate(0, 2));
    await sheetClose(page).click();
    await expect(sheet(page)).toHaveCount(0);
    await startFaceChoosing(page);
    await expectNewFace(page, FIRST);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
  });

  test("reload_while_the_sheet_is_open_shows_the_first_screen_with_the_sheet_closed", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await page.reload();
    await expectFaceOpen(page);
    await expect(sheet(page)).toHaveCount(0);
    await expect(newFaceImg(page)).toHaveCount(0);
    expect(pathname(page)).toBe(PROFILE_PATH);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
  });

  test("choosing_does_not_write_the_first_naming_icon_draft", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    const keys = await page.evaluate(() => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
    ]);
    expect(keys.filter((k) => /icondraft/i.test(k))).toEqual([]);
  });
});

test.describe("face sheet confirm step (12-21 #644 C1)", () => {
  test("change_to_this_face_turns_the_same_sheet_into_the_confirm_step_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await toFaceSheet(page);
    const s = sheet(page);
    await expect(s, "새 시트를 띄우지 않는다: 시트는 하나").toHaveCount(1);
    await expect(s).toHaveAttribute("aria-modal", "true");
    await expect(s, "접근 이름 = 확인 단계 제목").toHaveAccessibleName(
      COPY.faceSheetTitle,
    );
    await expect(s.getByText(COPY.sheetLine, { exact: true })).toBeVisible();
    await expect(sheetConfirm(page)).toBeVisible();
    await expect(backToPickButton(page)).toBeVisible();
    await expect(sheetClose(page)).toBeVisible();
    // 고르기 단계의 단추는 확인 단계에 없다. 옛 얼굴 확인 시트의 "취소"도 없다
    await expect(otherFaceButton(page)).toHaveCount(0);
    await expect(submitFaceButton(page)).toHaveCount(0);
    await expect(pickTitle(page)).toHaveCount(0);
    await expect(sheetCancel(page)).toHaveCount(0);
    await expectNoMoreCalls(page, api, "PUT /me/icon", 0, 800);
  });

  test("confirm_step_shows_the_current_face_and_the_face_to_change_to", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await toFaceSheet(page);
    const s = sheet(page);
    const now = s.getByRole("img", { name: COPY.sheetNowPrefix });
    await expect(now).toHaveCount(1);
    await expect(now).toHaveAccessibleName(
      new RegExp(escapeRe(lookWordsUpToOutfit(OLD_ICON))),
    );
    const next = s.getByRole("img", { name: COPY.sheetNewPrefix });
    await expect(next).toHaveCount(1);
    await expect(next).toHaveAccessibleName(
      new RegExp(escapeRe(lookWordsUpToOutfit(SECOND))),
    );
  });

  test("confirm_step_title_gets_the_focus", async ({ page }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await toFaceSheet(page);
    await expect(confirmTitle(page)).toBeFocused();
  });

  test("choose_again_returns_to_the_pick_step_with_the_same_new_face_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await toFaceSheet(page);
    await backToPickButton(page).click();
    await expect(sheet(page)).toHaveCount(1);
    await expect(pickTitle(page)).toBeVisible();
    await expect(pickTitle(page), "단계가 바뀌면 초점은 새 제목").toBeFocused();
    await expect(sheet(page)).toHaveAccessibleName(COPY.pickTitle);
    await expectNewFace(page, SECOND);
    await expectNoMoreCalls(page, api, "PUT /me/icon", 0, 500);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
    expect(api.iconTickets).toBe(1);
  });

  const confirmCloses = [
    ["close_button", async (p: Page) => sheetClose(p).click()],
    ["escape", async (p: Page) => p.keyboard.press("Escape")],
    ["outside", async (p: Page) => tapOutside(p)],
    ["browser_back", async (p: Page) => p.goBack()],
  ] as const;
  for (const [id, close] of confirmCloses) {
    test(`confirm_step_${id}_closes_the_whole_sheet_not_back_to_pick_and_sends_nothing`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      await startFaceChoosing(page);
      await otherFaceButton(page).click();
      await expectNewFace(page, SECOND);
      await toFaceSheet(page);
      await close(page);
      await expect(sheet(page)).toHaveCount(0);
      await expect(profileTitle(page)).toBeVisible();
      expect(pathname(page)).toBe(PROFILE_PATH);
      await expectFaceOpen(page, OLD_ICON);
      await expect(newFaceImg(page)).toHaveCount(0);
      await expect(faceButton(page), "닫히면 초점은 얼굴 단추").toBeFocused();
      await expectNoMoreCalls(page, api, "PUT /me/icon", 0, 800);
      expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
      expect(api.iconTickets).toBe(1);
    });
  }
});

test.describe("face change succeeds", () => {
  test("confirm_sends_one_put_with_the_shown_face", async ({ page }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await confirmFace(page);
    await expect.poll(() => api.callsTo("PUT /me/icon").length).toBe(1);
    expect(api.sentIcons()).toEqual([SECOND]);
  });

  test("success_with_the_nickname_still_changeable_stays_and_locks_the_face_area_with_a_toast", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expectFaceLocked(page, FIRST);
    await expect(lockedLines(page)).toHaveCount(1);
    await expectNicknameOpen(page, ME);
    await expect(undoButton(page)).toHaveCount(0);
    // 얼굴 단추가 없어져 돌아갈 곳이 없다: 초점은 화면 제목(칸이 아니다)
    await expect(profileTitle(page)).toBeFocused();
  });

  test("face_success_keeps_the_nickname_being_typed", async ({ page }) => {
    const api = await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expectNicknameOpen(page, "보리");
    // 닉네임은 "닉네임 바꾸기"를 눌러야 보낸다
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
  });

  test("face_area_takes_the_new_face_from_the_put_response_even_before_the_profile_reloads", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", (call) => {
      api.on("GET /me/profile", () => new Promise(() => undefined));
      return api.putIcon(call.body);
    });
    await confirmFace(page);
    await expectFaceLocked(page, FIRST);
  });

  test("screen_asks_for_the_profile_again_after_success", async ({ page }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expect
      .poll(() =>
        api.callsAfter("GET /me/profile", api.callsTo("PUT /me/icon")[0]),
      )
      .toBeGreaterThan(0);
  });

  test("success_with_the_nickname_already_used_up_goes_to_more_with_the_toast_and_no_link", async ({
    page,
  }) => {
    await openProfileEdit(page, { nicknameTickets: 0 });
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expect(profileTitle(page)).toHaveCount(0);
    await expect(anyProfileEntry(page)).toHaveCount(0);
    const face = await findBigFace(page);
    await expectDrawnFrom(
      page,
      face,
      FIRST,
      OLD_ICON,
      "바꾼 뒤 더보기 큰 얼굴",
    );
  });

  test("double_pressing_change_sends_one_request", async ({ page }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", async (call) => {
      await new Promise((r) => setTimeout(r, 1_500));
      return api.putIcon(call.body);
    });
    await toFaceSheet(page);
    await sheetConfirm(page).dblclick();
    await sheetConfirm(page)
      .click({ timeout: 500 })
      .catch(() => undefined);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible({
      timeout: 10_000,
    });
    expect(api.callsTo("PUT /me/icon")).toHaveLength(1);
  });

  test("while_sending_the_sheet_stays_and_choose_again_close_back_and_other_buttons_are_off", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("PUT /me/icon", async (call) => {
      await gate;
      return api.putIcon(call.body);
    });
    await confirmFace(page);
    await expect.poll(() => api.callsTo("PUT /me/icon").length).toBe(1);
    await expect(sheet(page)).toBeVisible();
    await expect(backToPickButton(page)).toBeDisabled();
    await expect(sheetClose(page)).toBeDisabled();
    await page.keyboard.press("Escape");
    await tapOutside(page);
    await expect(sheet(page)).toBeVisible();
    // 시트 뒤 버튼은 aria에서 빠졌으면 셀 수 없다. 남아 있으면 꺼져 있어야 한다
    for (const loc of [
      backButton(page),
      otherFaceButton(page),
      nicknameButton(page),
    ]) {
      const n = await loc.count();
      for (let i = 0; i < n; i += 1) await expect(loc.nth(i)).toBeDisabled();
    }
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
    release();
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
  });
});

test.describe("changing both one after the other", () => {
  test("face_then_nickname_each_through_its_own_sheet_then_more_without_the_link", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
    await sendNickname(page, "보리");
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expect(anyProfileEntry(page)).toHaveCount(0);
    await expect(page.getByText("보리", { exact: true }).first()).toBeVisible();
    expect(api.callsTo("PUT /me/icon")).toHaveLength(1);
    expect(api.sentNicknames()).toEqual(["보리"]);
    expect(api.iconTickets).toBe(0);
    expect(api.nicknameTickets).toBe(0);
  });

  test("nickname_then_face_each_through_its_own_sheet_ends_on_more", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await sendNickname(page, "보리");
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expectNicknameLocked(page, "보리");
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    await startFaceChoosing(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await confirmFace(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    expect(api.sentIcons()).toEqual([SECOND]);
  });

  test("one_press_never_sends_both_changes", async ({ page }) => {
    const api = await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    await startFaceChoosing(page);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expectNoMoreCalls(page, api, "PUT /me/nickname", 0, 800);
    expect(api.nicknameTickets).toBe(1);
  });
});

test.describe("test data check", () => {
  test("test_candidates_have_distinct_spoken_names", () => {
    const names = [...batch(0), ...batch(1), OLD_ICON].map(lookWordsUpToOutfit);
    expect(new Set(names).size).toBe(names.length);
  });
});
