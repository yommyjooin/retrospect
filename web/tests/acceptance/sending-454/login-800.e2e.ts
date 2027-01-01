// 마당의 로그인 후속 셋(#800). 1: login-change-754.md "7·8의 '모두 닫힌다'에는 질문 목록 화면도 든다".
// 2·3: 03-answer.md "planner 판단: 고치기 중 `401`과 계정"의 내 답 읽기에서 누른 "나만 보기"·"다시 남기기" 줄과 그 아래 포커스 줄.
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { listHeading } from "../contribute-737/helpers";
import { q, type FakeApi as BeforeApi } from "../flow-02/fake-api";
import { questionSheet } from "../flow-02/helpers";
import { BODY, q as qAfter } from "../flow-03/fake-api";
import { readSheet } from "../flow-03/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  SUMMARY,
  backArrow,
  loginElsewhere,
  logoutElsewhere,
  openMore,
  openSheet,
  openTabs,
  openYard,
  tree,
  yardSheet,
} from "../login-change/helpers";
import {
  browserBack,
  mineRow,
  privateConfirmSheet,
  privateMineRow,
  replaceSheet,
  toastExactly,
} from "../my-answer/helpers";
import {
  addAccounts,
  closeLoginSheet,
  expectLoginSheet,
  loginDialog,
  phoneLoginInSheet,
  type CloseLogin,
} from "../my-answer/session";
import {
  MEMBER_WITH_PRIVATE,
  SHARE_AGAIN,
  installYard,
  openMine,
} from "../past-season-yard-293/helpers";
import {
  AGAIN,
  TO_PRIVATE,
  letFramesPass,
  pressable,
  startPrivateRead,
  startRead,
  wireAnswers,
  writer,
  type Wire,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

// --- 1 ---

for (const close of ["close_button", "browser_back"] as const)
  test(`question_list_and_its_sheet_close_for_another_account_and_the_next_sheet_closes_at_once_by_${close}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      answers: [
        { q: 0, by: FRIEND, body: "친구가 남긴 답" },
        { q: 0, by: A, body: "전에 남긴 내 답" },
      ],
      seen: [A, B],
    });
    // 이 가짜 서버는 보태기를 모른다. 참여자의 요약에만 보탤 수 있음을 더한다(answers 계약 #737)
    const usual = t.world.api.overrides.get(SUMMARY);
    t.world.api.on(SUMMARY, async (call, api) => {
      const reply = await usual?.(call, api);
      const viewer = (reply?.body as { viewer?: Record<string, unknown> })
        ?.viewer;
      if (viewer?.["is_participant"] === true)
        Object.assign(viewer, {
          can_contribute: true,
          contribute_closes_at: t.world.season.reveal_at,
        });
      return reply;
    });
    await openMore(t);
    await t.a.bringToFront();
    await openYard(t);
    await (
      await openSheet(t.a)
    )
      .getByRole("button", { name: "질문 추가하기", exact: true })
      .click();
    await expect(listHeading(t.a)).toBeVisible();
    await logoutElsewhere(t);
    await expect(backArrow(t.a)).toHaveCount(0);
    await loginElsewhere(t, B);
    await expect(backArrow(t.a)).toHaveCount(1);
    await settle(t.a, t.tracker);
    await expect(listHeading(t.a)).toHaveCount(0);
    await expect(t.a.getByRole("dialog")).toHaveCount(0);
    await expect(tree(t.a)).toBeVisible();

    await openSheet(t.a);
    if (close === "browser_back") await browserBack(t.a);
    else
      await yardSheet(t.a)
        .getByRole("button", { name: "닫기", exact: true })
        .click();
    await expect(yardSheet(t.a)).toHaveCount(0);
    await expect(listHeading(t.a)).toHaveCount(0);
    await letFramesPass(t.a);
    await expect(t.a.getByRole("dialog")).toHaveCount(0);
    await expect(tree(t.a)).toBeVisible();
  });

// --- 2·3 ---

interface Case {
  id: string;
  /** 처음 누른 아래 줄 링크 */
  link: string;
  isPrivate: boolean;
  done: string | null;
  start: (page: Page) => Promise<{ cut: () => void }>;
  /** 닫힌 뒤 남는 연 시트와 바뀐 줄 */
  after: (page: Page) => Promise<void>;
}

const before = (start: (p: Page) => Promise<BeforeApi>) => async (p: Page) => {
  const api = await start(p);
  return { cut: () => addAccounts(api).cut() };
};
const later =
  (stage: "revealed" | "past", which: "visible" | "private") =>
  async (p: Page) => {
    const api = await installYard(p, {
      stage,
      ...(which === "private" ? MEMBER_WITH_PRIVATE : {}),
    });
    if (which === "private") await openMine(p, qAfter(1), BODY.meQ1);
    else await openMine(p, qAfter(0), BODY.meQ0);
    return {
      cut: () => {
        api.loggedIn = false;
      },
    };
  };
const onReadSheet = async (p: Page) => expect(readSheet(p)).toBeVisible();

const CASES: Case[] = [
  {
    id: "make_private_before_reveal",
    link: "나만 보기로 바꾸기",
    isPrivate: true,
    done: TO_PRIVATE.done,
    start: before(startRead),
    after: async (p) => {
      await expect(questionSheet(p)).toBeVisible();
      await expect(privateMineRow(p, q(0))).toBeVisible();
    },
  },
  {
    id: "leave_again_before_reveal",
    link: "다시 남기기",
    isPrivate: false,
    done: AGAIN.done,
    start: before(startPrivateRead),
    after: async (p) => {
      await expect(questionSheet(p)).toBeVisible();
      await expect(mineRow(p, q(0))).toBeVisible();
    },
  },
  {
    id: "make_private_after_reveal",
    link: "나만 보기로 바꾸기",
    isPrivate: true,
    done: TO_PRIVATE.done,
    start: later("revealed", "visible"),
    after: onReadSheet,
  },
  {
    id: "leave_again_after_reveal",
    link: "다시 남기기",
    isPrivate: false,
    done: AGAIN.done,
    start: later("revealed", "private"),
    after: onReadSheet,
  },
  {
    id: "make_private_past_season",
    link: "나만 보기로 바꾸기",
    isPrivate: true,
    done: TO_PRIVATE.done,
    start: later("past", "visible"),
    after: onReadSheet,
  },
  {
    id: "show_again_past_season",
    link: SHARE_AGAIN,
    isPrivate: false,
    // 지난 시즌에서 다시 보인 뒤의 토스트 글은 명세에 없다(../past-season-yard-293/README.md)
    done: null,
    start: later("past", "private"),
    after: onReadSheet,
  },
];

/** 누른 요청이 401을 받아 로그인 시트가 열렸다 */
async function meets401(page: Page, c: Case): Promise<Wire> {
  const { cut } = await c.start(page);
  const wire = await wireAnswers(page);
  cut();
  await pressable(writer(page), c.link).click();
  if (c.isPrivate)
    await pressable(privateConfirmSheet(page), "나만 보기").click();
  await expectLoginSheet(page);
  expect(wire.sent).toHaveLength(1);
  return wire;
}

for (const c of CASES) {
  test(`${c.id}_401_then_the_same_account_sends_once_more_without_asking_again`, async ({
    page,
  }) => {
    const wire = await meets401(page, c);
    await phoneLoginInSheet(page);
    await expect.poll(() => wire.sent.length).toBe(2);
    if (c.done !== null) await expect(toastExactly(page, c.done)).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(loginDialog(page)).toHaveCount(0);
    await expect(privateConfirmSheet(page)).toHaveCount(0);
    await expect(replaceSheet(page)).toHaveCount(0);
    await c.after(page);
    await letFramesPass(page);
    expect(wire.sent).toHaveLength(2);
    for (const x of wire.sent)
      expect(x).toMatchObject({
        method: "PATCH",
        body: { is_private: c.isPrivate },
      });
  });

  for (const how of ["close_button", "esc", "back"] as CloseLogin[])
    test(`${c.id}_401_closing_the_login_by_${how}_stays_reading_with_focus_on_the_pressed_link`, async ({
      page,
    }) => {
      const wire = await meets401(page, c);
      await closeLoginSheet(page, how);
      await expect(writer(page)).toBeVisible();
      await expect(privateConfirmSheet(page)).toHaveCount(0);
      await expect(pressable(writer(page), c.link)).toBeFocused();
      await letFramesPass(page);
      await expect(pressable(writer(page), c.link)).toBeFocused();
      await expect(privateConfirmSheet(page)).toHaveCount(0);
      expect(wire.sent).toHaveLength(1);
    });
}
