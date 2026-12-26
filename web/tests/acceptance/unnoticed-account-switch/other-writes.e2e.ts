// "남기기" 말고 다른 저장(#755). 쿠키가 A에서 B로 바뀌었고 이 탭은 모른다(notice_lost).
// 서버가 대상의 주인을 보는 요청(고치기·나만 보기·지우기·시즌 관리)은 404다. 대상이 없거나 "나"인 요청은 B의 것이 된다.
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import {
  PROFILE_PATH,
  sendNickname,
  waitProfileReady,
} from "../face-change/helpers";
import { myAnswerTextBox } from "../flow-01/helpers";
import { privateSheet, saveButton, toPrivateLink } from "../flow-02/helpers";
import {
  createButton,
  linkCard,
  manageRow,
  toStep4,
} from "../flow-04/helpers";
import { commentInput, sendButton } from "../hanmadi/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  Q,
  TITLE,
  YARD,
  openSheet,
  openTabs,
  openYard,
  paper,
  type Tabs,
  type WorldOptions,
} from "../login-change/helpers";
import { chooseDelete, windowConfirm } from "../madang-delete/fixtures";
import { answerCard } from "../flow-03/helpers";
import { recordWrites, switchUnnoticed } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const season: WorldOptions = {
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

async function openMyAnswer(t: Tabs): Promise<void> {
  await openYard(t);
  await (
    await openSheet(t.a)
  )
    .getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true })
    .click();
}

const CHANGES: Record<string, (a: Page) => Promise<void>> = {
  edit: async (a) => {
    await myAnswerTextBox(a).click();
    await expect(paper(a)).toBeEditable();
    await paper(a).fill("앞 계정이 고친 글");
    await saveButton(a).click();
  },
  only_me: async (a) => {
    await toPrivateLink(a).click();
    await privateSheet(a)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
  },
  delete: async (a) => {
    await chooseDelete(a);
    await windowConfirm(a).click();
  },
};

for (const [kind, change] of Object.entries(CHANGES)) {
  test(`${kind}_of_the_previous_account_changes_no_answer_of_either_account`, async ({
    context,
  }) => {
    const t = await openTabs(context, season);
    await openMyAnswer(t);
    const before = structuredClone(t.world.rows);
    const finish = await switchUnnoticed(t, B, "notice_lost");
    await change(t.a);
    await finish();
    expect(t.world.rows).toEqual(before);
  });
}

test("renaming_a_season_of_the_previous_account_changes_nothing", async ({
  context,
}) => {
  const t = await openTabs(context, { ...season, owner: A });
  await t.a.goto(`${YARD}/manage`);
  await manageRow(t.a, "시즌 이름").click();
  const sheet = t.a.getByRole("dialog");
  await sheet.getByRole("textbox").fill("앞 계정이 지은 이름");
  const finish = await switchUnnoticed(t, B, "notice_lost");
  await sheet.getByRole("button", { name: "저장", exact: true }).click();
  await finish();
  expect(t.world.season.title).toBe(TITLE);
});

test("a_comment_of_the_previous_account_is_not_written_as_another_account", async ({
  context,
}) => {
  const t = await openTabs(context, { ...season, revealed: true });
  const row = t.world.rows[0];
  if (!row) throw new Error("친구의 답이 없다");
  const path = `/answers/${row.id}/comments`;
  t.world.api.on(`GET ${path}`, () => ({ status: 200, body: { items: [] } }));
  const writes = recordWrites(t, `POST ${path}`, (body) => ({
    status: 201,
    body: {
      id: "00000000-0000-4000-8000-0000000000c1",
      answer_id: row.id,
      author_nickname: B.nickname,
      author_icon: B.icon,
      created_at: "2026-12-08T10:00:00+09:00",
      body: (body as { body: string }).body,
      is_mine: true,
      is_hidden: null,
    },
  }));
  await openYard(t);
  const sheet = await openSheet(t.a);
  await sheet
    .getByRole("button", { name: `${Q[0]}, 내 답 있음`, exact: true })
    .click();
  await answerCard(t.a, FRIEND.nickname).click();
  await commentInput(t.a, FRIEND.nickname).fill("앞 계정이 쓴 한마디");
  const finish = await switchUnnoticed(t, B, "notice_lost");
  await sendButton(t.a).click();
  await finish();
  expect(writes.map((w) => w.by)).not.toContain(B.id);
});

test("a_nickname_chosen_by_the_previous_account_does_not_rename_another_account", async ({
  context,
}) => {
  const t = await openTabs(context, season);
  const writes = recordWrites(t, "PUT /me/nickname", (body) => ({
    status: 200,
    body: {
      nickname: (body as { nickname: string }).nickname,
      nickname_changeable: false,
    },
  }));
  await t.a.goto(PROFILE_PATH);
  await waitProfileReady(t.a);
  const finish = await switchUnnoticed(t, B, "notice_lost");
  await sendNickname(t.a, "앞계정새이름");
  await finish();
  expect(writes.map((w) => w.by)).not.toContain(B.id);
});

test("a_season_made_by_the_previous_account_does_not_belong_to_another_account", async ({
  context,
}) => {
  const t = await openTabs(context, season);
  const writes = recordWrites(t, "POST /seasons");
  await toStep4(t.a, "앞 계정의 시즌");
  await linkCard(t.a).click();
  await settle(t.a, t.tracker);
  const finish = await switchUnnoticed(t, B, "notice_lost");
  await createButton(t.a).click();
  await finish();
  expect(writes.map((w) => w.by)).not.toContain(B.id);
});
