// 얼굴 바꾸기 분기(#487): icon_taken → 새 후보 + 토스트, icon_change_unavailable → 더보기 + 토스트, 주소를 바로 엶(변경권 0·짓기 전),
// 열 때 프로필 실패, 처음 후보 실패·빈 후보, "다른 얼굴" 뒤 실패·429, 바꾸기 끊김·503·20초 → 토스트 + 다시 시도, invalid_icon, profile_required, 401.
// 명세: flows 12-more.md "분기표 (얼굴 바꾸기 화면)", "경계 상황" 두 기기 줄, 계약 answers PUT /me/icon 검사 순서, 문구 face-change-copy.md 3절.
import { expect, test } from "@playwright/test";
import { pauseClock } from "../nickname-change/helpers";
import { candidate, face, ME, OLD_ICON } from "./fake-api";
import {
  COPY,
  confirmChange,
  expectDrawnFrom,
  expectNewFace,
  expectNoMoreCalls,
  faceHref,
  faceLink,
  faceTitle,
  findBigFace,
  MORE_PATH,
  nameLink,
  newFaceImg,
  openFaceChange,
  openMore,
  otherFaceButton,
  pathname,
  retryButton,
  sheet,
  sheetConfirm,
  statusWith,
  submitButton,
  toSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FIRST = candidate(0, 0);

test.describe("icon taken in the meantime", () => {
  test("icon_taken_closes_the_sheet_shows_a_fresh_candidate_and_a_toast", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await expectNewFace(page, FIRST);
    api.takeByAnotherAccount(FIRST);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastTaken)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await expect(faceTitle(page)).toBeVisible();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(1, 0));
    expect(api.callsTo("PUT /me/icon")).toHaveLength(1);
    expect(api.tickets).toBe(1);
  });

  test("after_icon_taken_the_next_change_goes_through_the_sheet_again_and_succeeds", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    api.takeByAnotherAccount(FIRST);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastTaken)).toBeVisible();
    await expectNewFace(page, candidate(1, 0));
    await expectNoMoreCalls(page, api, "PUT /me/icon", 1, 800);
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    expect(api.sentIcons()).toEqual([FIRST, candidate(1, 0)]);
  });
});

test.describe("changed on another device", () => {
  const OTHER_DEVICE = face(4, 2, 5, 3);

  test("change_unavailable_returns_to_more_with_toast_already_changed", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    api.changeFromAnotherDevice(OTHER_DEVICE);
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastAlready)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await expect(faceTitle(page)).toHaveCount(0);
  });

  test("change_unavailable_more_reloads_the_profile_and_shows_the_other_device_face", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    api.changeFromAnotherDevice(OTHER_DEVICE);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastAlready)).toBeVisible();
    await expect
      .poll(() =>
        api.callsAfter("GET /me/profile", api.callsTo("PUT /me/icon")[0]),
      )
      .toBeGreaterThan(0);
    await expect(faceLink(page)).toHaveCount(0);
    const big = await findBigFace(page);
    await expectDrawnFrom(
      page,
      big,
      OTHER_DEVICE,
      OLD_ICON,
      "다른 기기에서 바꾼 얼굴",
    );
  });

  test("badge_left_on_a_stale_more_screen_sends_back_to_more_with_toast_already_changed", async ({
    page,
  }) => {
    // 기기 2의 열린 더보기에는 배지가 남아 있다. 누르면 얼굴 바꾸기 화면이 GET /me/profile로 다시 보고 돌려보낸다
    const api = await openMore(page);
    await expect(faceLink(page)).toBeVisible();
    api.changeFromAnotherDevice(OTHER_DEVICE);
    await faceLink(page).click();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastAlready)).toBeVisible();
    await expect(submitButton(page)).toHaveCount(0);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
  });
});

test.describe("opening the address directly", () => {
  test("direct_open_with_no_ticket_left_replaces_with_more_and_toast_already_changed", async ({
    page,
  }) => {
    const api = await openMore(page);
    const href = await faceHref(page);
    api.tickets = 0;
    await page.goto(href);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastAlready)).toBeVisible();
    await expect(faceLink(page)).toHaveCount(0);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    // 바꿔 넣었다: 뒤로 가도 얼굴 바꾸기 주소로 돌아가지 않는다
    await page.goBack();
    await page.waitForTimeout(500);
    expect(pathname(page)).not.toBe(href);
  });

  test("direct_open_before_naming_replaces_with_more_without_a_sentence", async ({
    page,
  }) => {
    const api = await openMore(page);
    const href = await faceHref(page);
    api.nick.nickname = null;
    api.nick.icon = null;
    await page.goto(href);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await page.waitForTimeout(800);
    await expect(statusWith(page, /얼굴/)).toHaveCount(0);
    await expect(submitButton(page)).toHaveCount(0);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
  });

  test("direct_open_with_a_ticket_shows_the_face_change_screen", async ({
    page,
  }) => {
    await openMore(page);
    const href = await faceHref(page);
    await page.goto(href);
    await expect(faceTitle(page)).toBeVisible();
    await expectNewFace(page, FIRST);
  });
});

test.describe("profile load failure when opening", () => {
  for (const [id, reply] of [
    ["503", { status: 503, body: { error: "unavailable" } }],
    ["cut", { status: 0, abort: true }],
  ] as const) {
    test(`profile_${id}_on_open_returns_to_more_with_toast_and_retry_and_no_automatic_retry`, async ({
      page,
    }) => {
      const api = await openMore(page);
      api.on("GET /me/profile", () => ({ ...reply }));
      const before = api.callsTo("GET /me/profile").length;
      await faceLink(page).click();
      await expect(statusWith(page, COPY.toastLoadFailed)).toBeVisible();
      await expect(retryButton(page)).toBeVisible();
      await expect.poll(() => pathname(page)).toBe(MORE_PATH);
      await expect(faceTitle(page)).toHaveCount(0);
      const afterFail = api.callsTo("GET /me/profile").length;
      expect(afterFail).toBeGreaterThan(before);
      await expectNoMoreCalls(page, api, "GET /me/profile", afterFail);
    });
  }

  test("profile_failure_retry_asks_for_the_profile_again", async ({ page }) => {
    const api = await openMore(page);
    api.on("GET /me/profile", () => ({ status: 0, abort: true }));
    await faceLink(page).click();
    await expect(retryButton(page)).toBeVisible();
    const afterFail = api.callsTo("GET /me/profile").length;
    api.off("GET /me/profile");
    await retryButton(page).click();
    await expect
      .poll(() => api.callsTo("GET /me/profile").length)
      .toBeGreaterThan(afterFail);
  });
});

test.describe("candidate failures", () => {
  for (const [id, reply] of [
    ["503", { status: 503, body: { error: "unavailable" } }],
    ["cut", { status: 0, abort: true }],
    ["empty", { status: 200, body: { candidates: [] } }],
  ] as const) {
    test(`first_candidates_${id}_leaves_the_face_spot_empty_with_a_line_and_main_button_off`, async ({
      page,
    }) => {
      const api = await openMore(page);
      api.on("POST /me/icon-candidates", () => ({ ...reply }));
      await faceLink(page).click();
      await expect(faceTitle(page)).toBeVisible();
      await expect(
        page.getByText(COPY.firstFailedLine, { exact: true }),
      ).toBeVisible();
      await expect(newFaceImg(page)).toHaveCount(0);
      await expect(submitButton(page)).toBeDisabled();
      await expect(otherFaceButton(page)).toBeEnabled();
      // 자동 재시도 없음
      await expectNoMoreCalls(page, api, "POST /me/icon-candidates", 1);
    });
  }

  test("after_first_failure_other_face_asks_again_and_shows_a_face", async ({
    page,
  }) => {
    const api = await openMore(page);
    api.on("POST /me/icon-candidates", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await faceLink(page).click();
    await expect(
      page.getByText(COPY.firstFailedLine, { exact: true }),
    ).toBeVisible();
    api.off("POST /me/icon-candidates");
    await otherFaceButton(page).click();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expect(newFaceImg(page)).toHaveCount(1);
    await expect(submitButton(page)).toBeEnabled();
  });

  test("other_face_failure_keeps_the_face_with_a_retry_toast_and_main_button_on", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    for (let j = 1; j < 8; j += 1) await otherFaceButton(page).click();
    await expectNewFace(page, candidate(0, 7));
    api.on("POST /me/icon-candidates", () => ({ status: 0, abort: true }));
    await otherFaceButton(page).click();
    await expect(statusWith(page, COPY.toastOtherFailed)).toBeVisible();
    await expect(retryButton(page)).toBeVisible();
    await expectNewFace(page, candidate(0, 7));
    await expect(submitButton(page)).toBeEnabled();
  });

  test("other_face_rate_limited_keeps_the_face_and_pauses_only_other_face", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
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
    await expect(submitButton(page)).toBeEnabled();
    await expect(
      page.getByRole("button", { name: /다른 얼굴/ }),
    ).toBeDisabled();
  });
});

test.describe("change request failures", () => {
  for (const [id, reply] of [
    ["503", { status: 503, body: { error: "unavailable" } }],
    ["cut", { status: 0, abort: true }],
  ] as const) {
    test(`change_${id}_closes_the_sheet_stays_with_the_same_face_and_shows_retry_toast`, async ({
      page,
    }) => {
      const api = await openFaceChange(page);
      api.on("PUT /me/icon", () => ({ ...reply }));
      await confirmChange(page);
      await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible();
      await expect(retryButton(page)).toBeVisible();
      await expect(sheet(page)).toHaveCount(0);
      await expect(faceTitle(page)).toBeVisible();
      await expectNewFace(page, FIRST);
      await expectNoMoreCalls(page, api, "PUT /me/icon", 1);
      expect(api.tickets).toBe(1);
    });
  }

  test("retry_after_a_failed_change_opens_the_sheet_again_before_sending", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", () => ({ status: 0, abort: true }));
    await confirmChange(page);
    await expect(retryButton(page)).toBeVisible();
    api.off("PUT /me/icon");
    await retryButton(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toContainText(COPY.sheetTitle);
    await expectNoMoreCalls(page, api, "PUT /me/icon", 1, 800);
    await sheetConfirm(page).click();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    expect(api.sentIcons()).toEqual([FIRST, FIRST]);
  });

  test("resending_after_an_unknown_result_that_did_go_through_ends_on_more", async ({
    page,
  }) => {
    // 첫 PUT은 서버에서 바뀌었지만 응답이 끊겼다. 다시 보내면 같은 얼굴이라 200(변경권 0이어도)
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", (call) => {
      api.putIcon(call.body);
      return { status: 0, abort: true };
    });
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible();
    api.off("PUT /me/icon");
    await toSheet(page);
    await sheetConfirm(page).click();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    await expect(faceLink(page)).toHaveCount(0);
  });

  test("change_with_no_answer_in_20_seconds_is_treated_like_a_cut", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", () => new Promise(() => undefined));
    await confirmChange(page);
    await expect.poll(() => api.callsTo("PUT /me/icon").length).toBe(1);
    await pauseClock(page);
    await page.clock.runFor(18_000);
    await expect(sheet(page)).toBeVisible();
    await expect(statusWith(page, COPY.toastChangeFailed)).toHaveCount(0);
    await page.clock.runFor(3_000);
    await page.clock.resume();
    await expect(statusWith(page, COPY.toastChangeFailed)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sheet(page)).toHaveCount(0);
    await expect(faceTitle(page)).toBeVisible();
  });

  test("invalid_icon_gets_new_candidates_and_a_server_toast_and_stays", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", () => ({
      status: 400,
      body: { error: "invalid_icon" },
    }));
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastServer)).toBeVisible();
    await expect(faceTitle(page)).toBeVisible();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(1, 0));
  });

  test("profile_required_goes_back_to_more", async ({ page }) => {
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", () => ({
      status: 409,
      body: { error: "profile_required" },
    }));
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
  });

  test("unauthorized_change_goes_to_the_web_first_address", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", () => {
      api.nick.loggedIn = false;
      return {
        status: 401,
        body: { error: "unauthorized" },
        headers: { "www-authenticate": "Bearer" },
      };
    });
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe("/");
  });
});

test.describe("nickname change is separate", () => {
  test("changing_the_face_does_not_send_a_nickname_change", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(0);
    await expect(nameLink(page, ME)).toBeVisible();
  });
});
