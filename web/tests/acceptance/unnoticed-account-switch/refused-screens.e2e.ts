// 저장이 409 account_changed로 거절된 뒤 화면마다 가는 곳(login-change-754.md "화면마다 가는 곳", 문장 43·44).
// 쿠키만 바뀌고 이 탭은 모른다(notice_lost). 순서 셋은 leave.e2e.ts가 본다.
import { pathname, settle, trackApi } from "../auth-late-check/helpers";
import { YARD, tree } from "../login-change/helpers";
import {
  CHANGED,
  changedToast,
  expect,
  expectNothingOfThePrevious,
  test,
} from "./helpers";
import { OTHER_ID, ROWS, UNOWNED } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

for (const row of ROWS) {
  test(`refused_write_goes_to_the_${row.lands}__${row.id}`, async ({
    page,
    context,
    seen,
  }) => {
    const r = await row.open(page, context);
    const p = r.page;
    const tracker = trackApi(p);
    const before = pathname(p);
    const account = r.session.userId;
    const from = seen.writes.length;
    const checks: string[] = [];
    p.on("request", (q) => {
      checks.push(`${q.method()} ${new URL(q.url()).pathname}`);
    });
    r.switchAccount();
    await r.press();
    await expect.poll(() => seen.writes.length).toBeGreaterThan(from);

    if (row.lands === "seasons") {
      await expect.poll(() => pathname(p)).toBe("/seasons");
    } else {
      await expect(tree(p)).toBeVisible();
      await expect(p.getByRole("dialog")).toHaveCount(0);
    }
    if (row.toast !== false) await expect(changedToast(p)).toBeVisible();
    await settle(p, tracker);
    expect(pathname(p)).toBe(row.lands === "seasons" ? "/seasons" : before);
    await expectNothingOfThePrevious(p, seen, {
      toast: row.toast === false ? 0 : 1,
      gone: row.typed === undefined ? [] : [row.typed],
    });

    // 저절로 다시 보내지 않고, 지금 계정이 로그아웃되지 않는다. 닉네임 제안은 닉네임 바꾸기 뒤에 이어지는 요청이다
    const sent = seen.writes.slice(from);
    expect(sent).toHaveLength(
      row.id === "profile_nickname_suggestions" ? 2 : 1,
    );
    expect(sent.map((w) => w.account)).toEqual(sent.map(() => account));
    expect(r.session.loggedIn).toBe(true);
    expect(r.session.userId).toBe(OTHER_ID);
    expect(checks).not.toContain("POST /auth/logout");
    if (row.id.startsWith("delete_"))
      expect(checks).not.toContain("GET /me/delete/preview");
    if (row.id === "yard_first_profile")
      expect(
        await p.evaluate(() => JSON.stringify({ ...localStorage })),
      ).toContain(UNOWNED);

    if (row.lands === "seasons") {
      await p.goBack();
      await expect.poll(() => pathname(p)).not.toBe(before);
      expect(seen.times(CHANGED)).toBe(1);
    } else expect(pathname(p).startsWith(YARD.slice(0, 3))).toBe(true);
  });
}
