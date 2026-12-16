// 얼굴 바꾸기 화면과 확인 시트, 성공(#487).
// 명세: flows 12-more.md "얼굴 바꾸기 화면 순서" 1–5, 분기표 "주 버튼"·"시트에서 닫기…"·"시트에서 바꾸기 × 아무도 안 쓰고 안 잡힌 얼굴",
// "스크린리더"(제목 처음 포커스, 새 얼굴 role=img "새 얼굴: …", 시트의 두 얼굴), 계약 answers PUT /me/icon(요청 {"icon": Icon}, 응답 {icon, icon_changeable}),
// 문구 face-change-copy.md 1–4절. 되돌리기 없음(❓Q12-487b 기본값 A).
import { expect, test, type Page } from "@playwright/test";
import { escapeRe, lookWordsUpToOutfit } from "../flow-01/helpers";
import { batch, candidate, ME, OLD_ICON } from "./fake-api";
import {
  backButton,
  COPY,
  confirmChange,
  expectDrawnFrom,
  expectNewFace,
  expectNoMoreCalls,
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
  sheetCancel,
  sheetClose,
  sheetConfirm,
  statusWith,
  submitButton,
  tapOutside,
  toSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FIRST = candidate(0, 0);
const SECOND = candidate(0, 1);

test.describe("face change screen", () => {
  test("screen_shows_title_one_time_line_new_face_other_face_and_main_button", async ({
    page,
  }) => {
    await openFaceChange(page);
    await expect(faceTitle(page)).toBeVisible();
    await expect(page.getByText(COPY.line, { exact: true })).toBeVisible();
    await expectNewFace(page, FIRST);
    await expect(otherFaceButton(page)).toBeEnabled();
    await expect(submitButton(page)).toBeEnabled();
    await expect(backButton(page)).toBeVisible();
  });

  test("opening_the_screen_asks_for_the_profile_and_for_candidates", async ({
    page,
  }) => {
    const api = await openMore(page);
    const profileBefore = api.callsTo("GET /me/profile").length;
    await faceLink(page).click();
    await expect(faceTitle(page)).toBeVisible();
    await expect
      .poll(() => api.callsTo("GET /me/profile").length)
      .toBeGreaterThan(profileBefore);
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(1);
  });

  test("title_gets_the_first_focus", async ({ page }) => {
    await openFaceChange(page);
    await expect(faceTitle(page)).toBeFocused();
  });

  test("new_face_is_not_the_current_face", async ({ page }) => {
    await openFaceChange(page);
    await expect(
      page.getByRole("img", {
        name: new RegExp(
          `^\\s*${escapeRe(COPY.newFacePrefix)}.*${escapeRe(lookWordsUpToOutfit(OLD_ICON))}`,
        ),
      }),
    ).toHaveCount(0);
  });

  test("while_loading_the_face_spot_is_empty_and_buttons_are_off", async ({
    page,
  }) => {
    const api = await openMore(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("POST /me/icon-candidates", async () => {
      await gate;
      return undefined;
    });
    await faceLink(page).click();
    await expect(faceTitle(page)).toBeVisible();
    await expect(newFaceImg(page)).toHaveCount(0);
    await expect(submitButton(page)).toBeDisabled();
    await expect(otherFaceButton(page)).toBeDisabled();
    release();
    await expectNewFace(page, FIRST);
    await expect(submitButton(page)).toBeEnabled();
  });

  test("other_face_shows_the_next_candidate_and_sends_no_change", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
  });

  test("other_face_change_is_announced_with_the_new_face_name", async ({
    page,
  }) => {
    await openFaceChange(page);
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
    const api = await openFaceChange(page);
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

  test("reload_gets_new_candidates_instead_of_keeping_the_shown_face", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await page.reload();
    await expect(faceTitle(page)).toBeVisible();
    await expect
      .poll(() => api.callsTo("POST /me/icon-candidates").length)
      .toBe(2);
    await expectNewFace(page, candidate(1, 0));
  });

  test("back_returns_to_more_without_asking_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await backButton(page).click();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(sheet(page)).toHaveCount(0);
    await expect(faceLink(page)).toBeVisible();
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
    expect(api.tickets).toBe(1);
  });
});

test.describe("confirm sheet", () => {
  test("main_button_opens_a_modal_sheet_with_title_line_and_buttons_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await toSheet(page);
    const s = sheet(page);
    await expect(s).toHaveAttribute("aria-modal", "true");
    await expect(s).toContainText(COPY.sheetTitle);
    await expect(s.getByText(COPY.sheetLine, { exact: true })).toBeVisible();
    await expect(sheetConfirm(page)).toBeVisible();
    await expect(sheetCancel(page)).toBeVisible();
    await expect(sheetClose(page)).toBeVisible();
    await expectNoMoreCalls(page, api, "PUT /me/icon", 0, 800);
  });

  test("sheet_shows_the_current_face_and_the_face_to_change_to", async ({
    page,
  }) => {
    await openFaceChange(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await toSheet(page);
    const s = sheet(page);
    await expect(
      s.getByRole("img", {
        name: new RegExp(
          `^\\s*${escapeRe(COPY.sheetNowPrefix)}.*${escapeRe(lookWordsUpToOutfit(OLD_ICON))}`,
        ),
      }),
    ).toHaveCount(1);
    await expect(
      s.getByRole("img", {
        name: new RegExp(escapeRe(lookWordsUpToOutfit(SECOND))),
      }),
    ).toHaveCount(1);
  });

  const ways = [
    ["cancel", async (p: Page) => sheetCancel(p).click()],
    ["close_x", async (p: Page) => sheetClose(p).click()],
    ["escape", async (p: Page) => p.keyboard.press("Escape")],
    ["outside", async (p: Page) => tapOutside(p)],
    ["browser_back", async (p: Page) => p.goBack()],
  ] as const;
  for (const [id, close] of ways) {
    test(`sheet_${id}_closes_only_the_sheet_keeps_the_new_face_and_sends_nothing`, async ({
      page,
    }) => {
      const api = await openFaceChange(page);
      await otherFaceButton(page).click();
      await expectNewFace(page, SECOND);
      const screenPath = pathname(page);
      await toSheet(page);
      await close(page);
      await expect(sheet(page)).toHaveCount(0);
      await expect(faceTitle(page)).toBeVisible();
      expect(pathname(page)).toBe(screenPath);
      await expectNewFace(page, SECOND);
      await expectNoMoreCalls(page, api, "PUT /me/icon", 0, 800);
      expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(1);
      expect(api.tickets).toBe(1);
    });
  }
});

test.describe("change succeeds", () => {
  test("confirm_sends_one_put_with_the_shown_face", async ({ page }) => {
    const api = await openFaceChange(page);
    await otherFaceButton(page).click();
    await expectNewFace(page, SECOND);
    await confirmChange(page);
    await expect.poll(() => api.callsTo("PUT /me/icon").length).toBe(1);
    expect(api.sentIcons()).toEqual([SECOND]);
  });

  test("success_returns_to_more_with_toast_face_changed_and_no_undo", async ({
    page,
  }) => {
    await openFaceChange(page);
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await expect(faceTitle(page)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: COPY.undo, exact: true }),
    ).toHaveCount(0);
  });

  test("after_success_more_shows_the_new_face_without_the_face_link", async ({
    page,
  }) => {
    await openFaceChange(page);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    await expect(faceLink(page)).toHaveCount(0);
    await expect(nameLink(page, ME)).toBeVisible();
    const face = await findBigFace(page);
    await expectDrawnFrom(
      page,
      face,
      FIRST,
      OLD_ICON,
      "바꾼 뒤 더보기 큰 얼굴",
    );
  });

  test("more_takes_the_new_face_from_the_put_response_even_before_the_profile_reloads", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    // PUT 뒤의 GET /me/profile은 붙잡아 둔다. 얼굴과 배지가 응답만으로 바뀌는지 본다(화면 순서 5-2)
    api.on("PUT /me/icon", (call) => {
      api.on("GET /me/profile", () => new Promise(() => undefined));
      return api.putIcon(call.body);
    });
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(faceLink(page)).toHaveCount(0);
    const face = await findBigFace(page);
    await expectDrawnFrom(page, face, FIRST, OLD_ICON, "응답으로 그린 큰 얼굴");
  });

  test("more_asks_for_the_profile_again_after_success", async ({ page }) => {
    const api = await openFaceChange(page);
    await confirmChange(page);
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect
      .poll(() =>
        api.callsAfter("GET /me/profile", api.callsTo("PUT /me/icon")[0]),
      )
      .toBeGreaterThan(0);
  });

  test("reloading_more_after_success_still_shows_the_new_face_without_the_link", async ({
    page,
  }) => {
    await openFaceChange(page);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    await page.reload();
    await expect(nameLink(page, ME)).toBeVisible();
    await expect(faceLink(page)).toHaveCount(0);
    const face = await findBigFace(page);
    await expectDrawnFrom(page, face, FIRST, OLD_ICON, "새로고침 뒤 큰 얼굴");
  });

  test("double_pressing_change_sends_one_request", async ({ page }) => {
    const api = await openFaceChange(page);
    api.on("PUT /me/icon", async (call) => {
      await new Promise((r) => setTimeout(r, 1_500));
      return api.putIcon(call.body);
    });
    await toSheet(page);
    await sheetConfirm(page).dblclick();
    await sheetConfirm(page)
      .click({ timeout: 500 })
      .catch(() => undefined);
    await expect
      .poll(() => pathname(page), { timeout: 10_000 })
      .toBe(MORE_PATH);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(1);
  });

  test("while_sending_cancel_close_back_and_other_face_are_off", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("PUT /me/icon", async (call) => {
      await gate;
      return api.putIcon(call.body);
    });
    await confirmChange(page);
    await expect.poll(() => api.callsTo("PUT /me/icon").length).toBe(1);
    // 시트를 연 채로 보낸다
    await expect(sheet(page)).toBeVisible();
    await expect(sheetCancel(page)).toBeDisabled();
    await expect(sheetClose(page)).toBeDisabled();
    // Escape·바깥 누르기도 닫지 않는다
    await page.keyboard.press("Escape");
    await tapOutside(page);
    await expect(sheet(page)).toBeVisible();
    // 머리 ←와 "다른 얼굴"도 꺼진다(시트 뒤에 있어 aria에서 빠졌으면 셀 수 없다. 남아 있으면 꺼져 있어야 한다)
    for (const loc of [backButton(page), otherFaceButton(page)]) {
      const n = await loc.count();
      for (let i = 0; i < n; i += 1) await expect(loc.nth(i)).toBeDisabled();
    }
    release();
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
  });

  test("success_toast_has_no_retry_or_undo_button", async ({ page }) => {
    await openFaceChange(page);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    await expect(retryButton(page)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: COPY.undo, exact: true }),
    ).toHaveCount(0);
  });

  test("a_used_up_ticket_stays_used_the_next_visit_has_no_face_link", async ({
    page,
  }) => {
    const api = await openFaceChange(page);
    await confirmChange(page);
    await expect(statusWith(page, COPY.toastChanged)).toBeVisible();
    expect(api.tickets).toBe(0);
    await nameLink(page, ME).click();
    await expect(
      page.getByRole("heading", { name: "닉네임 바꾸기", exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(nameLink(page, ME)).toBeVisible();
    await expect(faceLink(page)).toHaveCount(0);
  });
});

test.describe("batches are distinct (test data check)", () => {
  test("test_candidates_have_distinct_spoken_names", () => {
    const names = [...batch(0), ...batch(1), OLD_ICON].map(lookWordsUpToOutfit);
    expect(new Set(names).size).toBe(names.length);
  });
});
