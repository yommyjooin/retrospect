// 프로필 수정 분기(#487, 12-17 대표 결정): 화면 열기(주소를 바로 엶, 짓기 전, 고칠 것 없음, 프로필 실패, 401),
// 얼굴 영역(icon_taken → 새 후보 + 토스트, icon_change_unavailable → 영역 잠김 또는 더보기 + 토스트, 처음 후보 실패·빈 후보,
// "다른 얼굴" 뒤 실패·429, 바꾸기 끊김·503·20초 → 토스트 + 확인 단계에 남음(12-21 #644), invalid_icon·icon_taken → 고르기 단계(12-21 #644),
// profile_required, 401), 두 기기.
// 명세: flows 12-more.md "분기표 (화면 열기)"·"분기표 (얼굴 영역)"·"경계 상황" 두 기기 줄, 계약 answers PUT /me/icon 검사 순서(커밋 9a0d6cf),
// 문구 face-change-copy.md 2·5절.
import { expect, test, type Locator } from "@playwright/test";
import { escapeRe, lookWordsUpToOutfit } from "../flow-01/helpers";
import { pauseClock } from "../nickname-change/helpers";
import { candidate, face, installProfileApi, ME, OLD_ICON } from "./fake-api";
import {
  anyProfileEntry,
  confirmFace,
  confirmTitle,
  COPY,
  expectDrawnFrom,
  expectFaceLocked,
  expectNewFace,
  expectNicknameOpen,
  expectNoMoreCalls,
  faceButton,
  findBigFace,
  MORE_PATH,
  newFaceImg,
  nicknameField,
  openMore,
  openProfileEdit,
  otherFaceButton,
  pathname,
  pickTitle,
  profileLink,
  profileTitle,
  PROFILE_PATH,
  retryButton,
  sheet,
  sheetConfirm,
  sheetNewFace,
  startFaceChoosing,
  statusWith,
  submitFaceButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FIRST = candidate(0, 0);

/** 요소 자신 또는 조상에 inert가 있다(그러면 누를 수 없고 화면 읽기가 읽지 않는다). 클래스 이름은 보지 않는다 */
const underInert = (l: Locator) =>
  l.first().evaluate((el) => el.closest("[inert]") !== null);
const OTHER_DEVICE = face(4, 2, 5, 3);

test.describe("opening the address directly", () => {
  for (const [id, iconTickets, nicknameTickets] of [
    ["both_changeable", 1, 1],
    ["face_only_changeable", 1, 0],
    ["nickname_only_changeable", 0, 1],
  ] as const) {
    test(`direct_open_${id}_shows_the_profile_edit_screen`, async ({
      page,
    }) => {
      await installProfileApi(page, { iconTickets, nicknameTickets });
      await page.goto(PROFILE_PATH);
      await expect(profileTitle(page)).toBeVisible();
      expect(pathname(page)).toBe(PROFILE_PATH);
      await expect(
        faceButton(page).or(nicknameField(page)).first(),
      ).toBeVisible();
    });
  }

  test("direct_open_with_nothing_to_edit_replaces_with_more_without_a_sentence", async ({
    page,
  }) => {
    const api = await installProfileApi(page, {
      iconTickets: 0,
      nicknameTickets: 0,
    });
    await page.goto(MORE_PATH);
    await expect(page.getByText(ME, { exact: true }).first()).toBeVisible();
    await page.goto(PROFILE_PATH);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await page.waitForTimeout(800);
    await expect(
      page.getByRole("status").filter({ hasText: /\S/ }),
    ).toHaveCount(0);
    await expect(anyProfileEntry(page)).toHaveCount(0);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
    // 바꿔 넣었다: 뒤로 가도 프로필 수정 주소로 돌아가지 않는다
    await page.goBack();
    await page.waitForTimeout(500);
    expect(pathname(page)).not.toBe(PROFILE_PATH);
  });

  test("direct_open_before_naming_replaces_with_more_without_a_sentence", async ({
    page,
  }) => {
    const api = await installProfileApi(page, { nickname: null });
    await page.goto(PROFILE_PATH);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await page.waitForTimeout(800);
    await expect(
      page.getByRole("status").filter({ hasText: /\S/ }),
    ).toHaveCount(0);
    await expect(profileTitle(page)).toHaveCount(0);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(0);
  });

  test("logged_out_direct_open_goes_to_the_first_address", async ({ page }) => {
    const api = await installProfileApi(page, { loggedIn: false });
    await page.goto(PROFILE_PATH);
    await expect.poll(() => pathname(page)).toBe("/");
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
  });

  test("stale_link_on_more_after_both_changed_elsewhere_sends_back_to_more_without_a_sentence", async ({
    page,
  }) => {
    // 기기 2의 열린 더보기에는 링크(배지)가 남아 있다. 누르면 화면이 GET /me/profile로 다시 보고 더보기로 바꿔 넣는다
    const api = await openMore(page);
    await expect(profileLink(page, ME)).toBeVisible();
    api.changeIconFromAnotherDevice(OTHER_DEVICE);
    api.changeNicknameFromAnotherDevice("구름");
    await profileLink(page, ME).click();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(anyProfileEntry(page)).toHaveCount(0);
    await expect(page.getByText("구름", { exact: true }).first()).toBeVisible();
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
  });
});

test.describe("profile load failure when opening", () => {
  for (const [id, reply] of [
    ["server_503", { status: 503, body: { error: "unavailable" } }],
    ["network_cut", { status: 0, abort: true }],
  ] as const) {
    test(`profile_${id}_on_open_returns_to_more_with_toast_and_retry_and_no_automatic_retry`, async ({
      page,
    }) => {
      const api = await openMore(page);
      await expect(profileLink(page, ME)).toBeVisible();
      api.on("GET /me/profile", () => ({ ...reply }));
      const before = api.callsTo("GET /me/profile").length;
      await profileLink(page, ME).click();
      await expect(statusWith(page, COPY.toastLoadFailed)).toBeVisible();
      await expect(retryButton(page)).toBeVisible();
      await expect.poll(() => pathname(page)).toBe(MORE_PATH);
      await expect(profileTitle(page)).toHaveCount(0);
      const afterFail = api.callsTo("GET /me/profile").length;
      expect(afterFail).toBeGreaterThan(before);
      await expectNoMoreCalls(page, api, "GET /me/profile", afterFail);
    });
  }

  test("profile_failure_retry_asks_for_the_profile_again", async ({ page }) => {
    const api = await openMore(page);
    await expect(profileLink(page, ME)).toBeVisible();
    api.on("GET /me/profile", () => ({ status: 0, abort: true }));
    await profileLink(page, ME).click();
    await expect(retryButton(page)).toBeVisible();
    const afterFail = api.callsTo("GET /me/profile").length;
    api.off("GET /me/profile");
    await retryButton(page).click();
    await expect
      .poll(() => api.callsTo("GET /me/profile").length)
      .toBeGreaterThan(afterFail);
  });
});

test.describe("icon taken in the meantime", () => {
  test("icon_taken_returns_the_face_sheet_to_the_pick_step_with_a_fresh_candidate_and_a_toast", async ({
    page,
  }) => {
    // 12-21 #644 C1: 얼굴 시트가 고르기 단계로 돌아간다(시트를 닫지 않는다)
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    await expectNewFace(page, FIRST);
    api.takeIconByAnotherAccount(FIRST);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastTaken)).toBeVisible();
    await expect(sheet(page)).toHaveCount(1);
    await expect(pickTitle(page)).toBeVisible();
    await expect(confirmTitle(page)).toHaveCount(0);
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(1, 0));
    await expect(submitFaceButton(page)).toBeEnabled();
    expect(api.callsTo("PUT /me/icon")).toHaveLength(1);
    expect(api.iconTickets).toBe(1);
  });

  test("after_icon_taken_the_next_change_goes_through_the_sheet_again_and_succeeds", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.takeIconByAnotherAccount(FIRST);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastTaken)).toBeVisible();
    await expectNewFace(page, candidate(1, 0));
    await expectNoMoreCalls(page, api, "PUT /me/icon", 1, 800);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    expect(api.sentIcons()).toEqual([FIRST, candidate(1, 0)]);
  });
});

test.describe("face changed on another device", () => {
  test("face_unavailable_locks_the_face_area_with_that_face_and_a_toast_and_keeps_the_nickname_area", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    await startFaceChoosing(page);
    api.changeIconFromAnotherDevice(OTHER_DEVICE);
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceAlready)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expect
      .poll(() =>
        api.callsAfter("GET /me/profile", api.callsTo("PUT /me/icon")[0]),
      )
      .toBeGreaterThan(0);
    await expectFaceLocked(page, OTHER_DEVICE);
    await expectNicknameOpen(page, "보리");
  });

  test("face_unavailable_with_the_nickname_used_up_goes_to_more_with_the_toast", async ({
    page,
  }) => {
    const api = await openProfileEdit(page, { nicknameTickets: 0 });
    await startFaceChoosing(page);
    api.changeIconFromAnotherDevice(OTHER_DEVICE);
    await confirmFace(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastFaceAlready)).toBeVisible();
    await expect(anyProfileEntry(page)).toHaveCount(0);
    const big = await findBigFace(page);
    await expectDrawnFrom(
      page,
      big,
      OTHER_DEVICE,
      OLD_ICON,
      "다른 기기에서 바꾼 얼굴",
    );
  });

  test("face_and_nickname_changed_on_different_devices_both_succeed_with_separate_tickets", async ({
    page,
  }) => {
    // 다른 기기가 닉네임을 바꿨어도 얼굴 변경권은 그대로다
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.changeNicknameFromAnotherDevice("구름");
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    expect(api.iconTickets).toBe(0);
  });
});

test.describe("candidate failures", () => {
  for (const [id, reply] of [
    ["server_503", { status: 503, body: { error: "unavailable" } }],
    ["network_cut", { status: 0, abort: true }],
    ["empty_list", { status: 200, body: { candidates: [] } }],
  ] as const) {
    test(`first_candidates_${id}_leaves_the_face_spot_empty_with_a_line_and_the_change_button_off`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      api.on("POST /me/icon-candidates", () => ({ ...reply }));
      await faceButton(page).click();
      await expect(
        page.getByText(COPY.firstFailedLine, { exact: true }),
      ).toBeVisible();
      await expect(newFaceImg(page)).toHaveCount(0);
      await expect(submitFaceButton(page)).toBeDisabled();
      await expect(otherFaceButton(page)).toBeEnabled();
      // 지금 얼굴을 새 얼굴 자리에 보이지 않는다
      await expect(
        page.getByRole("img", { name: /^\s*(새 얼굴|바꿀 얼굴):/ }),
      ).toHaveCount(0);
      await expectNoMoreCalls(page, api, "POST /me/icon-candidates", 1);
    });
  }

  test("after_first_failure_other_face_asks_again_and_shows_a_face", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    api.on("POST /me/icon-candidates", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await faceButton(page).click();
    await expect(
      page.getByText(COPY.firstFailedLine, { exact: true }),
    ).toBeVisible();
    api.off("POST /me/icon-candidates");
    await otherFaceButton(page).click();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expect(newFaceImg(page)).toHaveCount(1);
    await expect(submitFaceButton(page)).toBeEnabled();
  });

  test("other_face_failure_keeps_the_face_with_a_retry_toast_and_the_change_button_on", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    for (let j = 1; j < 8; j += 1) await otherFaceButton(page).click();
    await expectNewFace(page, candidate(0, 7));
    api.on("POST /me/icon-candidates", () => ({ status: 0, abort: true }));
    await otherFaceButton(page).click();
    await expect(statusWith(page, COPY.toastOtherFailed)).toBeVisible();
    await expect(retryButton(page)).toBeVisible();
    await expectNewFace(page, candidate(0, 7));
    await expect(submitFaceButton(page)).toBeEnabled();
  });

  test("other_face_failure_retry_in_the_toast_is_not_inert_behind_the_open_face_sheet_and_asks_again", async ({
    page,
  }) => {
    // flows 12 분기표 '"다른 얼굴" 뒤 후보 요청 실패 → 토스트 + 다시 시도'. 얼굴 시트(aria-modal)가 열린 채여도
    // 토스트와 "다시 시도하기"는 inert 조상 아래 있지 않아 누를 수 있고 화면 읽기가 읽는다(#655 QA M4)
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    for (let j = 1; j < 8; j += 1) await otherFaceButton(page).click();
    await expectNewFace(page, candidate(0, 7));
    api.on("POST /me/icon-candidates", () => ({ status: 0, abort: true }));
    await otherFaceButton(page).click();
    const toast = statusWith(page, COPY.toastOtherFailed);
    await expect(toast).toBeVisible();
    await expect(sheet(page), "시트는 열린 채").toHaveCount(1);
    expect(await underInert(toast), "토스트가 inert 조상 아래 있지 않다").toBe(false);
    expect(await underInert(retryButton(page)), "다시 시도하기가 inert 조상 아래 있지 않다").toBe(false);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(2);
    api.off("POST /me/icon-candidates");
    await retryButton(page).click({ timeout: 5_000 });
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length, {
        message: "다시 시도하기를 누르면 후보 요청이 한 번 더 간다",
      })
      .toBe(3);
  });

  test("other_face_rate_limited_keeps_the_face_and_pauses_only_other_face", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    for (let j = 1; j < 8; j += 1) await otherFaceButton(page).click();
    await expectNewFace(page, candidate(0, 7));
    api.on("POST /me/icon-candidates", () => ({
      status: 429,
      body: { error: "too_many_requests" },
      headers: { "retry-after": "30" },
    }));
    await otherFaceButton(page).click();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(0, 7));
    await expect(submitFaceButton(page)).toBeEnabled();
    await expect(
      page.getByRole("button", { name: /다른 얼굴/ }),
    ).toBeDisabled();
  });
});

test.describe("face change request failures", () => {
  for (const [id, reply] of [
    ["server_503", { status: 503, body: { error: "unavailable" } }],
    ["network_cut", { status: 0, abort: true }],
  ] as const) {
    test(`face_change_${id}_keeps_the_sheet_on_the_confirm_step_with_the_same_new_face_and_a_toast`, async ({
      page,
    }) => {
      // 12-21 #644: 시트를 닫으면 보던 새 얼굴을 잃으므로 확인 단계에 남는다. 자동 재시도 없음
      const api = await openProfileEdit(page);
      await startFaceChoosing(page);
      api.on("PUT /me/icon", () => ({ ...reply }));
      await confirmFace(page);
      await expect(statusWith(page, COPY.toastFaceFailed)).toBeVisible();
      await expect(sheet(page)).toHaveCount(1);
      await expect(confirmTitle(page)).toBeVisible();
      await expect(sheetNewFace(page)).toHaveAccessibleName(
        new RegExp(escapeRe(lookWordsUpToOutfit(FIRST))),
      );
      await expect(sheetConfirm(page)).toBeEnabled();
      expect(pathname(page)).toBe(PROFILE_PATH);
      await expectNoMoreCalls(page, api, "PUT /me/icon", 1);
      expect(api.iconTickets).toBe(1);
    });
  }

  test("face_change_failure_toast_on_the_confirm_step_is_not_inert_behind_the_sheet", async ({
    page,
  }) => {
    // 확인 단계에 남은 채 뜬 토스트(알림 줄)를 화면 읽기가 읽어야 한다: inert 조상 아래가 아니다(#655 QA M4)
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await confirmFace(page);
    const toast = statusWith(page, COPY.toastFaceFailed);
    await expect(toast).toBeVisible();
    await expect(confirmTitle(page)).toBeVisible();
    expect(await underInert(toast), "토스트가 inert 조상 아래 있지 않다").toBe(false);
  });

  test("after_a_failed_face_change_pressing_change_again_in_the_sheet_sends_again", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", () => ({ status: 0, abort: true }));
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceFailed)).toBeVisible();
    await expect(confirmTitle(page)).toBeVisible();
    api.off("PUT /me/icon");
    await sheetConfirm(page).click();
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(api.sentIcons()).toEqual([FIRST, FIRST]);
  });

  test("resending_after_an_unknown_result_that_did_go_through_locks_the_face_area", async ({
    page,
  }) => {
    // 첫 PUT은 서버에서 바뀌었지만 응답이 끊겼다. 확인 단계에 남은 "바꾸기"를 다시 누르면 같은 얼굴이라 200(변경권 0이어도)
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", (call) => {
      api.putIcon(call.body);
      return { status: 0, abort: true };
    });
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastFaceFailed)).toBeVisible();
    api.off("PUT /me/icon");
    await expect(confirmTitle(page)).toBeVisible();
    await sheetConfirm(page).click();
    await expect(statusWith(page, COPY.toastFaceChanged)).toBeVisible();
    await expectFaceLocked(page, FIRST);
    expect(api.iconTickets).toBe(0);
  });

  test("face_change_with_no_answer_in_20_seconds_is_treated_like_a_cut", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", () => new Promise(() => undefined));
    await confirmFace(page);
    await expect.poll(() => api.callsTo("PUT /me/icon").length).toBe(1);
    await pauseClock(page);
    await page.clock.runFor(18_000);
    await expect(sheet(page)).toBeVisible();
    await expect(statusWith(page, COPY.toastFaceFailed)).toHaveCount(0);
    await page.clock.runFor(3_000);
    await page.clock.resume();
    await expect(statusWith(page, COPY.toastFaceFailed)).toBeVisible({
      timeout: 30_000,
    });
    // 12-21 #644: 20초도 끊김과 같다. 확인 단계에 남는다
    await expect(sheet(page)).toHaveCount(1);
    await expect(confirmTitle(page)).toBeVisible();
  });

  test("invalid_icon_returns_the_sheet_to_the_pick_step_with_new_candidates_and_a_server_toast", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", () => ({
      status: 400,
      body: { error: "invalid_icon" },
    }));
    await confirmFace(page);
    await expect(statusWith(page, COPY.toastServer)).toBeVisible();
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expect(sheet(page)).toHaveCount(1);
    await expect(pickTitle(page)).toBeVisible();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(1, 0));
    expect(api.iconTickets).toBe(1);
  });

  test("face_profile_required_goes_back_to_more", async ({ page }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.on("PUT /me/icon", () => ({
      status: 409,
      body: { error: "profile_required" },
    }));
    await confirmFace(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
  });

  test("unauthorized_face_change_goes_to_the_web_first_address", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await startFaceChoosing(page);
    api.loggedIn = false;
    await confirmFace(page);
    await expect.poll(() => pathname(page)).toBe("/");
  });
});
