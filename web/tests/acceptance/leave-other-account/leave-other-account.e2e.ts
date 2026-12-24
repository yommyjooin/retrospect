// 남기기가 401(세션 끝남)을 받은 뒤의 로그인(#757). A의 글은 A의 답으로만 남는다.
// 문장과 근거는 README.md의 표에 있다.
import { expect, test } from "@playwright/test";
import { draftKeys } from "../auth-check-failure/helpers";
import { phoneLogin, settle } from "../auth-late-check/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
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
  type Yard,
  closeAll,
  endSessionOnServer,
  esc,
  leaveButton,
  loginHere,
  look,
  only,
  openTab,
  openWriter,
  openYard,
  paper,
  toast,
  watch,
  write,
  writeAndAskLogin,
} from "./helpers";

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

/** 다른 계정이 된 마당: 보내지 않았고, 앞 계정의 글이 지워졌고, 글쓰기와 시트가 닫혔다 */
async function expectNothingLeft(t: Yard): Promise<void> {
  await expect(toast(t.a, LOGGED_IN)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(t.world.sent(LEAVE), "401을 받은 남기기 하나뿐").toBe(1);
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
}
