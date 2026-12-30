// 쓰던 글이 있는 글쓰기에서 기록을 움직임(#454 QA 6차): 한 칸, 두 칸, 세 칸, 잇달아 두 번, 앞으로, 새로고침.
// 명세: 03-answer.md "고치기에서 나가기" 뒤로 줄(기록을 돌아가지 않은 것처럼 고치기에 머물고 확인 시트), 새로고침 줄,
//       "쓰던 글 저장"(새 답은 묻지 않고 닫고 글을 남긴다. 다시 열면 채운다. 되살리는 길은 새로고침과 뒤로·앞으로).
// 새 답은 기기에 저장되기를 기다리지 않고 치자마자 움직인다. 다른 시험이 이미 보는 칸은 README "기록 움직임 × 쓰던 글".
import { expect, test, type Page } from "@playwright/test";
import { deviceDraftHas, installBefore } from "../closed-season/helpers";
import { q as beforeQ, type Question } from "../flow-02/fake-api";
import { openSheet, openYard as openYardBefore } from "../flow-02/helpers";
import {
  BODY,
  ME,
  REVEAL_QUESTION,
  q,
  standardSeeds,
} from "../flow-03/fake-api";
import {
  YARD_PATH,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  readSheet,
  replaceText,
} from "../flow-03/helpers";
import {
  browserBack,
  discardConfirm,
  discardKeep,
  discardSheet,
  expectReadMode,
  newRow,
} from "../my-answer/helpers";
import { LEAVE, PATCH, installYard } from "../past-season-yard-293/helpers";
import { MY_Q0, goInApp, letFramesPass, paper, writer } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const TYPED = "쓰던 털실 이야기";
const MY_REVEAL = "공개일에 남긴 귤 이야기";

const saved = (page: Page) =>
  expect
    .poll(() => deviceDraftHas(page, TYPED), { message: "기기에 쓰던 글" })
    .toBe(true);

const go = (page: Page, steps: number) =>
  page.evaluate((n) => history.go(n), steps);
const backTwice = (page: Page) =>
  page.evaluate(() => {
    history.back();
    history.back();
  });

/** 고치기에 글이 있고 이어 쓸 수 있다 */
async function expectEditing(page: Page): Promise<void> {
  await expect(writer(page), "글쓰기").toBeVisible();
  await expect(paper(page), "친 글").toHaveValue(TYPED);
  await expect(paper(page)).toBeEditable();
}

// ----- 고치기 -----

const EDITS = [
  { id: "question", x: q(0), body: BODY.meQ0 },
  { id: "reveal_question", x: REVEAL_QUESTION, body: MY_REVEAL },
] as const;

/** 시즌 탭 → 마당 → 읽기 시트 → 내 답 고치기. 글은 아직 바꾸지 않았다 */
async function openEdit(page: Page, e: (typeof EDITS)[number]) {
  const api = await installYard(page, {
    stage: "revealed",
    seeds: [
      ...standardSeeds(),
      { by: ME, q: "reveal", body: MY_REVEAL, at: "2026-12-25T11:00:00Z" },
    ],
  });
  await openYard(page);
  await goInApp(page, "/seasons");
  const seasons = await page.evaluate(() => history.length);
  await goInApp(page, YARD_PATH);
  await openReadSheet(page);
  await openMyCardEditor(page, e.x, e.body);
  return { api, seasons };
}

for (const e of EDITS) {
  for (const [way, move] of [
    ["go_minus_2", (p: Page) => go(p, -2)],
    ["go_minus_3", (p: Page) => go(p, -3)],
    ["back_twice", backTwice],
  ] as const)
    test(`changed_edit_of_a_${e.id}_stays_with_its_text_after_${way}_and_the_text_is_still_there_after_leaving_and_coming_back`, async ({
      page,
    }) => {
      const { api } = await openEdit(page, e);
      await replaceText(page, TYPED);
      await saved(page);
      const url = page.url();
      await move(page);
      if (way === "back_twice") {
        // 둘째 뒤로가 확인 시트를 닫았을 수 있다("이어서 하기"와 같다). 고치기에 머문 것은 같다
        await letFramesPass(page);
        await expectEditing(page);
        if (await discardSheet(page).isVisible())
          await discardKeep(page).click();
      } else {
        await expect(discardSheet(page), "나가기를 묻는다").toBeVisible();
        await letFramesPass(page);
        await expect(discardSheet(page)).toBeVisible();
        await expect(paper(page), "친 글").toHaveValue(TYPED);
        await discardKeep(page).click();
      }
      await expect(discardSheet(page)).toHaveCount(0);
      await expectEditing(page);
      expect(page.url()).toBe(url);
      await saved(page);
      // 나갔다가 뒤로 돌아와 그 답이 다시 열린다
      await goInApp(page, "/seasons");
      await saved(page);
      await browserBack(page);
      await expectEditing(page);
      await letFramesPass(page);
      await expectEditing(page);
      await saved(page);
      expect(api.callsTo(PATCH)).toHaveLength(0);
    });

  test(`changed_edit_of_a_${e.id}_keeps_its_text_when_going_forward_after_staying`, async ({
    page,
  }) => {
    await openEdit(page, e);
    await replaceText(page, TYPED);
    await saved(page);
    await browserBack(page);
    await expect(discardSheet(page)).toBeVisible();
    await discardKeep(page).click();
    await expect(discardSheet(page)).toHaveCount(0);
    await go(page, 1);
    await letFramesPass(page);
    // 앞으로 갈 때 확인 시트가 다시 뜨는 것은 #900이 다룬다. 여기는 글만 본다
    await expect(paper(page), "친 글").toHaveValue(TYPED);
    if (await discardSheet(page).isVisible()) await discardKeep(page).click();
    await expect(discardSheet(page)).toHaveCount(0);
    await expectEditing(page);
    await saved(page);
  });

  test(`changed_edit_of_a_${e.id}_reloaded_right_after_typing_opens_again_with_its_text`, async ({
    page,
  }) => {
    await openEdit(page, e);
    await replaceText(page, TYPED);
    await page.reload();
    await expectEditing(page);
    await saved(page);
  });
}

// 마당 밖까지 한 번에 가는 것을 막는지는 명세가 따로 말하지 않는다. 막았든 나갔다 돌아왔든 글은 그대로다
test("changed_edit_keeps_its_text_after_one_jump_out_of_the_yard_and_back_again", async ({
  page,
}) => {
  const { seasons } = await openEdit(page, EDITS[0]);
  await replaceText(page, TYPED);
  await saved(page);
  const steps = (await page.evaluate(() => history.length)) - seasons;
  await go(page, -steps);
  await letFramesPass(page);
  await saved(page);
  // 막았으면 앞에 기록이 없어 아무 일도 없다
  await go(page, steps);
  await letFramesPass(page);
  await expect(writer(page)).toBeVisible();
  await expect(paper(page), "친 글").toHaveValue(TYPED);
  await saved(page);
});

// ----- 새로고침으로 되살아난 고치던 글을 다시 엶(03 "쓰던 글 저장" 구현이 정한 것) -----

/** 글을 바꾸고 새로고침해 고치던 글이 되살아난 때까지 */
async function reviveEdit(page: Page) {
  const opened = await openEdit(page, EDITS[0]);
  await replaceText(page, TYPED);
  await saved(page);
  await page.reload();
  await expectEditing(page);
  return opened;
}

// 같은 탭에서 앱을 떠나지 않고 다시 연 것은 새 방문이 아니다
test("edit_revived_by_a_reload_stays_on_the_device_and_the_server_text_shows_when_the_answer_is_opened_again_after_one_jump_out_of_the_yard", async ({
  page,
}) => {
  const { api, seasons } = await reviveEdit(page);
  const steps = (await page.evaluate(() => history.length)) - seasons;
  await go(page, -steps);
  await expect(page, "마당 밖").toHaveURL(/\/seasons$/);
  await letFramesPass(page);
  await saved(page);
  await go(page, 1);
  await expect
    .poll(() => decodeURI(new URL(page.url()).pathname))
    .toBe(YARD_PATH);
  await expect(writer(page)).toHaveCount(0);
  await openReadSheet(page);
  await openMyCardEditor(page, q(0), BODY.meQ0);
  await letFramesPass(page);
  // 고치던 글로 채우지 않는다(되살리는 것은 새로고침과 뒤로·앞으로뿐, Q3-479c A). 기기의 글은 지우지 않는다
  await expect(paper(page), "서버 본문").toHaveValue(BODY.meQ0);
  await saved(page);
  expect(api.callsTo(PATCH)).toHaveLength(0);
});

// 주소로 들어온 것은 새 방문이다(Q3-479c). 탭을 닫고 새 탭에서 여는 것은 ../my-answer/edit-mode closing_the_tab_…이 본다
test("edit_revived_by_a_reload_is_erased_and_the_server_text_shows_when_the_yard_is_visited_again_by_its_address", async ({
  page,
}) => {
  const { api } = await reviveEdit(page);
  await page.goto("about:blank");
  await openYard(page);
  await openReadSheet(page);
  await openMyCardEditor(page, q(0), BODY.meQ0);
  await expect(paper(page), "서버 본문").toHaveValue(BODY.meQ0);
  await expect
    .poll(() => deviceDraftHas(page, TYPED), { message: "남은 글은 지운다" })
    .toBe(false);
  expect(api.callsTo(PATCH)).toHaveLength(0);
});

// "나가기"로 버린 글은 앞으로 가도 돌아오지 않는다("쓰던 글 저장" 구현이 정한 것)
test("unchanged_answer_opened_again_by_forward_shows_the_server_text_and_not_the_text_that_was_thrown_away", async ({
  page,
}) => {
  const { api } = await openEdit(page, EDITS[0]);
  await replaceText(page, TYPED);
  await saved(page);
  await browserBack(page);
  await discardConfirm(page).click();
  await expectReadMode(page, BODY.meQ0);
  await browserBack(page);
  await expect(writer(page)).toHaveCount(0);
  await expect(readSheet(page)).toBeVisible();
  await go(page, 1);
  await expectReadMode(page, BODY.meQ0);
  await letFramesPass(page);
  await expectReadMode(page, BODY.meQ0);
  expect(await deviceDraftHas(page, TYPED)).toBe(false);
  expect(api.callsTo(PATCH)).toHaveLength(0);
});

// ----- 새 답 -----

interface NewAnswer {
  id: string;
  install: (page: Page) => Promise<{
    callsTo: (key: string) => unknown[];
  }>;
  /** 마당에서 시트를 거쳐 글쓰기까지 */
  open: (page: Page) => Promise<void>;
}

const after = (id: string, x: Question): NewAnswer => ({
  id,
  install: async (page) => {
    const api = await installYard(page, { stage: "revealed" });
    await openYard(page);
    return api;
  },
  open: async (page) => {
    if (!(await readSheet(page).isVisible())) await openReadSheet(page);
    await openWriteLine(page, x);
  },
});

const NEWS: NewAnswer[] = [
  {
    id: "before_the_reveal",
    install: async (page) => {
      const api = await installBefore(page, {
        closed: false,
        mine: [{ question: 0, body: MY_Q0 }],
      });
      await openYardBefore(page);
      return api;
    },
    open: async (page) => {
      if (!(await newRow(page, beforeQ(1)).isVisible())) await openSheet(page);
      await newRow(page, beforeQ(1)).click();
    },
  },
  after("after_the_reveal", q(2)),
  after("to_the_reveal_question", REVEAL_QUESTION),
];

/** 시즌 탭 → 마당 → 시트 → 새 답 글쓰기에 글을 치고 저장을 기다리지 않는다 */
async function typeNew(page: Page, n: NewAnswer) {
  const api = await n.install(page);
  await goInApp(page, "/seasons");
  await goInApp(page, YARD_PATH);
  await n.open(page);
  await paper(page).fill(TYPED);
  return api;
}

for (const n of NEWS) {
  for (const [way, move] of [
    ["one_back", (p: Page) => go(p, -1)],
    ["go_minus_2", (p: Page) => go(p, -2)],
    ["go_minus_3", (p: Page) => go(p, -3)],
    ["back_twice", backTwice],
  ] as const)
    test(`new_answer_${n.id}_left_by_${way}_right_after_typing_is_filled_again_when_opened`, async ({
      page,
    }) => {
      const api = await typeNew(page, n);
      await move(page);
      await expect(writer(page), "묻지 않고 닫는다").toHaveCount(0);
      await expect(discardSheet(page)).toHaveCount(0);
      await letFramesPass(page);
      await saved(page);
      if (way === "go_minus_3") {
        await expect(page).toHaveURL(/\/seasons$/);
        await goInApp(page, YARD_PATH);
      }
      await n.open(page);
      await expectEditing(page);
      expect(api.callsTo(LEAVE)).toHaveLength(0);
    });

  test(`new_answer_${n.id}_shows_its_text_after_back_and_forward_right_after_typing`, async ({
    page,
  }) => {
    const api = await typeNew(page, n);
    await browserBack(page);
    await expect(writer(page)).toHaveCount(0);
    await go(page, 1);
    await expectEditing(page);
    await letFramesPass(page);
    await expectEditing(page);
    await saved(page);
    expect(api.callsTo(LEAVE)).toHaveLength(0);
  });

  test(`new_answer_${n.id}_reloaded_right_after_typing_opens_again_with_its_text`, async ({
    page,
  }) => {
    await typeNew(page, n);
    await page.reload();
    await expectEditing(page);
    await saved(page);
  });
}
