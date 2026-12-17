// 남기기 → 카카오 로그인 → 돌아옴 뒤에 쓰던 글이 남겨진다(이슈 #402, #262 후속).
// 명세: docs/design/flows/04-login.md 화면 순서 5 "끝: 로그인을 연 동작을 마저 한다(남기기면 남긴다)",
// "카카오 로그인" 화면 순서 2(떠나기 전 저장: 동작·대상만, 글 본문은 기기 저장에 이미 있다)·7(이어짐)·돌아갈 곳 표
// 첫 세 줄(글쓰기 "남기기" → 마당 주소, 그 질문의 쓰던 글로 남긴다 → 마당 + "남겼어요" / 공개 후 연출 안 본 사람 → 남긴 뒤 바로 연출),
// 07-after-reveal.md "로그인한 함께하지 않은 사람: 하나 남기면 바로 연출 → 읽는다". 계약: contracts/auth.md "카카오 로그인"(새 계약 없음).
// 비교용으로 같은 경로의 번호 로그인도 본다(카카오만 다른지 가르기 위해).
import { expect, test, type Page } from "@playwright/test";
import {
  SAVED_ICON,
  installApi as installBeforeRevealApi,
  type FakeApi as BeforeRevealApi,
  type Override,
} from "../flow-01/fake-api";
import {
  YARD_PATH as BEFORE_YARD_PATH,
  draftKeys,
  first,
  goToOtp,
  leaveButton,
  openWriter,
  paper,
  statusWith,
  typeOtp,
} from "../flow-01/helpers";
import {
  BODY,
  ME,
  SEEN_AT,
  q,
  seedsWithoutMe,
  standardSeeds,
} from "../flow-03/fake-api";
import { alreadyBand, alreadyLink } from "../my-answer/helpers";
import {
  openReadSheet,
  openYard,
  outsiderTree,
  toast,
  writeChip,
} from "../flow-03/helpers";
import {
  KAKAO_STATE,
  expectOnYardPath,
  installReadSheetApi,
  kakaoLogin,
  laterButton,
  leaveWithName,
  loginSheet,
  nicknameField,
  phoneLoginInSheet,
  skipButton,
  startWithName,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY_BEFORE = "카카오로 남기는 공개 전 글";
const BODY_AFTER = "카카오로 남기는 공개 뒤 첫 글";
const NEW_NAME = "새벽별";

/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1, 12-06 8차 10) */
const LEAVE_LINE = "쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.";

/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음), 연출 본 기록 있음 */
const OUTSIDER_SEEN = {
  seeds: seedsWithoutMe(),
  revealSeenAt: SEEN_AT,
} as const;
/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음), 연출 본 기록 없음 */
const OUTSIDER_FRESH = { seeds: seedsWithoutMe(), revealSeenAt: null } as const;
/** 새 계정(닉네임 짓기 전), 이 시즌에 답 없음 */
const NEW_ACCOUNT = {
  nickname: null,
  isNewUser: true,
  seeds: seedsWithoutMe(),
  revealSeenAt: null,
} as const;

/** 카카오가 돌려보낸 돌아온 주소(`/auth/kakao`)에 한 번 왔다 */
function cameBack(page: Page) {
  return page.waitForEvent("framenavigated", {
    predicate: (f) =>
      f === page.mainFrame() && new URL(f.url()).pathname === "/auth/kakao",
    timeout: 10_000,
  });
}

/**
 * 페이지보다 먼저 심는 감시: 상태 알림(role=status·alert, aria-live)에 text가 나타날 때마다 센다.
 * 잠깐 떴다 사라진 토스트도 센다. 돌려준 함수가 지금까지 센 수를 준다(helpers.ts watchLoginToast와 같은 방법).
 */
async function watchStatusText(
  page: Page,
  text: string,
): Promise<() => number> {
  let seen = 0;
  await page.exposeBinding("__kakaoLeaveStatus", () => {
    seen += 1;
  });
  await page.addInitScript((t: string) => {
    const marked = new WeakSet<Element>();
    const scan = () => {
      for (const el of Array.from(
        document.querySelectorAll(
          '[role="status"], [role="alert"], [aria-live]',
        ),
      )) {
        if (marked.has(el)) continue;
        if ((el.textContent ?? "").includes(t)) {
          marked.add(el);
          (
            window as unknown as { __kakaoLeaveStatus: () => void }
          ).__kakaoLeaveStatus();
        }
      }
    };
    new MutationObserver(scan).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, text);
  return () => seen;
}

/** 기기 저장(`draft:` 키)에 남은 값 */
async function draftValues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k?.startsWith("draft:")) out.push(localStorage.getItem(k) ?? "");
    }
    return out;
  });
}

// ----- 공개 전(흐름 01 가짜 API) -----

/** 흐름 01 가짜 API에 카카오(start → 같은 출처 돌아온 주소, login → 닉네임 있는 카카오 계정)를 더한다 */
function addKakao(api: BeforeRevealApi, nickname: string | null): void {
  api.overrides.set("POST /auth/kakao/start", (call) => {
    const u = new URL(
      "/auth/kakao",
      call.headers["origin"] ?? "http://localhost",
    );
    u.searchParams.set("code", "kakao-code-1");
    u.searchParams.set("state", KAKAO_STATE);
    return { status: 200, body: { authorize_url: u.toString() } };
  });
  api.overrides.set("POST /auth/kakao/login", (call) => {
    const b = (call.body ?? {}) as { code?: unknown; state?: unknown };
    if (b.state !== KAKAO_STATE)
      return { status: 400, body: { error: "invalid_state" } };
    api.loggedIn = true;
    api.nickname = nickname;
    api.icon = nickname === null ? null : SAVED_ICON;
    return {
      status: 200,
      body: {
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        user: { id: api.userId, phone: null, login_method: "kakao" },
        is_new_user: nickname === null,
      },
    };
  });
  api.overrides.set("GET /auth/me", () =>
    api.loggedIn
      ? {
          status: 200,
          body: {
            user: { id: api.userId, phone: null, login_method: "kakao" },
          },
        }
      : undefined,
  );
}

test.describe('before reveal: leave → kakao → back (04 돌아갈 곳 "남기기")', () => {
  test("guest_leaves_before_reveal_with_kakao_and_the_written_body_is_posted_with_the_left_toast", async ({
    page,
  }) => {
    const api = await installBeforeRevealApi(page);
    addKakao(api, "귤빛");
    await page.goto(BEFORE_YARD_PATH);
    await openWriter(page);
    await paper(page).fill(BODY_BEFORE);
    await leaveButton(page).click();
    await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
    const back = cameBack(page);
    await kakaoLogin(page).click();
    await back;
    await expect(statusWith(page, "남겼어요")).toBeVisible({ timeout: 10_000 });
    expect(new URL(page.url()).pathname).toBe(BEFORE_YARD_PATH);
    expect(page.url()).not.toMatch(/code=|state=|error=/);
    const posts = api.calls.filter(
      (c) => c.method === "POST" && /^\/invites\/[^/]+\/answers$/.test(c.path),
    );
    expect(posts, "남기기 요청 하나").toHaveLength(1);
    expect((posts[0]?.body as { body?: unknown } | null)?.body).toBe(
      BODY_BEFORE,
    );
    expect(api.mine.map((a) => a.body)).toEqual([BODY_BEFORE]);
  });
});

// ----- 공개 후(흐름 03 가짜 API + read-sheet-login 로그인 덮어쓰기) -----

/** 처음 온 사람이 공개 후 마당 → 질문만 있는 읽기 시트 → 첫 질문 "쓰기" → 글을 적고 "남기기" → 로그인 시트 */
async function writeAfterRevealAndLeave(
  page: Page,
  body: string,
): Promise<void> {
  await openYard(page, outsiderTree);
  await openReadSheet(page, outsiderTree);
  await writeChip(page, q(0)).click();
  await expect(paper(page)).toBeVisible();
  await paper(page).fill(body);
  await leaveButton(page).click();
  await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
}

async function kakaoFromLeaveSheet(page: Page): Promise<void> {
  const back = cameBack(page);
  await kakaoLogin(loginSheet(page)).click();
  await back;
}

const answerPosts = (api: { callsTo: (key: string) => { body: unknown }[] }) =>
  api.callsTo("POST /invites/{code}/answers");

test.describe("after reveal: outsider leaves → kakao → back (04 돌아갈 곳, 07 로그인한 함께하지 않은 사람)", () => {
  test("outsider_who_saw_the_reveal_leaves_with_kakao_and_the_answer_is_posted_with_the_left_toast_on_the_yard", async ({
    page,
  }) => {
    const api = await installReadSheetApi(page, OUTSIDER_SEEN);
    await writeAfterRevealAndLeave(page, BODY_AFTER);
    await kakaoFromLeaveSheet(page);
    await expect(toast(page, "남겼어요")).toBeVisible({ timeout: 10_000 });
    await expectOnYardPath(page);
    expect(page.url()).not.toMatch(/code=|state=|error=/);
    const posts = answerPosts(api);
    expect(posts, "남기기 요청 하나").toHaveLength(1);
    expect(posts[0]?.body).toEqual({ question_id: q(0).id, body: BODY_AFTER });
  });

  test("outsider_who_has_not_seen_the_reveal_leaves_with_kakao_and_the_answer_is_posted_then_the_reveal_plays", async ({
    page,
  }) => {
    const leftToastSeen = await watchStatusText(page, "남겼어요");
    const api = await installReadSheetApi(page, OUTSIDER_FRESH);
    await writeAfterRevealAndLeave(page, BODY_AFTER);
    await kakaoFromLeaveSheet(page);
    await expect(skipButton(page), "남긴 뒤 바로 연출").toBeVisible({
      timeout: 10_000,
    });
    await expectOnYardPath(page);
    const posts = answerPosts(api);
    expect(posts, "남기기 요청 하나").toHaveLength(1);
    expect(posts[0]?.body).toEqual({ question_id: q(0).id, body: BODY_AFTER });
    // 04 화면 순서 5 토스트: 바로 연출로 가면 "남겼어요"는 연출 끝 "나중에…"를 고를 때(6절). 연출 중에는 없다
    await skipButton(page).click();
    await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
    expect(leftToastSeen(), '연출 중 "남겼어요"가 나온 횟수').toBe(0);
    await laterButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible({ timeout: 10_000 });
  });

  test("new_kakao_account_from_leave_names_itself_with_the_leave_button_and_the_answer_is_posted", async ({
    page,
  }) => {
    // 카카오 화면 순서 7: 닉네임 짓기의 주 버튼은 로그인을 연 동작대로(남기기 → "이 이름으로 남기기", 12-05 Q4-7)
    const api = await installReadSheetApi(page, NEW_ACCOUNT);
    await writeAfterRevealAndLeave(page, BODY_AFTER);
    await kakaoFromLeaveSheet(page);
    await expect(nicknameField(page), "닉네임 짓기").toBeVisible({
      timeout: 10_000,
    });
    await expect(leaveWithName(page)).toBeVisible();
    await expect(startWithName(page)).toHaveCount(0);
    expect(answerPosts(api), "닉네임 짓기 전에는 남기지 않는다").toHaveLength(
      0,
    );
    await nicknameField(page).fill(NEW_NAME);
    await leaveWithName(page).click();
    await expect
      .poll(() => answerPosts(api).length, {
        message: "남기기 요청 하나",
        timeout: 10_000,
      })
      .toBe(1);
    expect(answerPosts(api)[0]?.body).toEqual({
      question_id: q(0).id,
      body: BODY_AFTER,
    });
  });

  test("control_outsider_who_saw_the_reveal_leaves_with_phone_login_and_the_answer_is_posted", async ({
    page,
  }) => {
    // 비교: 같은 경로의 번호 로그인(페이지를 떠나지 않는다)
    const api = await installReadSheetApi(page, OUTSIDER_SEEN);
    await writeAfterRevealAndLeave(page, BODY_AFTER);
    await phoneLoginInSheet(page);
    await expect(toast(page, "남겼어요")).toBeVisible({ timeout: 10_000 });
    const posts = answerPosts(api);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({ question_id: q(0).id, body: BODY_AFTER });
  });
});

// ----- 같은 질문에 이 계정의 답이 있음(04 돌아갈 곳 "위 × 같은 질문에 이 계정의 답이 있음") -----
// 명세는 두 답 고르기(3절)지만 웹에 아직 없다. PM 판단(#402 QA 1차 반려): 그때까지 카카오 경로를 번호 경로와 같게 한다.
// 덮어쓰지 않는다(PATCH 없음), 남기기 요청(POST)을 보내 서버 거절(409 already_answered)을 받는다,
// 띠는 #458 띠 "이 질문에 남긴 답이 이미 있어요. 방금 쓴 글은 이 기기에 임시 저장했어요." + "남긴 답 보기"(03 #458, 앞 판 "남기지 못했어요. 다시 남겨 주세요."),
// 그 질문 글쓰기, 쓴 글 그대로, 쓴 글은 기기에 남는다. 그 띠에서 다시 "남기기"를 눌러도 덮어쓰지 않는 것은 ../my-answer/already-answered.e2e.ts가 본다.
// 같은 조건의 번호 경로 인수 테스트가 없어 비교 테스트(control_…)를 함께 둔다. 두 경로가 같은 기대 함수를 쓴다.

const EXISTING_BEFORE = "다른 기기에서 공개 전에 먼저 남긴 답";
const BODY_DUP_BEFORE = "같은 질문에 로그인 전에 다시 쓴 공개 전 글";
const BODY_DUP_AFTER = "같은 질문에 로그인 전에 다시 쓴 공개 뒤 글";
const PATCH_ANSWER = "PATCH /answers/{answer_id}";

/** 흐름 01 가짜 API: 로그인(key의 응답)이 200이면 그 계정에 첫 질문의 답이 이미 있다(다른 기기에서 남김) */
function existingAnswerOnLogin(api: BeforeRevealApi, key: string): void {
  const prev: Override | undefined = api.overrides.get(key);
  api.on(key, async (call, a) => {
    const r = (prev ? await prev(call, a) : undefined) ?? a.defaultReply(call);
    if (
      r.status === 200 &&
      a.loggedIn &&
      !a.mine.some((x) => x.question_id === first().id)
    ) {
      a.mine.push({
        id: "00000000-0000-4000-8000-0000000000aa",
        question_id: first().id,
        author_nickname: a.nickname ?? "귤빛",
        author_icon: a.icon ?? SAVED_ICON,
        created_at: "2026-12-01T01:00:00Z",
        body: EXISTING_BEFORE,
        is_mine: true,
      });
      a.participant = true;
    }
    return r;
  });
}

/** 같은 기대(번호·카카오 공통, 공개 전): 거절 띠, 글쓰기에 쓴 글, 덮어쓰기 없음, 기기 저장 남음, "남겼어요" 없음 */
async function expectRefusedBeforeReveal(
  page: Page,
  api: BeforeRevealApi,
): Promise<void> {
  // #458: 띠 "이 질문에 남긴 답이 이미 있어요. …"(role=status)와 링크 "남긴 답 보기"(앞 판 "남기지 못했어요")
  await expect(alreadyBand(page), "#458 띠").toBeVisible({ timeout: 10_000 });
  await expect(alreadyLink(page), '띠 안 "남긴 답 보기"').toBeVisible();
  await expect(paper(page), "그 질문 글쓰기, 쓴 글 그대로").toHaveValue(
    BODY_DUP_BEFORE,
  );
  const posts = api.calls.filter(
    (c) => c.method === "POST" && /^\/invites\/[^/]+\/answers$/.test(c.path),
  );
  expect(posts, "남기기 요청(POST)을 보내 거절을 받는다").toHaveLength(1);
  expect(
    (posts[0]?.body as { question_id?: unknown } | null)?.question_id,
  ).toBe(first().id);
  expect(
    api.calls.filter((c) => c.method === "PATCH"),
    "덮어쓰기(PATCH) 없음",
  ).toHaveLength(0);
  expect(
    api.mine.map((a) => a.body),
    "기존 답 본문 그대로",
  ).toEqual([EXISTING_BEFORE]);
  expect(await draftKeys(page), "쓴 글은 기기에 남는다").toHaveLength(1);
  expect(await draftValues(page)).toEqual([
    expect.stringContaining(BODY_DUP_BEFORE),
  ]);
  await expect(statusWith(page, /^\s*남겼어요\s*$/)).toHaveCount(0);
}

test.describe("before reveal: same question already answered by this account (04, PM #402)", () => {
  test("kakao_leave_before_reveal_on_a_question_this_account_already_answered_does_not_overwrite_and_shows_the_already_answered_band", async ({
    page,
  }) => {
    const api = await installBeforeRevealApi(page);
    addKakao(api, "귤빛");
    existingAnswerOnLogin(api, "POST /auth/kakao/login");
    await page.goto(BEFORE_YARD_PATH);
    await openWriter(page);
    await paper(page).fill(BODY_DUP_BEFORE);
    await leaveButton(page).click();
    await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
    const back = cameBack(page);
    await kakaoLogin(page).click();
    await back;
    await expectRefusedBeforeReveal(page, api);
    expect(new URL(page.url()).pathname).toBe(BEFORE_YARD_PATH);
    expect(page.url()).not.toMatch(/code=|state=|error=/);
  });

  test("control_phone_leave_before_reveal_on_a_question_this_account_already_answered_does_not_overwrite_and_shows_the_already_answered_band", async ({
    page,
  }) => {
    const api = await installBeforeRevealApi(page, {
      isNewUser: false,
      nickname: "귤빛",
    });
    existingAnswerOnLogin(api, "POST /auth/otp/verify");
    await page.goto(BEFORE_YARD_PATH);
    await openWriter(page);
    await paper(page).fill(BODY_DUP_BEFORE);
    await goToOtp(page);
    await typeOtp(page, api.otp);
    await expectRefusedBeforeReveal(page, api);
  });
});

/** 함께한 사람(털실): 질문 0·1에 답이 있다. 연출 본 기록 있음 */
const PARTICIPANT_SEEN = {
  seeds: standardSeeds(),
  revealSeenAt: SEEN_AT,
} as const;
/** 함께한 사람(털실), 연출 본 기록 없음 */
const PARTICIPANT_FRESH = {
  seeds: standardSeeds(),
  revealSeenAt: null,
} as const;

type AfterRevealApi = Awaited<ReturnType<typeof installReadSheetApi>>;

/** 같은 기대(번호·카카오 공통, 공개 후) */
async function expectRefusedAfterReveal(
  page: Page,
  api: AfterRevealApi,
): Promise<void> {
  // #458: 띠 "이 질문에 남긴 답이 이미 있어요. …"(role=status)와 링크 "남긴 답 보기"(앞 판 "남기지 못했어요")
  await expect(alreadyBand(page), "#458 띠").toBeVisible({ timeout: 10_000 });
  await expect(alreadyLink(page), '띠 안 "남긴 답 보기"').toBeVisible();
  await expect(paper(page), "그 질문 글쓰기, 쓴 글 그대로").toHaveValue(
    BODY_DUP_AFTER,
  );
  const posts = answerPosts(api);
  expect(posts, "남기기 요청(POST)을 보내 거절을 받는다").toHaveLength(1);
  expect(posts[0]?.body).toEqual({
    question_id: q(0).id,
    body: BODY_DUP_AFTER,
  });
  expect(api.callsTo(PATCH_ANSWER), "덮어쓰기(PATCH) 없음").toHaveLength(0);
  const mineQ0 = api.answers.filter(
    (a) => a.by === ME && a.question_id === q(0).id,
  );
  expect(
    mineQ0.map((a) => a.body),
    "기존 답 본문 그대로",
  ).toEqual([BODY.meQ0]);
  expect(await draftKeys(page), "쓴 글은 기기에 남는다").toHaveLength(1);
  expect(await draftValues(page)).toEqual([
    expect.stringContaining(BODY_DUP_AFTER),
  ]);
  await expect(toast(page, "남겼어요")).toHaveCount(0);
}

test.describe("after reveal: same question already answered by this account (04, PM #402)", () => {
  test("kakao_leave_after_reveal_on_a_question_this_account_already_answered_does_not_overwrite_and_shows_the_already_answered_band", async ({
    page,
  }) => {
    const api = await installReadSheetApi(page, PARTICIPANT_SEEN);
    await writeAfterRevealAndLeave(page, BODY_DUP_AFTER);
    await kakaoFromLeaveSheet(page);
    await expectRefusedAfterReveal(page, api);
    await expectOnYardPath(page);
    expect(page.url()).not.toMatch(/code=|state=|error=/);
  });

  test("control_phone_leave_after_reveal_on_a_question_this_account_already_answered_does_not_overwrite_and_shows_the_already_answered_band", async ({
    page,
  }) => {
    const api = await installReadSheetApi(page, PARTICIPANT_SEEN);
    await writeAfterRevealAndLeave(page, BODY_DUP_AFTER);
    await phoneLoginInSheet(page);
    await expectRefusedAfterReveal(page, api);
  });
});

test.describe("after reveal: participant who has not seen the reveal leaves another question with kakao (04 돌아갈 곳 둘째 줄)", () => {
  test("participant_who_has_not_seen_the_reveal_leaves_a_new_question_with_kakao_and_the_answer_is_posted_before_the_reveal_plays", async ({
    page,
  }) => {
    // 04 돌아갈 곳 "위 × 공개 후에 이 시즌 연출을 안 본 사람 → 남긴 뒤 바로 연출", 화면 순서 5 끝.
    // 털실은 질문 2에 답이 없다(두 답 고르기 아님). 연출이 보일 때 남기기 요청은 이미 갔다.
    const leftToastSeen = await watchStatusText(page, "남겼어요");
    const api = await installReadSheetApi(page, PARTICIPANT_FRESH);
    await openYard(page, outsiderTree);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(2)).click();
    await expect(paper(page)).toBeVisible();
    await paper(page).fill(BODY_AFTER);
    await leaveButton(page).click();
    await expect(page.getByText(LEAVE_LINE, { exact: true })).toBeVisible();
    await kakaoFromLeaveSheet(page);
    await expect(skipButton(page), "연출").toBeVisible({ timeout: 10_000 });
    expect(
      answerPosts(api).length,
      "연출이 보일 때 남기기 요청은 이미 갔다",
    ).toBe(1);
    expect(answerPosts(api)[0]?.body).toEqual({
      question_id: q(2).id,
      body: BODY_AFTER,
    });
    expect(api.callsTo(PATCH_ANSWER)).toHaveLength(0);
    await expectOnYardPath(page);
    // 04 화면 순서 5 토스트: 바로 연출로 가면 "남겼어요"는 연출 끝 "나중에…"를 고를 때(6절). 연출 중에는 없다(QA 2차 반려)
    await skipButton(page).click();
    await expect(laterButton(page)).toBeVisible({ timeout: 10_000 });
    expect(leftToastSeen(), '연출 중 "남겼어요"가 나온 횟수').toBe(0);
    await laterButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible({ timeout: 10_000 });
  });
});
