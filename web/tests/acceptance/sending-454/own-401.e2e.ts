// 보내는 중 뒤로 글쓰기를 닫고 같은 마당에 머문 채, 그 요청이 401(#454 QA 8차).
// 명세: web-client-auth.md 2-2의 13(글쓰기가 없으면 열린 시트·넘겨보기를 닫고 로그인 전 모습)과 겹치는 경우 ②,
//       03-answer.md "보내는 중의 뒤로"(401은 누른 것의 5xx 문장을 토스트로, 로그인 시트를 열지 않는다),
//       web-client-parts.md "뒤로 가기"(시트 하나 = 기록 하나).
// PM 판단 12-30: "남기기가 도는 중"은 아직 응답을 받지 못한 답 요청만 뜻한다. 401을 받은 요청 자신은 세지 않는다.
//       다른 답 요청이 돌면 화면을 두고, 그것이 끝났을 때 글쓰기가 없으면 닫는다.
// 마당을 떠났다 돌아온 때는 late-gaps가 본다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import { openSheet } from "../flow-02/helpers";
import { BODY, REVEAL_QUESTION, q as afterQ } from "../flow-03/fake-api";
import {
  answerCard,
  anyTree,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  peopleTab,
  personAnswerLines,
  readSheet,
  replaceText,
  unfold,
  unfoldPerson,
} from "../flow-03/helpers";
import { flipBack, flipToAnswerOf } from "../flow-03-flip/helpers";
import { installComments } from "../hanmadi/fake-comments";
import {
  commentInput,
  commentItem,
  hideIn,
  installHanmadi,
  sendButton,
} from "../hanmadi/helpers";
import { endSession, watchArrivals } from "../hanmadi/request-results";
import { C, withMineOnMyAnswer } from "../hanmadi/scenarios";
import { loginByPhone } from "../auth-late-check/helpers";
import * as world from "../login-change/helpers";
import { openDeleteWindow } from "../madang-delete/fixtures";
import {
  browserBack,
  discardConfirm,
  discardSheet,
  mineRow,
  newRow,
  tapToEdit,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import { loginDialog } from "../my-answer/session";
import {
  MEMBER_WITH_PRIVATE,
  installYard,
  openMine,
} from "../past-season-yard-293/helpers";
import { loginSheet } from "../read-sheet-login/helpers";
import {
  AGAIN,
  E401,
  EDIT,
  EDITED,
  NEW,
  NEW_BODY,
  REMOVE,
  TO_PRIVATE,
  answerEnds,
  deviceHas,
  idleButton,
  letFramesPass,
  paper,
  questionSheet,
  willTell,
  wireEach,
  writer,
  type HeldAnswer,
  type Outcome,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OTHER = "다른 답에 이어 쓰던 귤 이야기";
const THIRD = "기다리는 동안 새로 쓴 난로 이야기";

const pathOf = (url: string) => new URL(url).pathname;
const sent = (held: HeldAnswer[], n: number) =>
  expect.poll(() => held.length, "나간 답 요청").toBe(n);

async function end(
  page: Page,
  held: HeldAnswer | undefined,
  outcome: Outcome,
): Promise<void> {
  if (!held) throw new Error("붙잡은 요청이 없다");
  const got = answerEnds(page, outcome);
  held.release(outcome);
  await got;
}
/** 세션이 끝났다. 이 요청에 401이 오고, 그 뒤의 다른 요청도 모두 401이다 */
async function sessionEnds(
  page: Page,
  api: { loggedIn: boolean },
  held: HeldAnswer | undefined,
): Promise<void> {
  api.loggedIn = false;
  await end(page, held, E401);
}

/** 보낸 글쓰기를 뒤로 닫는다. 나만 보기·지우기는 위의 시트·창이 먼저 닫힌다 */
const BACKS = new Map<Send, number>([
  [NEW, 1],
  [AGAIN, 1],
  [TO_PRIVATE, 2],
  [REMOVE, 2],
]);
async function backOut(page: Page, s: Send): Promise<void> {
  const times = BACKS.get(s);
  if (times === undefined) throw new Error("뒤로 닫을 수 없는 글쓰기");
  if (times === 2) {
    await browserBack(page);
    await expect(s.scope(page)).toHaveCount(0);
  }
  await browserBack(page);
  await expect(writer(page)).toHaveCount(0);
}

/**
 * 글쓰기가 열린 동안 그 아래 시트는 그려지지 않는다. 글쓰기를 나와서 시트가 남았는지 본다.
 * 위에 로그인 시트가 있으면 먼저 닫힌다. 나가기를 물으면 나간다
 */
async function expectSheetUnderWriter(page: Page): Promise<void> {
  for (let i = 0; i < 4 && (await writer(page).count()) > 0; i += 1) {
    await browserBack(page);
    await letFramesPass(page);
    if (await discardSheet(page).isVisible())
      await discardConfirm(page).click();
    await letFramesPass(page);
  }
  await expect(writer(page)).toHaveCount(0);
  await expect(questionSheet(page), "글쓰기를 연 시트").toBeVisible();
}

/** 연 시트·넘겨보기·로그인 시트가 모두 없고 주소는 그대로다 */
async function expectOnlyYard(page: Page, url: string): Promise<void> {
  await expect(flipBack(page), "넘겨보기가 닫힌다").toHaveCount(0);
  await expect(page.getByRole("dialog"), "열린 시트가 닫힌다").toHaveCount(0);
  await letFramesPass(page);
  await expect(page.getByRole("dialog"), "다시 열리지 않는다").toHaveCount(0);
  await expect(anyTree(page)).toBeVisible();
  await expect(page.getByRole("button", { name: /\(나\)/ })).toHaveCount(0);
  expect(page.url(), "주소는 그대로").toBe(url);
}
async function expectNoAnswers(page: Page): Promise<void> {
  const dom = await page.content();
  for (const body of [BODY.garamQ0, BODY.skyQ0, BODY.meQ0, BODY.meQ1])
    expect(dom, "답 본문이 없다").not.toContain(body);
}
/** 빈 기록 칸이 없다. 마당은 빈 문서에서 열었다 */
async function expectOneBackLeaves(page: Page): Promise<void> {
  const left = page.waitForURL("about:blank");
  await page.goBack();
  await left;
}

// ----- 1·2. 같은 마당에 머문 채 자기 401 -----

/** 공개 전: 보내고 뒤로 닫아 질문 시트에 있다 */
async function sentBeforeReveal(page: Page, s: Send) {
  const api = await s.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, s).click();
  await sent(held, 1);
  await backOut(page, s);
  await expect(questionSheet(page)).toBeVisible();
  return { api, held };
}

for (const s of BACKS.keys()) {
  test(`own_unauthorized_of_${s.id}_after_back_closes_the_question_sheet_and_shows_the_logged_out_yard`, async ({
    page,
  }) => {
    const { api, held } = await sentBeforeReveal(page, s);
    const url = page.url();
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, s.failed)).toBeVisible();
    await expectOnlyYard(page, url);
    if (s === NEW)
      expect(await deviceHas(page, NEW_BODY), "쓴 글은 기기에").toBe(true);
    await openSheet(page);
    await expect(newRow(page, q(1)), "로그인 전 모습").toBeVisible();
    await expect(mineRow(page, q(1))).toHaveCount(0);
    expect(held, "다시 보내지 않는다").toHaveLength(1);
  });

  test(`one_back_leaves_the_yard_after_the_own_unauthorized_of_${s.id}_closed_the_question_sheet`, async ({
    page,
  }) => {
    const { api, held } = await sentBeforeReveal(page, s);
    const url = page.url();
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, s.failed)).toBeVisible();
    await expectOnlyYard(page, url);
    await expectOneBackLeaves(page);
  });
}

/** 공개 후 마당. installYard의 가짜 서버는 한마디를 몰라 404를 준다. 한마디가 없는 답의 평소 응답(200, 빈 목록)을 얹는다 */
async function installRevealed(
  page: Page,
  o: Parameters<typeof installYard>[1],
) {
  const api = await installYard(page, o);
  await installComments(page, api);
  return api;
}

/** 넘겨보기를 열고 그 답의 한마디를 받을 때까지. 이 GET이 뒤의 401과 겹치지 않는다 */
async function openFlipBy(page: Page, card: Locator): Promise<void> {
  const got = page.waitForResponse(
    (r) =>
      r.request().method() === "GET" && pathOf(r.url()).endsWith("/comments"),
  );
  await card.click();
  await expect(flipBack(page)).toBeVisible();
  const reply = await got;
  expect(reply.status(), "연 답의 한마디").toBe(200);
  await reply.finished();
  await letFramesPass(page);
}

/** 공개 후: 누르기 바로 앞까지 */
const ARRIVE_AFTER = new Map<
  Send,
  (page: Page) => Promise<{ loggedIn: boolean }>
>([
  [
    NEW,
    async (page) => {
      const api = await installRevealed(page, { stage: "revealed" });
      await openYard(page);
      await openReadSheet(page);
      await openWriteLine(page, afterQ(2));
      await replaceText(page, NEW_BODY);
      return api;
    },
  ],
  [
    AGAIN,
    async (page) => {
      const api = await installRevealed(page, {
        ...MEMBER_WITH_PRIVATE,
        stage: "revealed",
      });
      await openMine(page, afterQ(1), BODY.meQ1);
      return api;
    },
  ],
  [
    TO_PRIVATE,
    async (page) => {
      const api = await installRevealed(page, { stage: "revealed" });
      await openMine(page, afterQ(0), BODY.meQ0);
      await toPrivateIn(page).click();
      return api;
    },
  ],
  [
    REMOVE,
    async (page) => {
      const api = await installRevealed(page, { stage: "revealed" });
      await openMine(page, afterQ(0), BODY.meQ0);
      await openDeleteWindow(page);
      return api;
    },
  ],
]);
async function sentAfterReveal(page: Page, s: Send) {
  const arrive = ARRIVE_AFTER.get(s);
  if (!arrive) throw new Error("공개 후 길이 없다");
  const api = await arrive(page);
  const held = await wireEach(page);
  await idleButton(page, s).click();
  await sent(held, 1);
  await backOut(page, s);
  await expect(readSheet(page)).toBeVisible();
  return { api, held };
}

const OPEN: Record<string, (page: Page) => Promise<void>> = {
  read_sheet: () => Promise.resolve(),
  unfolded_row: async (page) => {
    await unfold(page, afterQ(0));
    await expect(answerCard(page, "가람").first()).toBeVisible();
  },
  question_flip: async (page) => {
    await unfold(page, afterQ(0));
    // 앞에서 펼친 줄에도 이 사람의 답이 있을 수 있다. 첫 질문의 것을 연다
    await openFlipBy(page, answerCard(page, "가람").first());
  },
  person_flip: async (page) => {
    await peopleTab(page).click();
    await openFlipBy(
      page,
      personAnswerLines(await unfoldPerson(page, "가람")).first(),
    );
  },
};

for (const s of ARRIVE_AFTER.keys())
  for (const [id, open] of Object.entries(OPEN)) {
    // 요청마다 읽기 시트와 넘겨보기 하나, 새 답은 모두
    if (s !== NEW && (id === "unfolded_row" || id === "person_flip")) continue;
    test(`own_unauthorized_of_${s.id}_after_back_closes_the_${id}_and_one_back_leaves_the_yard`, async ({
      page,
    }) => {
      const { api, held } = await sentAfterReveal(page, s);
      await open(page);
      const url = page.url();
      await sessionEnds(page, api, held[0]);
      await expect(toastExactly(page, s.failed)).toBeVisible();
      await expectOnlyYard(page, url);
      await expectNoAnswers(page);
      expect(held, "다시 보내지 않는다").toHaveLength(1);
      await expectOneBackLeaves(page);
    });
  }

// 마당의 고치기는 보내는 중 뒤로로 닫히지 않는다(표 "마당에서 연 고치기"). 그래서 글쓰기가 있는 401이다
test("own_unauthorized_of_save_edit_after_back_keeps_the_writer_its_text_and_the_sheet_and_opens_the_login_sheet", async ({
  page,
}) => {
  const api = await EDIT.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, EDIT).click();
  await sent(held, 1);
  await browserBack(page);
  await letFramesPass(page);
  await expect(writer(page), "고치기에 머문다").toBeVisible();
  const url = page.url();
  await sessionEnds(page, api, held[0]);
  await expect(loginDialog(page)).toBeVisible();
  await expect(paper(page)).toHaveValue(EDITED);
  await expect(discardSheet(page)).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(held).toHaveLength(1);
  await expectSheetUnderWriter(page);
});

// ----- 3. 답 요청 둘이 도는 중 하나가 401 -----
// 알림은 로그인을 끈 요청의 실패 문장 하나다. 그 뒤에 온 결과는 무엇이든 알리지 않는다:
// "보낼 때와 응답이 온 때의 로그인이 다르면 토스트도 이동도 없다"(03-answer.md "보내는 중의 뒤로", login-change-754.md "응답 규칙")

const SECOND_ENDS: { id: string; outcome: Outcome }[] = [
  { id: "success", outcome: "processed" },
  { id: "unauthorized", outcome: E401 },
  { id: "cut", outcome: "cut" },
];

/** 공개 후: 새 답 둘을 차례로 보내고 둘 다 뒤로 닫았다. 읽기 시트가 열려 있다 */
async function twoSentAfterReveal(page: Page) {
  const { api, held } = await sentAfterReveal(page, NEW);
  await openWriteLine(page, REVEAL_QUESTION);
  await replaceText(page, OTHER);
  await idleButton(page, NEW).click();
  await sent(held, 2);
  await backOut(page, NEW);
  await expect(readSheet(page)).toBeVisible();
  return { api, held };
}

/** 새 답 둘을 차례로 보내고 둘 다 뒤로 닫았다 */
const TWO_SENT = {
  question_sheet: async (page: Page) => {
    const { api, held } = await sentBeforeReveal(page, NEW);
    await newRow(page, q(2)).click();
    await paper(page).fill(OTHER);
    await idleButton(page, NEW).click();
    await sent(held, 2);
    await backOut(page, NEW);
    await expect(questionSheet(page)).toBeVisible();
    return { api, held };
  },
  question_flip: async (page: Page) => {
    const two = await twoSentAfterReveal(page);
    await OPEN["question_flip"]?.(page);
    return two;
  },
};

for (const [id, twoSent] of Object.entries(TWO_SENT)) {
  const sheet = id === "question_flip" ? "read_sheet_under_the_flip" : id;
  for (const [first, last] of [
    [0, 1],
    [1, 0],
  ] as const)
    for (const e of SECOND_ENDS)
      test(`unauthorized_of_the_${first === 0 ? "first" : "second"}_answer_leaves_the_${sheet}_open_until_the_other_answer_ends_with_${e.id}`, async ({
        page,
      }) => {
        const { api, held } = await twoSent(page);
        const url = page.url();
        // 로그인이 풀리면 남의 답을 두지 않는다. 그래서 넘겨보기 아래의 읽기 시트가 남는지 본다
        const open =
          id === "question_flip" ? readSheet(page) : questionSheet(page);
        const told = await willTell(page, NEW.failed);
        await sessionEnds(page, api, held[first]);
        await expect(toastExactly(page, NEW.failed)).toBeVisible();
        await letFramesPass(page);
        await expect(open, "다른 답 요청이 도는 동안은 그대로").toBeVisible();
        await expectNoAnswers(page);
        await expect(loginSheet(page)).toHaveCount(0);
        await expect(loginDialog(page)).toHaveCount(0);
        // 첫 토스트가 사라진 뒤에 끝낸다. 같은 문장이 한 번 더 나오면 보인다
        await page.mouse.move(1, 1);
        await expect(toastExactly(page, NEW.failed)).toHaveCount(0);
        await expect(open, "토스트가 사라져도 그대로").toBeVisible();
        await end(page, held[last], e.outcome);
        await expectOnlyYard(page, url);
        expect(await told.seen(), "알림은 이 문장 하나, 한 번").toEqual([
          [NEW.failed],
        ]);
        await expectNoAnswers(page);
        expect(held, "다시 보내지 않는다").toHaveLength(2);
        await expectOneBackLeaves(page);
      });
}

const CLOSES = [
  [
    "close_button",
    (page: Page) =>
      readSheet(page)
        .getByRole("button", { name: "닫기", exact: true })
        .click(),
  ],
  ["back", browserBack],
] as const;

// 다른 답 요청이 아직 도는 동안 넘겨보기가 사라졌다. 넘겨보기의 기록이 빈 칸으로 남지 않는다
for (const [how, close] of CLOSES)
  test(`one_${how}_closes_the_read_sheet_left_after_the_flip_is_gone_while_another_answer_is_still_sending`, async ({
    page,
  }) => {
    const { api, held } = await TWO_SENT.question_flip(page);
    const url = page.url();
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, NEW.failed)).toBeVisible();
    await expect(flipBack(page)).toHaveCount(0);
    await expect(readSheet(page)).toBeVisible();
    await expectNoAnswers(page);
    await letFramesPass(page);
    await close(page);
    await expectOnlyYard(page, url);
    // 요청이 끝나도 마당을 떠나거나 무엇이 열리지 않는다
    await end(page, held[1], "cut");
    await expectOnlyYard(page, url);
    await expectOneBackLeaves(page);
  });

// 두 결과가 함께 온다. 화면이 첫 결과를 다 다루기 전에 둘째가 와도 마당에 남고, 기록을 한 번만 걷는다

/**
 * 답 요청의 응답을 페이지 안에서 붙잡는다. 둘 다 닿은 뒤 한 작업 안에서 정한 차례로 넘긴다.
 * 그래서 차례와 사이가 네트워크에 달리지 않는다. 화면을 열기 전에 부른다
 */
async function gateReplies(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __replies: (() => void)[] };
    w.__replies = [];
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const req = new Request(input, init);
      const path = new URL(req.url).pathname;
      const isAnswer =
        req.method === "POST" && /^\/invites\/[^/]+\/answers$/.test(path);
      if (!isAnswer) return real(input, init);
      const at = w.__replies.length;
      w.__replies.push(() => undefined);
      return new Promise<Response>((done, fail) => {
        const ready = (hand: () => void) => {
          w.__replies[at] = hand;
          document.documentElement.dataset["replies"] = String(
            Number(document.documentElement.dataset["replies"] ?? 0) + 1,
          );
        };
        real(input, init).then(
          async (res) => {
            // 본문까지 받아 두고 바로 준다. 본문을 읽는 사이가 있으면 넘긴 순간과 화면이 다루는 순간이 어긋난다
            const text = await res.clone().text();
            res.text = () => Promise.resolve(text);
            res.json = () =>
              new Promise((ok) => {
                ok(JSON.parse(text) as unknown);
              });
            ready(() => {
              done(res);
            });
          },
          (why: unknown) => {
            ready(() => {
              fail(why instanceof Error ? why : new TypeError(String(why)));
            });
          },
        );
      });
    };
  });
  const arrivedAll = (n: number) =>
    expect(page.locator("html")).toHaveAttribute("data-replies", String(n));
  return {
    /**
     * 첫째를 넘기고, 화면이 그것 때문에 기록을 되돌리는 도중에 둘째를 넘긴다.
     * back_called: 되돌리기를 부른 바로 뒤(아직 옮겨지지 않았다), back_landed: 옮겨진 것을 화면이 듣기 바로 앞
     */
    handOverMidway: async (
      [first, last]: readonly [number, number],
      at: "back_called" | "back_landed",
    ) => {
      await arrivedAll(2);
      await page.evaluate(
        ([a, b, moment]) => {
          const w = window as unknown as { __replies: (() => void)[] };
          let given = false;
          const give = () => {
            if (given) return;
            given = true;
            document.documentElement.dataset["midway"] = "given";
            w.__replies[b]?.();
          };
          if (moment === "back_landed")
            window.addEventListener("popstate", give, {
              capture: true,
              once: true,
            });
          else {
            const go = history.go.bind(history);
            history.go = (n) => {
              go(n);
              give();
            };
            history.back = () => {
              go(-1);
              give();
            };
          }
          w.__replies[a]?.();
        },
        [first, last, at] as const,
      );
      await expect(
        page.locator("html"),
        "기록을 되돌리는 도중에 둘째가 왔다",
      ).toHaveAttribute("data-midway", "given");
    },
    /** 둘 다 닿았으면 이 차례로 한꺼번에 넘긴다 */
    handOver: async (order: readonly number[]) => {
      await arrivedAll(order.length);
      await page.evaluate((all) => {
        const w = window as unknown as { __replies: (() => void)[] };
        for (const i of all) w.__replies[i]?.();
      }, order);
    },
  };
}

const TOGETHER = {
  question_sheet: TWO_SENT.question_sheet,
  read_sheet: twoSentAfterReveal,
  question_flip: TWO_SENT.question_flip,
};
/** 401을 받는 요청, 넘기는 차례 */
const ORDERS = [
  { id: "first_answer_then_the_other", refused: 0, order: [0, 1] },
  { id: "second_answer_then_the_other", refused: 1, order: [1, 0] },
  { id: "second_answer_right_after_the_other", refused: 1, order: [0, 1] },
] as const;

for (const [id, twoSent] of Object.entries(TOGETHER))
  for (const o of ORDERS)
    for (const e of SECOND_ENDS) {
      // 둘 다 401이면 앞의 첫 줄과 같은 차례다
      if (o.id.includes("right_after") && e.outcome === E401) continue;
      test(`unauthorized_of_the_${o.id}_arriving_together_closes_the_${id}_and_only_one_back_leaves_the_yard__${e.id}`, async ({
        page,
      }) => {
        const gate = await gateReplies(page);
        const { api, held } = await twoSent(page);
        const url = page.url();
        const told = await willTell(page, NEW.failed);
        api.loggedIn = false;
        held[o.refused]?.release(E401);
        held[1 - o.refused]?.release(e.outcome);
        await gate.handOver(o.order);
        await expect
          .poll(async () => (await told.seen()).flat(), "로그인을 끈 요청의 글")
          .toContain(NEW.failed);
        await expectOnlyYard(page, url);
        await expectNoAnswers(page);
        // 401보다 먼저 다뤄진 결과는 로그인이 같은 때의 것이라 따로 알릴 수 있다. 끊김은 본문이 없어
        // 401 바로 뒤에 넘겨도 먼저 다뤄질 수 있다. 끊김의 알림은 위 묶음과 아래 "도중에"가 본다
        if (o.order[0] === o.refused && e.outcome !== "cut")
          expect(await told.seen(), "알림은 이 문장 하나, 한 번").toEqual([
            [NEW.failed],
          ]);
        expect(held, "다시 보내지 않는다").toHaveLength(2);
        await expectOneBackLeaves(page);
      });
    }

// 넘겨보기는 첫 401에 사라진다. 그 기록을 되돌리는 도중에 둘째의 결과가 온다(QA 9차)
for (const at of ["back_called", "back_landed"] as const)
  for (const [first, last] of [
    [0, 1],
    [1, 0],
  ] as const)
    for (const e of SECOND_ENDS)
      test(`other_answer_ending_midway_through_the_flip_going_away_closes_the_read_sheet_and_only_one_back_leaves_the_yard__${first === 0 ? "first" : "second"}_unauthorized__${at}__${e.id}`, async ({
        page,
      }) => {
        const gate = await gateReplies(page);
        const { api, held } = await TWO_SENT.question_flip(page);
        const url = page.url();
        const told = await willTell(page, NEW.failed);
        api.loggedIn = false;
        held[first]?.release(E401);
        held[last]?.release(e.outcome);
        await gate.handOverMidway([first, last], at);
        await expectOnlyYard(page, url);
        await expect.poll(told.seen).toContainEqual([NEW.failed]);
        await expectNoAnswers(page);
        expect(await told.seen(), "알림은 이 문장 하나, 한 번").toEqual([
          [NEW.failed],
        ]);
        expect(held, "다시 보내지 않는다").toHaveLength(2);
        await expectOneBackLeaves(page);
      });

// 둘째의 글쓰기가 열린 채 보내는 중이면, 그것이 실패로 끝나도 글쓰기가 있으니 그대로다
for (const e of SECOND_ENDS.slice(1))
  test(`unauthorized_of_the_first_answer_keeps_the_writer_that_is_still_sending_and_the_sheet_after_it_ends_with_${e.id}`, async ({
    page,
  }) => {
    const { api, held } = await sentBeforeReveal(page, NEW);
    await newRow(page, q(2)).click();
    await paper(page).fill(OTHER);
    await idleButton(page, NEW).click();
    await sent(held, 2);
    const url = page.url();
    const kept = async () => {
      await letFramesPass(page);
      await expect(paper(page)).toHaveValue(OTHER);
      await expect(discardSheet(page)).toHaveCount(0);
      expect(page.url()).toBe(url);
    };
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, NEW.failed)).toBeVisible();
    await kept();
    await end(page, held[1], e.outcome);
    await kept();
    expect(await deviceHas(page, OTHER), "글이 기기에 있다").toBe(true);
    expect(held).toHaveLength(2);
    await expectSheetUnderWriter(page);
  });

// ----- 4. 반례: 다른 답의 글쓰기가 열려 있다 -----
// 공개 전 고치기는 late-results late_unauthorized_of_…_leaves_the_edit_of_another_answer_…이 본다

/** 글쓰기, 적던 글, 그 아래 시트, 주소, 기록이 그대로이고 저절로 열린 시트가 없다 */
async function expectKept(
  page: Page,
  act: () => Promise<void>,
  text = OTHER,
): Promise<void> {
  const shape = async () => ({
    url: page.url(),
    steps: await page.evaluate(() => history.length),
    dialogs: await page.getByRole("dialog").count(),
  });
  const at = await shape();
  await act();
  await letFramesPass(page);
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(discardSheet(page)).toHaveCount(0);
  expect(await shape()).toEqual(at);
  expect(await deviceHas(page, text), "글이 기기에 있다").toBe(true);
}

for (const w of ["new_answer", "edit"] as const) {
  test(`own_unauthorized_after_back_keeps_the_${w}_writer_of_another_answer_and_the_question_sheet`, async ({
    page,
  }) => {
    const { api, held } = await sentBeforeReveal(page, NEW);
    if (w === "new_answer") await newRow(page, q(2)).click();
    else {
      await mineRow(page, q(1)).click();
      await tapToEdit(page);
    }
    await paper(page).fill(OTHER);
    await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
    await expectKept(page, async () => {
      await sessionEnds(page, api, held[0]);
      await expect(toastExactly(page, NEW.failed)).toBeVisible();
    });
    await expectSheetUnderWriter(page);
  });

  test(`own_unauthorized_after_back_keeps_the_${w}_writer_of_another_answer_over_the_read_sheet`, async ({
    page,
  }) => {
    const { api, held } = await sentAfterReveal(page, NEW);
    if (w === "new_answer") await openWriteLine(page, REVEAL_QUESTION);
    else await openMyCardEditor(page, afterQ(0), BODY.meQ0);
    await replaceText(page, OTHER);
    await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
    await expectKept(page, async () => {
      await sessionEnds(page, api, held[0]);
      await expect(toastExactly(page, NEW.failed)).toBeVisible();
    });
    // 남의 답은 글쓰기 아래에도 남지 않는다(2-2의 13)
    const dom = await page.content();
    for (const body of [BODY.garamQ0, BODY.skyQ0])
      expect(dom, "남의 답 본문이 없다").not.toContain(body);
  });
}

// ----- 5. 답 요청이 도는 동안 답 요청이 아닌 요청이 401 -----
// 남기기가 도는 중이면 화면을 옮기거나 시트를 닫지 않는다(web-client-auth.md 2-2의 13, 07-after-reveal.md "한마디 요청 결과" `401` 줄).
// 답 요청이 끝났을 때 글쓰기가 없으면 닫는다(PM 판단 12-30). 로그인을 끈 것이 답 요청이 아니니 알림은 하나도 없다

/** 이 탭의 세션 확인만 401이다. 다른 탭의 로그인 알림을 받으면 다시 확인한다 */
async function sessionCheckRefused(t: world.Tabs): Promise<void> {
  await t.a.route("**/auth/me", (route) =>
    route.fulfill({
      status: 401,
      headers: {
        "access-control-allow-origin":
          route.request().headers()["origin"] ?? "*",
        "access-control-allow-credentials": "true",
        "content-type": "application/json",
      },
      body: JSON.stringify({ error: "unauthorized" }),
    }),
  );
  const refused = t.a.waitForResponse(
    (r) => pathOf(r.url()) === "/auth/me" && r.status() === 401,
  );
  world.endSessionOnServer(t);
  await t.b.goto("/");
  await loginByPhone(t.b);
  await t.a.bringToFront();
  await (await refused).finished();
}

/** 두 탭의 가짜 서버에서 새 답 n개를 보내고 모두 뒤로 닫았다. 질문 시트가 열려 있다 */
async function sentInTabs(t: world.Tabs, n: 1 | 2): Promise<HeldAnswer[]> {
  await world.openYard(t);
  const held = await wireEach(t.a);
  for (const [i, body] of [NEW_BODY, OTHER].slice(0, n).entries()) {
    await world.write(t.a, i, body);
    await world.leaveButton(t.a).click();
    await sent(held, i + 1);
    await browserBack(t.a);
    await expect(world.paper(t.a)).toHaveCount(0);
    await expect(world.yardSheet(t.a)).toBeVisible();
  }
  return held;
}

const COMMENT_401 = ["get", "hide", "post"] as const;
/** 답 요청이 도는 동안 한마디 요청이 401이다. 넘겨보기는 사라지고 읽기 시트가 남았다 */
async function commentRefused(page: Page, by: (typeof COMMENT_401)[number]) {
  const { api } = await installHanmadi(page, withMineOnMyAnswer());
  const arrivals = await watchArrivals(page);
  await openYard(page);
  await openReadSheet(page);
  await openWriteLine(page, afterQ(2));
  await replaceText(page, NEW_BODY);
  const held = await wireEach(page);
  await idleButton(page, NEW).click();
  await sent(held, 1);
  await backOut(page, NEW);
  await unfold(page, afterQ(0));
  const url = page.url();
  const told = await willTell(page, NEW.failed);
  const refused = page.waitForResponse(
    (r) => pathOf(r.url()).includes("comments") && r.status() === 401,
  );
  const card = answerCard(page, "가람").first();
  if (by === "get") {
    endSession(api);
    await card.click();
  } else {
    await openFlipBy(page, card);
    if (by === "hide") {
      await flipToAnswerOf(page, afterQ(0), "털실");
      await expect(hideIn(commentItem(page, C.skyOnMe))).toBeVisible();
      endSession(api);
      await hideIn(commentItem(page, C.skyOnMe)).click();
    } else {
      await commentInput(page, "가람").fill("기다리는 동안 쓴 한마디");
      endSession(api);
      await sendButton(page).click();
    }
  }
  await (await refused).finished();
  await expect(flipBack(page), "로그인이 풀린 넘겨보기").toHaveCount(0);
  await letFramesPass(page);
  await expect(readSheet(page), "답 요청이 도는 동안은 그대로").toBeVisible();
  expect(page.url(), "화면을 옮기지 않는다").toBe(url);
  await expectNoAnswers(page);
  return { arrivals, held, url, told };
}

for (const e of SECOND_ENDS) {
  test(`unauthorized_of_a_session_check_leaves_the_question_sheet_open_until_the_answer_ends_with_${e.id}`, async ({
    context,
  }) => {
    const t = await world.openTabs(context, { loggedIn: world.A });
    const held = await sentInTabs(t, 1);
    const url = t.a.url();
    const told = await willTell(t.a, NEW.failed);
    await sessionCheckRefused(t);
    await letFramesPass(t.a);
    await expect(
      world.yardSheet(t.a),
      "답 요청이 도는 동안은 그대로",
    ).toBeVisible();
    await end(t.a, held[0], e.outcome);
    await expectOnlyYard(t.a, url);
    expect(await told.seen(), "알림이 없다").toEqual([]);
    expect(held, "다시 보내지 않는다").toHaveLength(1);
    await expectOneBackLeaves(t.a);
  });

  for (const by of COMMENT_401)
    test(`unauthorized_of_a_comment_${by}_leaves_the_read_sheet_open_in_the_yard_until_the_answer_ends_with_${e.id}`, async ({
      page,
    }) => {
      const { arrivals, held, url, told } = await commentRefused(page, by);
      await end(page, held[0], e.outcome);
      await expectOnlyYard(page, url);
      await expectNoAnswers(page);
      expect(arrivals(), "첫 주소로 간 횟수").toBe(0);
      expect(await told.seen(), "알림이 없다").toEqual([]);
      expect(held, "다시 보내지 않는다").toHaveLength(1);
      await expectOneBackLeaves(page);
    });
}

for (const by of COMMENT_401)
  for (const [how, close] of CLOSES)
    test(`one_${how}_closes_the_read_sheet_left_after_a_comment_${by}_unauthorized_while_the_answer_is_still_sending`, async ({
      page,
    }) => {
      const { arrivals, held, url } = await commentRefused(page, by);
      await close(page);
      await expectOnlyYard(page, url);
      // 요청이 끝나도 마당을 떠나거나 무엇이 열리지 않는다
      await end(page, held[0], "cut");
      await expectOnlyYard(page, url);
      expect(arrivals(), "첫 주소로 간 횟수").toBe(0);
      await expectOneBackLeaves(page);
    });

// ----- 6. 나머지 답 요청을 기다리는 동안 사람이 한 일 -----

for (const e of SECOND_ENDS) {
  test(`writer_opened_while_waiting_for_the_other_answer_keeps_its_text_and_the_sheet_after_it_ends_with_${e.id}`, async ({
    page,
  }) => {
    const { api, held } = await TWO_SENT.question_sheet(page);
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, NEW.failed)).toBeVisible();
    await newRow(page, q(1)).click();
    await paper(page).fill(THIRD);
    await expect.poll(() => deviceHas(page, THIRD)).toBe(true);
    await expectKept(page, () => end(page, held[1], e.outcome), THIRD);
    expect(held, "다시 보내지 않는다").toHaveLength(2);
    await expectSheetUnderWriter(page);
  });

  for (const [who, account] of [
    ["the_same_account", world.A],
    ["another_account", world.B],
  ] as const)
    test(`login_of_${who}_while_waiting_for_the_other_answer_keeps_the_sheet_open_after_it_ends_with_${e.id}`, async ({
      context,
    }) => {
      const t = await world.openTabs(context, { loggedIn: world.A });
      const held = await sentInTabs(t, 2);
      const url = t.a.url();
      world.endSessionOnServer(t);
      await end(t.a, held[0], E401);
      await expect(toastExactly(t.a, NEW.failed)).toBeVisible();
      await world.loginElsewhere(t, account);
      await expect(world.entries(t.a).first(), "로그인한 모습").toBeAttached();
      // 새 로그인의 시트. 로그인이 바뀌며 앞 시트가 닫혔으면 사람이 다시 연다
      if ((await world.yardSheet(t.a).count()) === 0)
        await world.openSheet(t.a);
      await letFramesPass(t.a);
      await expect(world.yardSheet(t.a)).toBeVisible();
      await end(t.a, held[1], e.outcome);
      await letFramesPass(t.a);
      await expect(world.yardSheet(t.a), "새 로그인의 시트").toBeVisible();
      expect(t.a.url()).toBe(url);
      expect(held, "다시 보내지 않는다").toHaveLength(2);
    });
}
