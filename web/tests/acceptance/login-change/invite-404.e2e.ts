// 초대 조회가 404일 때의 마당(#754 "초대 조회가 404일 때" 표, 문장 20). 혼자 시즌인지는 내 시즌 목록으로만 정한다.
import { expect, test } from "@playwright/test";
import type { Reply } from "../flow-04/fake-api";
import { settle } from "../auth-late-check/helpers";
import {
  A,
  FRIEND,
  HOST,
  INVITE,
  SEASONS,
  SUMMARY,
  TITLE_OR_QUESTION,
  YARD,
  SEND,
  entries,
  expectLinkError,
  linkError,
  manage,
  openSheet,
  openTabs,
  people,
  tree,
  watch,
  type Tabs,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NOT_FOUND: Reply = { status: 404, body: { error: "not_found" } };
const friend = { q: 0, by: FRIEND, body: "눈사람을 만든 날" };
const mine = { q: 0, by: A, body: "예전에 남긴 답" };
const ENTRY = { "초대 입구": SEND };

/** 내 시즌 목록이 두 쪽이다. 이 시즌은 둘째 쪽에 있다(첫 쪽은 다른 시즌) */
function onSecondPage({ world }: Tabs): void {
  world.api.on(SEASONS, (call) => {
    if (world.account === null) return undefined;
    const list = world.listed(world.account);
    if (new URL(call.url).searchParams.get("cursor") === "page-2")
      return { status: 200, body: { seasons: list, next_cursor: null } };
    const other = {
      ...(world.api.ownedSeasonItem(world.season) as object),
      id: "00000000-0000-4000-8000-0000000000ff",
      invite_code: "AAAA-BBBB",
      title: "다른 시즌",
      visibility: "link",
    };
    return { status: 200, body: { seasons: [other], next_cursor: "page-2" } };
  });
}

async function openIt({ a, tracker }: Tabs): Promise<void> {
  await a.goto(YARD);
  await settle(a, tracker);
}

for (const page of ["first_page", "second_page"] as const) {
  test(`s20_invite_404_and_my_list_says_link_is_a_link_season_with_the_invite_entry__${page}`, async ({
    context,
  }) => {
    const t = await openTabs(context, { loggedIn: A, answers: [friend, mine] });
    t.world.special.set(INVITE, () => NOT_FOUND);
    if (page === "second_page") onSecondPage(t);
    await openIt(t);
    await expect(tree(t.a)).toBeVisible();
    await expect(manage(t.a)).toBeVisible();
    await expect(entries(t.a)).toHaveCount(1);
    await entries(t.a).click();
    await expect(t.a.getByRole("dialog", { name: SEND })).toBeVisible();
  });

  test(`s20_invite_404_and_my_list_says_private_has_no_invite_entry__${page}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      visibility: "private",
      answers: [mine],
    });
    if (page === "second_page") onSecondPage(t);
    const seen = await watch(t.a, ENTRY, { fromStart: true });
    await openIt(t);
    await expect(tree(t.a)).toBeVisible();
    await expect(manage(t.a)).toBeVisible();
    await people(await openSheet(t.a));
    await settle(t.a, t.tracker);
    expect(seen()).toEqual([]);
  });
}

test("s20_invite_404_and_not_in_my_list_is_the_link_error", async ({
  context,
}) => {
  const t = await openTabs(context, {
    loggedIn: A,
    owner: HOST,
    answers: [friend],
  });
  t.world.special.set(INVITE, () => NOT_FOUND);
  const seen = await watch(
    t.a,
    { "시즌 이름·질문": TITLE_OR_QUESTION },
    { fromStart: true },
  );
  await openIt(t);
  await expectLinkError(t);
  expect(seen()).toEqual([]);
});

// 표의 나머지 줄(문장에는 없다)

test("table_invite_404_logged_out_is_the_link_error", async ({ context }) => {
  const t = await openTabs(context, { visibility: "private", answers: [mine] });
  await openIt(t);
  await expectLinkError(t);
});

for (const summary of [200, 404] as const) {
  test(`table_invite_404_and_joined_in_my_list_follows_the_summary_${summary}`, async ({
    context,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: HOST,
      answers: [friend, mine],
    });
    t.world.special.set(INVITE, () => NOT_FOUND);
    if (summary === 404) t.world.special.set(SUMMARY, () => NOT_FOUND);
    await openIt(t);
    if (summary === 404) {
      await expectLinkError(t);
      return;
    }
    await expect(tree(t.a)).toBeVisible();
    await expect(entries(t.a)).toHaveCount(1);
    await expect(manage(t.a)).toHaveCount(0);
  });
}

test("table_invite_404_and_my_list_failed_is_the_connection_screen", async ({
  context,
}) => {
  const t = await openTabs(context, {
    loggedIn: A,
    visibility: "private",
    answers: [mine],
  });
  t.world.special.set(SEASONS, () => ({
    status: 503,
    body: { error: "unavailable" },
  }));
  await openIt(t);
  await expect(
    t.a.getByText("마당을 불러오지 못했어요", { exact: true }),
  ).toBeVisible();
  await expect(linkError(t.a)).toHaveCount(0);
});
