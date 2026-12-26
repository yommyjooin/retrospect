// #458: 이미 답이 있는 질문에 새 답 남기기 — 두 답 고르기 전의 동작.
// 명세: docs/design/flows/03-answer.md "이미 답이 있는 질문에 새 답 남기기 — 두 답 고르기 전 (#458)" 표와 "절대 일어나지 않는다",
// 04-login.md 돌아갈 곳 "위 × 같은 질문에 이 계정의 답이 있음"(카카오)·번호 분기표 "로그인 됨 × 같은 질문에 내 답 있음",
// 01-entry.md "기기에 쓰던 글이 있음", 02-yard-before.md "내 답 미리보기"(서버 본문만), 17-conflicts.md C-458a,
// 요구사항 docs/product/requirements/my-answer-read-edit.md "이미 답이 있는 질문에 새 답 남기기". 문구 docs/content/my-answer-read-edit-copy.md 4·4a.
// 계약: contracts/answers.md POST 9(`409 already_answered`). 새 계약 없음.
import { expect, test, type Page } from "@playwright/test";
import { q as qBefore, type FakeApi as BeforeApi } from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  questionSheet,
  writeRow,
} from "../flow-02/helpers";
import {
  BODY,
  ME,
  SEEN_AT,
  q as qAfter,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openAfterYard,
  outsiderTree,
  writeChip,
} from "../flow-03/helpers";
import { installReadSheetApi } from "../read-sheet-login/helpers";
import {
  ALREADY_LINK,
  LEAVE_LINE,
  PRIVATE_LINE,
  alreadyBand,
  appendText,
  closeEdit,
  discardConfirm,
  alreadyLink,
  answerElsewhere,
  answerPosts,
  answerWrites,
  closeNew,
  countAsks,
  deviceHas,
  editButton,
  expectEditMode,
  expectReadMode,
  installBeforeWithLogin,
  kakaoLoginFromLeave,
  leaveIn,
  mineRow,
  newRow,
  paper,
  patches,
  saveIn,
  tapToEdit,
  phoneLoginFromLeave,
  previewOf,
  privateMineRow,
  toPrivateIn,
  toastExactly,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 다른 기기에서 이미 남긴 답(공개 전) */
const EXISTING = "다른 기기에서 먼저 남긴 목도리 이야기";
/** 이 기기에서 로그인 전에 같은 질문에 쓴 글 */
const WRITTEN = "로그인 전에 이 기기에서 다시 쓴 털실 이야기";

type Login = "phone" | "kakao";
type AfterApi = Awaited<ReturnType<typeof installReadSheetApi>>;

async function login(page: Page, how: Login): Promise<void> {
  if (how === "phone") await phoneLoginFromLeave(page);
  else await kakaoLoginFromLeave(page);
}

/** 공개 전: 처음 온 사람이 질문 0에 쓰고 "남기기" → 로그인. 그 계정에는 질문 0의 답(EXISTING)이 이미 있다 */
async function beforeRevealTo409(
  page: Page,
  how: Login,
  o: { existingPrivate?: boolean } = {},
): Promise<BeforeApi> {
  const api = await installBeforeWithLogin(page, {
    mine: [
      { question: 0, body: EXISTING, is_private: o.existingPrivate ?? false },
      { question: 1, body: "창문 열고 환기하기" },
    ],
  });
  await openYard(page);
  await openSheet(page);
  await writeRow(page, qBefore(0)).click();
  await expect(paper(page)).toBeVisible();
  await paper(page).fill(WRITTEN);
  await leaveIn(page).click();
  await login(page, how);
  return api;
}

/** 공개 후: 처음 온 사람이 질문 0에 쓰고 "남기기" → 로그인. 그 계정(털실)은 질문 0·1에 답이 있다 */
async function afterRevealTo409(
  page: Page,
  how: Login,
  revealSeenAt: string | null = SEEN_AT,
): Promise<AfterApi> {
  const api = await installReadSheetApi(page, {
    seeds: standardSeeds(),
    revealSeenAt,
  });
  await openAfterYard(page, outsiderTree);
  await openReadSheet(page, outsiderTree);
  await writeChip(page, qAfter(0)).click();
  await expect(paper(page)).toBeVisible();
  await paper(page).fill(WRITTEN);
  await leaveIn(page).click();
  await login(page, how);
  return api;
}

const serverBodyBefore = (api: BeforeApi) =>
  api.mine.find((a) => a.question_id === qBefore(0).id)?.body;
const serverBodiesAfter = (api: AfterApi) =>
  api.answers
    .filter((a) => a.by === ME && a.question_id === qAfter(0).id)
    .map((a) => a.body);

/**
 * `409 already_answered` 뒤(03 #458 표 첫 줄): 새 답 쓰기 모양 그대로, 쓴 글 그대로, 띠 + "남긴 답 보기",
 * 로그인 시트는 닫힘, 고쳐 남기기(PATCH) 없음, 쓴 글은 기기에 남음, 성공 토스트 없음.
 */
async function expectBandOnNewAnswerWriter(
  page: Page,
  api: { calls: BeforeApi["calls"] },
): Promise<void> {
  await expect(alreadyBand(page), "띠").toBeVisible({ timeout: 10_000 });
  await expect(alreadyLink(page), `띠 안 "${ALREADY_LINK}"`).toBeVisible();
  await expect(writer(page)).toBeVisible();
  await expect(paper(page), "쓴 글 그대로").toHaveValue(WRITTEN);
  await expect(paper(page), "새 답 쓰기 모양: 쓸 수 있음").toBeEditable();
  await expect(leaveIn(page), '머리 "남기기"(새 답 쓰기 모양)').toBeVisible();
  await expect(
    saveIn(page),
    '새 답 쓰기는 "저장"이 아니다(12-22 대표 "처음 낼 때 단추는 남기기.")',
  ).toHaveCount(0);
  await expect(
    editButton(page),
    "[고치기] 없음(내 답 읽기가 아님)",
  ).toHaveCount(0);
  await expect(
    page.getByText(LEAVE_LINE, { exact: true }),
    "로그인 시트는 닫혀 있다",
  ).toHaveCount(0);
  expect(
    answerPosts(api).length,
    "새 답 남기기(POST)를 보내 거절을 받았다",
  ).toBeGreaterThanOrEqual(1);
  expect(patches(api), "고쳐 남기기(PATCH) 없음").toHaveLength(0);
  expect(await deviceHas(page, WRITTEN), "쓴 글은 기기에 남는다").toBe(true);
  await expect(toastExactly(page, "남겼어요")).toHaveCount(0);
  await expect(toastExactly(page, "고쳐 남겼어요")).toHaveCount(0);
}

/** 머리 "남기기"를 n번 더 누른다. 누를 때마다 띠가 남고, 보낸 것은 새 답 남기기(POST)뿐이다 */
async function pressLeaveAgain(
  page: Page,
  api: { calls: BeforeApi["calls"] },
  n: number,
): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    await leaveIn(page).click();
    await page.waitForTimeout(600);
    expect(
      patches(api),
      `${i + 1}번째 "남기기" 뒤에도 고쳐 남기기(PATCH) 없음`,
    ).toHaveLength(0);
    await expect(
      alreadyBand(page),
      `${i + 1}번째 "남기기" 뒤에도 같은 띠`,
    ).toBeVisible();
    await expect(paper(page)).toHaveValue(WRITTEN);
  }
  expect(patches(api), "몇 번을 눌러도 PATCH 없음").toHaveLength(0);
  expect(
    answerWrites(api).every((c) => c.method === "POST"),
    "답을 바꾸는 요청은 새 답 남기기(POST)뿐",
  ).toBe(true);
}

test.describe("#458 before reveal: leave on a question this account already answered (03 #458, 04)", () => {
  for (const how of ["phone", "kakao"] as const) {
    test(`before_reveal_${how}_login_on_an_already_answered_question_shows_the_band_keeps_the_text_and_never_patches`, async ({
      page,
    }) => {
      const api = await beforeRevealTo409(page, how);
      await expectBandOnNewAnswerWriter(page, api);
      await pressLeaveAgain(page, api, 3);
      expect(serverBodyBefore(api), "기존 답 본문 그대로").toBe(EXISTING);
      expect(await deviceHas(page, WRITTEN), "쓴 글은 기기에 남는다").toBe(
        true,
      );
    });
  }

  test("already_answered_link_opens_read_mode_of_the_existing_answer_and_never_fills_the_written_text", async ({
    page,
  }) => {
    const api = await beforeRevealTo409(page, "kakao");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    // 글 칸을 눌러 고칠 수 있다(12-22 #691). 쓴 글은 채우지 않는다
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    expect(patches(api)).toHaveLength(0);
    expect(
      await deviceHas(page, WRITTEN),
      "쓴 글은 새 답 쓰던 글로 기기에 남는다",
    ).toBe(true);
  });

  test("already_answered_link_opens_private_read_mode_when_the_existing_answer_is_private", async ({
    page,
  }) => {
    // 03 #458 표: "나만 보는 답이면 나만 보는 답 읽기". 409는 나만 보는 답에도 온다(계약 POST 9)
    const api = await beforeRevealTo409(page, "phone", {
      existingPrivate: true,
    });
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    await expect(
      writer(page).getByText(PRIVATE_LINE),
      '아래 줄 "나만 보는 답이에요 · 다시 남기기"',
    ).toBeVisible();
    await expect(toPrivateIn(page)).toHaveCount(0);
    expect(patches(api)).toHaveLength(0);
    expect(
      api.mine.find((a) => a.question_id === qBefore(0).id)?.is_private,
    ).toBe(true);
  });

  test("editing_and_stopping_the_existing_answer_keeps_the_text_written_before_login_on_the_device", async ({
    page,
  }) => {
    // 03 "새 답 쓰던 글과 따로": 고치기 저장분은 그 질문의 새 답 쓰던 글을 덮지도 지우지도 않는다(#407이 쓴다)
    const api = await beforeRevealTo409(page, "phone");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    await appendText(page, " 고치다 만 글");
    await page.waitForTimeout(900);
    await closeEdit(page).click();
    await discardConfirm(page).click();
    await expectReadMode(page, EXISTING);
    expect(
      await deviceHas(page, WRITTEN),
      "로그인 전에 쓴 글은 기기에 그대로",
    ).toBe(true);
    expect(
      await deviceHas(page, "고치다 만 글"),
      "그만 고친 글은 남지 않는다",
    ).toBe(false);
    expect(patches(api)).toHaveLength(0);
  });

  test("closing_the_writer_after_the_band_does_not_ask_keeps_the_text_and_the_row_becomes_my_answer_with_the_server_preview", async ({
    page,
  }) => {
    const api = await beforeRevealTo409(page, "phone");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    const asks = countAsks(page);
    await closeNew(page).click();
    await expect(writer(page)).toHaveCount(0);
    expect(await asks(), "닫을 때 묻지 않는다").toBe(0);
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await expect(
      mineRow(page, qBefore(0)),
      '질문 줄이 "내 답"이 된다',
    ).toBeVisible();
    await expect(newRow(page, qBefore(0))).toHaveCount(0);
    await expect(
      previewOf(questionSheet(page), EXISTING),
      "미리보기는 서버의 내 답 본문",
    ).toBeVisible();
    await expect(questionSheet(page)).not.toContainText(WRITTEN);
    expect(await deviceHas(page, WRITTEN), "쓴 글은 기기에 남는다").toBe(true);
    expect(patches(api)).toHaveLength(0);
  });

  test("esc_after_the_band_closes_like_the_close_button_without_asking", async ({
    page,
  }) => {
    const api = await beforeRevealTo409(page, "kakao");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    const asks = countAsks(page);
    await paper(page).focus();
    await page.keyboard.press("Escape");
    await expect(writer(page)).toHaveCount(0);
    expect(await asks()).toBe(0);
    expect(await deviceHas(page, WRITTEN)).toBe(true);
    expect(patches(api)).toHaveLength(0);
  });

  test("phone_path_after_reload_my_answer_shows_the_server_body_not_the_text_written_before_login", async ({
    page,
  }) => {
    // C-458a 둘째 길: 새로고침 뒤 "내 답"이 로그인 전에 쓴 글을 채운 고치기로 열려 기존 답을 덮었다
    const api = await beforeRevealTo409(page, "phone");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await closeNew(page).click();
    await expect(writer(page)).toHaveCount(0);
    await page.reload();
    // 열려 있던 질문 시트가 다시 열린다(03 "글쓰기·로그인 중 새로고침")
    await expect(questionSheet(page)).toBeVisible();
    await mineRow(page, qBefore(0)).click();
    await expectReadMode(page, EXISTING);
    await tapToEdit(page);
    await expectEditMode(page, EXISTING);
    expect(patches(api)).toHaveLength(0);
    expect(serverBodyBefore(api), "기존 답 본문 그대로").toBe(EXISTING);
    expect(
      await deviceHas(page, WRITTEN),
      '쓴 글은 기기에 남는다("내 답"을 열어도 지우지 않는다)',
    ).toBe(true);
  });

  test("reopening_my_answer_after_the_band_opens_read_mode_with_the_server_body", async ({
    page,
  }) => {
    // 03 #458 표 "그 뒤 '내 답'을 누름": 내 답 읽기(서버 본문). 남은 쓴 글을 채우지 않는다
    await beforeRevealTo409(page, "kakao");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await closeNew(page).click();
    await expect(writer(page)).toHaveCount(0);
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await mineRow(page, qBefore(0)).click();
    await expectReadMode(page, EXISTING);
  });

  test("logged_in_new_answer_refused_because_another_device_answered_shows_the_band_and_never_patches", async ({
    page,
  }) => {
    // 03 #458 "생기는 길 (b)": 로그인한 사람이 새 답 쓰기를 연 사이 다른 기기에서 같은 질문에 남겼다
    const api = await installBeforeWithLogin(page, {
      loggedIn: true,
      mine: [{ question: 1, body: "창문 열고 환기하기" }],
    });
    await openYard(page);
    await openSheet(page);
    await writeRow(page, qBefore(0)).click();
    await expect(paper(page)).toBeFocused();
    await paper(page).fill(WRITTEN);
    answerElsewhere(api, qBefore(0), EXISTING);
    await leaveIn(page).click();
    await expectBandOnNewAnswerWriter(page, api);
    await pressLeaveAgain(page, api, 2);
    expect(serverBodyBefore(api)).toBe(EXISTING);
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
  });

  test("band_link_on_a_private_existing_answer_row_becomes_the_private_my_answer_row", async ({
    page,
  }) => {
    await beforeRevealTo409(page, "phone", { existingPrivate: true });
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await closeNew(page).click();
    if (!(await questionSheet(page).isVisible())) await openSheet(page);
    await expect(privateMineRow(page, qBefore(0))).toBeVisible();
  });
});

test.describe("#458 after reveal: leave on a question this account already answered (03 #458, 07, 04)", () => {
  for (const how of ["phone", "kakao"] as const) {
    test(`after_reveal_${how}_login_on_an_already_answered_question_shows_the_band_keeps_the_text_and_never_patches`, async ({
      page,
    }) => {
      const api = await afterRevealTo409(page, how);
      await expectBandOnNewAnswerWriter(page, api);
      await pressLeaveAgain(page, api, 3);
      expect(serverBodiesAfter(api), "기존 답 본문 그대로").toEqual([
        BODY.meQ0,
      ]);
    });
  }

  test("after_reveal_already_answered_link_opens_editable_read_mode_of_an_open_season", async ({
    page,
  }) => {
    const api = await afterRevealTo409(page, "phone");
    await expect(alreadyBand(page)).toBeVisible({ timeout: 10_000 });
    await alreadyLink(page).click();
    await expectReadMode(page, BODY.meQ0);
    expect(patches(api)).toHaveLength(0);
  });

  test("after_reveal_already_answered_does_not_open_the_reveal_for_an_account_that_has_not_seen_it", async ({
    page,
  }) => {
    // 03 #458 표 마지막 줄: 연출을 열지 않는다(Q6-442a A). 다음 진입에 연출
    const api = await afterRevealTo409(page, "kakao", null);
    await expectBandOnNewAnswerWriter(page, api);
    const skip = page.getByRole("button", { name: "건너뛰기", exact: true });
    await page.waitForTimeout(1_500);
    await expect(skip, "연출이 열리지 않는다").toHaveCount(0);
    await expect(alreadyBand(page)).toBeVisible();
  });
});
