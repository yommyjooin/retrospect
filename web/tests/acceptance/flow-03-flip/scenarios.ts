// 넘겨보기 인수 테스트의 시험 시즌. 가짜 API는 흐름 03 ①의 것(../flow-03/fake-api.ts)을 그대로 쓴다.
import { FakeApi, ME, REVEAL_QUESTION, QUESTIONS, standardSeeds, type Question, type Seed } from "../flow-03/fake-api";
import type { Card } from "./flip-rules";

/** 공개일 질문 답 본문(공개 후에 남김) */
export const RQ_BODY = {
  me: "털실은 마음이 몽글몽글해요",
  garam: "가람은 다들 고마웠어요",
  haneul: "하늘은 내년에도 함께 하고 싶어요",
} as const;

/** 기본 시즌 + 털실·가람·하늘의 공개일 질문 답(공개 후). 서버 순서는 하늘 → 털실 → 가람 */
export function withRevealAnswers(): Seed[] {
  return [
    ...standardSeeds(),
    { by: "하늘", q: "reveal", body: RQ_BODY.haneul, at: "2026-12-25T10:05:00Z" },
    { by: ME, q: "reveal", body: RQ_BODY.me, at: "2026-12-25T10:10:00Z" },
    { by: "가람", q: "reveal", body: RQ_BODY.garam, at: "2026-12-25T10:20:00Z" },
  ];
}

/** 기본 시즌에서 내 질문 i 답을 나만 보는 답으로 */
export function withMyPrivate(i: number): Seed[] {
  return standardSeeds().map((s) => (s.by === ME && s.q === i ? { ...s, private: true } : s));
}

/** 기본 시즌에서 내 답을 모두 나만 보는 답으로 */
export function withAllMinePrivate(): Seed[] {
  return standardSeeds().map((s) => (s.by === ME ? { ...s, private: true } : s));
}

/** 질문 id의 차례: 공개 전 질문 position 순, 공개일 질문은 맨 뒤 */
export const QUESTION_ORDER: readonly string[] = [
  ...QUESTIONS.filter((x) => x.answer_phase === "before_reveal")
    .sort((a, b) => a.position - b.position)
    .map((x) => x.id),
  REVEAL_QUESTION.id,
];

export function questionById(id: string): Question {
  const x = QUESTIONS.find((y) => y.id === id);
  if (!x) throw new Error(`질문 ${id}가 없다`);
  return x;
}

/** 보는 계정이 읽을 수 있는 답 전부(계약 answer_list_scope: 내 답 모두 + 남의 나만 보는 답이 아닌 답) */
export function readableCards(api: FakeApi): Card[] {
  return api.visibleAnswers().map((a) => ({
    by: a.by,
    questionId: a.question_id,
    body: a.body,
    mine: api.isMine(a),
    private: a.is_private,
  }));
}
