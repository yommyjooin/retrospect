// 계약 전 임시 이름(#168)을 읽고 쓰는 곳이 한 곳인지, 모양이 결정 댓글과 같은지 본다.
import { describe, expect, it } from "vitest";
import type { AnswerItemWire } from "#lib/api/index.js";
import { patchBodyOf } from "./hang";
import {
  answerPatch,
  isPrivateAnswer,
  summaryHasNewAnswers,
} from "./pending-wire";

const icon = {
  skin: 0,
  hair_style: 0,
  hair_color: 0,
  headwear: 0,
  headwear_color: 0,
  accessory: 0,
  accessory_color: 0,
  outfit_color: 0,
  scarf_color: 0,
};
// 생성 타입에 is_private가 생겼다(#181). 잘못된 값도 넣어 보려고 그 칸만 unknown으로 연다.
function item(
  over: Omit<Partial<AnswerItemWire>, "is_private"> & { is_private?: unknown },
): AnswerItemWire {
  return {
    id: "a",
    question_id: "q",
    author_nickname: "털실",
    author_icon: icon,
    created_at: "2026-12-01T00:00:00Z",
    body: "글",
    is_mine: true,
    ...over,
  } as AnswerItemWire;
}

describe("is_private(C-168a)", () => {
  it("내 답의 is_private: true만 나만 보는 답이다", () => {
    expect(isPrivateAnswer(item({ is_private: true }))).toBe(true);
    expect(isPrivateAnswer(item({ is_private: false }))).toBe(false);
    expect(isPrivateAnswer(item({}))).toBe(false);
    expect(isPrivateAnswer(item({ is_private: "true" }))).toBe(false);
  });
  it("남의 행은 is_private가 와도 나만 보는 답으로 보지 않는다", () => {
    expect(isPrivateAnswer(item({ is_mine: false, is_private: true }))).toBe(
      false,
    );
  });
});

describe("PATCH /answers/{answer_id} 본문(C-168a)", () => {
  it("세 모양", () => {
    expect(answerPatch.body("새 글")).toEqual({ body: "새 글" });
    expect(answerPatch.makePrivate()).toEqual({ private: true });
    expect(answerPatch.leaveAgain("새 글")).toEqual({
      body: "새 글",
      private: false,
    });
  });
  it("일마다 보내는 본문: 고쳐 남기기·저장은 body만, 나만 보기는 private만(고치던 글 없음), 다시 남기기는 둘 다", () => {
    expect(patchBodyOf({ kind: "edit", answerId: "a", body: "x" })).toEqual({
      body: "x",
    });
    expect(
      patchBodyOf({ kind: "save_private", answerId: "a", body: "x" }),
    ).toEqual({ body: "x" });
    expect(patchBodyOf({ kind: "make_private", answerId: "a" })).toEqual({
      private: true,
    });
    expect(
      patchBodyOf({ kind: "leave_again", answerId: "a", body: "x" }),
    ).toEqual({ body: "x", private: false });
  });
  it("본문은 2000자에서 자른다", () => {
    const long = "a".repeat(2005);
    expect(
      patchBodyOf({ kind: "leave_again", answerId: "a", body: long }),
    ).toEqual({
      body: "a".repeat(2000),
      private: false,
    });
  });
});

describe("summary.has_new_answers(C-168b)", () => {
  const base = { questions: [], participants: [] };
  it("bool true일 때만 참", () => {
    expect(
      summaryHasNewAnswers({ ...base, has_new_answers: true } as never),
    ).toBe(true);
    expect(
      summaryHasNewAnswers({ ...base, has_new_answers: false } as never),
    ).toBe(false);
    expect(summaryHasNewAnswers({ ...base, has_new_answers: 3 } as never)).toBe(
      false,
    );
    expect(summaryHasNewAnswers(base)).toBe(false);
    expect(summaryHasNewAnswers(null)).toBe(false);
  });
});
