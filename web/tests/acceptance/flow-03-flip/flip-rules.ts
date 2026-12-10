// 넘겨보기 순서 규칙을 순수 함수로 적는다(이슈 #201 ②). e2e는 화면이 보여 준 차례를 이 함수로 대조한다.
// 이 파일은 구현을 흉내 내지 않는다. "명세가 요구하는 차례"와 "어긴 곳"만 계산한다. flip-rules.test.ts가 이 함수들을 검사한다.
// 명세: docs/design/flows/07-after-reveal.md "넘겨보기"·"읽기 시트"(답 순서, Q7-20), 06-reveal.md(섞인 순서: 첫 장 내 답,
// 같은 사람 연달아 없음, 내 답이 없으면 섞인 순서 첫 장), design/current/flow-03-reveal.md "디자이너가 판단한 것".
import { nicknameKey } from "../flow-01/fake-api";

/** 넘겨보기 카드 하나: 쓴 사람, 질문, 본문, 내 답인지, 나만 보는 답인지 */
export interface Card {
  by: string;
  questionId: string;
  body: string;
  mine: boolean;
  private: boolean;
}

/** 닉네임 가나다순(계약 participants와 같은 비교 키) */
export function byNickname(a: string, b: string): number {
  const x = nicknameKey(a);
  const y = nicknameKey(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** 질문별 넘겨보기의 한 질문 차례: 그 질문의 답만, 내 답 맨 위 → 나머지 닉네임 가나다순(flows 7 "질문별 순서") */
export function questionSequence(cards: readonly Card[], questionId: string): Card[] {
  return cards
    .filter((c) => c.questionId === questionId)
    .sort((a, b) => (a.mine === b.mine ? byNickname(a.by, b.by) : a.mine ? -1 : 1));
}

/** 사람별 넘겨보기 차례: 그 사람의 답만, 질문 순서대로(questionOrder = 질문 id의 차례, 공개일 질문은 맨 뒤) */
export function personSequence(
  cards: readonly Card[],
  nickname: string,
  questionOrder: readonly string[],
): Card[] {
  const rank = (id: string) => {
    const i = questionOrder.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return cards.filter((c) => c.by === nickname).sort((a, b) => rank(a.questionId) - rank(b.questionId));
}

const keyOf = (c: Card) => `${c.by}\u0000${c.questionId}`;

/**
 * 첫 장이 `firstBy`로 정해졌을 때 같은 사람이 연달아 나오지 않게 늘어놓을 수 있는가.
 * - 첫 장을 정하지 않으면: 가장 많은 사람의 수 ≤ ceil(n/2).
 * - 첫 장을 정하면: 위 조건에 더해, 첫 장이 아닌 사람이 ceil(n/2)개를 가지면(n 홀수) 그 사람이 첫 자리에 서야 하므로 안 된다.
 */
export function canAvoidRepeats(authors: readonly string[], firstBy: string | null): boolean {
  const n = authors.length;
  if (n <= 1) return true;
  const counts = new Map<string, number>();
  for (const a of authors) counts.set(a, (counts.get(a) ?? 0) + 1);
  const half = Math.ceil(n / 2);
  for (const [who, k] of counts) {
    if (k > half) return false;
    if (firstBy !== null && who !== firstBy && k === half && n % 2 === 1) return false;
  }
  return true;
}

/**
 * "한 통씩 넘겨 읽기"(섞인 순서)가 명세를 어긴 곳을 모두 적어 돌려준다. 빈 배열이면 지킨 것이다.
 * - shown: 화면이 보여 준 카드 차례(끝 장 전까지).
 * - readable: 보는 사람이 읽을 수 있는 답 전부(내 답 모두 + 남의 나만 보는 답이 아닌 답, 계약 answer_list_scope).
 * 규칙:
 *   1. 내 나만 보는 답은 넣지 않는다(Q7-20).
 *   2. 남은 답(내 나만 보는 답을 뺀 readable)이 하나도 빠지지 않고 한 번씩 나온다.
 *   3. 나만 보는 답이 아닌 내 답이 있으면 첫 장은 내 답이다(11-18 "첫 장 내 답"). 없으면 첫 장은 아무 답(Q6-6).
 *   4. 그렇게 늘어놓을 수 있으면 같은 사람이 연달아 나오지 않는다(flows 6 끝 장면).
 */
export function mixedSequenceProblems(shown: readonly Card[], readable: readonly Card[]): string[] {
  const problems: string[] = [];
  const pool = readable.filter((c) => !(c.mine && c.private));
  for (const c of shown) {
    if (c.mine && c.private) problems.push(`나만 보는 내 답이 들어 있다: ${c.body}`);
  }
  const want = new Map<string, number>();
  for (const c of pool) want.set(keyOf(c), (want.get(keyOf(c)) ?? 0) + 1);
  const got = new Map<string, number>();
  for (const c of shown) got.set(keyOf(c), (got.get(keyOf(c)) ?? 0) + 1);
  for (const c of pool) {
    const k = got.get(keyOf(c)) ?? 0;
    if (k === 0) problems.push(`빠진 답: ${c.body}`);
    if (k > 1) problems.push(`두 번 나온 답: ${c.body}`);
  }
  for (const c of shown) {
    if (!want.has(keyOf(c)) && !(c.mine && c.private)) problems.push(`읽을 수 없는 답이 들어 있다: ${c.body}`);
  }
  const myPublic = pool.some((c) => c.mine);
  const first = shown[0];
  if (myPublic && (!first || !first.mine)) problems.push("나만 보는 답이 아닌 내 답이 있는데 첫 장이 내 답이 아니다");
  const firstBy = myPublic ? (pool.find((c) => c.mine)?.by ?? null) : null;
  if (
    canAvoidRepeats(
      pool.map((c) => c.by),
      firstBy,
    )
  ) {
    for (let i = 1; i < shown.length; i += 1) {
      const a = shown[i - 1];
      const b = shown[i];
      if (a && b && a.by === b.by) problems.push(`같은 사람이 연달아 나온다: ${a.by} (${i}번째와 ${i + 1}번째)`);
    }
  }
  return problems;
}

/**
 * 규칙을 지키는 섞인 순서 하나를 만든다(검사용 참고 답, 화면이 이렇게 섞으라는 뜻이 아니다).
 * 첫 장은 내 답(있으면), 그 뒤는 남은 수가 가장 많은 사람부터 직전과 다른 사람을 고른다.
 */
export function referenceMixed(readable: readonly Card[]): Card[] {
  const pool = readable.filter((c) => !(c.mine && c.private));
  const left = new Map<string, Card[]>();
  for (const c of pool) left.set(c.by, [...(left.get(c.by) ?? []), c]);
  const out: Card[] = [];
  const mine = pool.find((c) => c.mine);
  const take = (who: string) => {
    const list = left.get(who) ?? [];
    const c = list.shift();
    if (list.length === 0) left.delete(who);
    if (c) out.push(c);
  };
  if (mine) take(mine.by);
  while (left.size > 0) {
    const prev = out.at(-1)?.by ?? null;
    const order = [...left.entries()].sort((a, b) => b[1].length - a[1].length || byNickname(a[0], b[0]));
    const pick = order.find(([who]) => who !== prev) ?? order[0];
    if (!pick) break;
    take(pick[0]);
  }
  return out;
}
