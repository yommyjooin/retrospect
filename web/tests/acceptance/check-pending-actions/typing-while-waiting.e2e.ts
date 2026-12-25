// 새 답의 "남기기"를 누르고 기다리는 동안 입력칸은 글을 받지 않는다(#742 #626, PM 12-26).
// 명세: flows 03-answer "빈 상태, 로딩, 오류" 표 "남기는 중" 줄: 읽기 전용이고 포커스는 그대로다. 세션 확인·요약을 기다리는 동안도 같다.
// 실패·로그인 시트·닉네임 짓기로 끝나면 다시 받는다. 고치기의 "저장 중"은 ../my-answer/save-states.e2e.ts가 본다.
// 가짜 서버는 ../login-change/helpers.ts World. 순서는 붙잡기와 놓기로 만든다. 고정 시간 기다림은 없다.
import { expect, test, type BrowserContext } from "@playwright/test";
import { localStorageText } from "../auth-check-failure/helpers";
import {
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
  settle,
} from "../auth-late-check/helpers";
import { nicknameConfirm, nicknameField } from "../flow-01/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  B,
  FRIEND,
  HOST,
  LEAVE,
  LEFT,
  SUMMARY,
  leaveButton,
  loginHere,
  newcomer,
  openTabs,
  openYard,
  paper,
  skipKeepsake,
  toast,
  write,
  type Hold,
  type Tabs,
} from "../login-change/helpers";
import { loginSheet, sheetCloseIn } from "../read-sheet-login/helpers";
import { LEAVE_FAILED, holdChecks, type HeldChecks } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "누를 때의 글이다";
const TYPED = " 이어 친 글";
const PHASES = ["check", "summary", "post"] as const;
type Phase = (typeof PHASES)[number];

const authorsOf = (t: Tabs, body: string) =>
  t.world.rows.filter((r) => r.body === body).map((r) => r.by.id);

interface Waiting {
  t: Tabs;
  /** 이 탭의 세션 확인. post는 로그인한 채 눌러서 붙잡은 확인이 없다 */
  checks: HeldChecks | null;
  summary: Hold | null;
  post: Hold;
}

/**
 * 글을 쓰고 "남기기"를 눌러 phase에서 멈춘 글쓰기.
 * check·summary: 로그인 전 마당에서 쓰고, 다른 탭 로그인의 다시 확인 중에 누른다. post: 로그인한 채 누르고 응답을 기다린다.
 * refused: 남기기 요청에 503으로 답한다.
 * 누름은 포커스를 옮기지 않는 누름이다(dispatchEvent). 그래서 포커스가 입력칸을 떠나면 코드가 옮긴 것이다.
 */
async function pressedAndWaiting(
  context: BrowserContext,
  phase: Phase,
  o: { unnamed?: boolean; refused?: boolean } = {},
): Promise<Waiting> {
  const t = await openTabs(context, {
    loggedIn: phase === "post" ? B : null,
    owner: HOST,
    answers: [
      { q: 0, by: FRIEND, body: "친구가 남긴 답" },
      { q: 0, by: B, body: "전에 남긴 내 답" },
    ],
    seen: [B],
  });
  await openYard(t);
  await write(t.a, 1, BODY);
  await skipKeepsake(t.a);
  const post = t.world.hold(LEAVE);
  if (o.refused)
    t.world.special.set(LEAVE, () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
  let checks: HeldChecks | null = null;
  let summary: Hold | null = null;
  if (phase !== "post") {
    checks = await holdChecks(t.a);
    summary = t.world.hold(SUMMARY);
    t.world.next = o.unnamed ? newcomer(t) : B;
    await t.b.goto("/");
    await t.b.bringToFront();
    await phoneLogin(t.b).click();
    await phoneField(t.b).fill("01012345678");
    await requestCode(t.b).click();
    await otpField(t.b).fill("123456");
    await t.a.bringToFront();
    await expect.poll(checks.count).toBe(1);
  }
  await paper(t.a).focus();
  await leaveButton(t.a).dispatchEvent("click");
  await letFramesPass(t.a);
  if (phase === "summary") {
    await checks?.answer(0, "server");
    await expect.poll(() => summary?.count()).toBeGreaterThan(0);
  }
  if (phase === "post") await expect.poll(post.count).toBe(1);
  await letFramesPass(t.a);
  return { t, checks, summary, post };
}

/** 키를 쳐도(글자, 지우기, 붙여넣기와 같은 한 번에 넣기) 글이 그대로이고 포커스는 입력칸에 있다 */
async function expectTakesNoInput({ t }: Waiting): Promise<void> {
  await expect(paper(t.a), "코드가 포커스를 옮기지 않는다").toBeFocused();
  await t.a.keyboard.press("End");
  await t.a.keyboard.type(TYPED);
  await t.a.keyboard.press("Backspace");
  await t.a.keyboard.insertText("붙인 글");
  await letFramesPass(t.a);
  await expect(paper(t.a)).toHaveValue(BODY);
  await expect(paper(t.a)).toBeFocused();
}

for (const phase of PHASES) {
  test(`typing_after_leave_is_pressed_does_not_change_the_text_and_the_shown_text_is_what_is_left__typed_during_${phase}`, async ({
    context,
  }) => {
    const w = await pressedAndWaiting(context, phase);
    const { t } = w;
    await expectTakesNoInput(w);
    if (phase === "check") await w.checks?.answer(0, "server");
    w.summary?.release();
    await expect.poll(w.post.count).toBe(1);
    // 보내는 동안까지 이어서 받지 않는다
    await expectTakesNoInput(w);
    w.post.release();
    await expect(toast(t.a, LEFT)).toBeVisible();
    await expect(paper(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    await t.a.clock.runFor(1000);
    expect(authorsOf(t, BODY)).toEqual([B.id]);
    expect(t.world.sent(LEAVE)).toBe(1);
    expect(await localStorageText(t.a)).not.toContain(BODY);
  });
}

// 기다림이 남기지 않고 끝나면 입력칸은 다시 글을 받는다. 이어 쓴 글은 기기에 저장되고, 다음 "남기기"로 한 번 남는다
const ENDS = [
  "check_cut_band",
  "post_503_band",
  "login_sheet_closed",
  "naming_closed",
] as const;
for (const end of ENDS) {
  test(`the_text_box_takes_input_again_and_the_longer_text_is_kept_after_${end}`, async ({
    context,
  }) => {
    const refused = end === "post_503_band";
    const w = await pressedAndWaiting(context, refused ? "post" : "check", {
      unnamed: end === "naming_closed",
      refused,
    });
    const { t, checks } = w;
    w.summary?.release();
    w.post.release();
    if (end === "check_cut_band") await checks?.answer(0, "cut");
    if (end === "login_sheet_closed") await checks?.answer(0, 401);
    if (end === "naming_closed") await checks?.answer(0, "server");
    checks?.stop();
    if (end === "login_sheet_closed" || end === "naming_closed") {
      const step =
        end === "naming_closed" ? nicknameField(t.a) : phoneLogin(t.a);
      await expect(step).toBeVisible();
      await sheetCloseIn(loginSheet(t.a)).click();
      await expect(step).toHaveCount(0);
    } else await expect(t.a.getByText(LEAVE_FAILED).first()).toBeVisible();

    await expect(paper(t.a)).toBeEditable();
    await expect(paper(t.a)).toHaveValue(BODY);
    await paper(t.a).focus();
    await paper(t.a).evaluate((el) => {
      const box = el as HTMLTextAreaElement;
      box.setSelectionRange(box.value.length, box.value.length);
    });
    await t.a.keyboard.type(TYPED);
    await expect(paper(t.a)).toHaveValue(BODY + TYPED);
    await expect.poll(() => localStorageText(t.a)).toContain(BODY + TYPED);

    // 끊김 띠 뒤 로그인 전 모습에서 다시 누를 때의 갈래는 여기서 보지 않는다(README "모호한 점" 6)
    if (end === "check_cut_band") return;

    const before = t.world.sent(LEAVE);
    t.world.special.delete(LEAVE);
    // 401 뒤에는 이 브라우저의 세션이 정말 끝난 것으로 둔다. 로그인 시트에서 다시 로그인한다
    if (end === "login_sheet_closed") t.world.become(null);
    await leaveButton(t.a).click();
    if (end === "login_sheet_closed") {
      await expect(phoneLogin(t.a)).toBeVisible();
      await loginHere(t, B);
    }
    if (end === "naming_closed") {
      await nicknameField(t.a).fill("새사람");
      await nicknameConfirm(t.a).click();
    }
    await expect(toast(t.a, LEFT)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(authorsOf(t, BODY + TYPED)).toEqual([t.world.account?.id]);
    expect(authorsOf(t, BODY)).toEqual([]);
    expect(t.world.sent(LEAVE)).toBe(before + 1);
  });
}
