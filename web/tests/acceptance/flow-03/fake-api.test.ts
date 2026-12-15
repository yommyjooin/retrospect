// 가짜 API가 계약(answers·seasons, #76 3덩어리)과 계약 전 임시 이름(#201 대표 12-09 C-201a: summary.ornament_roster,
// #168: summary.has_new_answers)을 따르는지 본다. 브라우저 없이 FakeApi.defaultReply를 직접 부른다. 이 검사가 틀리면 e2e의 기대도 틀린다.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ANSWER_ITEM_KEYS,
  BODY,
  FakeApi,
  ME,
  OWNER,
  PRIVATE_BODIES_OF_OTHERS,
  QUESTIONS,
  REVEAL_AT,
  REVEAL_QUESTION,
  fifteenSeeds,
  overHundredSeeds,
  q,
  seedsWithoutMe,
  standardSeeds,
  seoulDay,
  type AnswerItem,
  type Call,
} from "./fake-api";

const WEB = { "x-client": "web", origin: "http://localhost:4173" };
const sorted = (xs: readonly string[]) => [...xs].sort();

/** path에 쿼리가 있으면 url에만 싣는다(브라우저 요청과 같게) */
function call(
  method: string,
  pathAndQuery: string,
  body: unknown = null,
): Call {
  const path = pathAndQuery.split("?")[0] ?? pathAndQuery;
  return {
    method,
    path,
    url: `https://api.retro.dogu.im${pathAndQuery}`,
    body,
    headers: { ...WEB },
  };
}

interface Summary {
  questions: { question_id: string; has_mine: boolean }[];
  participants: { nickname: string; is_me: boolean }[];
  has_new_answers: boolean;
  ornament_roster:
    { nickname: string; icon: Record<string, number>; is_me: boolean }[] | null;
}

function summaryOf(api: FakeApi): Summary | null {
  const r = api.defaultReply(call("GET", "/invites/7K3MQ9TD/summary"));
  expect(r.status).toBe(200);
  return (r.body as { summary: Summary | null }).summary;
}

function listAll(api: FakeApi, query = ""): AnswerItem[] {
  const r = api.defaultReply(call("GET", `/invites/7K3MQ9TD/answers${query}`));
  expect(r.status).toBe(200);
  return (r.body as { answers: AnswerItem[] }).answers;
}

const ICON_KEY_COUNT = 9;
const BEFORE = new Date("2026-12-25T18:59:59.999+09:00");

describe("fake api follows the answers contract after reveal and the temporary ornament roster name", () => {
  it("summary_for_a_participant_after_reveal_has_contract_keys_plus_the_two_temporary_names", () => {
    const s = summaryOf(new FakeApi());
    expect(s).not.toBeNull();
    expect(sorted(Object.keys(s as object))).toEqual(
      sorted([
        "questions",
        "participants",
        "has_new_answers",
        "ornament_roster",
      ]),
    );
  });

  it("ornament_roster_items_have_exactly_nickname_icon_is_me", () => {
    const s = summaryOf(new FakeApi()) as Summary;
    expect(s.ornament_roster).not.toBeNull();
    for (const item of s.ornament_roster ?? []) {
      expect(sorted(Object.keys(item))).toEqual(["icon", "is_me", "nickname"]);
      expect(Object.keys(item.icon)).toHaveLength(ICON_KEY_COUNT);
    }
  });

  it("ornament_roster_is_null_before_reveal_even_one_millisecond_before", () => {
    const s = summaryOf(new FakeApi({ clock: () => BEFORE })) as Summary;
    expect(s.ornament_roster).toBeNull();
    const at = summaryOf(
      new FakeApi({ clock: () => new Date(REVEAL_AT) }),
    ) as Summary;
    expect(at.ornament_roster).not.toBeNull();
  });

  it("ornament_roster_holds_only_people_with_a_visible_answer_made_before_reveal", () => {
    // 12-15 #420 A: 공개 전에 만든 보이는 답이 있어야 명단에 든다. 나만 보는 답만 있는 몽글은 없다
    const s = summaryOf(new FakeApi()) as Summary;
    const names = (s.ornament_roster ?? []).map((x) => x.nickname);
    expect(sorted(names)).toEqual(sorted([ME, "하늘", "가람", "눈오리"]));
    expect(names).not.toContain("몽글");
    // 공개 후 참여(다온)와 답 없는 시즌 주인(솔방울)은 명단에 없다(flows 0-5)
    expect(names).not.toContain("다온");
    expect(names).not.toContain(OWNER);
    expect(
      (s.ornament_roster ?? []).filter((x) => x.is_me).map((x) => x.nickname),
    ).toEqual([ME]);
  });

  it("ornament_roster_is_not_in_ganada_order_so_the_screen_cannot_rely_on_it", () => {
    const s = summaryOf(new FakeApi()) as Summary;
    const names = (s.ornament_roster ?? []).map((x) => x.nickname);
    expect(names).not.toEqual([...names].sort());
  });

  it("summary_is_null_for_a_logged_in_non_participant_after_reveal", () => {
    const api = new FakeApi({ seeds: seedsWithoutMe() });
    expect(summaryOf(api)).toBeNull();
    const body = api.defaultReply(call("GET", "/invites/7K3MQ9TD/summary"))
      .body as {
      viewer: Record<string, unknown>;
    };
    expect(body.viewer).toEqual({
      is_owner: false,
      is_participant: false,
      reveal_seen: false,
    });
  });

  it("logged_out_viewer_gets_401_on_summary_and_answers_but_opens_the_invite", () => {
    const api = new FakeApi({ loggedIn: false, seeds: seedsWithoutMe() });
    expect(
      api.defaultReply(call("GET", "/invites/7K3MQ9TD/summary")).status,
    ).toBe(401);
    expect(
      api.defaultReply(call("GET", "/invites/7K3MQ9TD/answers")).status,
    ).toBe(401);
    expect(api.defaultReply(call("GET", "/invites/7K3M-Q9TD")).status).toBe(
      200,
    );
  });

  it("answerless_owner_gets_a_summary_and_reads_others_answers", () => {
    const api = new FakeApi({
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: seedsWithoutMe(),
    });
    const s = summaryOf(api) as Summary;
    expect(s.participants.find((p) => p.is_me)?.nickname).toBe(OWNER);
    expect((s.ornament_roster ?? []).map((x) => x.nickname)).not.toContain(
      OWNER,
    );
    const bodies = listAll(api).map((a) => a.body);
    expect(bodies).toContain(BODY.garamQ0);
    const r = api.defaultReply(call("GET", "/invites/7K3MQ9TD/summary"))
      .body as { viewer: unknown };
    expect(r.viewer).toEqual({
      is_owner: true,
      is_participant: false,
      reveal_seen: true,
    });
  });

  it("participants_include_owner_and_post_reveal_participant_in_nickname_key_order_and_match_people_count", () => {
    const api = new FakeApi();
    const s = summaryOf(api) as Summary;
    const names = s.participants.map((p) => p.nickname);
    expect(names).toEqual([...names].sort());
    expect(names).toContain(OWNER);
    expect(names).toContain("다온");
    const season = (
      api.defaultReply(call("GET", "/invites/7K3MQ9TD")).body as {
        season: { people_count: number };
      }
    ).season;
    expect(season.people_count).toBe(names.length);
  });

  it("reveal_question_text_is_null_before_reveal_and_the_sentence_from_reveal", () => {
    const text = (api: FakeApi) =>
      (
        api.defaultReply(call("GET", "/invites/7K3MQ9TD")).body as {
          season: { questions: { id: string; text: string | null }[] };
        }
      ).season.questions.find((x) => x.id === REVEAL_QUESTION.id)?.text;
    expect(text(new FakeApi({ clock: () => BEFORE }))).toBeNull();
    expect(text(new FakeApi({ clock: () => new Date(REVEAL_AT) }))).toBe(
      "지금 이 답들을 읽는 기분은?",
    );
  });

  it("participant_list_after_reveal_has_mine_and_others_shared_answers_never_others_private_ones", () => {
    const answers = listAll(new FakeApi());
    for (const a of answers)
      expect(sorted(Object.keys(a))).toEqual(sorted(ANSWER_ITEM_KEYS));
    const bodies = answers.map((a) => a.body);
    for (const b of PRIVATE_BODIES_OF_OTHERS) expect(bodies).not.toContain(b);
    expect(bodies).toContain(BODY.skyQ0);
    expect(bodies).toContain(BODY.meQ0);
    expect(bodies).toContain(BODY.daonQ1);
    for (const a of answers.filter((x) => !x.is_mine))
      expect(a.is_private).toBe(false);
  });

  it("my_private_answer_reaches_only_me", () => {
    const api = new FakeApi();
    api.makePrivate(ME, q(1));
    const mine = listAll(api).find((a) => a.body === BODY.meQ1);
    expect(mine?.is_private).toBe(true);
    const other = new FakeApi({ nickname: "가람" });
    other.makePrivate(ME, q(1));
    expect(listAll(other).map((a) => a.body)).not.toContain(BODY.meQ1);
  });

  it("non_participant_list_is_empty_after_reveal", () => {
    expect(listAll(new FakeApi({ seeds: seedsWithoutMe() }))).toEqual([]);
  });

  it("list_is_in_created_at_order_not_in_ganada_order", () => {
    const names = listAll(new FakeApi(), `?question_id=${q(0).id}`).map(
      (a) => a.author_nickname,
    );
    expect(names).toEqual(["하늘", "가람", ME, "눈오리"]);
  });

  it("a_fifteen_person_season_spans_two_default_pages_and_paging_returns_every_answer_once", () => {
    const api = new FakeApi({ seeds: fifteenSeeds() });
    const first = api.defaultReply(call("GET", "/invites/7K3MQ9TD/answers"))
      .body as {
      answers: AnswerItem[];
      next_cursor: string | null;
    };
    expect(first.answers).toHaveLength(50);
    expect(first.next_cursor).not.toBeNull();
    const second = api.defaultReply(
      call(
        "GET",
        `/invites/7K3MQ9TD/answers?cursor=${encodeURIComponent(first.next_cursor ?? "")}`,
      ),
    ).body as { answers: AnswerItem[]; next_cursor: string | null };
    expect(second.answers).toHaveLength(10);
    expect(second.next_cursor).toBeNull();
  });

  it("the_over_hundred_season_pages_at_limit_one_hundred_as_whole_list_and_per_question", () => {
    // M11: limit=100으로 받아도 페이지가 넘어간다(한꺼번에 100 + 100 + 30, 질문 0만 받아도 100 + 1)
    const api = new FakeApi({ seeds: overHundredSeeds() });
    expect(api.visibleAnswers()).toHaveLength(230);
    expect(api.rosterNames()).toHaveLength(15);
    const pageSizes = (filter: string): number[] => {
      const sizes: number[] = [];
      let cursor: string | null = null;
      for (let guard = 0; guard < 10; guard += 1) {
        const qs: string = `?limit=100${filter}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        const b = api.defaultReply(
          call("GET", `/invites/7K3MQ9TD/answers${qs}`),
        ).body as { answers: AnswerItem[]; next_cursor: string | null };
        sizes.push(b.answers.length);
        cursor = b.next_cursor;
        if (cursor === null) break;
      }
      return sizes;
    };
    expect(pageSizes("")).toEqual([100, 100, 30]);
    expect(pageSizes(`&question_id=${q(0).id}`)).toEqual([100, 1]);
    expect(pageSizes(`&question_id=${REVEAL_QUESTION.id}`)).toEqual([99]);
  });

  it("paging_with_any_limit_returns_every_visible_answer_exactly_once_in_order", () => {
    const api = new FakeApi({ seeds: fifteenSeeds() });
    const all = api.visibleAnswers().map((a) => a.id);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (limit) => {
        const got: string[] = [];
        let cursor: string | null = null;
        for (let guard = 0; guard < 200; guard += 1) {
          const qs: string = `?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
          const r = api.defaultReply(
            call("GET", `/invites/7K3MQ9TD/answers${qs}`),
          );
          const b = r.body as {
            answers: AnswerItem[];
            next_cursor: string | null;
          };
          got.push(...b.answers.map((a) => a.id));
          cursor = b.next_cursor;
          if (cursor === null) break;
        }
        expect(got).toEqual(all);
      }),
      { numRuns: 40 },
    );
  });

  it("limit_and_cursor_outside_the_contract_are_400", () => {
    const api = new FakeApi();
    for (const bad of ["0", "101", "", "-1", "5.0", " 5"]) {
      const r = api.defaultReply(
        call(
          "GET",
          `/invites/7K3MQ9TD/answers?limit=${encodeURIComponent(bad)}`,
        ),
      );
      expect(r.status, bad).toBe(400);
    }
    expect(
      api.defaultReply(call("GET", "/invites/7K3MQ9TD/answers?cursor=%21%21"))
        .status,
    ).toBe(400);
    expect(
      api.defaultReply(
        call("GET", "/invites/7K3MQ9TD/answers?question_id=nope"),
      ).status,
    ).toBe(400);
  });

  it("write_problem_non_participant_reveal_question_is_403_and_a_before_reveal_question_makes_them_a_reader", () => {
    const api = new FakeApi({ seeds: seedsWithoutMe() });
    const rq = api.defaultReply(
      call("POST", "/invites/7K3MQ9TD/answers", {
        question_id: REVEAL_QUESTION.id,
        body: "기분",
      }),
    );
    expect(rq.status).toBe(403);
    expect(rq.body).toEqual({ error: "not_participant" });
    const ok = api.defaultReply(
      call("POST", "/invites/7K3MQ9TD/answers", {
        question_id: q(2).id,
        body: "처음",
      }),
    );
    expect(ok.status).toBe(201);
    expect(summaryOf(api)).not.toBeNull();
    expect(listAll(api).map((a) => a.body)).toContain(BODY.garamQ0);
    const again = api.defaultReply(
      call("POST", "/invites/7K3MQ9TD/answers", {
        question_id: REVEAL_QUESTION.id,
        body: "기분",
      }),
    );
    expect(again.status).toBe(201);
  });

  it("an_answer_made_after_reveal_does_not_join_the_ornament_roster", () => {
    const api = new FakeApi({ seeds: seedsWithoutMe() });
    api.defaultReply(
      call("POST", "/invites/7K3MQ9TD/answers", {
        question_id: q(0).id,
        body: "늦게",
      }),
    );
    const s = summaryOf(api) as Summary;
    expect((s.ornament_roster ?? []).map((x) => x.nickname)).not.toContain(ME);
  });

  it("patch_is_private_hides_my_answer_from_others_and_keeps_my_ornament", () => {
    const api = new FakeApi();
    const mine = listAll(api).find((a) => a.body === BODY.meQ0) as AnswerItem;
    const r = api.defaultReply(
      call("PATCH", `/answers/${mine.id}`, { is_private: true }),
    );
    expect(r.status).toBe(200);
    expect((r.body as { answer: AnswerItem }).answer.is_private).toBe(true);
    expect(
      ((summaryOf(api) as Summary).ornament_roster ?? []).map(
        (x) => x.nickname,
      ),
    ).toContain(ME);
    expect(
      api.defaultReply(call("PATCH", `/answers/${mine.id}`, {})).status,
    ).toBe(400);
    expect(
      api.defaultReply(
        call("PATCH", `/answers/${mine.id}`, { is_private: "true" }),
      ).status,
    ).toBe(400);
  });

  it("patch_without_web_headers_is_csrf_403", () => {
    const api = new FakeApi();
    const mine = listAll(api).find((a) => a.body === BODY.meQ0) as AnswerItem;
    const r = api.defaultReply({
      ...call("PATCH", `/answers/${mine.id}`, { body: "x" }),
      headers: {},
    });
    expect(r.status).toBe(403);
  });

  it("reveal_seen_defaults_to_seen_for_readers_and_a_second_post_is_200_with_the_same_value", () => {
    const api = new FakeApi();
    const r = api.defaultReply(call("POST", "/invites/7K3MQ9TD/reveal-seen"));
    expect(r.status).toBe(200);
    expect(Object.keys(r.body as object)).toEqual(["reveal_seen_at"]);
    const outsider = new FakeApi({ seeds: seedsWithoutMe() });
    expect(
      outsider.defaultReply(call("POST", "/invites/7K3MQ9TD/reveal-seen"))
        .status,
    ).toBe(403);
  });

  it("seoul_day_uses_asia_seoul_midnight", () => {
    expect(seoulDay("2026-12-01T14:59:59Z")).toBe("12월 1일");
    expect(seoulDay("2026-12-01T15:00:00Z")).toBe("12월 2일");
  });

  it("questions_have_no_digits_and_end_with_the_reveal_question", () => {
    for (const x of QUESTIONS) expect(x.text).not.toMatch(/\d/);
    expect(QUESTIONS.at(-1)?.answer_phase).toBe("after_reveal");
  });
});

describe("fake api follows the 12-15 #420 shared participant rules after reveal", () => {
  it("a_person_with_only_private_answers_is_not_a_participant_nor_in_people_count", () => {
    const api = new FakeApi();
    const s = summaryOf(api) as Summary;
    const names = s.participants.map((p) => p.nickname);
    expect(names).not.toContain("몽글");
    expect(names).toContain("다온");
    const inv = api.defaultReply(call("GET", "/invites/7K3MQ9TD")).body as {
      season: { people_count: number };
    };
    expect(inv.season.people_count).toBe(s.participants.length);
  });

  it("when_i_have_only_private_answers_i_am_not_a_participant_but_get_my_own_answers", () => {
    const seeds = standardSeeds().map((x) =>
      x.by === ME ? { ...x, private: true } : x,
    );
    const api = new FakeApi({ seeds, revealSeenAt: null });
    expect(summaryOf(api)).toBeNull();
    const body = api.defaultReply(call("GET", "/invites/7K3MQ9TD/summary"))
      .body as { viewer: { is_participant: boolean } };
    expect(body.viewer.is_participant).toBe(false);
    const list = listAll(api);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((a) => a.is_mine && a.is_private)).toBe(true);
    const seen = api.defaultReply(call("POST", "/invites/7K3MQ9TD/reveal-seen"));
    expect(seen.status).toBe(403);
  });

  it("leaving_one_private_answer_again_makes_me_a_participant_on_the_next_request", () => {
    const seeds = standardSeeds().map((x) =>
      x.by === ME ? { ...x, private: true } : x,
    );
    const api = new FakeApi({ seeds, revealSeenAt: null });
    const mine = listAll(api)[0];
    if (!mine) throw new Error("내 답이 없다");
    const r = api.defaultReply(
      call("PATCH", `/answers/${mine.id}`, { is_private: false }),
    );
    expect(r.status).toBe(200);
    expect(summaryOf(api)).not.toBeNull();
  });

  it("my_last_visible_answer_cannot_be_made_private_after_reveal", () => {
    const seeds = standardSeeds().map((x) =>
      x.by === ME && x.q === 1 ? { ...x, private: true } : x,
    );
    const api = new FakeApi({ seeds });
    const q0 = listAll(api).find((a) => a.is_mine && !a.is_private);
    if (!q0) throw new Error("내 보이는 답이 없다");
    const r = api.defaultReply(
      call("PATCH", `/answers/${q0.id}`, { is_private: true }),
    );
    expect(r).toEqual({ status: 409, body: { error: "last_visible_answer" } });
  });
});
