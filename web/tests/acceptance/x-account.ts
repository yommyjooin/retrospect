// 가짜 API들이 함께 쓰는 "요청한 계정 확인"(#755). 계약: docs/architecture/contracts/auth.md "요청한 계정 확인 (X-Account)".
// 요청 머리의 X-Account가 지금 세션의 계정과 다르면 그 일을 하지 않고 409 account_changed다. 머리가 없으면 전과 같다.
// 세션이 없으면 가짜의 401이 먼저다(계약 "순서"). 그래서 로그인 안 함에서는 아무것도 하지 않는다.

const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** 로그인이 필요한 쓰기인가. /auth/*와 세션 없이 받는 클라이언트 보고는 아니다 */
export const isAccountWrite = (method: string, path: string): boolean =>
  WRITES.has(method) &&
  !path.startsWith("/auth/") &&
  path !== "/client-reports";

export interface Session {
  readonly loggedIn: boolean;
  /** 지금 세션의 계정 id(GET /auth/me의 user.id) */
  readonly userId: string;
}

/** 가짜마다 있는 Reply와 섞어 쓰는 모양 */
interface Refusal {
  status: 409;
  body: { error: "account_changed" };
  headers?: Record<string, string>;
  delayMs?: number;
  abort?: boolean;
  hang?: boolean;
}

/** 다른 계정이 만든 쓰기면 거절 응답, 아니면 undefined. 응답 본문에 id가 없다 */
export function refuseOtherAccount(
  call: { method: string; path: string; headers: Record<string, string> },
  session: Session,
): Refusal | undefined {
  if (!isAccountWrite(call.method, call.path) || !session.loggedIn)
    return undefined;
  const asked = call.headers["x-account"];
  if (asked === undefined || asked === session.userId) return undefined;
  return { status: 409, body: { error: "account_changed" } };
}
