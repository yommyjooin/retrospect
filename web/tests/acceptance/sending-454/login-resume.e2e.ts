// 로그인 시트·닉네임 짓기에서 이어 보내는 중(#454). 명세: 03-answer.md 분기표 "로그인 시트·닉네임 짓기에서 이어 보낼 때".
// 이어 보내는 동안 로그인 시트가 화면에 남는지는 명세에 없다. 그래서 어느 쪽이든 화면이 그대로인지를 본다.
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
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

async function expectNothingCloses(page: Page, wire: Wire): Promise<void> {
  await letFramesPass(page);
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
  await expectNothingCloses(page, wire);
  wire.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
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
    wire.release(e.outcome);
    await expect(line(page, e.text)).toBeVisible();
    await expect(paper(page)).toHaveValue(NEW_BODY);
    expect(await deviceHas(page, NEW_BODY)).toBe(true);
    await idleButton(page, NEW).click();
    await expect(toastExactly(page, NEW.done)).toBeVisible();
    expect(wire.sent).toHaveLength(2);
  });

test("nothing_closes_while_the_answer_is_sent_after_choosing_a_nickname", async ({
  context,
}) => {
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
  await expectNothingCloses(t.a, wire);
  wire.release();
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(t.world.rows.filter((r) => r.body === NEW_BODY)).toHaveLength(1);
});
