// 가짜 API들이 함께 쓰는 거절 규칙(x-account.ts)이 계약 auth.md "요청한 계정 확인 (X-Account)"과 같은가(#755).
import { describe, expect, it } from "vitest";
import { refuseOtherAccount } from "./x-account";

const ID = "00000000-0000-4000-8000-0000000000a1";
const session = { loggedIn: true, userId: ID };
const call = (asked?: string, method = "POST", path = "/seasons") => ({
  method,
  path,
  headers: (asked === undefined ? {} : { "x-account": asked }) as Record<
    string,
    string
  >,
});

describe("refuseOtherAccount", () => {
  it("lets_a_write_without_the_header_through", () => {
    expect(refuseOtherAccount(call(), session)).toBeUndefined();
  });
  it("lets_a_write_of_the_same_account_through", () => {
    expect(refuseOtherAccount(call(ID), session)).toBeUndefined();
  });
  it.each([
    ["other", "00000000-0000-4000-8000-0000000000a2"],
    ["empty", ""],
    ["not_an_id", "me"],
    ["uppercase", ID.toUpperCase()],
    ["with_space", `${ID} `],
    ["two_values", `${ID}, ${ID}`],
  ])("refuses_%s_without_telling_any_id", (_name, asked) => {
    const reply = refuseOtherAccount(call(asked), session);
    expect(reply).toEqual({ status: 409, body: { error: "account_changed" } });
  });
  it.each(["POST", "PUT", "PATCH", "DELETE"])("looks_at_%s", (method) => {
    expect(refuseOtherAccount(call("x", method), session)?.status).toBe(409);
  });
  it("does_not_look_at_reads_or_auth_or_client_reports", () => {
    expect(refuseOtherAccount(call("x", "GET"), session)).toBeUndefined();
    for (const path of ["/auth/logout", "/client-reports"])
      expect(
        refuseOtherAccount(call("x", "POST", path), session),
      ).toBeUndefined();
  });
  it("leaves_the_401_to_the_fake_when_there_is_no_session", () => {
    expect(
      refuseOtherAccount(call("x"), { ...session, loggedIn: false }),
    ).toBeUndefined();
  });
});
