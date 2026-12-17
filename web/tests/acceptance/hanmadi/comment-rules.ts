// 한마디 계약(docs/architecture/contracts/comments.md)의 판정을 순수 함수로 옮긴 것. 가짜 API(fake-comments.ts)가 이 함수로 답한다.
// 구현을 흉내 내지 않는다. 계약 문장만 옮긴다. comment-rules.test.ts가 이 계산을 검사한다.

/** 앞뒤 공백을 뺀 글의 최대 글자 수(계약 "경계와 오류") */
export const COMMENT_MAX = 200;
/** 요청 수 제한: 한 계정이 60초 창 안에 만들 수 있는 한마디 수(어느 답이든). 개수 상한은 없다(12-17 Q7-481b A) */
export const RATE_LIMIT = 10;
export const RATE_WINDOW_MS = 60_000;

/** 가짜 API가 들고 있는 한마디 한 행(계약 "데이터"의 `comments` 표) */
export interface StoredComment {
  id: string;
  answerId: string;
  /** 쓴 계정의 닉네임 */
  by: string;
  body: string;
  /** ISO 시각 */
  createdAt: string;
  isHidden: boolean;
}

/** 글자 수: 코드 포인트 수(answers 계약 "공통"의 글자 수) */
export const charCount = (s: string): number => [...s].length;

/** 금지 글자: 제어 문자(줄바꿈·탭 포함). answers 계약 "공통"의 금지 글자 중 가짜가 흉내 내는 몫 */
const isForbidden = (s: string): boolean =>
  [...s].some((ch) => {
    const c = ch.codePointAt(0) ?? 0;
    return c <= 0x1f || c === 0x7f;
  });

/** 요청 `body`를 저장할 값으로. 틀리면 null(→ 400 invalid_comment_body) */
export function cleanCommentBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (s.length === 0 || charCount(s) > COMMENT_MAX) return null;
  if (isForbidden(s)) return null;
  return s;
}

/** 순서: 최신순. created_at 내림차순, 같으면 id 내림차순(계약 GET 성공, 12-17 대표 "최신순으로 정렬-인스타처럼") */
export function sortComments<T extends { createdAt: string; id: string }>(xs: readonly T[]): T[] {
  return [...xs].sort((a, b) => {
    const d = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (d !== 0) return d;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

/**
 * 한마디를 내려주나(계약 "판정"): 답을 열 수 있을 때, 숨기지 않은 한마디는 내려준다.
 * 숨긴 한마디는 보는 계정이 답 주인이거나 쓴 계정일 때만.
 */
export function shownTo(viewer: string, answerOwner: string, c: StoredComment): boolean {
  return !c.isHidden || viewer === answerOwner || viewer === c.by;
}

/** 한 답의 한마디 중 보는 계정에게 내려주는 것, 계약 순서대로 */
export function commentsFor(viewer: string, answerOwner: string, xs: readonly StoredComment[]): StoredComment[] {
  return sortComments(xs.filter((c) => shownTo(viewer, answerOwner, c)));
}

/** `is_hidden`: 답 주인에게만 true/false, 그 밖(답 주인이 아닌 쓴 계정 포함)에게는 null. 답 주인이 자기 답에 쓴 것은 늘 false(숨기지 못한다) */
export function isHiddenFor(viewer: string, answerOwner: string, c: StoredComment): boolean | null {
  return viewer === answerOwner ? c.isHidden : null;
}

/** 숨기기·다시 보이기를 받나(계약 PATCH): 보는 계정이 답 주인이고, 그 한마디를 답 주인 자신이 쓰지 않았다 */
export function canToggleHidden(viewer: string, answerOwner: string, c: StoredComment): boolean {
  return viewer === answerOwner && c.by !== answerOwner;
}

/** 창 `(now - 60초, now]` 안에 이 계정이 만든 한마디(어느 답이든, 숨긴 것 포함. 지운 것은 행이 없어 세지 않는다) */
export function inWindow(by: string, nowMs: number, xs: readonly StoredComment[]): StoredComment[] {
  return xs.filter((c) => {
    const t = Date.parse(c.createdAt);
    return c.by === by && t > nowMs - RATE_WINDOW_MS && t <= nowMs;
  });
}

/** 지금 하나 더 쓰면 429인가(계약 POST 11단계) */
export function isRateLimited(by: string, nowMs: number, xs: readonly StoredComment[]): boolean {
  return inWindow(by, nowMs, xs).length >= RATE_LIMIT;
}

/** `Retry-After`(정수 초, 1 이상): 창 안 가장 이른 created_at + 60초까지 남은 초를 올림 */
export function retryAfterSeconds(by: string, nowMs: number, xs: readonly StoredComment[]): number {
  const times = inWindow(by, nowMs, xs).map((c) => Date.parse(c.createdAt));
  if (times.length === 0) return 1;
  return Math.max(1, Math.ceil((Math.min(...times) + RATE_WINDOW_MS - nowMs) / 1000));
}

/**
 * 화면 글에서 한마디 개수가 숫자로 보이는 곳(flows 7 최소 범위 "개수").
 * - "한마디 3", "한마디(3)", "한마디: 3" 꼴, "3개" 꼴은 개수가 무엇이든 잡는다.
 * - allowed(날짜 글 등 원래 숫자가 있는 글)를 지운 뒤 남은 글에 count와 같은 숫자가 따로 서 있으면 잡는다.
 * 돌려주는 값은 걸린 조각들이다. 빈 배열이면 개수가 보이지 않는다.
 */
export function countLeaks(text: string, count: number, allowed: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/한마디\s*[(:·]?\s*\d+/gu)) out.push(m[0]);
  for (const m of text.matchAll(/\d+\s*개/gu)) out.push(m[0]);
  let rest = text;
  for (const a of allowed) rest = rest.split(a).join(" ");
  for (const m of rest.matchAll(/\d+/gu)) if (Number(m[0]) === count) out.push(m[0]);
  return out;
}
