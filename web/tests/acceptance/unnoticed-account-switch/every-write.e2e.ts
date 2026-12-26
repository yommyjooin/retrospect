// 로그인이 필요한 쓰기는 모두 X-Account에 누른 순간의 계정을 싣는다(계약 auth.md "요청한 계정 확인", login-change-754.md "싣는 계정" 첫 줄).
import { readFileSync } from "node:fs";
import { isAccountWrite } from "../x-account";
import { expect, test } from "./helpers";
import { ROWS } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const pattern = (key: string) =>
  new RegExp(`^${key.replace(/\{[^}]+\}/g, "[^/]+")}$`);

for (const row of ROWS) {
  test(`write_carries_the_account_that_pressed__${row.id}`, async ({
    page,
    context,
    seen,
  }) => {
    const r = await row.open(page, context);
    const account = r.session.userId;
    const from = row.id === "yard_reveal_seen" ? 0 : seen.writes.length;
    await r.press();
    const sent = () =>
      seen.writes.slice(from).filter((w) => pattern(row.key).test(w.key));
    await expect.poll(() => sent().length).toBeGreaterThan(0);
    expect(sent()[0]?.account).toBe(account);
  });
}

// 새 쓰기가 계약에 생기면 이 시험이 실패한다. 그때 screens.ts에 줄을 더한다.
test("every_write_of_the_contract_that_needs_login_has_a_row", () => {
  const spec = JSON.parse(
    readFileSync(
      new URL("../../../src/lib/api/openapi.json", import.meta.url),
      "utf8",
    ),
  ) as { paths: Record<string, Record<string, unknown>> };
  const writes = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.keys(methods)
      .map((m) => m.toUpperCase())
      .filter((m) => isAccountWrite(m, path))
      .map((m) => `${m} ${path}`),
  );
  // 카카오 확인은 페이지를 떠났다 돌아온다. delete-by-kakao.e2e.ts가 본다
  const covered = new Set([...ROWS.map((r) => r.key), "POST /me/delete/kakao"]);
  expect(writes.length).toBeGreaterThan(0);
  expect(writes.filter((w) => !covered.has(w))).toEqual([]);
});
