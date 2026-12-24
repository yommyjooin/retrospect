// #737: 모의 API(MSW, npm run dev) 예시 시즌의 질문은 대표가 넣은 11개(+ 공개일 질문 12번째)이고 구역 배치는 명세대로다.
// 명세: docs/design/flows/02-yard-before.md "모의 API 예시 시즌의 질문 (12-24 #737)"(표 순서 1–11, 구역, 공개일 질문 12번째),
// 계약 seasons InviteSeason.questions[](position, answer_phase, zone, 공개 전 공개일 질문 text null).
// 대표 원문(12-24 #737): "내가 넣은 이 질문들로 샘플 데이터를 변경해줘."
// 질문 글은 표 "모의 문장" 칸(12-24 대표 "추천대로", content-writer 다듬은 안, 4번 안 A)과 한 글자도 다르지 않다(시험 2-M1–2-M3).
// 모의 내부 함수에 기대지 않고 handlers의 응답만 본다(../flow-04/mock-reveal-question.test.ts와 같은 방식).
import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiClient } from "#lib/api/index.js";
import { handlers } from "../../../src/mocks/handlers";
import { ORIGINAL_ONLY, OWNER_QUESTIONS } from "./owner-questions";

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

const api = createApiClient({
  baseUrl: "http://localhost:8080",
  transport: {
    credentials: "include",
    client: "web",
    authorization: () => Promise.resolve(null),
  },
});

type Q = {
  id: string;
  position: number;
  text: string | null;
  answer_phase: string;
  zone?: string | null;
};

/** frontend.md 5절 "모의 시즌 `7K3M-Q9TD`" */
const MOCK_CODE = "7K3M-Q9TD";

async function inviteQuestions(): Promise<Q[]> {
  const res = await api.request("GET", "/invites/{code}", {
    params: { code: MOCK_CODE },
  });
  expect(res.status).toBe(200);
  const qs = (res.data as { season: { questions: Q[] } }).season.questions;
  return [...qs].sort((a, b) => a.position - b.position);
}

describe("mock example season questions are the owner eleven (#737)", () => {
  it("example_season_has_eleven_before_reveal_questions_in_the_owner_order", async () => {
    // 2-M1: 11개, 글자는 "모의 문장" 칸과 한 글자도 다르지 않다(띄어쓰기 포함), 순서 1–11
    const before = (await inviteQuestions()).filter(
      (x) => x.answer_phase === "before_reveal",
    );
    expect(before.map((x) => x.text)).toEqual(
      OWNER_QUESTIONS.map((x) => x.text),
    );
  });

  it("example_season_texts_have_none_of_the_original_only_words", async () => {
    // 2-M2: 4번 "상대방", 5번 "함께 했던", 7번 "해주고", 9번 끝 "있을까?", 11번 "한가지"·"해봤으면" 0개
    const before = (await inviteQuestions()).filter(
      (x) => x.answer_phase === "before_reveal",
    );
    const found = ORIGINAL_ONLY.filter(([n, w]) => {
      const t = before[n - 1]?.text ?? "";
      return w === "있을까?" ? t.endsWith(w) : t.includes(w);
    });
    expect(found).toEqual([]);
  });

  it("example_season_zones_are_past_one_to_five_present_six_to_eight_future_nine_to_eleven", async () => {
    const before = (await inviteQuestions()).filter(
      (x) => x.answer_phase === "before_reveal",
    );
    expect(before.map((x) => x.zone)).toEqual([
      "past",
      "past",
      "past",
      "past",
      "past",
      "present",
      "present",
      "present",
      "future",
      "future",
      "future",
    ]);
  });

  it("example_season_keeps_one_reveal_day_question_as_the_twelfth_with_no_zone_and_no_text_before_reveal", async () => {
    const all = await inviteQuestions();
    expect(all).toHaveLength(12);
    const reveal = all.filter((x) => x.answer_phase === "after_reveal");
    expect(reveal).toHaveLength(1);
    expect(all.at(-1)?.answer_phase, "공개일 질문은 12번째(맨 끝)").toBe(
      "after_reveal",
    );
    expect(reveal[0]?.zone ?? null).toBeNull();
    // 모의 시즌은 늘 공개 전이라 공개일 질문 글은 null(계약 #137)
    expect(reveal[0]?.text).toBeNull();
  });

  it("example_season_question_ids_are_unique_and_positions_increase", async () => {
    const all = await inviteQuestions();
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
    for (let i = 1; i < all.length; i += 1)
      expect(all[i]?.position ?? 0).toBeGreaterThan(all[i - 1]?.position ?? 0);
  });

  it("example_season_has_none_of_the_old_three_sample_questions", async () => {
    // 앞 판 예시 질문 셋은 빠진다(대표 원문 "이 질문들로 변경")
    const texts = (await inviteQuestions()).map((x) => x.text ?? "");
    const owner = new Set(OWNER_QUESTIONS.map((x) => x.text));
    expect(texts.filter((t) => t !== "" && !owner.has(t))).toEqual([]);
  });
});
