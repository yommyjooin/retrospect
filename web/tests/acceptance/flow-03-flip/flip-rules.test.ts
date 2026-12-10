// flip-rules.ts가 명세의 넘겨보기 순서 규칙을 바르게 계산하는지 본다. 이 검사가 틀리면 e2e의 기대도 틀린다.
// 브라우저 없이 Vitest(Node)에서 돈다. 성질은 fast-check로 많은 입력에 대해 본다.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FakeApi, ME, PRIVATE_BODIES_OF_OTHERS, q, standardSeeds } from "../flow-03/fake-api";
import {
  canAvoidRepeats,
  mixedSequenceProblems,
  personSequence,
  questionSequence,
  referenceMixed,
  type Card,
} from "./flip-rules";
import { readableCards } from "./scenarios";

const NAMES = ["털실", "가람", "눈오리", "다온", "하늘", "몽글", "솔방울"] as const;
const QIDS = ["q0", "q1", "q2", "rq"] as const;

/** 한 사람이 한 질문에 답 하나(계약 already_answered). 나는 털실 */
const cardsArb = fc
  .uniqueArray(
    fc.record({
      by: fc.constantFrom(...NAMES),
      questionId: fc.constantFrom(...QIDS),
      private: fc.boolean(),
    }),
    { selector: (c) => `${c.by}|${c.questionId}`, maxLength: 28 },
  )
  .map((xs) =>
    xs
      // 남의 나만 보는 답은 계약상 오지 않는다
      .filter((x) => x.by === ME || !x.private)
      .map(
        (x): Card => ({
          by: x.by,
          questionId: x.questionId,
          body: `${x.by}-${x.questionId}`,
          mine: x.by === ME,
          private: x.private,
        }),
      ),
  );

describe("question sequence (flows 7: my answer first, then ganada)", () => {
  it("keeps_only_that_question_with_mine_first_then_ganada", () => {
    fc.assert(
      fc.property(cardsArb, fc.constantFrom(...QIDS), (cards, qid) => {
        const seq = questionSequence(cards, qid);
        expect(seq.every((c) => c.questionId === qid)).toBe(true);
        expect(seq.length).toBe(cards.filter((c) => c.questionId === qid).length);
        const mineAt = seq.findIndex((c) => c.mine);
        if (mineAt >= 0) expect(mineAt).toBe(0);
        const rest = seq.filter((c) => !c.mine).map((c) => c.by);
        expect(rest).toEqual([...rest].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
      }),
    );
  });

  it("standard_season_question_zero_reads_me_garam_nunori_haneul", () => {
    const api = new FakeApi();
    const seq = questionSequence(readableCards(api), q(0).id).map((c) => c.by);
    expect(seq).toEqual([ME, "가람", "눈오리", "하늘"]);
  });
});

describe("person sequence (flows 7: question order)", () => {
  it("keeps_only_that_person_in_question_order", () => {
    fc.assert(
      fc.property(cardsArb, fc.constantFrom(...NAMES), (cards, who) => {
        const seq = personSequence(cards, who, QIDS);
        expect(seq.every((c) => c.by === who)).toBe(true);
        const ranks = seq.map((c) => QIDS.indexOf(c.questionId as (typeof QIDS)[number]));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
      }),
    );
  });
});

describe("mixed sequence checker (06-reveal, Q7-20, Q6-6)", () => {
  it("accepts_a_reference_order_whenever_repeats_can_be_avoided", () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const ref = referenceMixed(cards);
        const pool = cards.filter((c) => !(c.mine && c.private));
        const firstBy = pool.some((c) => c.mine) ? ME : null;
        if (
          canAvoidRepeats(
            pool.map((c) => c.by),
            firstBy,
          )
        ) {
          expect(mixedSequenceProblems(ref, cards)).toEqual([]);
        }
      }),
    );
  });

  it("rejects_an_order_that_contains_my_private_answer", () => {
    fc.assert(
      fc.property(
        cardsArb.filter((cs) => cs.some((c) => c.mine && c.private)),
        (cards) => {
          const leak = cards.find((c) => c.mine && c.private) as Card;
          const shown = [...referenceMixed(cards), leak];
          expect(mixedSequenceProblems(shown, cards).some((p) => p.includes("나만 보는 내 답"))).toBe(true);
        },
      ),
    );
  });

  it("rejects_an_order_that_drops_or_repeats_an_answer", () => {
    fc.assert(
      fc.property(
        cardsArb.filter((cs) => cs.some((c) => !(c.mine && c.private))),
        fc.nat(),
        (cards, n) => {
          const ref = referenceMixed(cards);
          const i = n % ref.length;
          const dropped = ref.filter((_, k) => k !== i);
          expect(mixedSequenceProblems(dropped, cards).some((p) => p.startsWith("빠진 답"))).toBe(true);
          const doubled = [...ref, ref[i] as Card];
          expect(mixedSequenceProblems(doubled, cards).some((p) => p.startsWith("두 번 나온 답"))).toBe(true);
        },
      ),
    );
  });

  it("rejects_an_order_whose_first_card_is_not_mine_when_i_have_a_shared_answer", () => {
    fc.assert(
      fc.property(
        cardsArb.filter(
          (cs) => cs.some((c) => c.mine && !c.private) && cs.some((c) => !c.mine),
        ),
        (cards) => {
          const ref = referenceMixed(cards);
          const other = ref.findIndex((c) => !c.mine);
          const moved = [ref[other] as Card, ...ref.filter((_, k) => k !== other)];
          expect(mixedSequenceProblems(moved, cards).some((p) => p.includes("첫 장이 내 답이 아니다"))).toBe(true);
        },
      ),
    );
  });

  it("accepts_any_first_card_when_all_my_answers_are_private", () => {
    const cards: Card[] = [
      { by: ME, questionId: "q0", body: "a", mine: true, private: true },
      { by: "가람", questionId: "q0", body: "b", mine: false, private: false },
      { by: "하늘", questionId: "q0", body: "c", mine: false, private: false },
    ];
    expect(mixedSequenceProblems([cards[2] as Card, cards[1] as Card], cards)).toEqual([]);
  });

  it("rejects_the_same_person_twice_in_a_row_when_avoidable", () => {
    const api = new FakeApi();
    const cards = readableCards(api);
    const ref = referenceMixed(cards);
    // 같은 사람 둘을 붙인다: 가람의 두 답을 나란히
    const garam = ref.filter((c) => c.by === "가람");
    const rest = ref.filter((c) => c.by !== "가람");
    const glued = [rest[0] as Card, ...garam, ...rest.slice(1)];
    expect(mixedSequenceProblems(glued, cards).some((p) => p.startsWith("같은 사람이 연달아"))).toBe(true);
  });

  it("allows_repeats_only_when_they_cannot_be_avoided", () => {
    expect(canAvoidRepeats(["가람", "가람", "하늘"], null)).toBe(true);
    expect(canAvoidRepeats(["가람", "가람", "가람", "하늘"], null)).toBe(false);
    // 첫 장이 나로 정해지면 가람 둘 + 나 하나는 "가람 나 가람"이 될 수 없다
    expect(canAvoidRepeats([ME, "가람", "가람"], ME)).toBe(false);
    expect(canAvoidRepeats([ME, "가람", "가람", "하늘"], ME)).toBe(true);
  });
});

describe("standard season readable cards (contract answer_list_scope)", () => {
  it("never_hold_another_persons_private_body", () => {
    const bodies = readableCards(new FakeApi({ seeds: standardSeeds() })).map((c) => c.body);
    for (const b of PRIVATE_BODIES_OF_OTHERS) expect(bodies).not.toContain(b);
  });
});
