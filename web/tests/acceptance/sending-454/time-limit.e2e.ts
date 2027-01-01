// 답 요청의 20초와 끊김(#454). 명세: 03-answer.md "시간 제한 (20초)"와 문구 W-454f.
// 시계를 멈추고(pauseAt) 흘려서 20초의 바로 앞과 20초를 가른다. 웹의 20초는 setTimeout이어야 이 시계를 따른다(README).
import { expect, test, type Page } from "@playwright/test";
import { installClock } from "../clock";
import { q, type FakeApi } from "../flow-02/fake-api";
import {
  alreadyBand,
  alreadyLink,
  answerElsewhere,
  toastExactly,
} from "../my-answer/helpers";
import {
  E500,
  EDIT,
  LIMIT_MS,
  NEW,
  NEW_BODY,
  REMOVE,
  SENDS,
  TO_PRIVATE,
  deviceHas,
  expectBusy,
  expectCloseUsual,
  expectAfterFailure,
  idleButton,
  line,
  paper,
  pressNow,
  told,
  wireAnswers,
  writer,
  type Send,
  type Wire,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 시계가 멈춘 채 답 요청이 나갔다 */
async function sentAtStoppedClock(
  page: Page,
  s: Send,
): Promise<{ api: FakeApi; wire: Wire }> {
  await installClock(page);
  const api = await s.arrive(page);
  const wire = await wireAnswers(page);
  wire.hold();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 2_000);
  await pressNow(page, s, wire);
  return { api, wire };
}

for (const s of SENDS) {
  test(`${s.id}_still_sending_just_before_20_seconds_then_stops_and_says_it_could_not_check`, async ({
    page,
  }) => {
    const { wire } = await sentAtStoppedClock(page, s);
    await page.clock.runFor(LIMIT_MS - 1);
    await expectBusy(page, s);
    expect(wire.ended()).toBe(0);
    await expect(told(page, s, s.unsure)).toHaveCount(0);
    await page.clock.runFor(1);
    await expect.poll(wire.ended, "웹이 요청을 끊는다").toBe(1);
    await expect(told(page, s, s.unsure)).toBeVisible();
    await expect(line(page, s.failed)).toHaveCount(0);
    await expectAfterFailure(page, s);
    if (!s.keep) await expectCloseUsual(s.close(page));
    await page.clock.runFor(3 * LIMIT_MS);
    expect(wire.sent, "저절로 다시 보내지 않는다").toHaveLength(1);

    wire.letNextPass();
    await page.clock.resume();
    await pressNow(page, s, wire);
    await expect(toastExactly(page, s.done)).toBeVisible();
    expect(wire.sent).toHaveLength(2);
    expect(wire.sent[1]).toEqual(wire.sent[0]);
  });

  test(`${s.id}_cut_connection_says_it_could_not_check_and_the_next_press_succeeds`, async ({
    page,
  }) => {
    await s.arrive(page);
    const wire = await wireAnswers(page);
    wire.hold();
    await pressNow(page, s, wire);
    wire.release("cut");
    await expect(told(page, s, s.unsure)).toBeVisible();
    await expect(line(page, s.failed)).toHaveCount(0);
    await expectAfterFailure(page, s);
    await pressNow(page, s, wire);
    await expect(toastExactly(page, s.done)).toBeVisible();
    expect(wire.sent).toHaveLength(2);
  });

  test(`${s.id}_server_error_keeps_the_usual_failure_words`, async ({
    page,
  }) => {
    await s.arrive(page);
    const wire = await wireAnswers(page);
    wire.hold();
    await pressNow(page, s, wire);
    wire.release(E500);
    await expect(told(page, s, s.failed)).toBeVisible();
    await expect(line(page, s.unsure)).toHaveCount(0);
    await expectAfterFailure(page, s);
    expect(wire.sent).toHaveLength(1);
  });
}

// 서버는 받았는데 응답만 잃었다. 다시 눌러도 답은 하나다
test("new_answer_the_server_already_has_gets_the_already_answered_band_and_stays_one_answer", async ({
  page,
}) => {
  const { api, wire } = await sentAtStoppedClock(page, NEW);
  answerElsewhere(api, q(0), NEW_BODY);
  await page.clock.runFor(LIMIT_MS);
  await expect(line(page, NEW.unsure)).toBeVisible();
  await expect(paper(page)).toHaveValue(NEW_BODY);
  expect(await deviceHas(page, NEW_BODY)).toBe(true);
  wire.letNextPass();
  await page.clock.resume();
  await idleButton(page, NEW).click();
  await expect(alreadyBand(page)).toBeVisible();
  await expect(alreadyLink(page)).toBeVisible();
  expect(api.mine.filter((a) => a.question_id === q(0).id)).toHaveLength(1);
  expect(wire.sent).toHaveLength(2);
});

test("answer_the_server_already_deleted_says_it_is_gone_and_closes_the_writer", async ({
  page,
}) => {
  const { api, wire } = await sentAtStoppedClock(page, REMOVE);
  api.mine.splice(
    api.mine.findIndex((a) => a.question_id === q(0).id),
    1,
  );
  await page.clock.runFor(LIMIT_MS);
  await expect(line(REMOVE.scope(page), REMOVE.unsure)).toBeVisible();
  wire.letNextPass();
  await page.clock.resume();
  await idleButton(page, REMOVE).click();
  await expect(toastExactly(page, "이 답은 이제 없어요")).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  expect(wire.sent).toHaveLength(2);
});

for (const s of [NEW, EDIT, TO_PRIVATE]) {
  test(`${s.id}_a_reply_before_20_seconds_leaves_nothing_for_the_time_limit`, async ({
    page,
  }) => {
    const { wire } = await sentAtStoppedClock(page, s);
    await page.clock.runFor(LIMIT_MS - 1_000);
    wire.release(E500);
    await expect(told(page, s, s.failed)).toBeVisible();
    // 앞 요청의 20초가 다음 요청을 끊지 않는다
    wire.hold();
    await pressNow(page, s, wire);
    await page.clock.runFor(LIMIT_MS - 1);
    await expectBusy(page, s);
    expect(wire.ended()).toBe(0);
    await page.clock.runFor(1);
    await expect(told(page, s, s.unsure)).toBeVisible();
  });
}
