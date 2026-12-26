// #506: 고치기 중 세션이 끝남(401)과 계정. 바꿔 남기기 확인 시트를 거쳐 보낸 요청(확인된 보냄)이 401을 받은 뒤
// 번호 로그인이 같은 계정이면 다시 묻지 않고 그 모양 그대로 이어 보내고, 다른 계정이면 보내지 않고 앞 계정의 글을 모두 지운다.
// 명세: docs/design/flows/03-answer.md "planner 판단: 고치기 중 `401`과 계정 (12-17 #506)"(표, 그냥 [고치기]의 401,
// "절대 일어나지 않는다"), "경계" 표 `401` 줄, "임시 저장된 글" 경계 표(시트를 연 사이 그 답이 지워짐, 시즌이 닫힘,
// 확인 뒤 `401`). 04-login.md 화면 순서 1–3, 분기표 "로그인 중 시트를 닫음", "번호·닉네임 단계에서 새로고침".
// 문구 docs/content/my-answer-read-edit-copy.md 5·14·15. 계약: contracts/auth.md 로그인 응답 user.id, `GET /auth/me`,
// contracts/answers.md PATCH(① 401 ② 404 ⑤b 409 season_closed). 새 계약 없음.
// 테스트하지 않는 것: 카카오 길(명세 표의 카카오 줄, 04-login.md "돌아갈 곳"에 줄이 없다. README 남은 것),
// 닉네임 짓기 전 다른 계정, 로그인 실패(인증번호 잠금 등)의 머묾.
import { expect, test, type Page } from "@playwright/test";
import {
  q as qBefore,
  type Call,
  type FakeApi as BeforeApi,
  type FakeApiOptions as BeforeOptions,
} from "../flow-02/fake-api";
import { openSheet, openYard, tree } from "../flow-02/helpers";
import {
  expectReadOnlyBody,
  installBefore,
  setSeasonClosed,
} from "../closed-season/helpers";
import {
  REPLACE_TITLE,
  REPLACE_TITLE_LEAVE_AGAIN,
  REPLACE_TITLE_PRIVATE,
  SAVE_FAILED,
  alreadyLink,
  answerWrites,
  appendText,
  closeEdit,
  deviceHas,
  editButton,
  expectChanged,
  expectEditMode,
  expectReadMode,
  expectTempRow,
  installBeforeWithLogin,
  leaveAgainIn,
  leaveIn,
  makeTempSaved,
  mineRow,
  newRow,
  paper,
  patches,
  privateConfirmSheet,
  replaceLeave,
  replaceSave,
  replaceSheet,
  replaceSheetLeaveAgain,
  replaceSheetVisibleAnswer,
  saveIn,
  tapToEdit,
  tempLoad,
  tempRegion,
  toPrivateIn,
  toastExactly,
  writer,
} from "./helpers";
import {
  ANSWER_GONE,
  FAILED_BAND,
  LOGGED_IN_TOAST,
  OTHER_BODY,
  addAccounts,
  closeLoginSheet,
  expectLoginSheet,
  goToPhoneStep,
  loginDialog,
  phoneLoginInSheet,
  screenText,
  watchTexts,
  type Accounts,
  type TextWatch,
} from "./session";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const EXISTING = "다른 기기에서 먼저 남긴 목도리 이야기";
const WRITTEN = "이 기기에서 방금 쓴 털장갑 이야기";
const TAIL = " 그리고 눈사람";
const LOADED = `${WRITTEN}${TAIL}`;
/** makeTempSaved가 질문 1에 둔 앞 계정의 보이는 답 */
const OLD_Q1 = "창문 열고 환기하기";
const PRIVATE_SHEET_TITLE = "이 답을 나만 볼까요?";
/** 앞 계정의 글: 다른 계정으로 로그인한 뒤 화면·기기 어디에도 없어야 한다 */
const PREVIOUS_ACCOUNT_TEXTS = [WRITTEN, TAIL.trim(), EXISTING, OLD_Q1];

const WATCHED = [
  REPLACE_TITLE,
  REPLACE_TITLE_PRIVATE,
  REPLACE_TITLE_LEAVE_AGAIN,
  SAVE_FAILED,
  PRIVATE_SHEET_TITLE,
  ANSWER_GONE,
  FAILED_BAND,
  LOGGED_IN_TOAST,
];

interface Setup {
  api: BeforeApi;
  acc: Accounts;
  watch: TextWatch;
  /** 준비가 끝났을 때까지의 답 바꾸는 요청 수(임시 저장된 글을 만든 POST 409 하나 등) */
  writes0: number;
}

/** 준비가 끝난 뒤 나간 /answers의 POST·PATCH·DELETE 수 */
const newWrites = (s: Setup): number => answerWrites(s.api).length - s.writes0;

const mineQ0 = (api: BeforeApi) =>
  api.mine.find((a) => a.question_id === qBefore(0).id);

/**
 * 임시 저장된 글을 만들고 "남긴 답 보기" → 내 답 읽기 → [불러와 고치기] → 불러온 고치기.
 * 글 끝에 TAIL을 덧붙이고(고치기 저장분 = LOADED) 저장될 틈을 준다. 계정 둘과 화면 감시를 단다.
 */
async function loadedEdit(
  page: Page,
  o: {
    existingPrivate?: boolean;
    install?: (page: Page, opts: BeforeOptions) => Promise<BeforeApi>;
  } = {},
): Promise<Setup> {
  const watch = await watchTexts(page, WATCHED);
  const api = await makeTempSaved(page, {
    written: WRITTEN,
    existing: EXISTING,
    ...(o.existingPrivate ? { existingPrivate: true } : {}),
    ...(o.install ? { install: o.install } : {}),
  });
  const acc = addAccounts(api);
  await alreadyLink(page).click();
  await expectReadMode(page, EXISTING);
  await expectTempRow(page, WRITTEN);
  await tempLoad(page).click();
  await expectChanged(page, WRITTEN);
  await appendText(page, TAIL);
  await page.waitForTimeout(1_200);
  return { api, acc, watch, writes0: answerWrites(api).length };
}

/** 닫힌 시즌으로 바꿀 수 있는 가짜 API(../closed-season/helpers.ts installBefore, 처음엔 열린 시즌) */
const closable = (p: Page, opts: BeforeOptions) =>
  installBefore(p, { ...opts, closed: false });

/** 확인된 보냄의 모양(03 #506 "확인된 보냄"): 남기기 `{body}`, 나만 보기 `{body, is_private: true}`, 다시 남기기 `{body, is_private: false}` */
type Shape = "leave" | "make_private" | "leave_again";

/**
 * 불러온 고치기에서 그 누름 → 바꿔 남기기 확인 시트 확인까지(나만 보기는 이어 나만 보기 시트 "나만 보기").
 * 12-22 #691: 머리 알약·시트 버튼은 "저장". "다시 남기기" 길만 앞 판 14a 제목과 "남기기".
 */
async function confirmedSend(page: Page, shape: Shape): Promise<void> {
  if (shape === "leave") await saveIn(page).click();
  else if (shape === "make_private") await toPrivateIn(page).click();
  else await leaveAgainIn(page).click();
  if (shape === "leave_again") {
    await expect(replaceSheetLeaveAgain(page)).toBeVisible();
    await replaceLeave(page).click();
  } else {
    await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
    await replaceSave(page).click();
  }
  if (shape === "make_private") {
    await expect(privateConfirmSheet(page)).toBeVisible();
    await privateConfirmSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
  }
}

/** 세션을 끊고 확인된 보냄을 보낸다 → PATCH 하나가 401 → 로그인 시트. 그 아래 불러온 고치기는 그대로 */
async function confirmedSendGets401(
  page: Page,
  s: Setup,
  shape: Shape = "leave",
): Promise<void> {
  s.acc.cut();
  await confirmedSend(page, shape);
  await expect.poll(() => patches(s.api).length).toBe(1);
  await expectLoginSheet(page);
  await expect(replaceSheet(page)).toHaveCount(0);
  await expect(paper(page), "글 그대로").toHaveValue(LOADED);
  expect(mineQ0(s.api)?.body, "서버의 답은 그대로").toBe(EXISTING);
}

const expectedShape = (shape: Shape): Record<string, unknown> =>
  shape === "make_private"
    ? { body: LOADED, is_private: true }
    : shape === "leave_again"
      ? { body: LOADED, is_private: false }
      : { body: LOADED };

/** PATCH 본문이 그 모양이다. 남기기는 `{body}`이고 is_private가 있으면 지금 값과 같다(README 모호한 점 13) */
function expectShape(
  call: Call | undefined,
  shape: Shape,
  currentPrivate = false,
): void {
  const b = call?.body as Record<string, unknown>;
  if (shape === "leave") {
    expect(b["body"], "PATCH {body}").toBe(LOADED);
    if ("is_private" in b) expect(b["is_private"]).toBe(currentPrivate);
  } else expect(b).toEqual(expectedShape(shape));
}

/** 불러온 고치기에 머문다: 글쓰기 열림, 글 그대로, 쓸 수 있음, 입력칸 포커스, 고치기 모양 */
async function expectStillLoadedEdit(page: Page, text: string): Promise<void> {
  await page.waitForTimeout(400);
  await expect(writer(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(paper(page), "입력칸에 포커스").toBeFocused();
  await expect(closeEdit(page)).toBeVisible();
}

/** 앞 계정의 글이 화면(보이는 글·입력칸 값)과 기기 저장소 어디에도 없다 */
async function expectNoPreviousAccountText(
  page: Page,
  where: string,
): Promise<void> {
  const shown = await screenText(page);
  for (const t of PREVIOUS_ACCOUNT_TEXTS)
    expect(shown, `${where}: 화면에 앞 계정의 글 "${t}"가 없다`).not.toContain(
      t,
    );
  for (const t of [WRITTEN, TAIL.trim()])
    expect(
      await deviceHas(page, t),
      `${where}: 기기 저장소에 앞 계정의 글 "${t}"가 없다`,
    ).toBe(false);
}

/** "이 답은 이제 없어요"(문구 5)가 보이고 글쓰기가 닫힌다(03 경계 "지움" 줄) */
async function expectAnswerGone(page: Page): Promise<void> {
  await expect(
    page.getByText(ANSWER_GONE).filter({ visible: true }).first(),
    '"이 답은 이제 없어요"',
  ).toBeVisible({ timeout: 10_000 });
  await expect(writer(page), "글쓰기를 닫는다").toHaveCount(0);
}

/** 닫힌 시즌 내 답 읽기(03 분기표 "글쓰기를 연 사이 시즌이 닫힘"): 서버 본문, 읽기 전용, 남기기·저장·[고치기]·임시 저장 줄 없음 */
async function expectClosedReadMode(page: Page): Promise<void> {
  await expectReadOnlyBody(page, EXISTING);
  await expect(leaveIn(page)).toHaveCount(0);
  await expect(saveIn(page)).toHaveCount(0);
  await expect(editButton(page), "[고치기] 없음").toHaveCount(0);
  await expect(tempRegion(page), "임시 저장 줄 없음").toHaveCount(0);
}

test.describe("confirmed send gets 401, then the same account logs in (03 #506 표 같은 계정)", () => {
  test("after_confirm_401_same_account_login_resends_the_loaded_text_without_reopening_the_replace_sheet", async ({
    page,
  }) => {
    const s = await loadedEdit(page);
    await confirmedSendGets401(page, s);
    const mark = Date.now();
    await phoneLoginInSheet(page);
    await expect
      .poll(() => patches(s.api).length, { message: "한 번 더 보낸다" })
      .toBe(2);
    const [first, again] = patches(s.api);
    expect(again?.path, "같은 답").toBe(first?.path);
    expect(again?.body, "확인된 보냄을 그 모양 그대로").toEqual(first?.body);
    expectShape(again, "leave");
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(tree(page), "마당").toBeVisible();
    expect(
      s.watch.count(REPLACE_TITLE, mark),
      "바꿔 남기기 확인 시트를 다시 열지 않는다",
    ).toBe(0);
    expect(mineQ0(s.api)?.body).toBe(LOADED);
    await expect
      .poll(() => deviceHas(page, WRITTEN), {
        message: "임시 저장된 글과 고치기 저장분을 지운다",
      })
      .toBe(false);
    await page.waitForTimeout(800);
    expect(patches(s.api), "더 보내지 않는다").toHaveLength(2);
    expect(newWrites(s), "POST·DELETE 없음").toBe(2);
    expect(
      s.watch.count(FAILED_BAND) + s.watch.count(SAVE_FAILED),
      '"남기지 못했어요" 띠 없음',
    ).toBe(0);
  });

  for (const shape of ["make_private", "leave_again"] as const) {
    test(`after_confirm_401_same_account_login_resends_${shape}_in_the_same_shape_without_asking_again`, async ({
      page,
    }) => {
      const s = await loadedEdit(page, {
        existingPrivate: shape === "leave_again",
      });
      await confirmedSendGets401(page, s, shape);
      expectShape(patches(s.api)[0], shape);
      const mark = Date.now();
      await phoneLoginInSheet(page);
      await expect.poll(() => patches(s.api).length).toBe(2);
      const [first, again] = patches(s.api);
      expect(again?.path).toBe(first?.path);
      expect(again?.body, "그 모양 그대로").toEqual(expectedShape(shape));
      await expect(writer(page)).toHaveCount(0);
      expect(
        s.watch.count(REPLACE_TITLE, mark) +
          s.watch.count(REPLACE_TITLE_PRIVATE, mark) +
          s.watch.count(REPLACE_TITLE_LEAVE_AGAIN, mark),
        "바꿔 남기기 확인 시트를 다시 열지 않는다",
      ).toBe(0);
      expect(
        s.watch.count(PRIVATE_SHEET_TITLE, mark),
        "나만 보기 시트도 다시 열지 않는다",
      ).toBe(0);
      expect(mineQ0(s.api)?.body).toBe(LOADED);
      expect(mineQ0(s.api)?.is_private).toBe(shape === "make_private");
      await page.waitForTimeout(800);
      expect(patches(s.api)).toHaveLength(2);
    });
  }

  test("after_confirm_401_and_login_a_second_401_opens_the_login_sheet_again_and_the_next_login_resends", async ({
    page,
  }) => {
    // 03 #506 표 "이어 보낸 요청 × 또 401": 첫 줄과 같다
    const s = await loadedEdit(page);
    let resent = 0;
    s.api.on("PATCH /answers/{answer_id}", (_c, a) => {
      if (!a.loggedIn) return undefined;
      resent += 1;
      if (resent > 1) return undefined;
      a.loggedIn = false;
      return {
        status: 401,
        body: { error: "unauthorized" },
        headers: { "www-authenticate": "Bearer" },
      };
    });
    await confirmedSendGets401(page, s);
    await phoneLoginInSheet(page);
    await expect.poll(() => patches(s.api).length).toBe(2);
    await expectLoginSheet(page);
    await expect(paper(page), "글 그대로").toHaveValue(LOADED);
    const mark = Date.now();
    await phoneLoginInSheet(page);
    await expect.poll(() => patches(s.api).length).toBe(3);
    expectShape(patches(s.api)[2], "leave");
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    expect(s.watch.count(REPLACE_TITLE, mark)).toBe(0);
    expect(mineQ0(s.api)?.body).toBe(LOADED);
  });
});

test.describe("confirmed send gets 401, then another account logs in (03 #506 표 다른 계정, 절대 일어나지 않는다)", () => {
  test("after_confirm_401_other_account_login_sends_no_answer_request_and_leaves_no_previous_account_text", async ({
    page,
  }) => {
    const s = await loadedEdit(page);
    s.acc.nextLogin = "other";
    await confirmedSendGets401(page, s);
    const writesBefore = newWrites(s);
    await phoneLoginInSheet(page);
    await expect.poll(() => s.acc.logins()).toBe(1);
    const verifyAt = s.api.calls.findIndex(
      (c) => c.method === "POST" && c.path === "/auth/otp/verify",
    );
    await page.waitForTimeout(1_500);
    expect(
      newWrites(s),
      "새로 로그인한 계정으로 /answers의 PATCH·POST·DELETE가 나가지 않는다",
    ).toBe(writesBefore);
    await expect(writer(page), "글쓰기를 닫는다").toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(tree(page), "그 시즌 마당").toBeVisible();
    await expect
      .poll(() => s.watch.count(LOGGED_IN_TOAST), {
        message: '토스트 "로그인했어요"',
      })
      .toBeGreaterThan(0);
    expect(newWrites(s)).toBe(writesBefore);
    expect(s.watch.count(ANSWER_GONE), '"이 답은 이제 없어요" 없음').toBe(0);
    expect(
      s.watch.count(FAILED_BAND) + s.watch.count(SAVE_FAILED),
      '"남기지 못했어요" 없음',
    ).toBe(0);
    expect(
      s.api.calls
        .slice(verifyAt + 1)
        .some(
          (c) =>
            c.method === "GET" && /^\/invites\/[^/]+\/summary$/.test(c.path),
        ),
      "마당을 새로 로그인한 계정으로 다시 받는다",
    ).toBe(true);
    await expect
      .poll(() => deviceHas(page, WRITTEN), {
        message: "앞 계정이 붙은 글(임시 저장된 글·고치기 저장분)을 지운다",
      })
      .toBe(false);
    await expectNoPreviousAccountText(page, "마당");
    // 질문 시트: 새 계정의 답만. 질문 0은 새 계정에 답이 없어 "쓰기"이고, 새 답 쓰기에 앞 계정의 글을 채우지 않는다
    await openSheet(page);
    await expect(mineRow(page, qBefore(1)), "새 계정의 답").toBeVisible();
    await expectNoPreviousAccountText(page, "질문 시트");
    await newRow(page, qBefore(0)).click();
    await expect(paper(page)).toBeVisible();
    await expect(paper(page), "새 답 쓰기는 빈 칸").toHaveValue("");
    await expectNoPreviousAccountText(page, "새 계정의 글쓰기");
    const previous = s.acc.previousMine.find(
      (a) => a.question_id === qBefore(0).id,
    );
    expect(previous?.body, "앞 계정의 답은 서버에 그대로").toBe(EXISTING);
    expect(s.api.mine.map((a) => a.body)).toEqual([OTHER_BODY]);
  });

  for (const shape of ["make_private", "leave_again"] as const) {
    test(`after_confirm_401_other_account_login_never_sends_the_confirmed_${shape}`, async ({
      page,
    }) => {
      const s = await loadedEdit(page, {
        existingPrivate: shape === "leave_again",
      });
      s.acc.nextLogin = "other";
      await confirmedSendGets401(page, s, shape);
      const writesBefore = newWrites(s);
      await phoneLoginInSheet(page);
      await expect.poll(() => s.acc.logins()).toBe(1);
      await page.waitForTimeout(1_500);
      expect(newWrites(s), "PATCH·POST·DELETE 없음").toBe(writesBefore);
      await expect(writer(page)).toHaveCount(0, { timeout: 10_000 });
      await expect.poll(() => deviceHas(page, WRITTEN)).toBe(false);
      await expectNoPreviousAccountText(page, "마당");
      expect(s.watch.count(ANSWER_GONE)).toBe(0);
      expect(s.watch.count(FAILED_BAND) + s.watch.count(SAVE_FAILED)).toBe(0);
      const previous = s.acc.previousMine.find(
        (a) => a.question_id === qBefore(0).id,
      );
      expect(previous?.body).toBe(EXISTING);
      expect(previous?.is_private).toBe(shape === "leave_again");
    });
  }
});

test.describe("closing the login sheet after a confirmed send got 401 (03 #506 표 로그인 시트를 닫음)", () => {
  for (const how of ["close_button", "esc", "back"] as const) {
    test(`after_confirm_401_closing_the_login_sheet_by_${how}_stays_in_loaded_edit_sends_nothing_and_the_next_save_asks_again`, async ({
      page,
    }) => {
      const s = await loadedEdit(page);
      await confirmedSendGets401(page, s);
      await closeLoginSheet(page, how);
      await expectStillLoadedEdit(page, LOADED);
      await page.waitForTimeout(600);
      expect(newWrites(s), "아무것도 보내지 않는다").toBe(1);
      expect(await deviceHas(page, LOADED), "글은 기기에 그대로").toBe(true);
      // 확인된 보냄은 버린다: 다음 "저장"은 다시 묻는다
      await saveIn(page).click();
      await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
      expect(patches(s.api), "확인 전에는 보내지 않는다").toHaveLength(1);
      await expect(loginDialog(page), "확인 전에는 묻기만 한다").toHaveCount(0);
      // 로그아웃이 이미 확인됐다(#755): 확인해도 보내지 않고 바로 로그인 시트
      await replaceSave(page).click();
      await expectLoginSheet(page);
      await expect(replaceSheet(page)).toHaveCount(0);
      expect(newWrites(s), "로그아웃이 확인된 뒤에는 보내지 않는다").toBe(1);
      await expect(paper(page), "글 그대로").toHaveValue(LOADED);
      expect(await deviceHas(page, LOADED), "글은 기기에 그대로").toBe(true);
      // 같은 계정으로 로그인하면 묻지 않고 한 번 보낸다
      const mark = Date.now();
      await phoneLoginInSheet(page);
      await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
      await expect(writer(page)).toHaveCount(0);
      expect(newWrites(s), "로그인한 뒤 한 번만 보낸다").toBe(2);
      expectShape(patches(s.api)[1], "leave");
      expect(mineQ0(s.api)?.body).toBe(LOADED);
      expect(s.watch.count(REPLACE_TITLE, mark), "다시 묻지 않는다").toBe(0);
    });
  }

  test("after_confirm_401_closing_the_login_sheet_and_confirming_again_then_another_account_login_sends_nothing", async ({
    page,
  }) => {
    const s = await loadedEdit(page);
    s.acc.nextLogin = "other";
    await confirmedSendGets401(page, s);
    await closeLoginSheet(page, "esc");
    await saveIn(page).click();
    await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
    await replaceSave(page).click();
    await phoneLoginInSheet(page);
    await expect.poll(() => s.watch.count(LOGGED_IN_TOAST)).toBeGreaterThan(0);
    await expect(writer(page), "글쓰기를 닫는다").toHaveCount(0);
    await expect.poll(() => deviceHas(page, WRITTEN)).toBe(false);
    await expectNoPreviousAccountText(page, "마당");
    expect(newWrites(s), "PATCH는 401을 받은 하나 그대로").toBe(1);
    expect(
      s.acc.previousMine.find((a) => a.question_id === qBefore(0).id)?.body,
    ).toBe(EXISTING);
  });
});

test.describe("the resent request fails (03 #506 표 이어 보낸 요청)", () => {
  for (const fail of ["server_error", "network_down"] as const) {
    test(`after_confirm_401_and_same_account_login_a_failed_resend_${fail}_stays_in_loaded_edit_and_the_next_save_asks_again`, async ({
      page,
    }) => {
      const s = await loadedEdit(page);
      let resent = 0;
      s.api.on("PATCH /answers/{answer_id}", (_c, a) => {
        if (!a.loggedIn) return undefined;
        resent += 1;
        if (resent > 1) return undefined;
        return fail === "server_error"
          ? { status: 500, body: { error: "internal" } }
          : { status: 0, abort: true };
      });
      await confirmedSendGets401(page, s);
      await phoneLoginInSheet(page);
      await expect.poll(() => patches(s.api).length).toBe(2);
      await expect(loginDialog(page)).toHaveCount(0);
      await expect(replaceSheet(page)).toHaveCount(0);
      await expect(writer(page), "불러온 고치기에 머문다").toBeVisible();
      await expect(paper(page), "글 그대로").toHaveValue(LOADED);
      await expect(closeEdit(page)).toBeVisible();
      expect(mineQ0(s.api)?.body).toBe(EXISTING);
      // 다음 "저장"은 다시 묻는다
      await saveIn(page).click();
      await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
      expect(patches(s.api), "확인 전에는 보내지 않는다").toHaveLength(2);
      await replaceSave(page).click();
      await expect.poll(() => patches(s.api).length).toBe(3);
      await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
      expect(mineQ0(s.api)?.body).toBe(LOADED);
    });
  }

  test("after_confirm_401_and_same_account_login_a_resend_404_shows_the_answer_is_gone_and_closes_the_writer", async ({
    page,
  }) => {
    // 로그인 시트를 연 사이 다른 기기에서 그 답을 지웠다
    const s = await loadedEdit(page);
    await confirmedSendGets401(page, s);
    const at = s.api.mine.findIndex((a) => a.question_id === qBefore(0).id);
    s.api.mine.splice(at, 1);
    await phoneLoginInSheet(page);
    await expect.poll(() => patches(s.api).length).toBe(2);
    const goneAt = s.api.calls.lastIndexOf(patches(s.api)[1] as Call);
    await expectAnswerGone(page);
    await expect
      .poll(
        () =>
          s.api.calls
            .slice(goneAt + 1)
            .some(
              (c) =>
                c.method === "GET" &&
                /^\/invites\/[^/]+\/answers$/.test(c.path),
            ),
        { message: "내 답을 다시 받는다" },
      )
      .toBe(true);
    await expect
      .poll(() => deviceHas(page, LOADED), {
        message: "고치던 글을 지운다(기준 답이 없다)",
      })
      .toBe(false);
    await page.waitForTimeout(600);
    expect(newWrites(s), "다시 보내지 않는다").toBe(2);
  });

  test("after_confirm_401_and_same_account_login_a_resend_409_season_closed_shows_closed_read_mode_and_keeps_the_text_on_the_device", async ({
    page,
  }) => {
    // 로그인 시트를 연 사이 시즌 주인이 시즌을 닫았다
    const s = await loadedEdit(page, { install: closable });
    await confirmedSendGets401(page, s);
    setSeasonClosed(s.api, true);
    await phoneLoginInSheet(page);
    await expect.poll(() => patches(s.api).length).toBe(2);
    await expect(loginDialog(page)).toHaveCount(0);
    await expectClosedReadMode(page);
    expect(await deviceHas(page, LOADED), "고치던 글은 기기에 남는다").toBe(
      true,
    );
    await page.waitForTimeout(600);
    expect(newWrites(s), "다시 보내지 않는다").toBe(2);
    expect(mineQ0(s.api)?.body).toBe(EXISTING);
  });
});

test.describe("the answer is deleted or the season closes while the replace sheet is open (03 임시 저장된 글 경계 표)", () => {
  test("replace_sheet_open_while_the_answer_is_deleted_elsewhere_then_save_gets_404_and_shows_the_answer_is_gone", async ({
    page,
  }) => {
    const s = await loadedEdit(page);
    await saveIn(page).click();
    await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
    const at = s.api.mine.findIndex((a) => a.question_id === qBefore(0).id);
    s.api.mine.splice(at, 1);
    await replaceSave(page).click();
    await expect.poll(() => patches(s.api).length).toBe(1);
    await expectAnswerGone(page);
    await page.waitForTimeout(600);
    expect(newWrites(s)).toBe(1);
  });

  test("replace_sheet_open_while_the_season_is_closed_then_save_gets_409_and_shows_closed_read_mode", async ({
    page,
  }) => {
    const s = await loadedEdit(page, { install: closable });
    await saveIn(page).click();
    await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
    setSeasonClosed(s.api, true);
    await replaceSave(page).click();
    await expect.poll(() => patches(s.api).length).toBe(1);
    await expectClosedReadMode(page);
    expect(await deviceHas(page, LOADED), "글은 기기에 남는다").toBe(true);
    await page.waitForTimeout(600);
    expect(newWrites(s)).toBe(1);
    expect(mineQ0(s.api)?.body).toBe(EXISTING);
  });
});

test.describe("plain edit gets 401 (03 #506 그냥 [고치기]로 연 내 답 고치기의 401)", () => {
  const PLAIN = `${EXISTING}${TAIL}`;

  /** 그냥 [고치기]로 연 내 답 고치기(임시 저장된 글 없음)에서 글 끝에 TAIL을 덧붙인다 */
  async function plainEdit(page: Page): Promise<Setup> {
    const watch = await watchTexts(page, WATCHED);
    const api = await installBeforeWithLogin(page, {
      loggedIn: true,
      mine: [
        { question: 0, body: EXISTING },
        { question: 1, body: OLD_Q1 },
      ],
    });
    const acc = addAccounts(api);
    await openYard(page);
    await openSheet(page);
    await mineRow(page, qBefore(0)).click();
    await expectReadMode(page, EXISTING);
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    await appendText(page, TAIL);
    await page.waitForTimeout(1_200);
    return { api, acc, watch, writes0: answerWrites(api).length };
  }

  async function leaveGets401(page: Page, s: Setup): Promise<void> {
    s.acc.cut();
    await saveIn(page).click();
    await expect.poll(() => patches(s.api).length).toBe(1);
    await expectLoginSheet(page);
    await expect(paper(page)).toHaveValue(PLAIN);
  }

  test("plain_edit_401_same_account_login_resends_without_asking", async ({
    page,
  }) => {
    const s = await plainEdit(page);
    await leaveGets401(page, s);
    await phoneLoginInSheet(page);
    await expect.poll(() => patches(s.api).length).toBe(2);
    const [first, again] = patches(s.api);
    expect(again?.path).toBe(first?.path);
    expect(again?.body).toEqual(first?.body);
    expect((again?.body as { body?: unknown }).body).toBe(PLAIN);
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    expect(s.watch.count(REPLACE_TITLE), "묻지 않는다").toBe(0);
    expect(mineQ0(s.api)?.body).toBe(PLAIN);
  });

  test("plain_edit_401_other_account_login_sends_nothing_and_clears_the_edit_text", async ({
    page,
  }) => {
    const s = await plainEdit(page);
    s.acc.nextLogin = "other";
    await leaveGets401(page, s);
    const writesBefore = newWrites(s);
    await phoneLoginInSheet(page);
    await expect.poll(() => s.acc.logins()).toBe(1);
    await page.waitForTimeout(1_500);
    expect(newWrites(s), "PATCH 없음").toBe(writesBefore);
    await expect(writer(page), "글쓰기를 닫는다").toHaveCount(0, {
      timeout: 10_000,
    });
    await expect
      .poll(() => deviceHas(page, TAIL.trim()), {
        message: "고치기 저장분을 지운다",
      })
      .toBe(false);
    const shown = await screenText(page);
    for (const t of [EXISTING, TAIL.trim(), OLD_Q1])
      expect(shown, `화면에 앞 계정의 글 "${t}"가 없다`).not.toContain(t);
    expect(s.watch.count(ANSWER_GONE)).toBe(0);
    expect(s.watch.count(FAILED_BAND) + s.watch.count(SAVE_FAILED)).toBe(0);
    expect(
      s.acc.previousMine.find((a) => a.question_id === qBefore(0).id)?.body,
    ).toBe(EXISTING);
  });

  test("plain_edit_401_closing_the_login_sheet_stays_in_edit_and_the_next_save_opens_the_login_sheet_without_asking_or_sending", async ({
    page,
  }) => {
    const s = await plainEdit(page);
    await leaveGets401(page, s);
    await closeLoginSheet(page, "esc");
    await expectStillLoadedEdit(page, PLAIN);
    await page.waitForTimeout(600);
    expect(newWrites(s)).toBe(1);
    // 로그아웃이 이미 확인됐다(#755): 다음 "저장"은 묻지도 보내지도 않고 바로 로그인 시트
    await saveIn(page).click();
    await expectLoginSheet(page);
    expect(newWrites(s), "로그아웃이 확인된 뒤에는 보내지 않는다").toBe(1);
    await expect(paper(page), "글 그대로").toHaveValue(PLAIN);
    expect(await deviceHas(page, PLAIN), "글은 기기에 그대로").toBe(true);
    // 같은 계정으로 로그인하면 한 번 보낸다
    await phoneLoginInSheet(page);
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    expect(newWrites(s), "로그인한 뒤 한 번만 보낸다").toBe(2);
    expect((patches(s.api)[1]?.body as { body?: unknown }).body).toBe(PLAIN);
    expect(mineQ0(s.api)?.body).toBe(PLAIN);
    expect(s.watch.count(REPLACE_TITLE), "바꿔 남기기 확인 시트 없음").toBe(0);
  });
});

test.describe("reload with the login sheet open after a confirmed send got 401 (03 #506 표 로그인 시트를 연 채 새로고침)", () => {
  test("reload_at_the_phone_step_reopens_loaded_edit_and_finishing_login_does_not_resend_and_the_next_save_asks_again", async ({
    page,
  }) => {
    const s = await loadedEdit(page);
    await confirmedSendGets401(page, s);
    await goToPhoneStep(page);
    await page.reload();
    await expect(writer(page), "불러온 고치기로 다시 연다").toBeVisible();
    await expect(paper(page), "고치던 글").toHaveValue(LOADED);
    await expect(closeEdit(page), "고치기 모양").toBeVisible();
    await expect(replaceSheet(page)).toHaveCount(0);
    // 04 분기표 "번호·닉네임 단계에서 새로고침": 로그인 시트와 단계가 그대로
    await expectLoginSheet(page);
    await phoneLoginInSheet(page);
    await expect.poll(() => s.acc.logins()).toBe(1);
    await page.waitForTimeout(1_500);
    expect(
      patches(s.api),
      "로그인을 끝내도 저절로 PATCH가 나가지 않는다",
    ).toHaveLength(1);
    expect(mineQ0(s.api)?.body).toBe(EXISTING);
    await expect(loginDialog(page)).toHaveCount(0);
    await expect(paper(page)).toHaveValue(LOADED);
    // 다음 "저장"은 다시 묻는다
    await saveIn(page).click();
    await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
    expect(patches(s.api)).toHaveLength(1);
    await replaceSave(page).click();
    await expect.poll(() => patches(s.api).length).toBe(2);
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    expect(mineQ0(s.api)?.body).toBe(LOADED);
  });

  test("reload_at_the_phone_step_then_other_account_login_sends_nothing_closes_the_writer_and_leaves_no_previous_account_text", async ({
    page,
  }) => {
    // 03 #506 표 "로그인 시트를 연 채 새로고침" × 새로고침 뒤 로그인한 계정 ≠ 앞 계정, "절대 일어나지 않는다"
    const s = await loadedEdit(page);
    s.acc.nextLogin = "other";
    await confirmedSendGets401(page, s);
    await goToPhoneStep(page);
    await page.reload();
    await expect(writer(page), "불러온 고치기로 다시 연다").toBeVisible();
    await expect(paper(page)).toHaveValue(LOADED);
    await expectLoginSheet(page);
    const writesBefore = newWrites(s);
    await phoneLoginInSheet(page);
    await expect.poll(() => s.acc.logins()).toBe(1);
    await page.waitForTimeout(1_500);
    expect(
      newWrites(s),
      "새로 로그인한 계정으로 /answers의 PATCH·POST·DELETE가 나가지 않는다",
    ).toBe(writesBefore);
    expect(patches(s.api), "PATCH는 401을 받은 하나 그대로").toHaveLength(1);
    await expect(writer(page), "글쓰기를 닫는다").toHaveCount(0, {
      timeout: 10_000,
    });
    await expect
      .poll(() => deviceHas(page, WRITTEN), {
        message: "앞 계정이 붙은 글을 지운다",
      })
      .toBe(false);
    await expectNoPreviousAccountText(page, "마당");
    expect(
      s.acc.previousMine.find((a) => a.question_id === qBefore(0).id)?.body,
      "앞 계정의 답은 서버에 그대로",
    ).toBe(EXISTING);
  });

  test("edit_text_saved_while_logged_out_after_reload_is_treated_as_another_account_and_never_sent_by_the_other_account", async ({
    page,
  }) => {
    // 03 #506 "계정이 붙지 않은 고치기 저장분은 생기지 않는다. 만약 있으면 다른 계정과 같이 다룬다(기준 ①이 먼저)".
    // 새로고침 뒤 세션이 없는 채 고친 글은 계정을 알 수 없는 채 저장될 수 있다. 그 글도 다른 계정의 요청으로 나가지 않는다
    const s = await loadedEdit(page);
    s.acc.nextLogin = "other";
    await confirmedSendGets401(page, s);
    await goToPhoneStep(page);
    await page.reload();
    await expect(writer(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(LOADED);
    await closeLoginSheet(page, "esc");
    await appendText(page, "X");
    await page.waitForTimeout(1_200);
    await saveIn(page).click();
    await expect(replaceSheetVisibleAnswer(page)).toBeVisible();
    await replaceSave(page).click();
    await expectLoginSheet(page);
    const writesBefore = newWrites(s);
    const patchesBefore = patches(s.api).length;
    await phoneLoginInSheet(page);
    await expect.poll(() => s.acc.logins()).toBe(1);
    await page.waitForTimeout(1_500);
    expect(
      newWrites(s),
      "새로 로그인한 계정으로 /answers의 PATCH·POST·DELETE가 나가지 않는다",
    ).toBe(writesBefore);
    expect(patches(s.api), "로그인 뒤 PATCH 없음").toHaveLength(patchesBefore);
    await expect(writer(page), "글쓰기를 닫는다").toHaveCount(0, {
      timeout: 10_000,
    });
    await expect
      .poll(() => deviceHas(page, WRITTEN), {
        message: "계정을 모르는 고치기 저장분도 지운다",
      })
      .toBe(false);
    await expectNoPreviousAccountText(page, "마당");
    expect(
      s.acc.previousMine.find((a) => a.question_id === qBefore(0).id)?.body,
    ).toBe(EXISTING);
  });
});
