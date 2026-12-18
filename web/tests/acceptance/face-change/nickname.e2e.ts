// 프로필 수정 화면의 닉네임 영역(#487, 12-17 대표 결정: 닉네임 변경권 1장, 되돌리기·30일 제한 없음).
// 옛 닉네임 바꾸기 화면(#283, nickname-change/)의 닉네임 규칙 테스트(빈 칸, 21자, 겹침과 제안, 막는 이름, 끊김)를 여기로 옮겼다.
// 명세: flows 12-more.md "프로필 수정 화면 순서" 2·4·5·6, "분기표 (닉네임 영역)", "경계 상황", "스크린리더",
// 계약 answers PUT /me/nickname 검사 순서·응답 {nickname, nickname_changeable}·POST /me/nickname-suggestions(커밋 9a0d6cf),
// 문구 face-change-copy.md 3·4-2·5절(칸 아래 오류는 nickname-change-copy.md 5절 그대로).
import { expect, test, type Page } from "@playwright/test";
import { findSmallTouchTargets } from "../../e2e/principles";
import { pauseClock } from "../nickname-change/helpers";
import type { FakeApi } from "./fake-api";
import { ME, OLD_ICON } from "./fake-api";
import {
  alertWith,
  anyProfileEntry,
  backButton,
  COPY,
  exactly,
  expectFaceOpen,
  expectFaceLocked,
  expectFieldDescribedBy,
  expectNicknameLocked,
  expectNicknameOpen,
  expectNoMoreCalls,
  lockedLines,
  MORE_PATH,
  nicknameButton,
  nicknameField,
  openProfileEdit,
  pathname,
  profileTitle,
  PROFILE_PATH,
  retryButton,
  sendNickname,
  sheet,
  sheetCancel,
  sheetClose,
  sheetConfirm,
  statusWith,
  suggestionGroup,
  tapOutside,
  toNicknameSheet,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const undoButton = (p: Page) =>
  p.getByRole("button", { name: COPY.undo, exact: true });

/** 200이 아닌 응답 뒤: 시트가 닫히고 프로필 수정 화면, 칸 값 그대로, 변경권 그대로 */
async function expectStayed(
  page: Page,
  api: FakeApi,
  value: string,
): Promise<void> {
  await expect(sheet(page)).toHaveCount(0);
  expect(pathname(page)).toBe(PROFILE_PATH);
  await expect(profileTitle(page)).toBeVisible();
  await expectNicknameOpen(page, value);
  expect(api.nicknameTickets).toBe(1);
}

/** "닉네임 바꾸기"가 보이고 눌 수 있다 */
async function expectNicknameButtonShown(page: Page): Promise<void> {
  await expect(nicknameButton(page)).toHaveCount(1);
  await expect(nicknameButton(page)).toBeVisible();
  await expect(nicknameButton(page)).toBeEnabled();
}

/** 칸 아래 오류 문장과 제안 칩 글자(지금 상태) */
async function errorAndChips(
  page: Page,
): Promise<{ alerts: string[]; chips: string[] }> {
  return {
    alerts: (await alertWith(page).allInnerTexts()).map((t) => t.trim()),
    chips: (
      await suggestionGroup(page).getByRole("button").allInnerTexts()
    ).map((t) => t.trim()),
  };
}

test.describe("nickname field", () => {
  // 12-17 #542: 칸 값이 지금 닉네임과 글자까지 같으면 "닉네임 바꾸기"가 없다(꺼진 버튼으로도 두지 않는다)
  test("field_is_prefilled_with_the_current_nickname_and_there_is_no_nickname_button_while_it_is_the_same", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await expectNicknameOpen(page, ME);
    await expect(nicknameButton(page)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /닉네임 바꾸기/, disabled: true }),
    ).toHaveCount(0);
  });

  test("button_appears_when_the_value_differs_and_disappears_again_when_it_is_the_same", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    await expectNicknameButtonShown(page);
    await nicknameField(page).fill(ME);
    await expect(nicknameButton(page)).toHaveCount(0);
    await nicknameField(page).fill("보리");
    await expectNicknameButtonShown(page);
  });

  // 한 글자라도 다르면 보인다: 하나 더함, 하나 지움, 하나 바꿈, 키로 하나 쳐서 하나 지움
  const oneCharOff = [
    ["one_char_added", `${ME}a`],
    ["one_char_removed", ME.slice(0, -1)],
    ["one_char_replaced", `${ME.slice(0, -1)}꽃`],
  ] as const;
  for (const [id, typed] of oneCharOff) {
    test(`button_appears_when_${id}`, async ({ page }) => {
      await openProfileEdit(page);
      await nicknameField(page).fill(typed);
      await expectNicknameButtonShown(page);
    });
  }

  test("typing_one_key_shows_the_button_and_deleting_it_hides_the_button", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await nicknameField(page).focus();
    await page.keyboard.press("End");
    await page.keyboard.type("a");
    await expect(nicknameField(page)).toHaveValue(`${ME}a`);
    await expectNicknameButtonShown(page);
    await page.keyboard.press("Backspace");
    await expect(nicknameField(page)).toHaveValue(ME);
    await expect(nicknameButton(page)).toHaveCount(0);
  });

  const formOnlyShown = [
    ["case_only", "gini", "Gini"],
    ["spacing_only", "지니", "지 니"],
  ] as const;
  for (const [id, now, typed] of formOnlyShown) {
    test(`${id}_difference_shows_the_button_and_the_same_value_hides_it`, async ({
      page,
    }) => {
      await openProfileEdit(page, { nickname: now });
      await expect(nicknameButton(page)).toHaveCount(0);
      await nicknameField(page).fill(typed);
      await expectNicknameButtonShown(page);
      await nicknameField(page).fill(now);
      await expect(nicknameButton(page)).toHaveCount(0);
    });
  }

  test("button_appearing_is_not_announced_in_a_live_region", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    await expectNicknameButtonShown(page);
    const live = page.locator(
      '[aria-live="polite"], [aria-live="assertive"], [role="status"], [role="alert"]',
    );
    await expect(live.filter({ hasText: COPY.nicknameButton })).toHaveCount(0);
  });

  test("tab_from_the_field_goes_to_the_nickname_button", async ({ page }) => {
    await openProfileEdit(page);
    await nicknameField(page).fill("보리");
    await expectNicknameButtonShown(page);
    await nicknameField(page).focus();
    await page.keyboard.press("Tab");
    await expect(nicknameButton(page)).toBeFocused();
  });

  // 되돌려 적어 버튼이 없어져도 칸 아래 오류·제안 칩은 그것 때문에 바뀌지 않는다(그 줄의 규칙대로).
  // 그 줄의 규칙(적으면 오류가 지워지는지)은 이 테스트가 정하지 않는다: 다른 값을 적었을 때와 같은지만 본다.
  test("going_back_to_the_current_nickname_after_a_taken_error_hides_the_button_but_keeps_the_error_and_chips_as_another_edit_would", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await sendNickname(page, "눈오리");
    await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
    await expect(suggestionGroup(page).getByRole("button")).not.toHaveCount(0);
    await nicknameField(page).fill("눈오리2");
    await expectNicknameButtonShown(page);
    const afterOtherEdit = await errorAndChips(page);
    await nicknameField(page).fill(ME);
    await expect(nicknameButton(page)).toHaveCount(0);
    expect(await errorAndChips(page)).toEqual(afterOtherEdit);
  });

  test("going_back_to_the_current_nickname_after_a_blank_error_hides_the_button_but_keeps_the_error_as_another_edit_would", async ({
    page,
  }) => {
    await openProfileEdit(page);
    await nicknameField(page).fill("");
    await nicknameButton(page).click();
    await expect(alertWith(page)).toHaveText(exactly(COPY.empty));
    await nicknameField(page).fill("보리");
    await expectNicknameButtonShown(page);
    const afterOtherEdit = await errorAndChips(page);
    await nicknameField(page).fill(ME);
    await expect(nicknameButton(page)).toHaveCount(0);
    expect(await errorAndChips(page)).toEqual(afterOtherEdit);
  });

  const formOnly = [
    ["case_only", "gini", "Gini"],
    ["spacing_only", "지니", "지 니"],
  ] as const;
  for (const [id, now, typed] of formOnly) {
    test(`${id}_change_shows_the_button_and_uses_the_ticket`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page, { nickname: now });
      await expectNicknameOpen(page, now);
      await nicknameField(page).fill(typed);
      await expectNicknameButtonShown(page);
      await sendNickname(page, typed);
      await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
      expect(api.sentNicknames()).toEqual([typed]);
      expect(api.nicknameTickets).toBe(0);
      await expectNicknameLocked(page, typed);
    });
  }

  test("field_does_not_take_a_21st_character", async ({ page }) => {
    await openProfileEdit(page);
    await nicknameField(page).fill("");
    await nicknameField(page).pressSequentially("a".repeat(21));
    await expect(nicknameField(page)).toHaveValue("a".repeat(20));
  });

  const blanks = [
    ["empty", ""],
    ["spaces_only", "   "],
    ["ideographic_space_only", "　"],
  ] as const;
  for (const [id, value] of blanks) {
    // 12-17 #542: 빈 칸도 지금 닉네임과 다르므로 버튼이 보인다(띄어쓰기만 있어도 같다)
    test(`blank_field_${id}_shows_the_button_and_pressing_it_shows_the_error_under_the_field_without_a_sheet_or_request`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      await nicknameField(page).fill(value);
      await expectNicknameButtonShown(page);
      await nicknameButton(page).click();
      await expect(alertWith(page)).toHaveText(exactly(COPY.empty));
      await expect(sheet(page)).toHaveCount(0);
      await expectNoMoreCalls(page, api, "PUT /me/nickname", 0, 500);
    });
  }

  test("blank_error_is_tied_to_the_field", async ({ page }) => {
    await openProfileEdit(page);
    await nicknameField(page).fill("");
    await nicknameButton(page).click();
    await expect(alertWith(page)).toHaveText(exactly(COPY.empty));
    await expectFieldDescribedBy(page, COPY.empty);
  });
});

test.describe("nickname confirm sheet", () => {
  test("button_opens_a_modal_sheet_with_the_new_nickname_and_the_one_time_line_and_sends_nothing", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await toNicknameSheet(page, "보리");
    const s = sheet(page);
    await expect(s).toHaveCount(1);
    await expect(s).toHaveAttribute("aria-modal", "true");
    await expect(s).toContainText("보리");
    await expect(s.getByText(COPY.sheetLine, { exact: true })).toBeVisible();
    await expect(sheetConfirm(page)).toBeVisible();
    await expect(sheetCancel(page)).toBeVisible();
    await expect(sheetClose(page)).toBeVisible();
    // 30일 안내는 없다(12-17 대표)
    await expect(s).not.toContainText("30일");
    await expectNoMoreCalls(page, api, "PUT /me/nickname", 0, 800);
  });

  test("sheet_shows_the_field_value_as_typed_and_the_request_sends_it", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await toNicknameSheet(page, "ＡＢ 곰");
    await expect(sheet(page)).toContainText("ＡＢ 곰");
    await sheetConfirm(page).click();
    await expect.poll(() => api.callsTo("PUT /me/nickname").length).toBe(1);
    expect(api.sentNicknames()).toEqual(["ＡＢ 곰"]);
  });

  test("sheet_title_gets_the_focus", async ({ page }) => {
    await openProfileEdit(page);
    await toNicknameSheet(page, "보리");
    await expect(
      sheet(page).getByRole("heading", { name: COPY.nicknameSheetTitle }),
    ).toBeFocused();
  });

  const ways = [
    ["cancel", async (p: Page) => sheetCancel(p).click()],
    ["close_x", async (p: Page) => sheetClose(p).click()],
    ["escape", async (p: Page) => p.keyboard.press("Escape")],
    ["outside", async (p: Page) => tapOutside(p)],
    ["browser_back", async (p: Page) => p.goBack()],
  ] as const;
  for (const [id, close] of ways) {
    test(`nickname_sheet_${id}_closes_only_the_sheet_keeps_the_value_and_sends_nothing`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      await toNicknameSheet(page, "보리");
      await close(page);
      await expectStayed(page, api, "보리");
      await expectNoMoreCalls(page, api, "PUT /me/nickname", 0, 800);
    });
  }

  test("double_pressing_change_sends_one_request", async ({ page }) => {
    const api = await openProfileEdit(page);
    api.on("PUT /me/nickname", async (call) => {
      await new Promise((r) => setTimeout(r, 1_500));
      return api.putNickname(call.body);
    });
    await toNicknameSheet(page, "보리");
    await sheetConfirm(page).dblclick();
    await sheetConfirm(page)
      .click({ timeout: 500 })
      .catch(() => undefined);
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible({
      timeout: 10_000,
    });
    expect(api.callsTo("PUT /me/nickname")).toHaveLength(1);
  });

  test("while_sending_the_sheet_stays_and_cancel_close_and_back_are_off", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("PUT /me/nickname", async (call) => {
      await gate;
      return api.putNickname(call.body);
    });
    await sendNickname(page, "보리");
    await expect.poll(() => api.callsTo("PUT /me/nickname").length).toBe(1);
    await expect(sheet(page)).toBeVisible();
    await expect(sheetCancel(page)).toBeDisabled();
    await expect(sheetClose(page)).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeVisible();
    const n = await backButton(page).count();
    for (let i = 0; i < n; i += 1)
      await expect(backButton(page).nth(i)).toBeDisabled();
    release();
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
  });

  // #553: 시트 뒤 화면의 얼굴 단추도 보내는 중에는 꺼진다(flows 12-more.md 화면 순서 5 "화면의 다른 버튼은 꺼진다").
  // 모달 시트가 뒤 화면을 aria에서 빼도 단추 자체가 꺼져 있어야 하므로 includeHidden으로 찾는다.
  test("while_sending_the_nickname_the_face_button_behind_the_sheet_is_off", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    const face = page.getByRole("button", {
      name: COPY.faceButton,
      exact: true,
      includeHidden: true,
    });
    await expect(face).toHaveCount(1);
    await expect(face).toBeEnabled();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("PUT /me/nickname", async (call) => {
      await gate;
      return api.putNickname(call.body);
    });
    await sendNickname(page, "보리");
    await expect.poll(() => api.callsTo("PUT /me/nickname").length).toBe(1);
    await expect(sheet(page)).toBeVisible();
    await expect(face).toHaveCount(1);
    await expect(face).toBeDisabled();
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(0);
    release();
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expect(face).toBeEnabled();
  });
});

test.describe("nickname change succeeds", () => {
  test("success_with_the_face_still_changeable_stays_and_locks_the_nickname_area_with_a_toast", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await sendNickname(page, "보리");
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expectNicknameLocked(page, "보리");
    await expect(lockedLines(page)).toHaveCount(1);
    await expectFaceOpen(page);
    await expect(undoButton(page)).toHaveCount(0);
    await expect(retryButton(page)).toHaveCount(0);
    expect(api.nicknameTickets).toBe(0);
  });

  test("locked_nickname_shows_the_saved_value_from_the_response", async ({
    page,
  }) => {
    await openProfileEdit(page);
    // 서버는 정리한 값(NFKC)을 저장하고 돌려준다
    await sendNickname(page, "ＡＢ곰");
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expectNicknameLocked(page, "AB곰");
  });

  test("screen_asks_for_the_profile_again_after_success", async ({ page }) => {
    const api = await openProfileEdit(page);
    await sendNickname(page, "보리");
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expect
      .poll(() =>
        api.callsAfter("GET /me/profile", api.callsTo("PUT /me/nickname")[0]),
      )
      .toBeGreaterThan(0);
  });

  test("success_with_the_face_already_used_up_goes_to_more_with_the_toast_and_the_new_name", async ({
    page,
  }) => {
    await openProfileEdit(page, { iconTickets: 0 });
    await sendNickname(page, "보리");
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expect(page.getByText("보리", { exact: true }).first()).toBeVisible();
    await expect(anyProfileEntry(page)).toHaveCount(0);
  });

  test("success_toast_does_not_wait_for_the_profile_refetch", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    api.on("PUT /me/nickname", (call) => {
      api.on("GET /me/profile", () => new Promise(() => undefined));
      return api.putNickname(call.body);
    });
    await sendNickname(page, "보리");
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expectNicknameLocked(page, "보리");
  });
});

test.describe("taken name", () => {
  test("taken_name_shows_the_error_and_server_suggestion_chips_and_a_chip_only_fills_the_field", async ({
    page,
  }) => {
    const api = await openProfileEdit(page, {
      suggestions: [["포근한 눈오리", "졸린 눈오리", "배고픈 별"]],
    });
    await sendNickname(page, "눈오리");
    await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
    await expectStayed(page, api, "눈오리");
    const asked = api.callsTo("POST /me/nickname-suggestions");
    expect(asked).toHaveLength(1);
    expect(asked[0]?.body).toEqual({ nickname: "눈오리" });
    const chips = suggestionGroup(page).getByRole("button");
    await expect(chips).toHaveText([
      "포근한 눈오리",
      "졸린 눈오리",
      "배고픈 별",
    ]);
    await chips.nth(1).click();
    await expect(nicknameField(page)).toHaveValue("졸린 눈오리");
    await expect(sheet(page)).toHaveCount(0);
    await expectNoMoreCalls(page, api, "PUT /me/nickname", 1, 800);
    await expectFieldDescribedBy(page, COPY.taken);
  });

  test("suggestion_chips_are_at_least_48px", async ({ page }) => {
    await openProfileEdit(page);
    await sendNickname(page, "눈오리");
    await expect(
      suggestionGroup(page).getByRole("button").first(),
    ).toBeVisible();
    expect(await findSmallTouchTargets(page)).toEqual([]);
  });

  test("taken_name_differing_only_by_spacing_is_still_taken", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await sendNickname(page, "눈 오리");
    await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
    await expectStayed(page, api, "눈 오리");
  });

  test("name_held_by_another_account_looks_the_same_as_a_taken_name", async ({
    page,
  }) => {
    await openProfileEdit(page, {
      othersHeld: ["구름"],
      suggestions: [["포근한 구름", "졸린 구름"]],
    });
    await sendNickname(page, "구름");
    await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
    await expect(suggestionGroup(page).getByRole("button")).toHaveCount(2);
  });

  const noChip: [string, (api: FakeApi) => void][] = [
    [
      "zero_suggestions",
      (api) =>
        void api.on("POST /me/nickname-suggestions", () => ({
          status: 200,
          body: { suggestions: [] },
        })),
    ],
    [
      "rate_limited",
      (api) =>
        void api.on("POST /me/nickname-suggestions", () => ({
          status: 429,
          body: { error: "too_many_requests" },
          headers: { "retry-after": "37" },
        })),
    ],
    [
      "failed_503",
      (api) =>
        void api.on("POST /me/nickname-suggestions", () => ({
          status: 503,
          body: { error: "unavailable" },
        })),
    ],
    [
      "network_cut",
      (api) =>
        void api.on("POST /me/nickname-suggestions", () => ({
          status: 0,
          abort: true,
        })),
    ],
  ];
  for (const [id, arrange] of noChip) {
    test(`taken_name_with_${id}_shows_the_no_suggestion_line_and_no_chips`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      arrange(api);
      await sendNickname(page, "눈오리");
      await expect(alertWith(page)).toHaveText(exactly(COPY.takenNoSuggestion));
      await expectStayed(page, api, "눈오리");
      await expect(suggestionGroup(page)).toHaveCount(0);
      await expectNoMoreCalls(page, api, "PUT /me/nickname", 1, 500);
    });
  }

  test("picked_suggestion_taken_in_the_meantime_shows_the_error_and_new_suggestions", async ({
    page,
  }) => {
    const api = await openProfileEdit(page, {
      suggestions: [
        ["포근한 눈오리", "졸린 눈오리"],
        ["엉뚱한 눈오리", "반짝이는 별"],
      ],
    });
    await sendNickname(page, "눈오리");
    await suggestionGroup(page)
      .getByRole("button", { name: "포근한 눈오리", exact: true })
      .click();
    api.others.push("포근한 눈오리");
    await nicknameButton(page).click();
    await expect(sheet(page)).toBeVisible();
    await sheetConfirm(page).click();
    await expect(alertWith(page)).toHaveText(exactly(COPY.taken));
    await expect(suggestionGroup(page).getByRole("button")).toHaveText([
      "엉뚱한 눈오리",
      "반짝이는 별",
    ]);
    expect(api.callsTo("POST /me/nickname-suggestions")).toHaveLength(2);
    expect(api.callsTo("POST /me/nickname-suggestions")[1]?.body).toEqual({
      nickname: "포근한 눈오리",
    });
    expect(api.nicknameTickets).toBe(1);
  });
});

test.describe("blocked name", () => {
  test("blocked_name_shows_the_error_under_the_field_and_stays", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    await sendNickname(page, "운영자");
    await expect(alertWith(page)).toHaveText(exactly(COPY.blocked));
    await expectStayed(page, api, "운영자");
    await expectFieldDescribedBy(page, COPY.blocked);
    expect(api.callsTo("POST /me/nickname-suggestions")).toHaveLength(0);
  });

  test("stored_name_that_became_blocked_cannot_take_a_spacing_fix_and_keeps_the_name", async ({
    page,
  }) => {
    const api = await openProfileEdit(page, { nickname: "관리자곰" });
    await sendNickname(page, "관리자 곰");
    await expect(alertWith(page)).toHaveText(exactly(COPY.blocked));
    await expectStayed(page, api, "관리자 곰");
    expect(api.nickname).toBe("관리자곰");
  });
});

test.describe("other device and session", () => {
  test("nickname_changed_on_another_device_locks_the_area_with_that_name_and_a_toast", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    api.changeNicknameFromAnotherDevice("구름");
    await sendNickname(page, "보리");
    await expect(statusWith(page, COPY.toastNicknameAlready)).toBeVisible();
    expect(pathname(page)).toBe(PROFILE_PATH);
    await expectNicknameLocked(page, "구름");
    await expectFaceOpen(page);
    expect(api.nickname).toBe("구름");
  });

  test("nickname_changed_on_another_device_with_the_face_used_up_goes_to_more_with_the_toast", async ({
    page,
  }) => {
    const api = await openProfileEdit(page, { iconTickets: 0 });
    api.changeNicknameFromAnotherDevice("구름");
    await sendNickname(page, "보리");
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
    await expect(statusWith(page, COPY.toastNicknameAlready)).toBeVisible();
    await expect(page.getByText("구름", { exact: true }).first()).toBeVisible();
  });

  test("unavailable_is_shown_even_when_the_name_is_also_taken", async ({
    page,
  }) => {
    // 계약 검사 순서: 변경권 0(4)이 겹침(5)보다 먼저다. 겹침 오류·제안은 나오지 않는다
    const api = await openProfileEdit(page);
    api.changeNicknameFromAnotherDevice("구름");
    await sendNickname(page, "눈오리");
    await expect(statusWith(page, COPY.toastNicknameAlready)).toBeVisible();
    await expect(alertWith(page)).toHaveCount(0);
    expect(api.callsTo("POST /me/nickname-suggestions")).toHaveLength(0);
  });

  test("profile_required_goes_to_more", async ({ page }) => {
    const api = await openProfileEdit(page);
    api.on("PUT /me/nickname", () => ({
      status: 409,
      body: { error: "profile_required" },
    }));
    await sendNickname(page, "보리");
    await expect.poll(() => pathname(page)).toBe(MORE_PATH);
  });

  test("session_ended_401_goes_to_the_first_address", async ({ page }) => {
    const api = await openProfileEdit(page);
    api.loggedIn = false;
    await sendNickname(page, "보리");
    await expect.poll(() => pathname(page)).toBe("/");
  });
});

test.describe("send failure", () => {
  const failures: [string, (api: FakeApi) => void][] = [
    [
      "server_503",
      (api) =>
        void api.on("PUT /me/nickname", () => ({
          status: 503,
          body: { error: "unavailable" },
        })),
    ],
    [
      "network_cut",
      (api) =>
        void api.on("PUT /me/nickname", () => ({ status: 0, abort: true })),
    ],
  ];
  for (const [id, arrange] of failures) {
    test(`send_failure_${id}_shows_a_toast_with_retry_keeps_the_value_and_does_not_retry_by_itself`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      arrange(api);
      await sendNickname(page, "보리");
      const toast = statusWith(page, COPY.toastNicknameFailed);
      await expect(toast).toBeVisible();
      await expect(retryButton(page)).toBeVisible();
      await expectStayed(page, api, "보리");
      await expectNoMoreCalls(page, api, "PUT /me/nickname", 1, 1500);
    });

    test(`send_failure_${id}_retry_opens_the_sheet_again_and_sends_only_after_confirm`, async ({
      page,
    }) => {
      const api = await openProfileEdit(page);
      arrange(api);
      await sendNickname(page, "보리");
      await expect(retryButton(page)).toBeVisible();
      api.off("PUT /me/nickname");
      await retryButton(page).click();
      await expect(sheet(page)).toBeVisible();
      await expectNoMoreCalls(page, api, "PUT /me/nickname", 1, 500);
      await sheetConfirm(page).click();
      await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
      expect(api.sentNicknames()).toEqual(["보리", "보리"]);
    });
  }

  test("change_with_no_answer_in_20_seconds_is_treated_like_a_cut", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    api.on("PUT /me/nickname", () => new Promise(() => undefined));
    test.setTimeout(90_000);
    await sendNickname(page, "보리");
    await expect.poll(() => api.callsTo("PUT /me/nickname").length).toBe(1);
    await pauseClock(page);
    await page.clock.runFor(18_000);
    await expect(sheet(page)).toBeVisible();
    await expect(statusWith(page, COPY.toastNicknameFailed)).toHaveCount(0);
    await page.clock.runFor(3_000);
    await page.clock.resume();
    await expect(statusWith(page, COPY.toastNicknameFailed)).toBeVisible({
      timeout: 30_000,
    });
    await expectStayed(page, api, "보리");
  });

  test("pressing_again_after_a_cut_that_already_changed_the_name_goes_through_the_sheet_and_uses_one_ticket", async ({
    page,
  }) => {
    const api = await openProfileEdit(page);
    // 서버에서는 바뀌었지만 응답이 끊겼다
    api.on("PUT /me/nickname", (call) => {
      api.putNickname(call.body);
      api.off("PUT /me/nickname");
      return { status: 0, abort: true };
    });
    await sendNickname(page, "보리");
    await expect(statusWith(page, COPY.toastNicknameFailed)).toBeVisible();
    expect(api.nicknameTickets).toBe(0);
    await nicknameButton(page).click();
    await expect(sheet(page)).toBeVisible();
    await sheetConfirm(page).click();
    // 같은 글자라 200(바뀐 것 없음, 변경권 그대로)
    await expect(statusWith(page, COPY.toastNicknameChanged)).toBeVisible();
    await expectNicknameLocked(page, "보리");
    expect(api.sentNicknames()).toEqual(["보리", "보리"]);
    expect(api.nicknameTickets).toBe(0);
  });
});

test.describe("face area is untouched by nickname errors", () => {
  test("nickname_error_does_not_change_the_face_area", async ({ page }) => {
    const api = await openProfileEdit(page, { iconTickets: 0 });
    await sendNickname(page, "운영자");
    await expect(alertWith(page)).toHaveText(exactly(COPY.blocked));
    await expectFaceLocked(page, OLD_ICON);
    expect(api.callsTo("PUT /me/icon")).toHaveLength(0);
  });
});
