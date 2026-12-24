// #714 1b R4 목록 다시 보기: "이 탭에서 바꾼 뒤"와 "다시 받기 실패"(docs/design/flows/00-common-states.md 0-17 "목록 다시 보기", 12-23).
// - 이 탭에서 바꾼 뒤: 옛 값이 보이지 않는다. 바꾼 요청이 성공하면 그 목록을 비우거나 새 값으로 바꾼다. "옛 목록을 보이고 뒤에서 다시 받기"는 쓰지 않는다.
//   예: 다이어리 시즌 안에서 답을 고치거나 지우고 다이어리 목록으로 돌아오면 고치기 전 목록을 보이지 않고 기다림 점 뒤에 새 목록.
// - "바꾼 뒤"에 드는 일 중 이 파일: 답 남기기(처음 남겨 함께한 시즌·다이어리 묶음·다가오는 기념품이 생김), 답 고치기·지우기·나만 보기(다이어리),
//   아지트 말풍선 저장(다시 받는 동안 저장한 경우 포함).
// - 다시 받기 실패(끊김·5xx): 옛 목록 그대로, 실패 줄·토스트 없음. 다시 받기 401: 로그인으로, 목록을 비운다.
// 옛 값 검사: 돌아온 탭의 다시 받기를 붙잡은 채 프레임마다 화면 글을 적는다(./world.ts startFrames). 옛 목록 = 바뀌기 전에만 있던 모양.
import { expect, test, type Page } from "@playwright/test";
import { loadingDotGroups } from "../feedback-714/helpers";
import {
  DELETE_CONFIRM,
  PRIVATE_CONFIRM,
  Q1,
  Q2,
  ROW_DELETE,
  ROW_EDIT,
  ROW_PRIVATE,
  TOAST_DELETED,
  TOAST_EDITED,
  TOAST_PRIVATE,
  T_YEAR_END,
  backArrow,
  chooseAction,
  cover,
  deleteSheet,
  enterSeason,
  paper as diaryPaper,
  privateSheet,
  saveButton as diarySaveButton,
  tabItem,
  toast as diaryToast,
} from "../diary/helpers";
import {
  B_TITLE,
  clearSeen,
  logInAsB,
  seenTexts,
  textWatch,
} from "../diary/accounts";
import { phoneLogin } from "../flow-01c/helpers";
import { CODE } from "../flow-01/fake-api";
import { leaveButton, paper, writeRow } from "../flow-01/helpers";
import {
  DEFAULT_TITLE,
  installApi as installYard,
  q,
} from "../flow-02/fake-api";
import {
  backButton,
  expectOnSheetThenBackToYard,
  openRow,
  openYard,
  toast,
} from "../flow-02/helpers";
import { codeOf, toItem, type SeasonSeed } from "../flow-14/fake-api";
import { received } from "../azit-tab/fake-api";
import {
  SHELF_KEY,
  itemOf,
  keepsakeName,
  seedDeviceKeys,
} from "../azit-tab/helpers";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import {
  editButton,
  field,
  myRoom,
  prepareMine,
  saveButton as bubbleSave,
  sheet as bubbleSheet,
} from "../azit-bubble/world";
import {
  A_MARKS,
  SCREENS,
  expectHeld,
  fmtFrames,
  goMore,
  goTab,
  installWorld,
  openFirst,
  readFrames,
  reseedShelf,
  startFrames,
  twoFrames,
  type Screen,
  onListScreen,
} from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 앞 프레임 중 그 주소에서 옛 목록 모양(old가 있고 fresh가 없음)이었던 것 */
const staleFrames = async (
  page: Page,
  path: string,
  old: string,
  fresh: string,
) =>
  onListScreen(await readFrames(page), path).filter(
    (f) => f.has.includes(old) && !f.has.includes(fresh),
  );

// ---------------------------------------------------------------- 다이어리 시즌 안에서 바꾼 뒤

const DIARY_CHANGES: readonly {
  id: string;
  run: (page: Page) => Promise<void>;
}[] = [
  {
    id: "editing",
    run: async (page) => {
      await chooseAction(page, Q1, ROW_EDIT);
      await diaryPaper(page).fill("실 고르는 데만 한 시간");
      await diarySaveButton(page).click();
      await expect(diaryToast(page, TOAST_EDITED)).toBeVisible();
      await expect(diaryPaper(page)).toHaveCount(0);
    },
  },
  {
    id: "deleting",
    run: async (page) => {
      await chooseAction(page, Q2, ROW_DELETE);
      await deleteSheet(page)
        .getByRole("button", { name: DELETE_CONFIRM, exact: true })
        .click();
      await expect(diaryToast(page, TOAST_DELETED)).toBeVisible();
    },
  },
  {
    id: "making_private",
    run: async (page) => {
      await chooseAction(page, Q1, ROW_PRIVATE);
      await privateSheet(page)
        .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
        .click();
      await expect(diaryToast(page, TOAST_PRIVATE)).toBeVisible();
    },
  },
];

test.describe("after changing an answer inside a diary season the diary list waits instead of showing the list from before (0-17)", () => {
  for (const c of DIARY_CHANGES) {
    test(`after_${c.id}_an_answer_in_a_diary_season_coming_back_to_the_diary_list_shows_dots_not_the_list_from_before`, async ({
      page,
    }) => {
      const w = await installWorld(page);
      await openFirst(page, SCREENS[1] as Screen);
      await enterSeason(page, w.api, T_YEAR_END);
      await c.run(page);
      const h = w.hold("GET /me/diary");
      await startFrames(page, [T_YEAR_END]);
      await (await backArrow(page)).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/diary");
      await expectHeld(h, "다시 받는 GET /me/diary");
      // 다시 받는 동안: 기다림 점, 고치기 전 목록(묶음 표지)은 없다
      await expect
        .poll(async () => (await loadingDotGroups(page)).length, {
          message: "기다림 점",
        })
        .toBe(1);
      await twoFrames(page);
      const before = onListScreen(await readFrames(page), "/diary").filter(
        (f) => f.has.includes(T_YEAR_END),
      );
      expect(
        before,
        `받기 전 다이어리 목록 프레임에 고치기 전 목록이 없다: ${fmtFrames(before)}`,
      ).toEqual([]);
      h.open();
      await expect(cover(page, T_YEAR_END), "새 목록").toBeVisible();
    });
  }
});

// ---------------------------------------------------------------- 마당에서 처음 남긴 뒤(세 목록)

const OTHER: SeasonSeed = {
  title: "솔방울네 책 모임",
  code: codeOf(9),
  revealAt: "2026-12-31T19:00:00+09:00",
  stage: "before_reveal",
  owner: false,
};
const OTHER_DIARY = "솔방울네 책 모임 노트";
const KEEPSAKE_OLD = 2025;
const KEEPSAKE_FRESH = 2026;
const BODY = "창문을 열고 숨을 크게 쉰다";

interface YardWorld {
  hold: (key: string) => { held: () => number; open: () => void };
}

/** 흐름 02 가짜(로그인, 공개 전 마당) + 세 목록. 처음 남기면(POST 성공) 세 목록이 바뀐다 */
async function installYardWorld(page: Page): Promise<YardWorld> {
  await useNormalBubbleEdition(page.context());
  await seedDeviceKeys(page, [SHELF_KEY]);
  const api = await installYard(page, { others: ["몽글", "가람"] });
  const answered = () => api.callsTo("POST /invites/{code}/answers").length > 0;
  const gates = new Map<
    string,
    { closed: boolean; n: number; wait: Promise<void> }
  >();
  const diarySeason = (
    id: string,
    title: string,
    code: string,
    body: string,
  ) => ({
    id,
    title,
    reveal_at: "2026-12-31T19:00:00+09:00",
    revealed: false,
    is_solo: false,
    is_deleted: false,
    is_closed: false,
    invite_code: code,
    answers: [
      {
        id: `${id}-a`,
        question_id: `${id}-q`,
        question_text: "올해 가장 많이 웃은 날은?",
        answer_phase: "before_reveal",
        question_state: "visible",
        body,
        created_at: "2026-12-10T03:00:00Z",
        is_private: false,
      },
    ],
  });
  const replies: Record<string, () => { status: number; body: unknown }> = {
    "GET /seasons": () => ({
      status: 200,
      body: {
        seasons: [
          ...(answered()
            ? [
                toItem({
                  title: DEFAULT_TITLE,
                  code: CODE,
                  revealAt: api.revealAt,
                  stage: "before_reveal",
                  owner: false,
                }),
              ]
            : []),
          toItem(OTHER),
        ],
        next_cursor: null,
      },
    }),
    "GET /me/diary": () => ({
      status: 200,
      body: {
        seasons: [
          ...(answered()
            ? [diarySeason("d-this", DEFAULT_TITLE, CODE, BODY)]
            : []),
          diarySeason("d-other", OTHER_DIARY, OTHER.code, "책 한 권"),
        ],
        next_cursor: null,
      },
    }),
    "GET /me/azit": () => ({
      status: 200,
      body: {
        nickname: "털실",
        icon: {
          skin: 1,
          hair_style: 1,
          hair_color: 1,
          outfit: 1,
          accessory: 0,
        },
        keepsakes: [
          ...(answered() ? [received(KEEPSAKE_FRESH)] : []),
          received(KEEPSAKE_OLD),
        ],
        bubbles: [],
      },
    }),
  };
  for (const [key, make] of Object.entries(replies)) {
    api.on(key, async () => {
      const r = make();
      const g = gates.get(key);
      if (g?.closed) {
        g.n += 1;
        await g.wait;
      }
      return r;
    });
  }
  return {
    hold: (key) => {
      let open: () => void = () => undefined;
      const g = {
        closed: true,
        n: 0,
        wait: new Promise<void>((r) => {
          open = r;
        }),
      };
      gates.set(key, g);
      return {
        held: () => g.n,
        open: () => {
          g.closed = false;
          open();
        },
      };
    },
  };
}

const FIRST_ANSWER_SCREENS: readonly {
  id: Screen["id"];
  tab: string;
  path: string;
  key: string;
  old: string;
  fresh: string;
}[] = [
  {
    id: "season_tab",
    tab: "시즌",
    path: "/seasons",
    key: "GET /seasons",
    old: OTHER.title,
    fresh: DEFAULT_TITLE,
  },
  {
    id: "diary",
    tab: "다이어리",
    path: "/diary",
    key: "GET /me/diary",
    old: OTHER_DIARY,
    fresh: DEFAULT_TITLE,
  },
  {
    id: "my_azit",
    tab: "아지트",
    path: "/azit",
    key: "GET /me/azit",
    old: keepsakeName(KEEPSAKE_OLD),
    fresh: keepsakeName(KEEPSAKE_FRESH),
  },
];

test.describe("after leaving the first answer in a yard the three lists never show the value from before (0-17)", () => {
  for (const s of FIRST_ANSWER_SCREENS) {
    test(`after_leaving_the_first_answer_in_a_yard_the_${s.id}_never_shows_the_list_from_before`, async ({
      page,
    }) => {
      const w = await installYardWorld(page);
      await openYard(page);
      // 세 목록을 한 번씩 받는다(앱 안 이동), 그리고 앱 안 뒤로 마당에 돌아온다
      await backButton(page).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/seasons");
      await expect(page.getByText(OTHER.title).first()).toBeVisible();
      await goTab(page, "다이어리", "/diary");
      await expect(page.getByText(OTHER_DIARY).first()).toBeVisible();
      await goTab(page, "아지트", "/azit");
      await expect(itemOf(page, KEEPSAKE_OLD)).toBeVisible();
      for (let i = 0; i < 3; i += 1) await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe(`/i/${CODE}`);
      // 처음 남긴다
      await openRow(page, (p) => writeRow(p, q(0)));
      await paper(page).pressSequentially(BODY);
      await leaveButton(page).click();
      await expect(toast(page, "남겼어요")).toBeVisible();
      // 12-24 #737 F4: 질문 시트에 머문다. 시트를 닫고 마당에서 목록으로 간다
      await expectOnSheetThenBackToYard(page);
      // 그 목록으로 간다(다시 받기는 붙잡는다)
      const h = w.hold(s.key);
      await startFrames(page, [s.old, s.fresh]);
      if (s.id === "season_tab") await backButton(page).click();
      else {
        await backButton(page).click();
        await expect.poll(() => new URL(page.url()).pathname).toBe("/seasons");
        await goTab(page, s.tab, s.path);
      }
      await expect.poll(() => new URL(page.url()).pathname).toBe(s.path);
      await expectHeld({ held: h.held, open: h.open }, s.key);
      await twoFrames(page);
      const stale = await staleFrames(page, s.path, s.old, s.fresh);
      expect(
        stale,
        `옛 목록(남기기 전)이 보인 프레임: ${fmtFrames(stale)}`,
      ).toEqual([]);
      h.open();
      await expect(page.getByText(s.fresh).first(), "새 목록").toBeVisible();
      expect(await staleFrames(page, s.path, s.old, s.fresh)).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------- 아지트 말풍선 저장 뒤

const OLD_BUBBLE = "귤 까먹는 중";
const NEW_BUBBLE = "눈사람 만들러 감";

/**
 * 내 아지트의 GET /me/azit을 붙잡는다(응답은 요청이 온 때의 저장된 말풍선으로 만든다). onlyFirst면 처음 온 요청 하나만 붙잡고
 * 그 뒤 요청(저장 뒤 다시 받기 등)은 바로 보낸다: 붙잡은 옛 응답이 맨 나중에 간다
 */
function holdAzit(
  m: Awaited<ReturnType<typeof prepareMine>>,
  onlyFirst = false,
) {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((r) => {
    open = r;
  });
  let held = 0;
  let sent = 0;
  m.api.on("GET /me/azit", async (_c, a) => {
    const r = a.meAzit();
    const reply = {
      ...r,
      body: {
        ...(r.body as Record<string, unknown>),
        bubbles: [...m.store.bubbles],
      },
    };
    held += 1;
    if (!onlyFirst || held === 1) await wait;
    sent += 1;
    return reply;
  });
  return { held: () => held, sent: () => sent, open: () => open() };
}

async function saveBubble(page: Page, text: string): Promise<void> {
  await editButton(page).click();
  const s = bubbleSheet(page);
  await expect(s).toBeVisible();
  await field(s, 0).fill(text);
  await bubbleSave(s).click();
  await expect(s).toBeHidden();
}

test.describe("after saving azit bubbles the old bubble never comes back (0-17)", () => {
  test("after_saving_a_bubble_coming_back_to_the_azit_tab_never_shows_the_old_bubble", async ({
    page,
  }) => {
    const m = await prepareMine(page, { bubbles: [OLD_BUBBLE], keepsakes: [] });
    await page.goto("/azit");
    await expect(myRoom(page)).toBeVisible();
    await expect(page.getByText(OLD_BUBBLE).first()).toBeVisible();
    await saveBubble(page, NEW_BUBBLE);
    await expect(page.getByText(NEW_BUBBLE).first()).toBeVisible();
    await goMore(page);
    const h = holdAzit(m);
    await startFrames(page, [OLD_BUBBLE, NEW_BUBBLE]);
    await goTab(page, "아지트", "/azit");
    await expect
      .poll(h.held, { message: "다시 받는 GET /me/azit" })
      .toBeGreaterThan(0);
    await twoFrames(page);
    h.open();
    await expect(page.getByText(NEW_BUBBLE).first()).toBeVisible();
    await twoFrames(page);
    const old = onListScreen(await readFrames(page), "/azit").filter((f) =>
      f.has.includes(OLD_BUBBLE),
    );
    expect(old, `옛 말풍선이 보인 프레임: ${fmtFrames(old)}`).toEqual([]);
  });

  test("saving_a_bubble_while_my_azit_is_asked_again_keeps_the_saved_bubble_when_the_late_answer_arrives", async ({
    page,
  }) => {
    const m = await prepareMine(page, { bubbles: [OLD_BUBBLE], keepsakes: [] });
    await page.goto("/azit");
    await expect(page.getByText(OLD_BUBBLE).first()).toBeVisible();
    await goMore(page);
    // 돌아와 다시 받는다. 그 응답(옛 말풍선)은 지금 만들고 저장 뒤에, 저장 뒤의 다른 요청보다도 나중에 보낸다
    const h = holdAzit(m, true);
    await goTab(page, "아지트", "/azit");
    await expect
      .poll(h.held, { message: "다시 받는 GET /me/azit" })
      .toBeGreaterThan(0);
    await expect(editButton(page)).toBeVisible();
    await saveBubble(page, NEW_BUBBLE);
    await expect(page.getByText(NEW_BUBBLE).first()).toBeVisible();
    await startFrames(page, [OLD_BUBBLE, NEW_BUBBLE]);
    const sentBefore = h.sent();
    h.open();
    await expect
      .poll(h.sent, { message: "늦은 응답을 보냄" })
      .toBeGreaterThan(sentBefore);
    await twoFrames(page);
    await twoFrames(page);
    await expect(
      page.getByText(NEW_BUBBLE).first(),
      "저장한 말풍선이 남는다",
    ).toBeVisible();
    const old = (await readFrames(page)).filter((f) =>
      f.has.includes(OLD_BUBBLE),
    );
    expect(old, `저장 뒤 옛 말풍선이 보인 프레임: ${fmtFrames(old)}`).toEqual(
      [],
    );
    // 다른 탭에 갔다 와도 옛 말풍선이 없다
    await goMore(page);
    await goTab(page, "아지트", "/azit");
    await expect(page.getByText(NEW_BUBBLE).first()).toBeVisible();
    expect(
      (await readFrames(page)).filter((f) => f.has.includes(OLD_BUBBLE)),
    ).toEqual([]);
  });
});

// ---------------------------------------------------------------- 다시 받기 실패

const FAILURES = [
  {
    id: "server_error",
    reply: { status: 503, body: { error: "unavailable" } },
  },
  { id: "network_drop", reply: { status: 0, body: null, abort: true } },
] as const;

/** 실패 줄·다시 시도·토스트(상태 알림 글)가 화면에 있는가 */
async function failureMarks(page: Page): Promise<string[]> {
  const out: string[] = [];
  if ((await page.getByRole("button", { name: /다시 시도/ }).count()) > 0)
    out.push("다시 시도 단추");
  for (const t of await page.getByText(/못했어요|연결을 확인/).allInnerTexts())
    out.push(t.trim());
  for (const t of await page.getByRole("status").allInnerTexts())
    if (/\S/.test(t) && !/불러오는\s*중/.test(t))
      out.push(`status: ${t.trim()}`);
  for (const t of await page.getByRole("alert").allInnerTexts())
    if (/\S/.test(t)) out.push(`alert: ${t.trim()}`);
  return out;
}

test.describe("a failed refetch keeps the old list quietly; a 401 refetch goes to log in and drops the list (0-17)", () => {
  for (const s of SCREENS) {
    for (const f of FAILURES) {
      test(`${s.id}_refetch_${f.id}_keeps_the_old_list_with_no_failure_line_or_toast`, async ({
        page,
      }) => {
        const w = await installWorld(page);
        await openFirst(page, s);
        await goMore(page);
        const before = w.api.callsTo(s.key).length;
        w.fail(s.key, { ...f.reply });
        await goTab(page, s.tab, s.path);
        await expect
          .poll(() => w.api.callsTo(s.key).length, { message: "다시 받기" })
          .toBeGreaterThan(before);
        await twoFrames(page);
        await twoFrames(page);
        await expect(s.itemA(page), "옛 목록 그대로").toBeVisible();
        expect(await failureMarks(page), "실패 줄·토스트 없음").toEqual([]);
        expect(await loadingDotGroups(page), "기다림 점 없음").toEqual([]);
      });
    }

    test(`${s.id}_refetch_401_goes_to_log_in_and_the_next_account_never_sees_the_list`, async ({
      page,
    }) => {
      await page.addInitScript(textWatch(A_MARKS));
      const w = await installWorld(page);
      await openFirst(page, s);
      await goMore(page);
      w.fail(s.key, {
        status: 401,
        body: { error: "unauthorized" },
        headers: { "www-authenticate": "Bearer" },
      });
      await tabItem(page, s.tab).click();
      await expect(phoneLogin(page), "로그인으로").toBeVisible();
      w.fail(s.key, null);
      w.acc.who = null;
      await clearSeen(page);
      await logInAsB(page, w.acc);
      await reseedShelf(page);
      // B로 세 탭을 돈다: 앞 계정(A) 목록이 한 프레임도 없다
      for (const x of SCREENS.slice(1)) {
        await goTab(page, x.tab, x.path);
        await twoFrames(page);
      }
      await goTab(page, "다이어리", "/diary");
      await expect(cover(page, B_TITLE)).toBeVisible();
      expect(await seenTexts(page), "앞 계정 목록이 나온 적 없음").toEqual([]);
    });
  }
});
