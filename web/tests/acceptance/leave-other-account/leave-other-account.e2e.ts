// 남기기가 401(세션 끝남)을 받은 뒤의 로그인(#757). A의 글은 A의 답으로만 남는다.
// 문장과 근거는 README.md의 표에 있다.
import { expect, test } from "@playwright/test";
import { draftKeys, localStorageText } from "../auth-check-failure/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
import { nicknameConfirm, nicknameField } from "../flow-01/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { loginSheet, sheetCloseIn } from "../read-sheet-login/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  LOGGED_IN,
  Q,
  SEEN,
  WAYS,
  YARD,
  CODE,
  type Yard,
  closeAll,
  endSessionOnServer,
  esc,
  leaveButton,
  loginHere,
  newcomer,
  look,
  only,
  openTab,
  openWriter,
  openYard,
  paper,
  toast,
  tree,
  watch,
  write,
  writeAndAskLogin,
} from "./helpers";
import {
  keepRealPerformance,
  realReload,
  restoreNavigationType,
} from "./real-reload";

const BODY = "앞 계정이 남기려던 글이다";
const OTHER_DRAFT = "앞 계정이 다른 질문에 쓰던 글이다";
const OWN = "새 계정이 스스로 쓴 글이다";
const friend = { q: 0, by: FRIEND, body: "친구가 남긴 답" };
const ofA = { q: 0, by: A, body: "앞 계정이 남긴 답" };

/** BODY가 서버에 남은 답: 누구의 것인지 */
const authorsOf = (t: Yard, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.nickname);

/** A가 쓰고 "남기기"를 누르니 세션이 끝나 있다 → 로그인 시트 */
async function leaveMeets401(t: Yard): Promise<void> {
  await write(t.a, 1, BODY);
  await expect.poll(() => draftKeys(t.a)).not.toHaveLength(0);
  endSessionOnServer(t);
  await leaveButton(t.a).click();
  await expect(phoneLogin(t.a)).toBeVisible();
  expect(t.world.sent(LEAVE)).toBe(1);
}

/** 로그인 시트만 닫는다. 글쓰기는 글 그대로 남는다 */
async function closeLoginSheet(t: Yard, body: string): Promise<void> {
  await sheetCloseIn(loginSheet(t.a)).click();
  await expect(phoneLogin(t.a)).toHaveCount(0);
  await expect(paper(t.a)).toHaveValue(body);
}

/** 다른 계정이 된 마당: 보내지 않았고, 앞 계정의 글이 지워졌고, 글쓰기와 시트가 닫혔다 */
async function expectNothingLeft(t: Yard, sent = 1): Promise<void> {
  await expect(toast(t.a, LOGGED_IN)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(t.world.sent(LEAVE), "로그인한 뒤 보낸 남기기가 없다").toBe(sent);
  expect(authorsOf(t, BODY)).toEqual([]);
  await expect(paper(t.a)).toHaveCount(0);
  await expect(t.a.getByRole("dialog")).toHaveCount(0);
  expect(await draftKeys(t.a)).toEqual([]);
}

for (const [when, revealed] of [
  ["before_reveal", false],
  ["after_reveal_unseen", true],
] as const) {
  test(`leave_401_then_phone_login_as_another_account_sends_nothing_and_closes_everything__${when}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      revealed,
      answers: [friend, ofA, { q: 2, by: B, body: "다른 계정이 남긴 답" }],
      seen: [A],
    });
    await openYard(t);
    await leaveMeets401(t);
    const seen = await watch(t.a, { 연출: "건너뛰기", 남겼어요: only(LEFT) });
    await loginHere(t, B);
    await expectNothingLeft(t);
    expect(t.world.sent(SEEN)).toBe(0);
    expect(seen()).toEqual([]);
    const now = await look(t.a);
    expect(now.people).toMatch(new RegExp(`${B.nickname}\\s*\\(나\\)`));
    expect(now.people).not.toMatch(new RegExp(`${A.nickname}\\s*\\(나\\)`));
    await t.a.reload();
    if (revealed) await expect(skipButton(t.a)).toBeVisible();
    else expect(await look(t.a)).toEqual(now);
  });
}

for (const [when, revealed] of [
  ["before_reveal", false],
  ["after_reveal_seen", true],
] as const) {
  test(`leave_401_then_kakao_login_as_another_account_sends_nothing_and_never_shows_the_text__${when}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      revealed,
      answers: [friend, ofA, { q: 2, by: B, body: "다른 계정이 남긴 답" }],
      seen: [A, B],
    });
    await openYard(t);
    await leaveMeets401(t);
    // 돌아온 문서부터 본다. 지금 문서에는 A의 글쓰기가 아직 있다
    const seen = await watch(
      t.a,
      { "앞 계정의 글": esc(BODY), 남겼어요: only(LEFT) },
      { fromStart: true },
    );
    await WAYS.kakao(t, B);
    await expectNothingLeft(t);
    expect(seen()).toEqual([]);
  });
}

for (const way of ["phone", "kakao"] as const) {
  test(`leave_401_then_login_as_the_same_account_leaves_the_text_once__${way}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await leaveMeets401(t);
    await WAYS[way](t, A);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(t.world.sent(LEAVE), "401 하나와 이어 보낸 하나").toBe(2);
    expect(authorsOf(t, BODY)).toEqual([A.nickname]);
    await expect(paper(t.a)).toHaveCount(0);
    expect(await draftKeys(t.a)).toEqual([]);
  });

  test(`text_written_before_any_login_becomes_the_answer_of_whoever_logs_in__${way}`, async ({
    context,
  }) => {
    const t = await openTab(context, { owner: HOST, answers: [friend] });
    await openYard(t);
    await writeAndAskLogin(t.a, 1, BODY);
    await WAYS[way](t, B);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(authorsOf(t, BODY)).toEqual([B.nickname]);
  });

  test(`leave_401_then_another_account_never_finds_the_texts_in_rows_or_writer_even_after_reload__${way}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await write(t.a, 2, OTHER_DRAFT);
    await expect.poll(() => draftKeys(t.a)).toHaveLength(1);
    await closeAll(t.a);
    await leaveMeets401(t);
    await WAYS[way](t, B);
    await expect(toast(t.a, LOGGED_IN)).toBeVisible();
    await settle(t.a, t.tracker);
    const seen = await watch(
      t.a,
      { "남기려던 글": esc(BODY), "다른 질문에 쓰던 글": esc(OTHER_DRAFT) },
      { fromStart: true },
    );
    const expectEmptyForB = async () => {
      const { questions } = await look(t.a);
      for (const q of [1, 2] as const)
        expect(questions).toContain(`${Q[q]}, 쓰기`);
      await closeAll(t.a);
      for (const q of [1, 2] as const) {
        await openWriter(t.a, q);
        await expect(paper(t.a)).toHaveValue("");
        await closeAll(t.a);
      }
    };
    // 이 문서에서는 watch의 fromStart가 아직 돌지 않는다. 입력칸과 줄을 바로 본다
    await expectEmptyForB();
    for (const s of [BODY, OTHER_DRAFT])
      await expect(t.a.getByText(s)).toHaveCount(0);
    await t.a.reload();
    await settle(t.a, t.tracker);
    await expectEmptyForB();
    expect(seen()).toEqual([]);
    // B가 스스로 쓴 글만 B의 답으로 남는다
    await write(t.a, 1, OWN);
    await leaveButton(t.a).click();
    await expect(toast(t.a, LEFT)).toBeVisible();
    expect(
      t.world.rows.filter((r) => r.by.id === B.id).map((r) => r.body),
    ).toEqual([OWN]);
  });

  test(`leave_401_then_another_account_with_an_answer_there_keeps_it_and_sees_no_writer__${way}`, async ({
    context,
  }) => {
    const mine = "다른 계정이 같은 질문에 남긴 답";
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA, { q: 1, by: B, body: mine }],
    });
    await openYard(t);
    await leaveMeets401(t);
    await WAYS[way](t, B);
    await expectNothingLeft(t);
    expect(authorsOf(t, mine)).toEqual([B.nickname]);
  });

  test(`new_text_written_on_another_question_after_the_401_is_left_as_the_new_account_without_the_old_text__${way}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await leaveMeets401(t);
    await closeLoginSheet(t, BODY);
    await closeAll(t.a);
    // 이제 이 탭은 로그인 전이다. 새 글은 누구의 것도 아니다
    await writeAndAskLogin(t.a, 2, OWN);
    await WAYS[way](t, B);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(authorsOf(t, OWN)).toEqual([B.nickname]);
    expect(authorsOf(t, BODY)).toEqual([]);
    await closeAll(t.a);
    const { questions } = await look(t.a);
    expect(questions).toContain(`${Q[1]}, 쓰기`);
    await closeAll(t.a);
    await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue("");
    await expect(t.a.getByText(BODY)).toHaveCount(0);
    expect(await draftKeys(t.a)).toEqual([]);
  });

  test(`text_edited_further_in_the_same_writer_after_the_401_is_not_sent_as_another_account__${way}`, async ({
    context,
  }) => {
    const longer = `${BODY} 그리고 이어 썼다`;
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await leaveMeets401(t);
    await closeLoginSheet(t, BODY);
    await paper(t.a).fill(longer);
    await leaveButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    const before = t.world.sent(LEAVE);
    await WAYS[way](t, B);
    await expectNothingLeft(t, before);
    expect(authorsOf(t, longer)).toEqual([]);
    await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue("");
  });

  for (const [who, account] of [
    ["another_account_is_not_sent", B],
    ["the_same_account_is_left_once", A],
  ] as const) {
    test(`text_edited_after_the_401_and_a_reload_then_login_as_${who}__${way}`, async ({
      context,
    }) => {
      const longer = `${BODY} 그리고 새로고침 뒤에 이어 썼다`;
      await keepRealPerformance(context);
      const t = await openTab(context, {
        loggedIn: A,
        owner: HOST,
        answers: [friend, ofA],
      });
      await restoreNavigationType(t.a);
      await openYard(t);
      await leaveMeets401(t);
      await realReload(t.a);
      // 새로고침하면 글쓰기와 로그인 시트가 다시 열린다(03 "글쓰기·로그인 중 새로고침"). 로그인 시트만 닫고 이어 쓴다
      await expect(phoneLogin(t.a)).toBeVisible();
      await settle(t.a, t.tracker);
      await closeLoginSheet(t, BODY);
      await paper(t.a).fill(longer);
      await leaveButton(t.a).click();
      await expect(phoneLogin(t.a)).toBeVisible();
      const before = t.world.sent(LEAVE);
      await WAYS[way](t, account);
      if (account === A) {
        await expect(toast(t.a, LEFT)).toBeVisible();
        await settle(t.a, t.tracker);
        expect(t.world.sent(LEAVE)).toBe(before + 1);
        expect(authorsOf(t, longer)).toEqual([A.nickname]);
        return;
      }
      await expectNothingLeft(t, before);
      expect(authorsOf(t, longer)).toEqual([]);
      await openWriter(t.a, 1);
      await expect(paper(t.a)).toHaveValue("");
      await expect(t.a.getByText(BODY)).toHaveCount(0);
    });
  }
}

for (const [name, way, between] of [
  ["phone", "phone", "reopen"],
  ["kakao", "kakao", "reopen"],
  ["phone_with_a_reload_between", "phone", "reload"],
  ["phone_in_the_same_writer", "phone", "nothing"],
] as const) {
  test(`new_text_written_after_emptying_the_401_text_is_left_as_the_new_account__${name}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await leaveMeets401(t);
    await closeLoginSheet(t, BODY);
    // 글이 비는 순간 주인을 잊는다(PM 결정 12-25)
    await paper(t.a).fill("");
    if (between !== "nothing") await closeAll(t.a);
    if (between === "reload") {
      await t.a.reload();
      await expect(tree(t.a)).toBeVisible();
      await settle(t.a, t.tracker);
    }
    if (between !== "nothing") await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue("");
    await paper(t.a).fill(OWN);
    await leaveButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    await WAYS[way](t, B);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(authorsOf(t, OWN)).toEqual([B.nickname]);
    expect(authorsOf(t, BODY)).toEqual([]);
  });
}

for (const way of ["phone", "kakao"] as const) {
  test(`new_text_written_logged_out_where_a_logged_in_account_had_emptied_its_text_is_left_as_whoever_logs_in__${way}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await write(t.a, 1, BODY);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY);
    await paper(t.a).fill("");
    await expect.poll(() => localStorageText(t.a)).not.toContain(BODY);
    await closeAll(t.a);
    endSessionOnServer(t);
    await t.a.reload();
    await expect(tree(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue("");
    await paper(t.a).fill(OWN);
    await leaveButton(t.a).click();
    await expect(phoneLogin(t.a)).toBeVisible();
    await WAYS[way](t, B);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(authorsOf(t, OWN)).toEqual([B.nickname]);
    expect(t.world.sent(LEAVE)).toBe(1);
  });
}

const NEW_NAME = "새사람";

/** 열린 닉네임 짓기 시트를 닫는다 */
async function closeNaming(
  t: Yard,
  how: "close_button" | "browser_back",
): Promise<void> {
  const naming = t.a.getByRole("dialog").filter({ has: nicknameField(t.a) });
  if (how === "close_button") await sheetCloseIn(naming).click();
  else await t.a.goBack();
  await expect(nicknameField(t.a)).toHaveCount(0);
}

/** 번호로 로그인한 새 계정이 닉네임 짓기 시트를 닫는다 */
async function loginAndCloseNaming(
  t: Yard,
  how: "close_button" | "browser_back",
): Promise<void> {
  await loginHere(t, newcomer(t));
  await expect(nicknameField(t.a)).toBeVisible();
  await closeNaming(t, how);
}

async function leaveWithNewName(t: Yard): Promise<void> {
  await leaveButton(t.a).click();
  await expect(nicknameField(t.a)).toBeVisible();
  await nicknameField(t.a).fill(NEW_NAME);
  await nicknameConfirm(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
}

for (const how of ["close_button", "browser_back"] as const) {
  test(`leave_401_then_a_new_account_closing_the_naming_sheet_finds_no_old_text_and_leaves_only_its_own__${how}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await leaveMeets401(t);
    await loginAndCloseNaming(t, how);
    await expectNothingLeft(t);
    await expect(t.a.getByText(BODY)).toHaveCount(0);
    expect(await localStorageText(t.a)).not.toContain(BODY);
    await openWriter(t.a, 1);
    await expect(paper(t.a)).toHaveValue("");
    await paper(t.a).fill(OWN);
    await leaveWithNewName(t);
    expect(authorsOf(t, OWN)).toEqual([NEW_NAME]);
    expect(authorsOf(t, BODY)).toEqual([]);
  });

  test(`text_written_before_any_login_stays_in_the_writer_when_a_new_account_closes_the_naming_sheet__${how}`, async ({
    context,
  }) => {
    const t = await openTab(context, { owner: HOST, answers: [friend] });
    await openYard(t);
    await writeAndAskLogin(t.a, 1, BODY);
    await loginAndCloseNaming(t, how);
    await expect(paper(t.a)).toHaveValue(BODY);
    expect(t.world.sent(LEAVE)).toBe(0);
    await leaveWithNewName(t);
    expect(authorsOf(t, BODY)).toEqual([NEW_NAME]);
    expect(t.world.sent(LEAVE)).toBe(1);
  });
}

/** 닉네임 짓기의 주 버튼. 이어 보낼 것이 없으면 이름이 다를 수 있다(4-B, Q4-7) */
async function finishNaming(t: Yard): Promise<void> {
  await nicknameField(t.a).fill(NEW_NAME);
  await t.a.getByRole("button", { name: /^이 이름으로 / }).click();
  await expect(nicknameField(t.a)).toHaveCount(0);
}

for (const how of ["finished", "close_button", "browser_back"] as const) {
  test(`leave_401_then_kakao_login_as_a_new_account_shows_naming_and_sends_nothing__naming_${how}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, ofA],
    });
    await openYard(t);
    await leaveMeets401(t);
    // 돌아온 문서부터 본다
    const seen = await watch(
      t.a,
      { "앞 계정의 글": esc(BODY), 남겼어요: only(LEFT) },
      { fromStart: true },
    );
    await WAYS.kakao(t, newcomer(t));
    await expect(nicknameField(t.a)).toBeVisible();
    if (how === "finished") await finishNaming(t);
    else await closeNaming(t, how);
    await expectNothingLeft(t);
    expect(await localStorageText(t.a)).not.toContain(BODY);
    expect(seen()).toEqual([]);
  });
}

test("text_written_before_any_login_is_left_once_by_a_new_kakao_account_after_naming", async ({
  context,
}) => {
  const t = await openTab(context, { owner: HOST, answers: [friend] });
  await openYard(t);
  await writeAndAskLogin(t.a, 1, BODY);
  await WAYS.kakao(t, newcomer(t));
  await expect(nicknameField(t.a)).toBeVisible();
  expect(t.world.sent(LEAVE)).toBe(0);
  await finishNaming(t);
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(authorsOf(t, BODY)).toEqual([NEW_NAME]);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(await draftKeys(t.a)).toEqual([]);
});

test("first_visitor_leaves_once_with_phone_login_when_the_device_store_cannot_be_listed", async ({
  context,
}) => {
  // localStorage의 length와 key()만 오류를 낸다. 읽고 쓰기는 된다
  await context.addInitScript(() => {
    const refuse = (store: Storage) => {
      if (store === window.localStorage)
        throw new DOMException("refused", "SecurityError");
    };
    const proto = Storage.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- 아래에서 call로 부른다
    const key = proto.key;
    const length = Object.getOwnPropertyDescriptor(proto, "length");
    proto.key = function (this: Storage, i: number) {
      refuse(this);
      return key.call(this, i);
    };
    Object.defineProperty(proto, "length", {
      configurable: true,
      get(this: Storage) {
        refuse(this);
        return length?.get?.call(this) as number;
      },
    });
  });
  const t = await openTab(context, { owner: HOST, answers: [friend] });
  await openYard(t);
  await writeAndAskLogin(t.a, 1, BODY);
  await loginHere(t, B);
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(t.world.sent(LEAVE)).toBe(1);
  expect(authorsOf(t, BODY)).toEqual([B.nickname]);
});

/** 카카오 돌아갈 곳(sessionStorage kakaoReturn)에 둘 수 있는 칸: 동작, 대상, 시작한 곳, 보냄(04-login.md "떠나기 전 저장") */
const RETURN_FIELDS = ["v", "action", "from", "code", "questionId", "sent"];

for (const [name, loggedIn] of [
  ["after_a_401", A],
  ["before_any_login", null],
] as const) {
  test(`kakao_trip_keeps_only_the_place_to_return_in_the_tab_and_no_account_id__${name}`, async ({
    context,
  }) => {
    const t = await openTab(context, {
      loggedIn,
      owner: HOST,
      answers: [friend, ofA],
    });
    const kept: Record<string, string>[] = [];
    await t.a.exposeBinding(
      "__tabStore757",
      (_s, all: Record<string, string>) => {
        kept.push(all);
      },
    );
    // 카카오에서 돌아온 문서가 시작될 때, 앱이 읽고 지우기 전에 본다
    await t.a.addInitScript(() => {
      if (location.pathname !== "/auth/kakao") return;
      (
        window as unknown as {
          __tabStore757: (all: Record<string, string>) => void;
        }
      ).__tabStore757({ ...sessionStorage });
    });
    await openYard(t);
    if (loggedIn) await leaveMeets401(t);
    else await writeAndAskLogin(t.a, 1, BODY);
    await WAYS.kakao(t, A);
    await expect(toast(t.a, LEFT)).toBeVisible();
    expect(kept).toHaveLength(1);
    const tab = kept[0] ?? {};
    const back = JSON.parse(tab["kakaoReturn"] ?? "{}") as Record<
      string,
      unknown
    >;
    expect(back).toMatchObject({
      from: YARD,
      code: CODE,
      questionId: t.world.questionId(1),
    });
    expect(
      Object.keys(back).filter((k) => !RETURN_FIELDS.includes(k)),
      "정한 칸이 아닌 것",
    ).toEqual([]);
    const all = JSON.stringify(tab);
    for (const secret of [A.id, A.nickname, BODY, "01012345678"])
      expect(all).not.toContain(secret);
  });
}
