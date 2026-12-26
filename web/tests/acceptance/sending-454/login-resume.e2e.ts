// 로그인 시트·닉네임 짓기에서 이어 보내는 중(#454). 명세: 03-answer.md 분기표 "로그인 시트·닉네임 짓기에서 이어 보낼 때".
// "로그인 뒤 이어 보내는 동안": 시트(닉네임 짓기 포함)가 응답까지 남는다. 성공하면 글쓰기와 함께, 실패하면 시트만 닫힌다.
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { otpField, settle } from "../auth-late-check/helpers";
import { nicknameConfirm, nicknameField } from "../flow-01/helpers";
import { q } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import {
  FRIEND,
  HOST,
  LEFT,
  loginHere,
  newcomer,
  openTabs,
  openYard as openYardTab,
  toast,
  writeAndAskLogin,
} from "../login-change/helpers";
import {
  browserBack,
  installBeforeWithLogin,
  newRow,
  phoneLoginFromLeave,
  toastExactly,
} from "../my-answer/helpers";
import {
  E500,
  FAILED_LEAVE,
  NEW,
  NEW_BODY,
  UNSURE_LEAVE,
  deviceHas,
  expectBusy,
  idleButton,
  letFramesPass,
  line,
  paper,
  wireAnswers,
  writer,
  type Wire,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 보이는 창(글쓰기·시트)의 수와, 닫거나 돌아가는 단추 */
const layers = (p: Page) =>
  p.getByRole("dialog").or(p.getByRole("alertdialog"));
const LEAVING = /^(닫기|쓰지 않고 닫기|번호 입력으로 돌아가기|.*돌아가기)$/;

/** `sheet`: 이어 보내는 로그인 시트의 칸(인증번호 칸 또는 닉네임 칸) */
async function expectNothingCloses(
  page: Page,
  wire: Wire,
  sheet: Locator,
): Promise<void> {
  await letFramesPass(page);
  await expect(sheet, "시트가 남는다").toBeVisible();
  const before = await layers(page).count();
  expect(before).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.mouse.click(4, 4);
  await page.touchscreen.tap(4, 4);
  // 하나가 화면을 닫아도 나머지를 기다리지 않게 자리를 먼저 모두 잰다
  const spots = await page
    .getByRole("button", { name: LEAVING })
    .evaluateAll((all) =>
      all.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2] as const;
      }),
    );
  for (const [x, y] of spots) await page.mouse.click(x, y);
  await letFramesPass(page);
  await expect(layers(page)).toHaveCount(before);
  await expect(sheet, "시트가 그대로다").toBeVisible();
  await expect(writer(page)).toBeAttached();
  await expect(paper(page)).toHaveValue(NEW_BODY);
  expect(wire.sent).toHaveLength(1);
}

async function sendingAfterLogin(page: Page): Promise<Wire> {
  await installBeforeWithLogin(page);
  await openYard(page);
  await openSheet(page);
  await newRow(page, q(0)).click();
  await paper(page).fill(NEW_BODY);
  const wire = await wireAnswers(page);
  wire.hold();
  await idleButton(page, NEW).click();
  await phoneLoginFromLeave(page);
  await expect.poll(() => wire.sent.length).toBe(1);
  return wire;
}

test("nothing_closes_while_the_answer_is_sent_after_login_and_success_is_told_once", async ({
  page,
}) => {
  const wire = await sendingAfterLogin(page);
  await expectNothingCloses(page, wire, otpField(page));
  wire.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  await expect(otpField(page)).toHaveCount(0);
  await expect(writer(page)).toHaveCount(0);
  expect(wire.sent).toHaveLength(1);
});

for (const e of [
  { id: "server_error", outcome: E500, text: FAILED_LEAVE },
  { id: "cut", outcome: "cut", text: UNSURE_LEAVE },
] as const)
  test(`after_login_a_${e.id}_stays_in_the_writer_with_the_text_and_can_be_pressed_again`, async ({
    page,
  }) => {
    const wire = await sendingAfterLogin(page);
    await letFramesPass(page);
    await expect(otpField(page)).toBeVisible();
    wire.release(e.outcome);
    await expect(line(writer(page), e.text)).toBeVisible();
    await expect(otpField(page), "시트만 닫힌다").toHaveCount(0);
    await expect(paper(page)).toHaveValue(NEW_BODY);
    expect(await deviceHas(page, NEW_BODY)).toBe(true);
    await idleButton(page, NEW).click();
    await expect(toastExactly(page, NEW.done)).toBeVisible();
    expect(wire.sent).toHaveLength(2);
  });

test("after_login_browser_back_closes_only_the_login_sheet_and_the_failure_is_in_the_writer", async ({
  page,
}) => {
  const wire = await sendingAfterLogin(page);
  await browserBack(page);
  await expect(otpField(page)).toHaveCount(0);
  await expect(paper(page)).toHaveValue(NEW_BODY);
  await expectBusy(page, NEW);
  expect(wire.ended()).toBe(0);
  wire.release(E500);
  await expect(line(writer(page), FAILED_LEAVE)).toBeVisible();
  expect(wire.sent).toHaveLength(1);
});

async function sendingAfterNickname(context: BrowserContext) {
  const t = await openTabs(context, {
    owner: HOST,
    answers: [{ q: 0, by: FRIEND, body: "친구가 남긴 답" }],
  });
  await openYardTab(t);
  await writeAndAskLogin(t.a, 1, NEW_BODY);
  const who = newcomer(t);
  await loginHere(t, who);
  const wire = await wireAnswers(t.a);
  wire.hold();
  await nicknameField(t.a).fill("새사람");
  await nicknameConfirm(t.a).click();
  await expect.poll(() => wire.sent.length).toBe(1);
  return { t, wire };
}

test("nothing_closes_while_the_answer_is_sent_after_choosing_a_nickname", async ({
  context,
}) => {
  const { t, wire } = await sendingAfterNickname(context);
  await expectNothingCloses(t.a, wire, nicknameField(t.a));
  wire.release();
  await expect(toast(t.a, LEFT)).toBeVisible();
  await expect(nicknameField(t.a)).toHaveCount(0);
  await expect(writer(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  expect(t.world.rows.filter((r) => r.body === NEW_BODY)).toHaveLength(1);
});

test("after_choosing_a_nickname_a_server_error_closes_only_the_sheet_and_shows_the_band", async ({
  context,
}) => {
  const { t, wire } = await sendingAfterNickname(context);
  await letFramesPass(t.a);
  await expect(nicknameField(t.a)).toBeVisible();
  wire.release(E500);
  await expect(line(writer(t.a), FAILED_LEAVE)).toBeVisible();
  await expect(nicknameField(t.a)).toHaveCount(0);
  await expect(paper(t.a)).toHaveValue(NEW_BODY);
  expect(wire.sent).toHaveLength(1);
});
