// 마당 밖 화면에서 거절된 뒤 "확인 결과" 표의 나머지 줄, 여러 요청, 떠난 뒤의 거절, 저장을 누르지 않은 화면(Q1-755a A).
import { pathname, settle, trackApi } from "../auth-late-check/helpers";
import { NO_RESPONSE_LINE } from "../flow-01/helpers";
import { holdApi } from "../feedback-714/helpers";
import { q as question } from "../flow-03/fake-api";
import {
  expectAt,
  nextAnswer,
  openQuestionFlip,
} from "../flow-03-flip/helpers";
import { seasonRow } from "../azit-visit/helpers";
import { expectSameDocument, markDocument } from "../history-entries/helpers";
import { AZIT_TITLE } from "../season-view/fake";
import * as flip from "../hanmadi/helpers";
import { othersOnGaram } from "../hanmadi/scenarios";
import {
  A,
  B,
  HOST,
  YARD,
  endSessionOnServer,
  loginElsewhere,
  openTabs,
  tree,
} from "../login-change/helpers";
import {
  openCard,
  openList,
  pageInput,
  pageSend,
  answers,
} from "../season-view/helpers";
import {
  CHANGED,
  changedToast,
  expect,
  expectNothingOfThePrevious,
  test,
} from "./helpers";
import { OTHER_ID, ROWS, type Row } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const rowOf = (id: string): Row => {
  const row = ROWS.find((r) => r.id === id);
  if (!row) throw new Error(`${id} 줄이 없다`);
  return row;
};
type Api = {
  loggedIn: boolean;
  on(key: string, fn: () => unknown): unknown;
};
const REFUSED = { status: 409, body: { error: "account_changed" } };
/** 거절 뒤에도 그 화면에 남아 다시 누를 수 있는 저장. 가짜 API의 길 이름을 함께 적는다 */
const STAYING = [
  ["profile_nickname", "PUT /me/nickname"],
  ["manage_title", "PATCH /seasons/{id}"],
  ["azit_bubbles", "PUT /me/azit/bubbles"],
  ["create_season", "POST /seasons"],
] as const;

for (const [id, key] of STAYING) {
  for (const result of ["same_account", "check_failed"] as const) {
    test(`refused_write_stays_on_the_screen_with_an_error__${id}__${result}`, async ({
      page,
      context,
      seen,
    }) => {
      const r = await rowOf(id).open(page, context);
      const api = r.session as unknown as Api;
      const tracker = trackApi(page);
      const path = pathname(page);
      const from = seen.writes.length;
      // 거절은 계정이 달랐던 때의 것이고, 확인할 때는 다시 앞 계정이거나 확인이 실패한다
      api.on(key, () => REFUSED);
      if (result === "check_failed")
        api.on("GET /auth/me", () => ({
          status: 503,
          body: { error: "unavailable" },
        }));
      await r.press();
      await expect(
        page
          .getByRole("alert")
          .or(page.getByRole("status"))
          .filter({ hasText: /\S/ })
          .or(page.getByRole("dialog").filter({ hasText: "만들지 못했어요" }))
          .first(),
      ).toBeVisible();
      await settle(page, tracker);
      expect(pathname(page)).toBe(path);
      // 서버가 거절해서 저장되지 않은 것이 확실하다. 끊김 줄이 아니라 서버 오류 줄이다
      await expect(page.getByText(NO_RESPONSE_LINE)).toHaveCount(0);
      expect(seen.times(CHANGED)).toBe(0);
      expect(seen.writes.slice(from)).toHaveLength(1);
    });
  }

  test(`refused_write_goes_to_the_web_first_address_when_the_session_ended__${id}`, async ({
    page,
    context,
    seen,
  }) => {
    const r = await rowOf(id).open(page, context);
    const api = r.session as unknown as Api;
    const from = seen.writes.length;
    api.on(key, () => {
      api.loggedIn = false;
      return REFUSED;
    });
    await r.press();
    await expect.poll(() => pathname(page)).toBe("/");
    await expect(
      page.getByRole("button", { name: "휴대폰 번호로 로그인", exact: true }),
    ).toBeVisible();
    expect(seen.times(CHANGED)).toBe(0);
    expect(seen.writes.slice(from)).toHaveLength(1);
  });
}

test("two_refused_writes_make_one_move_and_one_toast", async ({
  page,
  seen,
}) => {
  const { api } = await flip.installHanmadi(page, othersOnGaram());
  await openQuestionFlip(page, question(0), "가람");
  const tracker = trackApi(page);
  const held = await holdApi(
    page,
    (path, method) => method === "POST" && path.endsWith("/comments"),
  );
  await flip.commentInput(page, "가람").fill("첫째 한마디");
  await flip.sendButton(page).click();
  await expect.poll(() => held.held()).toBe(1);
  await nextAnswer(page).click();
  await expectAt(page, "눈오리", question(0));
  await flip.commentInput(page, "눈오리").fill("둘째 한마디");
  await flip.sendButton(page).click();
  await expect.poll(() => held.held()).toBe(2);
  Object.defineProperty(api, "userId", { value: OTHER_ID });
  Object.assign(api, { nickname: B.nickname });
  await held.release();
  await expect(changedToast(page)).toBeVisible();
  await expect(tree(page)).toBeVisible();
  await settle(page, tracker);
  await expectNothingOfThePrevious(page, seen, {
    toast: 1,
    gone: ["첫째 한마디", "둘째 한마디"],
  });
});

test("refusal_that_arrives_after_the_toast_is_gone_shows_no_second_toast", async ({
  page,
  seen,
}) => {
  const { api } = await flip.installHanmadi(page, othersOnGaram());
  await openQuestionFlip(page, question(0), "가람");
  const tracker = trackApi(page);
  const comments = (path: string, method: string) =>
    method === "POST" && path.endsWith("/comments");
  const first = await holdApi(page, comments);
  await flip.commentInput(page, "가람").fill("첫째 한마디");
  await flip.sendButton(page).click();
  await expect.poll(() => first.held()).toBe(1);
  // 나중에 건 것이 먼저 잡는다. 둘째 요청은 따로 풀 수 있다
  const second = await holdApi(page, comments);
  await nextAnswer(page).click();
  await expectAt(page, "눈오리", question(0));
  await flip.commentInput(page, "눈오리").fill("둘째 한마디");
  await flip.sendButton(page).click();
  await expect.poll(() => second.held()).toBe(1);
  Object.defineProperty(api, "userId", { value: OTHER_ID });
  Object.assign(api, { nickname: B.nickname });
  await first.release();
  await expect(changedToast(page)).toBeVisible();
  await expect(changedToast(page)).toHaveCount(0, { timeout: 10_000 });
  await second.release();
  await settle(page, tracker);
  await expect(tree(page)).toBeVisible();
  expect(seen.times(CHANGED)).toBe(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("refusal_that_comes_after_moving_to_another_screen_follows_that_screen", async ({
  page,
  seen,
}) => {
  const o = await openList(page, "azit", {
    answers: answers(2),
    noGoto: true,
  });
  const api = o.azit;
  if (!api) throw new Error("가짜 API가 없다");
  // 앱 안에서 들어가고 나온다. 문서를 새로 열면 거절을 받을 문서가 없어진다
  await page.goto(o.parentPath);
  const documentMark = await markDocument(page);
  await seasonRow(page, AZIT_TITLE).first().click();
  await expect.poll(() => pathname(page)).toBe(o.path);
  await openCard(page, o.questions[0] ?? "");
  const tracker = trackApi(page);
  const held = await holdApi(
    page,
    (path, method) => method === "POST" && path.endsWith("/comments"),
  );
  await pageInput(page, o).fill("떠나기 전에 쓴 한마디");
  await pageSend(page).click();
  await expect.poll(() => held.held()).toBe(1);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "뒤로", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect.poll(() => pathname(page)).toBe(o.parentPath);
  await expectSameDocument(page, documentMark, "시즌 안 화면을 나온 뒤");
  Object.defineProperty(api, "userId", { value: OTHER_ID });
  api.on("GET /seasons", () => ({
    status: 200,
    body: { seasons: [], next_cursor: null },
  }));
  await held.release();
  await expect.poll(() => pathname(page)).toBe("/seasons");
  await expect(changedToast(page)).toBeVisible();
  await settle(page, tracker);
  await expectNothingOfThePrevious(page, seen, {
    toast: 1,
    gone: ["떠나기 전에 쓴 한마디"],
  });
});

// Q1-755a A: 저장을 누르지 않아도, 다른 계정이 된 것을 알면 같은 곳으로 간다. 말은 없다.
for (const [id, path] of [
  ["profile_edit", "/more/profile"],
  ["season_create", "/seasons/new"],
  ["season_manage", `${YARD}/manage`],
  ["account_delete", "/more/delete"],
] as const) {
  test(`screen_goes_to_the_season_tab_without_a_toast_when_it_learns_of_another_account__${id}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, {
      loggedIn: A,
      owner: id === "season_manage" ? A : HOST,
    });
    await t.a.goto(path);
    await expect(t.a.getByRole("heading").first()).toBeVisible();
    await settle(t.a, t.tracker);
    expect(pathname(t.a)).toBe(path);
    endSessionOnServer(t);
    await loginElsewhere(t, B);
    await expect.poll(() => pathname(t.a)).toBe("/seasons");
    await settle(t.a, t.tracker);
    await expectNothingOfThePrevious(t.a, seen, {
      toast: 0,
      gone: [A.nickname],
    });
    expect(t.world.account?.id).toBe(B.id);
    await t.a.goBack();
    await expect.poll(() => pathname(t.a)).not.toBe(path);
  });
}
