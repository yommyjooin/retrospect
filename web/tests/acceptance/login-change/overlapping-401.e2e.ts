// 요청 여럿이 도는 사이 하나가 401이거나 다른 탭이 로그아웃할 때 초대 마당이 가는 곳은 하나다(#755).
// 명세: web-client-auth.md 2-2의 13(마당의 로그인 전 모습, 한마디 401은 웹 첫 주소)·14(다른 탭 로그아웃)·15, 2-4(쓰기의 401),
//       login-change-754.md "응답 규칙"(로그인 표가 다르면 응답 코드와 상관없이 아무것도 하지 않는다),
//       07-after-reveal.md "한마디 요청 결과" `401` 줄(한 화면에서 여러 요청이 401이어도 한 번만 간다).
// 차례는 시간이 아니라 응답을 붙잡고 놓아 만든다.
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { logoutRow } from "../auth-check-failure/helpers";
import {
  loginByPhone,
  logoutFromMore,
  pathname,
  phoneLogin,
  settle,
  trackApi,
} from "../auth-late-check/helpers";
import {
  myAnswerTextBox,
  nicknameConfirm,
  nicknameField,
} from "../flow-01/helpers";
import * as ask from "../contribute-737/helpers";
import {
  DELETE_CONFIRM,
  PRIVATE_CONFIRM,
  ROW_DELETE,
  ROW_PRIVATE,
  chooseAction,
  deleteSheet as diaryDeleteWindow,
  diaryAnswer,
  privateSheet as diaryPrivateWindow,
  tabItem,
} from "../diary/helpers";
import {
  BODY,
  DEFAULT_TITLE,
  ME,
  REVEAL_AT,
  q,
  type FakeApi,
  type Reply,
} from "../flow-03/fake-api";
import {
  answerCard,
  anyTree,
  closeReadSheet,
  foldRow,
  myCardWith,
  myCards,
  openReadSheet,
  openYard as openRevealedYard,
  readTree,
  unfold,
  writeLines,
} from "../flow-03/helpers";
import {
  expectAt,
  flipBack,
  nextAnswer,
  openQuestionFlip,
  prevAnswer,
} from "../flow-03-flip/helpers";
import { installApi as installOwnerApi } from "../flow-04/fake-api";
import { startWithName } from "../flow-04/helpers";
import { toItem } from "../flow-14/fake-api";
import {
  DELETE_COMMENT,
  GET_COMMENTS,
  PATCH_COMMENT,
  POST_COMMENT,
} from "../hanmadi/fake-comments";
import {
  commentItem,
  confirmDelete,
  deleteIn,
  hideIn,
  installHanmadi,
  myCommentInput,
  sendButton,
} from "../hanmadi/helpers";
import {
  UNAUTHORIZED,
  endSession,
  noticeLines,
  storedText,
  watchArrivals,
} from "../hanmadi/request-results";
import { C, withMineOnMyAnswer } from "../hanmadi/scenarios";
import { chooseDelete, windowConfirm } from "../madang-delete/fixtures";
import { closeLoginSheet } from "../my-answer/session";
import { loginButton } from "../read-sheet-login/helpers";
import { letFramesPass } from "../sending-454/helpers";
import {
  A,
  CODE,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  YARD,
  backArrow,
  endSessionOnServer,
  leaveButton,
  loginHere,
  logoutElsewhere,
  newcomer,
  openMore,
  openSheet,
  openTabs,
  openYard,
  paper,
  toast,
  tree,
  write,
  writeAndAskLogin,
  type Account,
  type Tabs,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DRAFT = "겹친 요청 사이에 쓴 글이다";
const COMMENT = "겹친 요청 사이에 쓴 한마디";
const NAME = "새로지은이름";
const QUESTION = "마당을 떠나기 전에 지은 질문은 무엇일까?";

/** 뒤에 오는 응답: 401, 성공, 끊김 */
const LATE = ["401", "success", "cut"] as const;
type Late = (typeof LATE)[number];
const CUT: Reply = { status: 0, abort: true };

// ----- 한마디가 있는 공개 후 마당 -----

const COMMENT_WRITES = {
  hide: {
    key: PATCH_COMMENT,
    press: (p: Page) => hideIn(commentItem(p, C.skyOnMe)).click(),
  },
  delete: {
    key: DELETE_COMMENT,
    press: async (p: Page) => {
      await deleteIn(commentItem(p, C.meOnMe)).click();
      await confirmDelete(p).click();
    },
  },
  post: {
    key: POST_COMMENT,
    press: async (p: Page) => {
      await myCommentInput(p).fill(COMMENT);
      await sendButton(p).click();
    },
  },
} as const;
type WriteName = keyof typeof COMMENT_WRITES;
const WRITES = Object.keys(COMMENT_WRITES) as WriteName[];

interface HeldReply {
  arrived: () => boolean;
  /** 이 응답으로 답한다. success는 요청이 닿은 때 서버가 이미 끝낸 일의 응답이다 */
  answer: (kind: Late) => void;
}

/** 내 답 카드의 넘겨보기를 연다. 쓰기 응답은 부르는 쪽이 붙잡는다 */
async function openMyCard(page: Page) {
  const { api, comments } = await installHanmadi(page, withMineOnMyAnswer());
  const arrivals = await watchArrivals(page);
  const tracker = trackApi(page);
  await openQuestionFlip(page, q(0), "털실");
  await expect(hideIn(commentItem(page, C.skyOnMe))).toBeVisible();
  await settle(page, tracker);

  /** 쓰기를 누르고 그 응답을 붙잡는다 */
  const send = async (name: WriteName): Promise<HeldReply> => {
    const { key, press } = COMMENT_WRITES[name];
    let answer!: (kind: Late) => void;
    const kind = new Promise<Late>((done) => (answer = done));
    let arrived = false;
    comments.on(key, async (call, fake) => {
      const done = fake.defaultReply(call);
      arrived = true;
      return { "401": UNAUTHORIZED, success: done, cut: CUT }[await kind];
    });
    await press(page);
    await expect.poll(() => arrived, `${name}이 서버에 닿았다`).toBe(true);
    return { arrived: () => arrived, answer };
  };
  /** 붙잡은 요청 n개를 뺀 나머지가 끝날 때까지 */
  const settleBut = (n: number) =>
    settle(page, { inFlight: () => tracker.inFlight() - n });
  return { api, comments, arrivals, tracker, send, settleBut };
}

/** 다른 탭에서 번호로 로그인한다. 한마디 가짜와 따로인 서버를 쓴다: 알림만 이 탭에 닿는다 */
async function loginInAnotherTab(context: BrowserContext): Promise<void> {
  const b = await context.newPage();
  const api = await installOwnerApi(
    b,
    { loggedIn: false, isNewUser: false, seasons: [{}] },
    { clock: false },
  );
  api.nickname = A.nickname;
  api.icon = A.icon;
  await b.goto("/");
  await loginByPhone(b);
}

/**
 * 떠난 뒤 401로 끝난 답의 쓰기가 알리는 문장(#454, 03-answer.md "보내는 중의 뒤로": 떠난 뒤의 401은 토스트로만 알린다.
 * 문장은 누른 것의 5xx 문장). 한마디·읽기의 401은 알림이 없다
 */
const FAILED = {
  leave: "남기지 못했어요. 다시 남겨 주세요.",
  delete: "지우지 못했어요. 다시 해 주세요.",
  only_me: "나만 보기로 바꾸지 못했어요. 다시 해 주세요.",
} as const;

interface Told {
  text: string;
  /** 지금까지 한때에 함께 있었던 알림들. 바뀔 때마다 하나 */
  seen: () => Promise<string[][]>;
}
/** 401이 오기 전에 부른다. 토스트는 2초라 나중에 보면 놓칠 수 있어 나타난 것을 모두 적는다(같은 문서 안) */
async function willTell(page: Page, text: string): Promise<Told> {
  await page.evaluate(() => {
    const seen: string[][] = [];
    (window as unknown as { __notices: string[][] }).__notices = seen;
    let last = "[]";
    const look = () => {
      // noticeLines와 같은 것을 센다
      const now = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[role="alert"], [role="status"]',
        ),
        (el) => el.textContent.trim(),
      ).filter((t) => t !== "" && !t.includes("님의 답. "));
      if (JSON.stringify(now) === last) return;
      last = JSON.stringify(now);
      if (now.length > 0) seen.push(now);
    };
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    look();
  });
  return {
    text,
    seen: () =>
      page.evaluate(
        () => (window as unknown as { __notices: string[][] }).__notices,
      ),
  };
}

/** 알림이 없다. told를 주면 그 문장 하나만 있었고, 사라진 뒤 다시 나오지 않는다 */
async function expectNotices(page: Page, told?: Told): Promise<void> {
  const lines = () => noticeLines(page).allInnerTexts();
  if (told) {
    await expect
      .poll(async () => (await told.seen()).length, "알림이 나왔다")
      .toBeGreaterThan(0);
    // 포인터가 올라 있으면 토스트의 시간이 멈춘다(12-more.md)
    await page.mouse.move(1, 1);
    await expect.poll(lines, "토스트가 사라진다").toEqual([]);
    await letFramesPass(page, 40);
    expect(await told.seen(), "이 문장 하나만, 한 번만").toEqual([[told.text]]);
  }
  expect(await lines()).toEqual([]);
}

/** 웹 첫 주소에 한 번 왔고 앞 화면의 것이 남지 않았다. before는 그 전에 정상 이동으로 지나간 횟수다 */
async function expectFirstAddress(
  page: Page,
  arrivals: () => number,
  before = 0,
  told?: Told,
): Promise<void> {
  await expect(phoneLogin(page)).toBeVisible();
  expect(pathname(page)).toBe("/");
  expect(arrivals() - before, "첫 주소로 간 횟수").toBe(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(flipBack(page)).toHaveCount(0);
  await expectNotices(page, told);
}

const names = (l: Locator) =>
  l
    .getByRole("button")
    .evaluateAll((all) =>
      all.map((el) => el.getAttribute("aria-label") ?? el.textContent.trim()),
    );

/** 같은 주소의 로그인 전 모습이다. 새로고침해서 연 모습과 머리가 같다 */
async function expectLoggedOutYard(
  page: Page,
  where: string,
  settled: () => Promise<void>,
  o: { reload: boolean; told?: Told },
): Promise<void> {
  const check = async () => {
    await expect(anyTree(page)).toBeVisible();
    expect(pathname(page)).toBe(where);
    await expect(backArrow(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /\(나\)/ })).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(flipBack(page)).toHaveCount(0);
    await expect(paper(page)).toHaveCount(0);
    await expect(phoneLogin(page)).toHaveCount(0);
    await expectNotices(page, o.told);
  };
  await check();
  if (!o.reload) return;
  const head = await names(page.getByRole("banner"));
  await page.reload();
  await expect(anyTree(page)).toBeVisible();
  await settled();
  expect(await names(page.getByRole("banner"))).toEqual(head);
}

// ----- 1. 닉네임 저장이 401 -----

const friend = { q: 0, by: FRIEND, body: "다른 사람이 남긴 답" };

/** 닉네임이 없는 계정으로 로그인해 닉네임 짓기를 연다 */
async function openNaming(
  context: BrowserContext,
  from: "leaving" | "read_sheet",
): Promise<{ t: Tabs; who: Account; confirm: Locator }> {
  const t = await openTabs(context, {
    owner: HOST,
    revealed: from === "read_sheet",
    answers: [friend],
  });
  await openYard(t);
  if (from === "leaving") await writeAndAskLogin(t.a, 1, DRAFT);
  else {
    await openSheet(t.a);
    await loginButton(t.a).click();
  }
  const who = newcomer(t);
  await loginHere(t, who);
  await nicknameField(t.a).fill(NAME);
  await settle(t.a, t.tracker);
  const confirm = (from === "leaving" ? nicknameConfirm : startWithName)(t.a);
  return { t, who, confirm };
}

for (const from of ["leaving", "read_sheet"] as const) {
  test(`naming_401_in_the_yard_keeps_the_login_sheet_at_its_first_step__${from}`, async ({
    context,
  }) => {
    const { t, who, confirm } = await openNaming(context, from);
    const mark = t.tracker.navigations.length;
    endSessionOnServer(t);
    await confirm.click();
    await expect(phoneLogin(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    await expect(phoneLogin(t.a)).toBeVisible();
    await expect(nicknameField(t.a)).toHaveCount(0);
    expect(pathname(t.a)).toBe(YARD);
    expect(t.tracker.navigations.slice(mark).filter((p) => p !== YARD)).toEqual(
      [],
    );
    expect(t.world.sent("POST /me/profile")).toBe(1);
    expect(t.world.sent(LEAVE)).toBe(0);
    await expect(backArrow(t.a)).toHaveCount(0);
    if (from === "read_sheet") return;
    await expect(paper(t.a)).toHaveValue(DRAFT);
    // 그 시트가 살아 있다: 같은 계정으로 다시 로그인해 이름을 지으면 답이 한 번 남는다
    await loginHere(t, who);
    await nicknameField(t.a).fill(NAME);
    await nicknameConfirm(t.a).click();
    await expect(toast(t.a, LEFT)).toBeVisible();
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(who.nickname).toBe(NAME);
  });
}

test("naming_401_from_the_read_sheet_then_closing_the_login_sheet_shows_the_logged_out_yard", async ({
  context,
}) => {
  const { t, confirm } = await openNaming(context, "read_sheet");
  endSessionOnServer(t);
  await confirm.click();
  await expect(phoneLogin(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
  // 글쓰기가 없으므로 아래 읽기 시트는 닫혔다. 로그인 시트 하나만 남는다
  await expect(t.a.getByRole("dialog")).toHaveCount(1);
  await closeLoginSheet(t.a, "close_button");
  const settled = () => settle(t.a, t.tracker);
  await settled();
  await expectLoggedOutYard(t.a, YARD, settled, { reload: true });
});

// ----- 2. 쓰기가 도는 사이 다른 GET이 먼저 401 -----

// 지우기는 보내는 동안 확인 창이 화면을 덮어 사람이 다른 카드로 갈 수 없다
for (const name of ["hide", "post"] as const) {
  for (const late of LATE) {
    test(`comment_get_401_while_a_comment_write_runs_goes_to_the_first_address_once__${name}__late_${late}`, async ({
      page,
    }) => {
      const yard = await openMyCard(page);
      const held = await yard.send(name);
      endSession(yard.api);
      const gets = yard.comments.callsTo(GET_COMMENTS).length;
      await nextAnswer(page).click();
      await expect
        .poll(() => yard.comments.callsTo(GET_COMMENTS).length)
        .toBeGreaterThan(gets);
      await expect.poll(() => pathname(page)).toBe("/");
      await yard.settleBut(1);
      await expectFirstAddress(page, yard.arrivals);
      held.answer(late);
      await settle(page, yard.tracker);
      await expectFirstAddress(page, yard.arrivals);
      expect(await storedText(page)).not.toContain(COMMENT);
    });

    test(`session_check_401_while_a_comment_write_runs_leaves_the_logged_out_yard__${name}__late_${late}`, async ({
      context,
      page,
    }) => {
      const yard = await openMyCard(page);
      const where = pathname(page);
      const held = await yard.send(name);
      // 다른 탭의 로그인 알림을 받은 이 탭이 세션을 다시 확인한다. 그사이 그 세션도 끝났다
      endSession(yard.api);
      let asked = 0;
      let release!: () => void;
      const gate = new Promise<void>((done) => (release = done));
      yard.api.on("GET /auth/me", async () => {
        asked += 1;
        await gate;
        return UNAUTHORIZED;
      });
      await loginInAnotherTab(context);
      await page.bringToFront();
      await expect.poll(() => asked).toBe(1);
      await expect(flipBack(page)).toBeVisible();
      release();
      await expect(flipBack(page)).toHaveCount(0);
      await yard.settleBut(1);
      const settled = () => settle(page, yard.tracker);
      await expectLoggedOutYard(page, where, settled, { reload: false });
      held.answer(late);
      await settled();
      await expectLoggedOutYard(page, where, settled, { reload: true });
      expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
      expect(await storedText(page)).not.toContain(COMMENT);
    });
  }
}

for (const late of LATE) {
  test(`delete_check_get_401_while_a_comment_hide_runs_keeps_the_answer_and_the_login_sheet__hide_late_${late}`, async ({
    page,
  }) => {
    const yard = await openMyCard(page);
    const where = pathname(page);
    const held = await yard.send("hide");
    await flipBack(page).click();
    await expect(flipBack(page)).toHaveCount(0);
    await myCards(page).first().click();
    await expect(myAnswerTextBox(page)).toBeVisible();
    endSession(yard.api);
    // 지우기 전에 이 답의 한마디를 묻는 GET이 401이다(03-answer.md "실패와 경계" `401` 줄)
    await chooseDelete(page);
    await windowConfirm(page).click();
    await expect(phoneLogin(page)).toBeVisible();
    await yard.settleBut(1);
    held.answer(late);
    await settle(page, yard.tracker);
    await expect(phoneLogin(page)).toBeVisible();
    await expect(myAnswerTextBox(page)).toBeVisible();
    expect(pathname(page)).toBe(where);
    expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
  });
}

// ----- 3. 사람이 누른 쓰기 둘이 함께 돌다가 하나가 401 -----

// 지우기는 보내는 동안 확인 창이 화면을 덮는다. 그래서 늘 둘째다
for (const [first, second] of [
  ["hide", "delete"],
  ["post", "delete"],
  ["post", "hide"],
  ["hide", "post"],
] as const) {
  for (const late of LATE) {
    test(`one_of_two_comment_writes_meets_401_and_goes_to_the_first_address_once__${first}_401__${second}_late_${late}`, async ({
      page,
    }) => {
      const yard = await openMyCard(page);
      const a = await yard.send(first);
      const b = await yard.send(second);
      endSession(yard.api);
      a.answer("401");
      await expect.poll(() => pathname(page)).toBe("/");
      await yard.settleBut(1);
      await expectFirstAddress(page, yard.arrivals);
      b.answer(late);
      await settle(page, yard.tracker);
      await expectFirstAddress(page, yard.arrivals);
    });
  }

  test(`one_comment_write_succeeds_then_the_other_meets_401_and_goes_to_the_first_address_once__${first}_ok__${second}_401`, async ({
    page,
  }) => {
    const yard = await openMyCard(page);
    const a = await yard.send(first);
    const b = await yard.send(second);
    a.answer("success");
    await yard.settleBut(1);
    await expect(flipBack(page)).toBeVisible();
    endSession(yard.api);
    b.answer("401");
    await settle(page, yard.tracker);
    await expectFirstAddress(page, yard.arrivals);
  });
}

for (const late of LATE) {
  test(`leave_401_while_a_comment_hide_runs_keeps_the_writer_and_the_login_sheet__hide_late_${late}`, async ({
    page,
  }) => {
    const yard = await openMyCard(page);
    const where = pathname(page);
    const held = await yard.send("hide");
    await flipBack(page).click();
    await expect(flipBack(page)).toHaveCount(0);
    // 내 답이 없는 질문
    await foldRow(page, q(2)).click();
    await writeLines(page).click();
    await paper(page).fill(DRAFT);
    endSession(yard.api);
    await leaveButton(page).click();
    await expect(phoneLogin(page)).toBeVisible();
    await yard.settleBut(1);
    held.answer(late);
    await settle(page, yard.tracker);
    await expect(phoneLogin(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(DRAFT);
    expect(pathname(page)).toBe(where);
    expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
  });
}

// ----- 떠난 넘겨보기의 한마디가 처음으로 401(PM 12-30, 2-2의 15) -----

for (const name of ["hide", "post"] as const) {
  for (const at of ["read_sheet", "yard"] as const) {
    test(`first_401_of_a_comment_write_after_closing_the_flip_leaves_the_logged_out_yard__${name}__on_the_${at}`, async ({
      page,
    }) => {
      const yard = await openMyCard(page);
      const where = pathname(page);
      const held = await yard.send(name);
      await flipBack(page).click();
      await expect(flipBack(page)).toHaveCount(0);
      if (at === "yard") await closeReadSheet(page);
      await yard.settleBut(1);
      endSession(yard.api);
      held.answer("401");
      const settled = () => settle(page, yard.tracker);
      await settled();
      await expectLoggedOutYard(page, where, settled, { reload: true });
      expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
    });
  }
}

// ----- 마당을 떠난 뒤 다른 화면에서 온 한마디의 401(2-2의 15: 지금 있는 화면의 로그아웃 규칙) -----

const DIARY_SEASON = "/diary/5f0c7a52-3f0e-4c1b-9d57-2b8f4a1c6e90";
const REQUESTS = ["post", "delete", "hide", "get"] as const;
type RequestName = (typeof REQUESTS)[number];

/** 흐름 03 가짜에 없는 목록 셋을 계약 모양으로 더한다. 다이어리에는 이 마당의 내 답이 있다 */
function addScreens(api: FakeApi): void {
  const lists: Record<string, () => unknown> = {
    "GET /seasons": () => ({
      seasons: [
        toItem({
          title: DEFAULT_TITLE,
          code: CODE,
          revealAt: REVEAL_AT,
          stage: "revealed",
          owner: false,
        }),
      ],
      next_cursor: null,
    }),
    "GET /me/azit": () => ({
      nickname: ME,
      icon: api.iconOf(ME),
      keepsakes: [],
      bubbles: [],
    }),
    "GET /me/diary": () => ({
      seasons: [
        {
          id: DIARY_SEASON.split("/")[2],
          title: DEFAULT_TITLE,
          reveal_at: REVEAL_AT,
          revealed: true,
          is_solo: false,
          is_deleted: false,
          is_closed: false,
          invite_code: CODE,
          answers: api.answers
            .filter((a) => a.by === ME)
            .map((a) => ({
              id: a.id,
              question_id: a.question_id,
              question_text: api.questions.find((x) => x.id === a.question_id)
                ?.text,
              answer_phase: "before_reveal",
              question_state: "visible",
              body: a.body,
              created_at: a.created_at,
              is_private: a.is_private,
            })),
        },
      ],
      next_cursor: null,
    }),
  };
  for (const [key, body] of Object.entries(lists))
    api.on(key, (_call, self) =>
      self.loggedIn ? { status: 200, body: body() } : UNAUTHORIZED,
    );
}

/** 마당에서 읽던 글이 문서 어디에도(보이지 않는 곳과 입력칸까지) 없다 */
async function expectNoAnswersInDom(
  page: Page,
  typed = COMMENT,
): Promise<void> {
  const dom = await page.evaluate(() =>
    [
      document.documentElement.outerHTML,
      ...Array.from(document.querySelectorAll("input, textarea"), (el) =>
        "value" in el ? String(el.value) : "",
      ),
    ].join("\n"),
  );
  const left = [...Object.values(BODY), ...Object.values(C), typed].filter(
    (text) => dom.includes(text),
  );
  expect(left, "문서에 남은 답과 한마디").toEqual([]);
}

/** 다른 계정의 세션이라는 거절. 웹은 이어서 세션을 확인한다(2-4) */
const ACCOUNT_CHANGED: Reply = {
  status: 409,
  body: { error: "account_changed" },
};

/** key의 첫 요청을 붙잡았다가 거절한다(평소에는 401). 뒤의 요청은 평소대로다 */
function holdFirst(
  server: {
    on: (key: string, fn: () => Promise<Reply | undefined>) => unknown;
  },
  key: string,
  refusal: Reply = UNAUTHORIZED,
) {
  let count = 0;
  let refuse!: () => void;
  const gate = new Promise<void>((done) => (refuse = done));
  server.on(key, async () => {
    count += 1;
    if (count > 1) return undefined;
    await gate;
    return refusal;
  });
  return { count: () => count, refuse };
}

/** 다이어리 시즌 안 화면이나 주소로 마당을 열고 읽기 시트까지 연다 */
async function readInYard(page: Page, from: "address" | "diary") {
  const { api, comments } = await installHanmadi(page, withMineOnMyAnswer());
  addScreens(api);
  const arrivals = await watchArrivals(page);
  const tracker = trackApi(page);
  const settleBut = (n: number) =>
    settle(page, { inFlight: () => tracker.inFlight() - n });
  if (from === "diary") {
    await page.goto(DIARY_SEASON);
    await page
      .getByRole("link", { name: `${DEFAULT_TITLE} 마당 보기`, exact: true })
      .click();
    await expect(readTree(page)).toBeVisible();
  } else await openRevealedYard(page);
  await openReadSheet(page);
  await settleBut(0);
  /** 서버의 세션이 끝났다. 붙잡은 요청이 이 탭의 첫 401이다 */
  const refuseNow = async (held: { refuse: () => void }) => {
    endSession(api);
    held.refuse();
    await settle(page, tracker);
  };
  return { api, comments, arrivals, tracker, settleBut, refuseNow };
}

/** 내 답 카드를 열고 한마디 요청 하나를 붙잡는다 */
async function requestInYard(
  page: Page,
  name: RequestName,
  from: "address" | "diary",
) {
  const yard = await readInYard(page, from);
  const { comments, settleBut } = yard;
  await unfold(page, q(0));
  await answerCard(page, "가람").click();
  await expect(flipBack(page)).toBeVisible();
  await settleBut(0);

  const key = name === "get" ? GET_COMMENTS : COMMENT_WRITES[name].key;
  let held: ReturnType<typeof holdFirst>;
  if (name === "get") {
    held = holdFirst(comments, key);
    await prevAnswer(page).click();
    await expectAt(page, ME, q(0));
  } else {
    await prevAnswer(page).click();
    await expectAt(page, ME, q(0));
    await expect(hideIn(commentItem(page, C.skyOnMe))).toBeVisible();
    await settleBut(0);
    held = holdFirst(comments, key);
    await COMMENT_WRITES[name].press(page);
  }
  await expect.poll(held.count, `${name}이 서버에 닿았다`).toBe(1);
  await settleBut(1);
  return { ...yard, refuseNow: () => yard.refuseNow(held) };
}

/**
 * 마당의 ←로 시즌 탭에 간다. ←는 `/`로 가고 `/`가 시즌 탭으로 바꿔 넣는다(14-season-list.md 머리).
 * 그 정상 이동이 끝난 뒤의 첫 주소 횟수를 돌려준다. 401 뒤에는 거기서 하나만 는다
 */
async function backArrowToSeasons(
  page: Page,
  arrivals: () => number,
  settled: () => Promise<void>,
): Promise<number> {
  expect(arrivals(), "마당을 떠나기 전 첫 주소로 간 횟수").toBe(0);
  await backArrow(page).click();
  await expect.poll(() => pathname(page)).toBe("/seasons");
  await settled();
  expect(pathname(page)).toBe("/seasons");
  return arrivals();
}

/** 기기의 뒤로 가기를 누른다. 열린 것이 하나씩 닫히므로 그 상태가 될 때까지 되풀이한다 */
async function deviceBackUntil(
  page: Page,
  settled: () => Promise<void>,
  there: () => Promise<boolean>,
): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    if (await there()) return;
    await page.goBack();
    await settled();
  }
  expect(await there(), "뒤로 가기로 떠났다").toBe(true);
}

for (const name of REQUESTS) {
  test(`comment_401_after_going_back_from_the_yard_to_the_diary_season_goes_to_the_first_address__${name}`, async ({
    page,
  }) => {
    const yard = await requestInYard(page, name, "diary");
    await deviceBackUntil(
      page,
      () => yard.settleBut(1),
      () => Promise.resolve(pathname(page) === DIARY_SEASON),
    );
    await expect(diaryAnswer(page, q(0).text).first()).toBeVisible();
    await expect(page.getByText(BODY.meQ0).first()).toBeVisible();
    expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
    await yard.refuseNow();
    await expectFirstAddress(page, yard.arrivals);
    await expectNoAnswersInDom(page);
  });
}

for (const [tab, path] of [
  [null, "/seasons"],
  ["아지트", "/azit"],
  ["다이어리", "/diary"],
  ["더보기", "/more"],
] as const) {
  test(`comment_401_after_leaving_the_yard_by_its_back_arrow_and_a_tab_goes_to_the_first_address__post__on_${path.slice(1)}`, async ({
    page,
  }) => {
    const yard = await requestInYard(page, "post", "address");
    await flipBack(page).click();
    await expect(flipBack(page)).toHaveCount(0);
    await closeReadSheet(page);
    // 마당의 ←는 시즌 탭으로 간다. 거기서 다른 탭을 누른다
    const before = await backArrowToSeasons(page, yard.arrivals, () =>
      yard.settleBut(1),
    );
    if (tab) {
      await tabItem(page, tab).click();
      await expect.poll(() => pathname(page)).toBe(path);
    }
    await yard.settleBut(1);
    await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
    expect(pathname(page)).toBe(path);
    expect(yard.arrivals(), "401 전 첫 주소로 간 횟수").toBe(before);
    await yard.refuseNow();
    await expectFirstAddress(page, yard.arrivals, before);
    await expectNoAnswersInDom(page);
  });
}

// 마당의 다른 쓰기도 같은 규칙이다(PM 12-30). 보내는 중의 기기 뒤로 가기는 막지 못한다(03-answer.md "보내는 중의 뒤로")
for (const name of ["leave", "delete_answer"] as const) {
  test(`${name}_401_after_going_back_from_the_yard_to_the_diary_season_goes_to_the_first_address`, async ({
    page,
  }) => {
    const yard = await readInYard(page, "diary");
    const held = holdFirst(
      yard.api,
      name === "leave" ? LEAVE : "DELETE /answers/{answer_id}",
    );
    if (name === "leave") {
      await foldRow(page, q(2)).click();
      await writeLines(page).click();
      await paper(page).fill(DRAFT);
      await leaveButton(page).click();
    } else {
      // 한마디가 없는 내 답
      await unfold(page, q(1));
      await myCardWith(page, BODY.meQ1).click();
      await expect(myAnswerTextBox(page)).toBeVisible();
      await chooseDelete(page);
      await windowConfirm(page).click();
    }
    await expect.poll(held.count, `${name}이 서버에 닿았다`).toBe(1);
    await yard.settleBut(1);
    await deviceBackUntil(
      page,
      () => yard.settleBut(1),
      () => Promise.resolve(pathname(page) === DIARY_SEASON),
    );
    await expect(diaryAnswer(page, q(0).text).first()).toBeVisible();
    expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
    const told = await willTell(
      page,
      name === "leave" ? FAILED.leave : FAILED.delete,
    );
    await yard.refuseNow(held);
    await expectFirstAddress(page, yard.arrivals, 0, told);
    await expectNoAnswersInDom(page, DRAFT);
    expect(held.count(), "다시 보내지 않는다").toBe(1);
    // 401은 쓰던 글을 지우지 않는다(2-3). 남기던 글은 기기에 남는다
    if (name === "leave") expect(await storedText(page)).toContain(DRAFT);
  });
}

test("question_add_401_after_leaving_the_yard_to_the_season_tab_goes_to_the_first_address", async ({
  page,
}) => {
  const { api } = await ask.install(page);
  api.on("GET /seasons", (_call, self) =>
    self.loggedIn
      ? { status: 200, body: { seasons: [], next_cursor: null } }
      : UNAUTHORIZED,
  );
  const arrivals = await watchArrivals(page);
  const tracker = trackApi(page);
  const settleBut = (n: number) =>
    settle(page, { inFlight: () => tracker.inFlight() - n });
  await ask.openList(page);
  await ask.openAdd(page, "present");
  await ask.field(page).fill(QUESTION);
  await settleBut(0);
  const held = holdFirst(api, ask.POST);
  await ask.button(ask.list(page), "추가하기").click();
  await expect.poll(held.count, "추가가 서버에 닿았다").toBe(1);
  await settleBut(1);
  await deviceBackUntil(
    page,
    () => settleBut(1),
    async () =>
      (await ask.listHeading(page).count()) === 0 &&
      (await ask.questionSheet(page).count()) === 0,
  );
  const before = await backArrowToSeasons(page, arrivals, () => settleBut(1));
  api.loggedIn = false;
  held.refuse();
  await settle(page, tracker);
  await expectFirstAddress(page, arrivals, before);
  await expectNoAnswersInDom(page, QUESTION);
  expect(held.count(), "다시 보내지 않는다").toBe(1);
});

for (const name of REQUESTS) {
  test(`comment_401_after_going_back_from_the_flip_leaves_the_logged_out_yard_without_answers__${name}`, async ({
    page,
  }) => {
    const yard = await requestInYard(page, name, "address");
    const where = pathname(page);
    await deviceBackUntil(
      page,
      () => yard.settleBut(1),
      async () => (await flipBack(page).count()) === 0,
    );
    expect(pathname(page)).toBe(where);
    await yard.refuseNow();
    const settled = () => settle(page, yard.tracker);
    await expectLoggedOutYard(page, where, settled, { reload: false });
    await expectNoAnswersInDom(page);
    await expectLoggedOutYard(page, where, settled, { reload: true });
    expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
  });
}

// ----- 떠난 뒤의 계정 확인 401과, 같은 마당을 다시 연 뒤의 401(QA 10차, 2-2 "적용(#755 QA 9차)") -----
// 계정 확인을 기다린 쓰기도 떠난 화면의 것이고, 돌아와도 떠난 것이다

const OPEN = ["read_sheet", "flip"] as const;
type Yard = Omit<Awaited<ReturnType<typeof readInYard>>, "refuseNow">;

async function backToDiary(page: Page, yard: Yard): Promise<void> {
  await deviceBackUntil(
    page,
    () => yard.settleBut(1),
    () => Promise.resolve(pathname(page) === DIARY_SEASON),
  );
  await expect(diaryAnswer(page, q(0).text).first()).toBeVisible();
}

/** 다이어리에서 같은 마당을 새로 열고 읽기 시트나 넘겨보기를 연다 */
async function openSameYardAgain(
  page: Page,
  yard: Yard,
  open: (typeof OPEN)[number],
): Promise<void> {
  await page
    .getByRole("link", { name: `${DEFAULT_TITLE} 마당 보기`, exact: true })
    .click();
  await expect(readTree(page)).toBeVisible();
  await yard.settleBut(1);
  await openReadSheet(page);
  if (open === "flip") {
    await unfold(page, q(0));
    await answerCard(page, "가람").click();
    await expect(flipBack(page)).toBeVisible();
  }
  await yard.settleBut(1);
}

/** 연 것이 모두 닫히고 마당의 로그인 전 모습만 남았다. 첫 주소로 가지 않았다 */
async function expectOnlyLoggedOutYard(
  page: Page,
  yard: Yard,
  where: string,
  told?: Told,
): Promise<void> {
  const settled = () => settle(page, yard.tracker);
  await expectLoggedOutYard(page, where, settled, {
    reload: false,
    ...(told ? { told } : {}),
  });
  await expectNoAnswersInDom(page);
  await expectLoggedOutYard(page, where, settled, { reload: true });
  expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
}

/** 마당에서 내 답 지우기를 보내고(붙잡음) 다이어리로 떠난다. 놓으면 409, 이어진 세션 확인은 401이다 */
async function deleteThenLeave(page: Page) {
  const yard = await readInYard(page, "diary");
  const where = pathname(page);
  const held = holdFirst(
    yard.api,
    "DELETE /answers/{answer_id}",
    ACCOUNT_CHANGED,
  );
  await unfold(page, q(1));
  await myCardWith(page, BODY.meQ1).click();
  await expect(myAnswerTextBox(page)).toBeVisible();
  await chooseDelete(page);
  await windowConfirm(page).click();
  await expect.poll(held.count, "지우기가 서버에 닿았다").toBe(1);
  await backToDiary(page, yard);
  const checks = () => yard.api.callsTo("GET /auth/me").length;
  const refuseNow = async () => {
    const before = checks();
    await yard.refuseNow(held);
    expect(checks(), "409 뒤 세션을 확인했다").toBeGreaterThan(before);
  };
  return { yard, where, refuseNow };
}

test("account_changed_then_check_401_after_leaving_the_yard_goes_from_the_diary_to_the_first_address", async ({
  page,
}) => {
  const { yard, refuseNow } = await deleteThenLeave(page);
  expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
  const told = await willTell(page, FAILED.delete);
  await refuseNow();
  await expectFirstAddress(page, yard.arrivals, 0, told);
  await expectNoAnswersInDom(page);
});

for (const open of OPEN) {
  test(`account_changed_then_check_401_after_opening_the_same_yard_again_leaves_only_the_logged_out_yard__${open}_open`, async ({
    page,
  }) => {
    const { yard, where, refuseNow } = await deleteThenLeave(page);
    await openSameYardAgain(page, yard, open);
    const told = await willTell(page, FAILED.delete);
    await refuseNow();
    await expectOnlyLoggedOutYard(page, yard, where, told);
  });

  test(`comment_get_401_after_opening_the_same_yard_again_leaves_only_the_logged_out_yard__${open}_open`, async ({
    page,
  }) => {
    const yard = await requestInYard(page, "get", "diary");
    const where = pathname(page);
    await backToDiary(page, yard);
    await openSameYardAgain(page, yard, open);
    await yard.refuseNow();
    await expectOnlyLoggedOutYard(page, yard, where);
  });
}

// ----- 다이어리에서 보낸 쓰기의 401이 마당에 온 뒤 처음으로 옴(QA 9차 12-30) -----
// 떠난 다이어리가 아니라 지금 있는 마당의 규칙을 따른다: 글쓰기가 없으면 연 시트와 넘겨보기를 닫고(2-2의 13·15), 있으면 그대로 둔다(②)

const DIARY_WRITES = {
  only_me: {
    key: "PATCH /answers/{answer_id}",
    press: async (p: Page) => {
      await chooseAction(p, q(0).text, ROW_PRIVATE);
      await diaryPrivateWindow(p)
        .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
        .click();
    },
  },
  delete: {
    key: "DELETE /answers/{answer_id}",
    press: async (p: Page) => {
      await chooseAction(p, q(0).text, ROW_DELETE);
      await diaryDeleteWindow(p)
        .getByRole("button", { name: DELETE_CONFIRM, exact: true })
        .click();
    },
  },
} as const;

/** 다이어리 시즌 안 → 마당 보기 → 뒤로 → 쓰기(붙잡음) → 앞으로 가기로 마당 → 읽기 시트 */
async function diaryWriteThenYard(page: Page, name: keyof typeof DIARY_WRITES) {
  const yard = await readInYard(page, "diary");
  const where = pathname(page);
  await deviceBackUntil(
    page,
    () => yard.settleBut(0),
    () => Promise.resolve(pathname(page) === DIARY_SEASON),
  );
  await expect(diaryAnswer(page, q(0).text).first()).toBeVisible();
  const { key, press } = DIARY_WRITES[name];
  const held = holdFirst(yard.api, key);
  await press(page);
  await expect.poll(held.count, `${name}이 서버에 닿았다`).toBe(1);
  await page.goForward();
  await expect.poll(() => pathname(page)).toBe(where);
  await expect(readTree(page)).toBeVisible();
  await yard.settleBut(1);
  if ((await page.getByRole("dialog").count()) === 0) await openReadSheet(page);
  await yard.settleBut(1);
  return { ...yard, where, refuseNow: () => yard.refuseNow(held) };
}

for (const name of ["only_me", "delete"] as const) {
  for (const open of ["read_sheet", "flip"] as const) {
    test(`diary_${name}_401_in_the_yard_closes_what_is_open_and_one_back_leaves_the_yard__${open}_open`, async ({
      page,
    }) => {
      const yard = await diaryWriteThenYard(page, name);
      const { where, tracker } = yard;
      if (open === "flip") {
        await unfold(page, q(0));
        await answerCard(page, "가람").click();
        await expect(flipBack(page)).toBeVisible();
        await yard.settleBut(1);
      }
      const told = await willTell(page, FAILED[name]);
      await yard.refuseNow();
      const settled = () => settle(page, tracker);
      await expectLoggedOutYard(page, where, settled, {
        reload: false,
        told,
      });
      await expectNoAnswersInDom(page);
      expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
      // 빈 기록 칸이 없다: 뒤로 한 번이면 다이어리 시즌 안 화면이고, 그 화면은 로그인 전이라 웹 첫 주소로 간다
      const mark = tracker.navigations.length;
      await page.goBack();
      await expect
        .poll(() => tracker.navigations.slice(mark))
        .toContain(DIARY_SEASON);
      await settled();
      await expectFirstAddress(page, yard.arrivals);
    });
  }
}

test("diary_only_me_401_in_the_yard_keeps_the_open_writer_and_its_text", async ({
  page,
}) => {
  const yard = await diaryWriteThenYard(page, "only_me");
  await foldRow(page, q(2)).click();
  await writeLines(page).click();
  await paper(page).fill(DRAFT);
  await yard.settleBut(1);
  await yard.refuseNow();
  await expect(paper(page)).toHaveValue(DRAFT);
  expect(pathname(page)).toBe(yard.where);
  expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
  // 남의 답과 한마디는 글쓰기 아래에도 없다
  await expectNoAnswersInDom(page);
});

// ----- 글쓰기가 열려 있으면 어느 요청의 401이든 글쓰기와 글이 그대로(PM 12-30) -----

/** 한마디 쓰기를 붙잡은 채 넘겨보기를 닫고 내 답이 없는 질문의 글쓰기에 글을 쓴다 */
async function writeWhile(page: Page, name: "hide" | "post") {
  const yard = await openMyCard(page);
  const where = pathname(page);
  const held = await yard.send(name);
  await flipBack(page).click();
  await expect(flipBack(page)).toHaveCount(0);
  await foldRow(page, q(2)).click();
  await writeLines(page).click();
  await paper(page).fill(DRAFT);
  const expectKept = async () => {
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(DRAFT);
    expect(pathname(page)).toBe(where);
    expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
    await expect(toast(page, LEFT)).toHaveCount(0);
  };
  return { yard, held, expectKept };
}

/** 로그인이 풀린 것을 아는 글쓰기의 "남기기"는 보내지 않고 로그인 시트를 연다(03-answer.md, PM 12-27) */
async function expectLeaveAsksLogin(
  page: Page,
  sent: () => number,
): Promise<void> {
  const before = sent();
  await leaveButton(page).click();
  await expect(phoneLogin(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(DRAFT);
  expect(sent()).toBe(before);
}

for (const name of ["hide", "post"] as const) {
  test(`comment_401_while_the_writer_is_open_keeps_the_writer_and_its_text__${name}`, async ({
    page,
  }) => {
    const { yard, held, expectKept } = await writeWhile(page, name);
    await yard.settleBut(1);
    endSession(yard.api);
    held.answer("401");
    await settle(page, yard.tracker);
    await expectKept();
    if ((await phoneLogin(page).count()) === 0)
      await expectLeaveAsksLogin(page, () => yard.api.callsTo(LEAVE).length);
    expect(yard.api.callsTo(LEAVE)).toHaveLength(0);
  });
}

for (const late of LATE) {
  test(`comment_401_while_leaving_runs_keeps_the_writer_and_its_text__leave_late_${late}`, async ({
    page,
  }) => {
    const { yard, held, expectKept } = await writeWhile(page, "hide");
    let answer!: (kind: Late) => void;
    const kind = new Promise<Late>((done) => (answer = done));
    yard.api.on(LEAVE, async (call, api) => {
      const done = api.defaultReply(call);
      return { "401": UNAUTHORIZED, success: done, cut: CUT }[await kind];
    });
    await leaveButton(page).click();
    await expect.poll(() => yard.api.callsTo(LEAVE).length).toBe(1);
    await yard.settleBut(2);
    endSession(yard.api);
    held.answer("401");
    await yard.settleBut(1);
    await expectKept();
    answer(late);
    await settle(page, yard.tracker);
    await expectKept();
    expect(yard.api.callsTo(LEAVE), "다시 보내지 않는다").toHaveLength(1);
  });
}

test("session_check_401_while_the_writer_is_open_keeps_the_writer_and_its_text", async ({
  context,
  page,
}) => {
  const { yard, held, expectKept } = await writeWhile(page, "hide");
  held.answer("success");
  await settle(page, yard.tracker);
  endSession(yard.api);
  const refused = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/auth/me" && r.status() === 401,
  );
  await loginInAnotherTab(context);
  await page.bringToFront();
  await (await refused).finished();
  await settle(page, yard.tracker);
  await expectKept();
  if ((await phoneLogin(page).count()) === 0)
    await expectLeaveAsksLogin(page, () => yard.api.callsTo(LEAVE).length);
  expect(yard.api.callsTo(LEAVE)).toHaveLength(0);
});

// ----- 4. 쓰기가 도는 사이 다른 탭의 로그아웃 알림이 먼저 -----

/** 한마디 가짜는 탭마다 있다. 다른 탭도 하나 깔고 그 탭의 더보기에서 로그아웃한다 */
async function logoutInAnotherTab(
  context: BrowserContext,
  api: { loggedIn: boolean },
  a: Page,
): Promise<void> {
  const b = await context.newPage();
  const other = await installHanmadi(b);
  other.api.on("POST /auth/logout", (_call, self) => {
    self.loggedIn = false;
    api.loggedIn = false;
    return { status: 204 };
  });
  await b.goto("/more");
  await expect(logoutRow(b)).toBeVisible();
  await logoutFromMore(b);
  await a.bringToFront();
}

for (const name of WRITES) {
  for (const late of LATE) {
    test(`logout_elsewhere_while_a_comment_write_runs_leaves_the_logged_out_yard__${name}__late_${late}`, async ({
      context,
      page,
    }) => {
      const yard = await openMyCard(page);
      const where = pathname(page);
      const held = await yard.send(name);
      await logoutInAnotherTab(context, yard.api, page);
      await expect(flipBack(page)).toHaveCount(0);
      await yard.settleBut(1);
      const settled = () => settle(page, yard.tracker);
      await expectLoggedOutYard(page, where, settled, { reload: false });
      held.answer(late);
      await settled();
      await expectLoggedOutYard(page, where, settled, { reload: true });
      expect(yard.arrivals(), "첫 주소로 간 횟수").toBe(0);
      expect(await storedText(page)).not.toContain(COMMENT);
    });
  }
}

/**
 * 이 탭의 POST 하나를 붙잡았다가 응답 없이 끊는다. login-change의 가짜 서버(installSharedApi)는 abort를 모른다.
 */
async function holdThenCut(p: Page, path: RegExp) {
  let n = 0;
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  await p.route(path, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    n += 1;
    await gate;
    return route.abort("internetdisconnected");
  });
  return { count: () => n, release };
}

/** 붙잡은 쓰기 하나와, 다른 탭의 로그아웃을 이 탭이 따라간 마당 */
async function logoutWhile(
  t: Tabs,
  key: string,
  late: Late,
  press: () => Promise<void>,
): Promise<void> {
  // 401은 서버가 로그아웃 뒤에 받은 요청이다. success는 그 전에 끝낸 일이다
  const held =
    late === "cut"
      ? await holdThenCut(t.a, /\/invites\/[^/]+\/answers$/)
      : t.world.hold(key, () => true, late === "401");
  await openMore(t);
  await t.a.bringToFront();
  await press();
  await expect.poll(held.count).toBe(1);
  await logoutElsewhere(t);
  await expect(backArrow(t.a)).toHaveCount(0);
  const settled = () => settle(t.a, t.tracker);
  await settle(t.a, { inFlight: () => t.tracker.inFlight() - 1 });
  await expectLoggedOutYard(t.a, YARD, settled, { reload: false });
  held.release();
  await settled();
  await expectLoggedOutYard(t.a, YARD, settled, { reload: false });
  expect(await storedText(t.a)).not.toContain(DRAFT);
  await expectLoggedOutYard(t.a, YARD, settled, { reload: true });
  expect(held.count(), "다시 보내지 않는다").toBe(1);
}

for (const late of LATE) {
  test(`logout_elsewhere_while_leaving_runs_closes_the_writer_and_the_late_reply_does_nothing__late_${late}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, { q: 2, by: A, body: "앞 계정이 남긴 답" }],
    });
    await openYard(t);
    await write(t.a, 1, DRAFT);
    await logoutWhile(t, LEAVE, late, () => leaveButton(t.a).click());
    await expect(tree(t.a)).toBeVisible();
  });
}

for (const late of LATE) {
  test(`logout_elsewhere_while_naming_runs_closes_the_login_sheet_and_the_late_reply_does_nothing__late_${late}`, async ({
    context,
  }) => {
    const { t, confirm } = await openNaming(context, "leaving");
    const mark = t.world.sent(LEAVE);
    // POST /me/profile은 World가 붙잡지 못한다. 여기서 직접 붙잡는다
    let held: { count: () => number; release: () => void };
    if (late === "cut") held = await holdThenCut(t.a, /\/me\/profile$/);
    else {
      const usual = t.world.api.overrides.get("POST /me/profile");
      let count = 0;
      let release!: () => void;
      const gate = new Promise<void>((done) => (release = done));
      t.world.api.on("POST /me/profile", async (call, api) => {
        count += 1;
        const done =
          late === "success"
            ? ((await usual?.(call, api)) ?? api.defaultReply(call))
            : UNAUTHORIZED;
        await gate;
        return done;
      });
      held = { count: () => count, release };
    }
    await openMore(t);
    await t.a.bringToFront();
    await confirm.click();
    await expect.poll(held.count).toBe(1);
    await logoutElsewhere(t);
    await expect(nicknameField(t.a)).toHaveCount(0);
    const settled = () => settle(t.a, t.tracker);
    await settle(t.a, { inFlight: () => t.tracker.inFlight() - 1 });
    await expectLoggedOutYard(t.a, YARD, settled, { reload: false });
    held.release();
    await settled();
    await expectLoggedOutYard(t.a, YARD, settled, { reload: false });
    expect(await storedText(t.a)).not.toContain(DRAFT);
    await expectLoggedOutYard(t.a, YARD, settled, { reload: true });
    expect(held.count()).toBe(1);
    expect(t.world.sent(LEAVE)).toBe(mark);
  });
}
