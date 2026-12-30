// 로그인이 필요한 쓰기마다 "그 화면에서 누르기 직전"까지 가는 길(#755). 줄마다 login-change-754.md "화면마다 가는 곳" 표의 한 줄이다.
// 화면마다 이미 있는 가짜 API를 쓴다. 거절 규칙은 그 가짜들이 함께 쓰는 ../x-account.ts에 있다.
import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { COPY as BUBBLE } from "../azit-bubble/copy";
import * as bubble from "../azit-bubble/world";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import * as ask from "../contribute-737/helpers";
import * as diary from "../diary/helpers";
import {
  confirmFace,
  gotoProfileEdit,
  sendNickname,
  startFaceChoosing,
} from "../face-change/helpers";
import {
  myAnswerTextBox,
  nicknameConfirm,
  nicknameField,
} from "../flow-01/helpers";
import {
  leaveAgainLink,
  privateSheet,
  saveButton,
  toPrivateLink,
} from "../flow-02/helpers";
import { q as question } from "../flow-03/fake-api";
import { openQuestionFlip } from "../flow-03-flip/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { installApi, q as make, type SeedSeason } from "../flow-04/fake-api";
import {
  closeSeason,
  createButton,
  deleteSeason,
  linkCard,
  manageRow,
  otpField,
  ownerRow,
  phoneField,
  phoneLogin,
  requestCode,
  reopenSeason,
  setDateTime,
  startWithName,
  toStep4,
  zoneAddRow,
} from "../flow-04/helpers";
import * as flip from "../hanmadi/helpers";
import { C, withMineOnGaram, onMyAnswer } from "../hanmadi/scenarios";
import {
  A,
  B,
  FRIEND,
  HOST,
  Q,
  endSessionOnServer,
  loginHere,
  newcomer,
  openSheet,
  openTabs,
  openYard,
  paper,
  skipKeepsake,
  write,
  writeAndAskLogin,
  leaveButton,
  type Tabs,
  type WorldOptions,
} from "../login-change/helpers";
import { chooseDelete, windowConfirm } from "../madang-delete/fixtures";
import {
  C_MINE,
  C_NEW,
  answers,
  commentAt,
  openCard,
  openList,
  pageInput,
  pageItems,
  pageSend,
  twoOn,
} from "../season-view/helpers";

/** 가짜 서버의 세션. 어느 가짜든 이 둘을 가진다 */
export interface Session {
  loggedIn: boolean;
  readonly userId: string;
}

export interface Ready {
  page: Page;
  session: Session;
  /** 저장을 누른다. 요청이 하나 나간다 */
  press: () => Promise<void>;
  /** 쿠키가 다른 계정의 것이 된다. 이 탭은 모른다 */
  switchAccount: () => void;
  /** 서버에서 이 브라우저의 세션이 끝난다. 이 탭은 모른다 */
  endSession: () => void;
}

export interface Row {
  /** 쓰기의 이름 "METHOD 계약 경로" */
  key: string;
  /** 누른 곳. key와 함께 시험 이름이 된다 */
  id: string;
  lands: "seasons" | "yard";
  /** 앞 계정이 적은 글. 거절 뒤 화면과 저장에 없어야 한다 */
  typed?: string;
  /** 연출 본 기록만 거짓이다(사람이 저장을 누르지 않았다) */
  toast?: false;
  open: (page: Page, context: BrowserContext) => Promise<Ready>;
}

/** 다른 계정의 id. 가짜가 만든 id와 겹치지 않는다 */
export const OTHER_ID = B.id;

interface OneTabApi extends Session {
  on(key: string, fn: () => { status: number; body: unknown }): unknown;
}

/** 한 탭짜리 가짜: 다른 계정은 닉네임이 있고 시즌이 없다 */
function ready(
  page: Page,
  api: object,
  press: () => Promise<void>,
  session: object = api,
): Ready {
  const s = session as Session;
  return {
    page,
    session: s,
    press,
    endSession: () => {
      s.loggedIn = false;
    },
    switchAccount: () => {
      s.loggedIn = true;
      for (const x of new Set([api, session]))
        Object.defineProperty(x, "userId", { value: OTHER_ID });
      if ("nickname" in api) Object.assign(api, { nickname: B.nickname });
      if ("owned" in api) (api.owned as unknown[]).splice(0);
      (api as OneTabApi).on("GET /seasons", () =>
        s.loggedIn
          ? { status: 200, body: { seasons: [], next_cursor: null } }
          : { status: 401, body: { error: "unauthorized" } },
      );
    },
  };
}

// ----- 마당: ../login-change의 World -----

export const season: WorldOptions = {
  loggedIn: A,
  owner: HOST,
  answers: [
    { q: 0, by: FRIEND, body: "친구가 남긴 답" },
    { q: 0, by: A, body: "앞 계정이 남긴 답" },
    { q: 1, by: A, body: "앞 계정의 다른 답" },
    { q: 2, by: B, body: "다른 계정이 남긴 답" },
  ],
  seen: [A, B],
};

export const inYard = (t: Tabs, press: () => Promise<void>): Ready => ({
  page: t.a,
  session: t.world.api,
  press,
  switchAccount: () => t.world.become(B),
  endSession: () => endSessionOnServer(t),
});

async function myAnswer(
  context: BrowserContext,
  isPrivate = false,
): Promise<Tabs> {
  const t = await openTabs(context, season);
  const mine = t.world.rows[1];
  if (!mine) throw new Error("내 답이 없다");
  mine.isPrivate = isPrivate;
  await openYard(t);
  await skipKeepsake(t.a);
  const name = isPrivate ? "나만 보는 내 답 보기" : "내 답 보기";
  await (
    await openSheet(t.a)
  )
    .getByRole("button", { name: `${Q[0]}, ${name}`, exact: true })
    .click();
  return t;
}

const NEW_ANSWER = "앞 계정이 쓴 새 답이다";
const EDITED = "앞 계정이 고친 글이다";
const COMMENT = "앞 계정이 쓴 한마디다";
const QUESTION = "앞 계정이 지은 질문은 무엇일까?";
const NAME = "앞계정새이름";

const PATCH_ANSWER = "PATCH /answers/{answer_id}";
const DELETE_ANSWER = "DELETE /answers/{answer_id}";
const POST_COMMENT = "POST /answers/{answer_id}/comments";
const DELETE_COMMENT = "DELETE /comments/{comment_id}";
const PATCH_COMMENT = "PATCH /comments/{comment_id}";
const ASK = "/invites/{code}/questions";
const ASKED = "/invites/{code}/questions/{question_id}";
const SEASON = "/seasons/{season_id}";

const yardRows: Row[] = [
  {
    key: "POST /invites/{code}/answers",
    id: "yard_new_answer",
    lands: "yard",
    typed: NEW_ANSWER,
    open: async (_page, context) => {
      const t = await openTabs(context, {
        ...season,
        answers: season.answers?.filter((x) => x.q !== 1) ?? [],
      });
      await openYard(t);
      await skipKeepsake(t.a);
      await write(t.a, 1, NEW_ANSWER);
      return inYard(t, () => leaveButton(t.a).click());
    },
  },
  {
    key: PATCH_ANSWER,
    id: "yard_edit",
    lands: "yard",
    typed: EDITED,
    open: async (_page, context) => {
      const t = await myAnswer(context);
      await myAnswerTextBox(t.a).click();
      await expect(paper(t.a)).toBeEditable();
      await paper(t.a).fill(EDITED);
      return inYard(t, () => saveButton(t.a).click());
    },
  },
  {
    key: PATCH_ANSWER,
    id: "yard_only_me",
    lands: "yard",
    open: async (_page, context) => {
      const t = await myAnswer(context);
      await toPrivateLink(t.a).click();
      return inYard(t, () =>
        privateSheet(t.a)
          .getByRole("button", { name: "나만 보기", exact: true })
          .click(),
      );
    },
  },
  {
    key: PATCH_ANSWER,
    id: "yard_leave_again",
    lands: "yard",
    open: async (_page, context) => {
      const t = await myAnswer(context, true);
      return inYard(t, () => leaveAgainLink(t.a).click());
    },
  },
  {
    key: DELETE_ANSWER,
    id: "yard_delete",
    lands: "yard",
    open: async (_page, context) => {
      const t = await myAnswer(context);
      await chooseDelete(t.a);
      return inYard(t, () => windowConfirm(t.a).click());
    },
  },
  {
    key: "POST /invites/{code}/reveal-seen",
    id: "yard_reveal_seen",
    lands: "yard",
    toast: false,
    open: async (_page, context) => {
      const t = await openTabs(context, {
        ...season,
        revealed: true,
        seen: [B],
      });
      await t.a.goto("/more");
      await skipKeepsake(t.a);
      // 본 기록은 연출이 열릴 때 나갈 수도, 끝날 때 나갈 수도 있다. 그래서 마당을 여는 것부터 누름으로 본다
      const gate = t.world.hold("GET /invites/{code}/summary");
      await t.a.goto("/i/7K3M-Q9TD");
      await expect.poll(() => gate.count()).toBeGreaterThan(0);
      return inYard(t, async () => {
        gate.release();
        await skipButton(t.a)
          .click({ timeout: 5_000 })
          .catch(() => undefined);
      });
    },
  },
  {
    key: "POST /me/profile",
    id: "yard_first_profile",
    lands: "yard",
    typed: NAME,
    open: async (_page, context) => {
      const t = await newcomerInYard(context);
      await nicknameField(t.a).fill(NAME);
      return inYard(t, () => nicknameConfirm(t.a).click());
    },
  },
  {
    key: POST_COMMENT,
    id: "yard_comment",
    lands: "yard",
    typed: COMMENT,
    open: async (page) => {
      const { api } = await flip.installHanmadi(page, withMineOnGaram());
      await openQuestionFlip(page, question(0), "가람");
      await flip.commentInput(page, "가람").fill(COMMENT);
      return ready(page, api, () => flip.sendButton(page).click());
    },
  },
  {
    key: DELETE_COMMENT,
    id: "yard_comment_delete",
    lands: "yard",
    open: async (page) => {
      const { api } = await flip.installHanmadi(page, withMineOnGaram());
      await openQuestionFlip(page, question(0), "가람");
      await flip.deleteIn(flip.commentItem(page, C.meOnGaram)).click();
      return ready(page, api, () => flip.confirmDelete(page).click());
    },
  },
  {
    key: PATCH_COMMENT,
    id: "yard_comment_hide",
    lands: "yard",
    open: async (page) => {
      const { api } = await flip.installHanmadi(page, onMyAnswer());
      await openQuestionFlip(page, question(0), "털실");
      const item = flip.commentItem(page, C.garamOnMe);
      await expect(flip.hideIn(item)).toBeVisible();
      return ready(page, api, () => flip.hideIn(item).click());
    },
  },
  {
    key: `POST ${ASK}`,
    id: "yard_question_add",
    lands: "yard",
    typed: QUESTION,
    open: async (page) => {
      const { api } = await ask.install(page);
      await ask.openList(page);
      await ask.openAdd(page, "present");
      await ask.field(page).fill(QUESTION);
      return ready(page, api, () =>
        ask.button(ask.list(page), "추가하기").click(),
      );
    },
  },
  {
    key: `PATCH ${ASKED}`,
    id: "yard_question_edit",
    lands: "yard",
    typed: QUESTION,
    open: async (page) => {
      const { api } = await ask.install(page);
      await ask.openList(page);
      await ask.myRow(page, ask.MINE).click();
      await ask.field(page).fill(QUESTION);
      return ready(page, api, () => ask.button(ask.list(page), "저장").click());
    },
  },
  {
    key: `DELETE ${ASKED}`,
    id: "yard_question_delete",
    lands: "yard",
    open: async (page) => {
      const { api } = await ask.install(page);
      await ask.openList(page);
      await ask.myRow(page, ask.MINE).click();
      await ask.button(ask.list(page), "지우기").click();
      const sheet = ask.sheetNamed(page, ask.DELETE_TITLE);
      return ready(page, api, () => ask.button(sheet, "지우기").click());
    },
  },
];

/** 로그인하지 않고 답을 쓴 뒤 새 계정으로 로그인해 마당의 닉네임 짓기까지. 그 답은 주인이 없다 */
export const UNOWNED = "로그인하지 않고 쓴 답이다";
async function newcomerInYard(context: BrowserContext): Promise<Tabs> {
  const t = await openTabs(context, { ...season, loggedIn: null });
  await openYard(t);
  await writeAndAskLogin(t.a, 1, UNOWNED);
  await loginHere(t, newcomer(t));
  await expect(nicknameField(t.a)).toBeVisible();
  await expect(nicknameConfirm(t.a)).toBeVisible();
  return t;
}

// ----- 다이어리 -----

const inDiary = (
  key: string,
  id: string,
  typed: string | undefined,
  go: (page: Page) => Promise<Locator>,
): Row => ({
  key,
  id,
  lands: "seasons",
  ...(typed === undefined ? {} : { typed }),
  open: async (page) => {
    const api = await diary.openDiary(page, { seasons: [diary.yearEnd()] });
    const last = await go(page);
    return ready(page, api, () => last.click());
  },
});

const diaryRows: Row[] = [
  inDiary(PATCH_ANSWER, "diary_edit", EDITED, async (page) => {
    await diary.chooseAction(page, diary.Q1, diary.ROW_EDIT);
    await expect(diary.paper(page)).toBeEditable();
    await diary.paper(page).fill(EDITED);
    return diary.saveButton(page).or(diary.leaveButton(page));
  }),
  inDiary(PATCH_ANSWER, "diary_only_me", undefined, async (page) => {
    await diary.chooseAction(page, diary.Q1, diary.ROW_PRIVATE);
    return diary
      .privateSheet(page)
      .getByRole("button", { name: diary.PRIVATE_CONFIRM, exact: true });
  }),
  inDiary(PATCH_ANSWER, "diary_leave_again", undefined, async (page) =>
    diary.menuRow(
      await diary.openActions(page, diary.Q3),
      diary.ROW_LEAVE_AGAIN,
    ),
  ),
  inDiary(DELETE_ANSWER, "diary_delete", undefined, async (page) => {
    await diary.chooseAction(page, diary.Q1, diary.ROW_DELETE);
    return diary
      .deleteSheet(page)
      .getByRole("button", { name: diary.DELETE_CONFIRM, exact: true });
  }),
];

// ----- 남의 아지트와 다이어리의 한마디 -----

const onPage = (
  key: string,
  id: string,
  screen: "azit" | "diary",
  o: { typed?: string; seed?: "mine" | "others" },
  go: (
    page: Page,
    opened: Awaited<ReturnType<typeof openList>>,
  ) => Promise<Locator>,
): Row => ({
  key,
  id,
  lands: "seasons",
  ...(o.typed === undefined ? {} : { typed: o.typed }),
  open: async (page) => {
    const opened = await openList(page, screen, {
      answers: answers(2),
      comments:
        o.seed === "mine"
          ? [
              {
                on: 0,
                by: "털실",
                body: C_MINE,
                at: commentAt(screen, 0),
              },
            ]
          : twoOn(screen, 0),
    });
    await openCard(page, opened.questions[0] ?? "");
    const last = await go(page, opened);
    const api = opened.azit ?? opened.diary;
    if (!api) throw new Error("가짜 API가 없다");
    return ready(page, api, () => last.click());
  },
});

const commentRows: Row[] = (["azit", "diary"] as const).flatMap((screen) => [
  onPage(
    POST_COMMENT,
    `${screen}_comment`,
    screen,
    { typed: COMMENT },
    async (page, opened) => {
      await pageInput(page, opened).fill(COMMENT);
      return pageSend(page);
    },
  ),
  onPage(
    DELETE_COMMENT,
    `${screen}_comment_delete`,
    screen,
    { seed: "mine" },
    async (page) => {
      await pageItems(page)
        .filter({ hasText: C_MINE })
        .getByRole("button", { name: /지우기/ })
        .click();
      return page
        .getByRole("dialog")
        .last()
        .getByRole("button", { name: "지우기", exact: true });
    },
  ),
]);
commentRows.push(
  onPage(PATCH_COMMENT, "diary_comment_hide", "diary", {}, (page) =>
    Promise.resolve(
      pageItems(page)
        .filter({ hasText: C_NEW })
        .getByRole("button", { name: /숨기기/ }),
    ),
  ),
);

// ----- 프로필 수정, 처음 짓기 -----

const profileRows: Row[] = [
  {
    key: "PUT /me/nickname",
    id: "profile_nickname",
    lands: "seasons",
    typed: NAME,
    open: async (page) => {
      const api = await gotoProfileEdit(page);
      return ready(page, api, () => sendNickname(page, NAME));
    },
  },
  {
    key: "PUT /me/icon",
    id: "profile_face",
    lands: "seasons",
    open: async (page) => {
      const api = await gotoProfileEdit(page);
      await startFaceChoosing(page);
      return ready(page, api, () => confirmFace(page));
    },
  },
  {
    key: "POST /me/icon-candidates",
    id: "profile_face_candidates",
    lands: "seasons",
    open: async (page) => {
      const api = await gotoProfileEdit(page);
      // 얼굴 고르기를 열면 후보를 받는다
      return ready(page, api, () =>
        page.getByRole("button", { name: "얼굴 바꾸기", exact: true }).click(),
      );
    },
  },
  {
    key: "POST /me/nickname-suggestions",
    id: "profile_nickname_suggestions",
    lands: "seasons",
    typed: "구름",
    open: async (page) => {
      const api = await gotoProfileEdit(page, {
        othersHeld: ["구름"],
        suggestions: [["포근한 구름"]],
      });
      // 이미 있는 닉네임이라 거절된 바로 뒤에 제안을 받는다. 그 사이에 계정이 바뀐다
      const r = ready(page, api, () => sendNickname(page, "구름"));
      let switched = false;
      api.on("PUT /me/nickname", (call, a) => {
        const reply = a.defaultReply(call);
        if (switched) r.switchAccount();
        return reply;
      });
      return { ...r, switchAccount: () => (switched = true) };
    },
  },
  {
    key: "POST /me/profile",
    id: "create_first_profile",
    lands: "seasons",
    typed: NAME,
    open: async (page) => {
      const api = await installApi(page, { loggedIn: false }, { clock: false });
      await page.goto("/seasons/new");
      await phoneLogin(page).click();
      await phoneField(page).fill("01012345678");
      await requestCode(page).click();
      await otpField(page).fill("123456");
      await expect(nicknameField(page)).toBeVisible();
      await nicknameField(page).fill(NAME);
      return ready(page, api, () => startWithName(page).click());
    },
  },
];

// ----- 시즌 만들기와 관리 -----

const manage = (
  key: string,
  id: string,
  seed: SeedSeason,
  go: (page: Page) => Promise<Locator>,
  typed?: string,
): Row => ({
  key,
  id,
  lands: "seasons",
  ...(typed === undefined ? {} : { typed }),
  open: async (page) => {
    const api = await installApi(page, { loggedIn: true, seasons: [seed] });
    await page.goto(`/i/${api.season.invite_code}/manage`);
    await expect(
      page.getByRole("heading", { name: "시즌 관리" }),
    ).toBeVisible();
    const last = await go(page);
    return ready(page, api, () => last.click());
  },
});
const inDialog = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });
const others = { others: ["귤껍질"] };
const LONE = "아직 답이 없는 질문은?";
const lone: SeedSeason = {
  questions: [make(LONE, "present"), make("다른 질문은?", "past")],
};

const seasonRows: Row[] = [
  {
    key: "POST /seasons",
    id: "create_season",
    lands: "seasons",
    typed: "앞 계정의 시즌",
    open: async (page) => {
      const api = await installApi(page, { loggedIn: true });
      await toStep4(page, "앞 계정의 시즌");
      await linkCard(page).click();
      return ready(page, api, () => createButton(page).click());
    },
  },
  manage(
    `PATCH ${SEASON}`,
    "manage_title",
    {},
    async (page) => {
      await manageRow(page, "시즌 이름").click();
      await page
        .getByRole("dialog")
        .getByRole("textbox")
        .fill("앞 계정이 지은 이름");
      return inDialog(page, "저장");
    },
    "앞 계정이 지은 이름",
  ),
  manage(`PUT ${SEASON}/reveal-at`, "manage_reveal", {}, async (page) => {
    await manageRow(page, "공개일").click();
    await setDateTime(page.getByRole("dialog"), "2026-12-27", "19:00");
    return inDialog(page, "저장");
  }),
  manage(`PUT ${SEASON}/visibility`, "manage_who", {}, async (page) => {
    await manageRow(page, "누가").click();
    await page
      .getByRole("dialog")
      .getByRole("radio", { name: /^나만/ })
      .click();
    return inDialog(page, "저장");
  }),
  manage(
    `PUT ${SEASON}/contribute-closes-at`,
    "manage_deadline",
    {},
    async (page) => {
      await page.getByRole("button", { name: /^\s*질문 추가하기/ }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("radio", { name: /^날짜 정하기/ }).click();
      await setDateTime(sheet, "2026-12-24", "19:00");
      return inDialog(page, "저장");
    },
  ),
  manage(
    `PUT ${SEASON}/past-season-at`,
    "manage_past_season",
    {},
    async (page) => {
      await page.getByRole("button", { name: /^답 받는 기간/ }).click();
      await setDateTime(page.getByRole("dialog"), "2027-01-20", "19:00");
      return inDialog(page, "저장");
    },
  ),
  manage(
    `POST ${SEASON}/questions`,
    "manage_question_add",
    {},
    async (page) => {
      await manageRow(page, "질문").click();
      await zoneAddRow(page, "오늘").click();
      await page.locator("textarea").fill(QUESTION);
      return page.getByRole("button", { name: "추가하기", exact: true });
    },
    QUESTION,
  ),
  manage(
    `PATCH ${SEASON}/questions/{question_id}`,
    "manage_question_edit",
    lone,
    async (page) => {
      await manageRow(page, "질문").click();
      await ownerRow(page, LONE).click();
      await page
        .locator("textarea:not([readonly]):not([disabled])")
        .fill(QUESTION);
      return page.getByRole("button", { name: "저장", exact: true });
    },
    QUESTION,
  ),
  manage(
    `DELETE ${SEASON}/questions/{question_id}`,
    "manage_question_delete",
    lone,
    async (page) => {
      await manageRow(page, "질문").click();
      await ownerRow(page, LONE).click();
      await page.getByRole("button", { name: "지우기", exact: true }).click();
      return page
        .getByRole("dialog")
        .or(page.getByRole("alertdialog"))
        .getByRole("button", { name: "지우기", exact: true });
    },
  ),
  manage(`POST ${SEASON}/close`, "manage_close", others, async (page) => {
    await closeSeason(page).click();
    return page
      .getByRole("dialog")
      .getByRole("button", { name: "답 받기 멈추기", exact: true });
  }),
  manage(
    `POST ${SEASON}/reopen`,
    "manage_reopen",
    { ...others, closed: true },
    async (page) => {
      await reopenSeason(page).click();
      return inDialog(page, "답 다시 받기");
    },
  ),
  manage(`DELETE ${SEASON}`, "manage_delete", {}, async (page) => {
    await deleteSeason(page).click();
    return inDialog(page, "지우기");
  }),
];

// ----- 말풍선, 계정 삭제 -----

const PREVIEW = {
  answer_count: 3,
  seasons_to_delete: [],
  seasons_to_keep: [],
};
export const getCode = (p: Page) =>
  p.getByRole("button", { name: /^인증번호 받기/ });

const restRows: Row[] = [
  {
    key: "PUT /me/azit/bubbles",
    id: "azit_bubbles",
    lands: "seasons",
    typed: "앞 계정의 말풍선",
    open: async (page, context) => {
      await useNormalBubbleEdition(context);
      const { api } = await bubble.openMine(page, { bubbles: ["전 말풍선"] });
      await bubble.editButton(page).click();
      const s = bubble.sheet(page);
      await bubble.field(s, 0).fill("앞 계정의 말풍선");
      await expect(s).toHaveAccessibleName(BUBBLE.sheetTitle);
      return ready(page, api, () => bubble.saveButton(s).click());
    },
  },
  {
    key: "POST /me/delete/otp",
    id: "delete_send_code",
    lands: "seasons",
    open: async (page) => {
      const api = await installApi(
        page,
        { loggedIn: true, deletePreview: PREVIEW },
        { clock: false },
      );
      await page.goto("/more/delete");
      await expect(getCode(page)).toBeVisible();
      return ready(page, api, () => getCode(page).click());
    },
  },
  {
    key: "POST /me/delete",
    id: "delete_confirm",
    lands: "seasons",
    open: async (page) => {
      const api = await installApi(
        page,
        { loggedIn: true, deletePreview: PREVIEW },
        { clock: false },
      );
      await page.goto("/more/delete");
      await getCode(page).click();
      await expect(otpField(page)).toBeVisible();
      return ready(page, api, () => otpField(page).fill("123456"));
    },
  },
];

export const ROWS: readonly Row[] = [
  ...yardRows,
  ...diaryRows,
  ...commentRows,
  ...profileRows,
  ...seasonRows,
  ...restRows,
];
