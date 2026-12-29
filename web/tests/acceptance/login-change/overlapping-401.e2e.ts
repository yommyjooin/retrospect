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
import { q, type Reply } from "../flow-03/fake-api";
import {
  anyTree,
  closeReadSheet,
  foldRow,
  myCards,
  writeLines,
} from "../flow-03/helpers";
import {
  flipBack,
  nextAnswer,
  openQuestionFlip,
} from "../flow-03-flip/helpers";
import { installApi as installOwnerApi } from "../flow-04/fake-api";
import { startWithName } from "../flow-04/helpers";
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
import {
  A,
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

/** 웹 첫 주소에 한 번 왔고 앞 화면의 것이 남지 않았다 */
async function expectFirstAddress(
  page: Page,
  arrivals: () => number,
): Promise<void> {
  await expect(phoneLogin(page)).toBeVisible();
  expect(pathname(page)).toBe("/");
  expect(arrivals(), "첫 주소로 간 횟수").toBe(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(flipBack(page)).toHaveCount(0);
  expect(await noticeLines(page).allInnerTexts()).toEqual([]);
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
  o: { reload: boolean },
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
    expect(await noticeLines(page).allInnerTexts()).toEqual([]);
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
