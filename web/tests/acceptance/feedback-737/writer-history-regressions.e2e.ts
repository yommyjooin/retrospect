// #737 F QA 반려(qa-737f, 12-24)의 되풀이 막기 ①–⑧. 고치던 글이 사라지거나, 다른 글쓰기가 닫히거나, 마당 밖으로 나가던 일이다.
// 명세: docs/design/flows/03-answer.md "나가는 길" 표(뒤로 = 고치기에 머물고 확인 시트), "쓰던 글 저장",
// "나가기 확인 시트가 뜨는 때와 뜨지 않는 때 (12-24 #737 F6)", "남긴 뒤 가는 곳 (12-24 #737 F4)", "임시 저장된 글",
// 02-yard-before.md "접기와 펴기"(시트를 닫았다 열어도 접힌 채).
// 시간을 정해 기다리지 않는다: 기록 이동은 popstate를, 저장은 기기 저장소에 글이 생기는 것을 기다린다.
import { expect, test, type Page } from "@playwright/test";
import { installApi, q, type FakeApi } from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  paper,
  questionSheet,
  tree,
} from "../flow-02/helpers";
import {
  installBefore as installClosable,
  setSeasonClosed,
} from "../closed-season/helpers";
import {
  alreadyLink,
  appendText,
  closeEdit,
  closeNew,
  closeRead,
  expectReadMode,
  leaveIn,
  makeTempSaved,
  mineRow,
  newRow,
  replaceSave,
  saveIn,
  settled,
  tapToEdit,
  tempLoad,
  toastExactly,
  writer,
} from "../my-answer/helpers";
import {
  deviceHas,
  discardSheet,
  keepIn,
  ownerQuestions,
  useQuestions,
  watchAppearances,
  zoneButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BASE = "뜨개질로 만든 목도리를 선물한 날";
const TYPED = `${BASE} 가나다라`;

async function openRead(page: Page): Promise<FakeApi> {
  const api = await installApi(page, {
    mine: [
      { question: 0, body: BASE },
      { question: 1, body: "보이는 다른 답" },
    ],
  });
  await openYard(page);
  await openSheet(page);
  await mineRow(page, q(0)).click();
  await expectReadMode(page, BASE);
  return api;
}

/** 쓰던 글이 이 기기에 저장될 때까지 기다린다 */
async function saved(page: Page, text: string): Promise<void> {
  await expect
    .poll(() => deviceHas(page, text), {
      message: `쓰던 글 저장: ${text}`,
      timeout: 10_000,
    })
    .toBe(true);
}

/** 글을 고쳤다가 기준 글로 되돌린다(바뀐 글 없음, 기록에는 고치기가 남을 수 있다) */
async function typeAndUndo(page: Page, base: string): Promise<void> {
  await tapToEdit(page);
  await appendText(page, "x");
  await expect(saveIn(page)).toBeVisible();
  await saved(page, `${base}x`);
  await page.keyboard.press("Backspace");
  await expect(paper(page)).toHaveValue(base);
  await expect(saveIn(page)).toHaveCount(0);
}

test.describe("typed text survives history moves (F6)", () => {
  // ① 03 "나가는 길": 뒤로 = 고치기에 머물고 확인 시트. "바뀐 글이 있는데 확인 없이 고치기가 끝난다"는 절대 일어나지 않는다
  for (const how of ["one_jump_of_two", "two_backs_in_a_row"] as const) {
    test(`going_back_two_entries_while_editing_keeps_the_typed_text_${how}`, async ({
      page,
    }) => {
      await openRead(page);
      const url = page.url();
      await tapToEdit(page);
      await appendText(page, " 가나다라");
      await saved(page, TYPED);
      await page.evaluate(async (how) => {
        const moved = () =>
          new Promise((r) =>
            window.addEventListener("popstate", r, { once: true }),
          );
        const first = moved();
        if (how === "one_jump_of_two") history.go(-2);
        else {
          history.back();
          history.back();
        }
        await first;
      }, how);
      // 확인 시트가 떴으면 "이어서 하기"로 머문다. 두 번째 뒤로가 시트를 닫았을 수도 있다: 둘 다 고치기에 머문 것이다
      await expect(async () => {
        if (await discardSheet(page).isVisible())
          await keepIn(discardSheet(page)).click({ timeout: 1_000 });
        await expect(discardSheet(page)).toHaveCount(0, { timeout: 500 });
        await expect(writer(page)).toBeVisible({ timeout: 500 });
        await expect(paper(page), "칸에 쓴 글이 그대로").toHaveValue(TYPED, {
          timeout: 500,
        });
      }).toPass({ timeout: 10_000 });
      expect(page.url(), "마당 주소 그대로").toBe(url);
      // 이어 쓰고 저장할 수 있다(칸의 글과 기록이 어긋나지 않았다)
      await appendText(page, " 마바");
      await saved(page, `${TYPED} 마바`);
      await expect(paper(page)).toHaveValue(`${TYPED} 마바`);
      await saveIn(page).click();
      await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
      await expect(writer(page)).toHaveCount(0);
    });
  }

  // ⑤ 닫기 ×를 빠르게 두 번: 글쓰기만(또는 시트까지) 닫힌다. 마당 밖(앞 주소)으로 나가지 않는다
  for (const state of ["read", "undone_edit"] as const) {
    for (const input of ["double_click", "two_taps"] as const) {
      test(`pressing_close_twice_never_leaves_the_yard_${state}_${input}`, async ({
        page,
      }) => {
        await openRead(page);
        const url = page.url();
        if (state === "undone_edit") await typeAndUndo(page, BASE);
        await settled(writer(page));
        const b = await closeRead(page).boundingBox();
        if (!b) throw new Error("닫기 ×의 상자가 없다");
        const x = b.x + b.width / 2;
        const y = b.y + b.height / 2;
        // 좌표로 두 번 누른다: 글쓰기가 사라진 뒤의 두 번째 누름도 사람처럼 같은 자리에 간다
        if (input === "double_click") await page.mouse.dblclick(x, y);
        else {
          await page.touchscreen.tap(x, y);
          await page.touchscreen.tap(x, y);
        }
        await expect(writer(page)).toHaveCount(0);
        await expect(tree(page), "마당이 보인다").toHaveCount(1);
        expect(page.url(), "마당 주소 그대로").toBe(url);
        // 끝 표시: 같은 마당에서 내 답을 다시 열 수 있다(늦게 오는 기록 이동이 마당을 떠나지 않았다)
        if (!(await questionSheet(page).isVisible())) await openSheet(page);
        await mineRow(page, q(0)).click();
        await expectReadMode(page, BASE);
        expect(page.url()).toBe(url);
      });
    }
  }
});

test.describe("a late answer to one question never touches another writer (F4)", () => {
  // ②
  test("text_typed_for_the_second_question_stays_on_screen_and_device_when_the_first_response_arrives_late", async ({
    page,
  }) => {
    const second = "둘째 질문에 쓰던 글";
    const api = await installApi(page);
    let release = (): void => undefined;
    const gate = new Promise<void>((r) => (release = r));
    api.on("POST /invites/{code}/answers", async (call, self) => {
      await gate;
      return self.defaultReply(call);
    });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await paper(page).fill("첫 답");
    await leaveIn(page).click();
    await expect
      .poll(() => api.callsTo("POST /invites/{code}/answers").length)
      .toBe(1);
    await page.evaluate(() => history.back());
    await expect(writer(page)).toHaveCount(0);
    await newRow(page, q(1)).click();
    await paper(page).fill(second);
    await saved(page, second);
    release();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(writer(page), "둘째 글쓰기가 열려 있다").toBeVisible();
    await expect(paper(page)).toHaveValue(second);
    expect(await deviceHas(page, second), "기기에도 남아 있다").toBe(true);
    // 이어 쓴 글도 그대로 저장된다(늦은 응답 뒤 처리가 끝난 때)
    await appendText(page, " 이어서");
    await saved(page, `${second} 이어서`);
    await expect(paper(page)).toHaveValue(`${second} 이어서`);
    expect(api.mine.map((a) => [a.question_id, a.body])).toEqual([
      [q(0).id, "첫 답"],
    ]);
  });
});

test.describe("saving a loaded temporary text closes the writer (F4)", () => {
  // ③
  for (const undone of [true, false]) {
    test(`load_and_edit_then_save_closes_the_writer_${undone ? "after_an_undone_edit" : "right_away"}`, async ({
      page,
    }) => {
      const api = await makeTempSaved(page, {
        written: "임시 글",
        existing: BASE,
      });
      await alreadyLink(page).click();
      await expectReadMode(page, BASE);
      if (undone) await typeAndUndo(page, BASE);
      await tempLoad(page).click();
      await expect(paper(page)).toHaveValue("임시 글");
      await saveIn(page).click();
      await replaceSave(page).click();
      await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
      await expect(writer(page), "글쓰기가 닫힌다").toHaveCount(0);
      await expect(questionSheet(page), "연 시트에 머문다").toBeVisible();
      expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(
        "임시 글",
      );
    });
  }
});

test.describe("a collapsed zone stays collapsed after leaving an answer (F3)", () => {
  // ④ 남긴 질문의 구역을 접고 시트를 닫았다 연다. 남긴 줄로 되돌리는 일이 접은 구역을 다시 펴지 않는다
  test("the_zone_of_the_question_just_answered_stays_collapsed_when_the_sheet_reopens", async ({
    page,
  }) => {
    const api = await installApi(page);
    const qs = ownerQuestions();
    useQuestions(api, qs);
    const x = qs.find((k) => k.zone === "past");
    if (!x) throw new Error("지나온 날 질문 없음");
    await openYard(page);
    await openSheet(page);
    await newRow(page, x).click();
    await paper(page).fill("답");
    await leaveIn(page).click();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(mineRow(page, x)).toBeVisible();
    const past = zoneButton(page, "past");
    await past.click();
    await expect(past).toHaveAttribute("aria-expanded", "false");
    await page.evaluate(() => history.back());
    await expect(questionSheet(page)).toHaveCount(0);
    await openSheet(page);
    await settled(questionSheet(page));
    await expect(past, "다시 열어도 접혀 있다").toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(mineRow(page, x)).toBeHidden();
  });
});

// ⑥ ⑦ 고치는 사이 다른 기기에서 답 받기를 멈췄거나 그 답을 지웠다. 새로고침하면 고치기로 다시 열 수 없어 다른 모양으로 열린다.
// 그때도 나가는 길 한 번에 글쓰기가 닫힌다(03 "기록(뒤로 가기)": 닫기 × 한 번 = 글쓰기 하나가 닫힘)
test.describe("one press closes the writer after a reload that cannot reopen the edit", () => {
  const MINE = [
    { question: 0, body: BASE },
    { question: 1, body: "보이는 다른 답" },
  ];
  const CASES = [
    {
      id: "season_stopped_receiving_elsewhere",
      install: async (page: Page) => {
        const api = await installClosable(page, { closed: false, mine: MINE });
        return () => setSeasonClosed(api, true);
      },
    },
    {
      id: "answer_deleted_elsewhere",
      install: async (page: Page) => {
        const api = await installApi(page, { mine: MINE });
        return () => {
          const i = api.mine.findIndex((a) => a.question_id === q(0).id);
          if (i < 0) throw new Error("지울 답이 없다");
          api.mine.splice(i, 1);
        };
      },
    },
  ];
  for (const { id, install } of CASES) {
    for (const how of ["close_button", "escape"] as const) {
      test(`${id}_then_reload_then_one_${how}_closes_the_writer`, async ({
        page,
      }) => {
        const elsewhere = await install(page);
        await openYard(page);
        await openSheet(page);
        await mineRow(page, q(0)).click();
        await expectReadMode(page, BASE);
        await tapToEdit(page);
        await appendText(page, " 가나다라");
        await saved(page, TYPED);
        elsewhere();
        await page.reload();
        await expect(writer(page), "글쓰기가 다시 열린다").toBeVisible();
        await settled(writer(page));
        const close = closeRead(page).or(closeNew(page)).or(closeEdit(page));
        await expect(close).toHaveCount(1);
        if (how === "close_button") await close.click();
        else {
          await close.focus();
          await page.keyboard.press("Escape");
        }
        await expect(writer(page), "한 번에 닫힌다").toHaveCount(0);
        await expect(discardSheet(page)).toHaveCount(0);
        await expect(questionSheet(page), "연 시트가 보인다").toBeVisible();
      });
    }
  }
});

test.describe("a late failure is told once and the other writer is kept (F4)", () => {
  // ⑧ 문장은 앞부분만 본다(알림의 자리와 문장 전체는 명세에 없다, README "모호한 점")
  test("a_late_failure_of_the_first_question_shows_one_notice_and_keeps_the_second_text", async ({
    page,
  }) => {
    const second = "둘째 질문에 쓰던 글";
    const api = await installApi(page);
    let release = (): void => undefined;
    const gate = new Promise<void>((r) => (release = r));
    api.on("POST /invites/{code}/answers", async () => {
      await gate;
      return { status: 500, body: { error: "unavailable" } };
    });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await paper(page).fill("첫 답");
    await leaveIn(page).click();
    await expect
      .poll(() => api.callsTo("POST /invites/{code}/answers").length)
      .toBe(1);
    await page.evaluate(() => history.back());
    await expect(writer(page)).toHaveCount(0);
    await newRow(page, q(1)).click();
    await paper(page).fill(second);
    await saved(page, second);
    const notices = await watchAppearances(page, "남기지 못했어요");
    release();
    await expect.poll(notices, { message: "실패 알림이 보인다" }).toBe(1);
    await expect(writer(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(second);
    await appendText(page, " 이어서");
    await saved(page, `${second} 이어서`);
    expect(await notices(), "알림은 한 번").toBe(1);
    await expect(toastExactly(page, "남겼어요")).toHaveCount(0);
    expect(await deviceHas(page, "첫 답"), "첫 글도 기기에 남는다").toBe(true);
    expect(api.mine).toHaveLength(0);
  });
});
