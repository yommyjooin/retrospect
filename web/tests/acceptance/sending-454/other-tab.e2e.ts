// 보내는 중 다른 탭에서 로그인이 바뀐다(#744 2). 명세: 03-answer.md 분기표 "다른 탭에서 로그아웃·계정 삭제", "다른 계정으로 로그인",
// login-change-754.md "응답 규칙". 새 답의 성공과 다른 계정 뒤의 지우기 204·401은 ../login-change/late-replies.e2e.ts에도 있다.
import { expect, test, type BrowserContext } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  Q,
  backArrow,
  loginElsewhere,
  logoutElsewhere,
  openMore,
  openSheet,
  openTabs,
  openYard,
  tree,
  watch,
  write,
} from "../login-change/helpers";
import { openDeleteWindow } from "../madang-delete/fixtures";
import { tapToEdit } from "../my-answer/helpers";
import { CHANGED } from "../unnoticed-account-switch/helpers";
import {
  E401,
  E404,
  E500,
  EDIT,
  EDITED,
  LIMIT_MS,
  NEW,
  NEW_BODY,
  REMOVE,
  countSaid,
  letFramesPass,
  paper,
  pressNow,
  wireAnswers,
  writer,
  type Outcome,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OUTCOMES: { id: string; outcome: Outcome | "time_limit" }[] = [
  { id: "success", outcome: "processed" },
  // 놓은 때의 서버: 로그아웃이면 401, 다른 계정이면 409 account_changed(#755)
  { id: "answer_of_the_server_now", outcome: "server" },
  { id: "server_error", outcome: E500 },
  { id: "unauthorized", outcome: E401 },
  { id: "not_found", outcome: E404 },
  { id: "season_closed", outcome: { status: 409, error: "season_closed" } },
  { id: "cut", outcome: "cut" },
  { id: "20_seconds", outcome: "time_limit" },
];

/** 보낸 답의 결과를 알리는 어떤 글이든, 그리고 로그인 시트 */
const TOLD = {
  성공: "남겼어요|지웠어요|나만 봐요",
  실패: "(?<!처리하지 )못했어요",
  거절: "답 받기를 멈췄어요|이미 있어요|이제 없어요",
  "로그인 시트": "휴대폰 번호로 로그인",
};

async function sendingAsA(context: BrowserContext, s: Send) {
  const t = await openTabs(context, {
    loggedIn: A,
    owner: HOST,
    answers: [
      { q: 0, by: FRIEND, body: "친구가 남긴 답" },
      { q: 0, by: A, body: "전에 남긴 내 답" },
      { q: 2, by: A, body: "하나 더 남긴 답" },
    ],
    seen: [A],
  });
  await openMore(t);
  await t.a.bringToFront();
  await openYard(t);
  if (s === NEW) await write(t.a, 1, NEW_BODY);
  else {
    await (
      await openSheet(t.a)
    )
      .getByRole("button", { name: `${Q[0]}, 내 답 보기`, exact: true })
      .click();
    if (s === EDIT) {
      await tapToEdit(t.a);
      await paper(t.a).fill(EDITED);
    } else await openDeleteWindow(t.a);
  }
  const wire = await wireAnswers(t.a);
  wire.hold();
  await pressNow(t.a, s, wire);
  return { t, wire };
}

for (const s of [NEW, EDIT, REMOVE])
  for (const to of ["logout", "other_account"] as const)
    for (const o of OUTCOMES)
      test(`${s.id}_closes_when_another_tab_changes_the_login_and_a_late_${o.id}_tells_no_result__${to}`, async ({
        context,
      }) => {
        const { t, wire } = await sendingAsA(context, s);
        await logoutElsewhere(t);
        await expect(backArrow(t.a)).toHaveCount(0);
        await expect(writer(t.a), "× 막음이 이 닫기를 막지 않는다").toHaveCount(
          0,
        );
        await expect(s.scope(t.a)).toHaveCount(0);
        if (to === "other_account") {
          await loginElsewhere(t, B);
          await expect(backArrow(t.a)).toHaveCount(1);
          await expect(t.a.getByRole("dialog")).toHaveCount(0);
        }
        await expect(tree(t.a)).toBeVisible();
        const seen = await watch(t.a, TOLD);
        const changed = await countSaid(t.a, CHANGED);
        if (o.outcome === "time_limit")
          await t.a.clock.runFor(LIMIT_MS + 1_000);
        else {
          wire.release(o.outcome);
          await settle(t.a, t.tracker);
          await t.a.clock.runFor(10_000);
        }
        await letFramesPass(t.a);
        expect(seen()).toEqual([]);
        expect(await changed()).toBe(
          o.outcome === "server" && to === "other_account" ? 1 : 0,
        );
        await expect(tree(t.a)).toBeVisible();
        await expect(writer(t.a)).toHaveCount(0);
        expect(wire.sent).toHaveLength(1);
      });
