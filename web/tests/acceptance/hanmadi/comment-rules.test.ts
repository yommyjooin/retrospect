// comment-rules.ts와 한마디 가짜 API(fake-comments.ts)가 계약(contracts/comments.md, 12-17 동작 변경 포함)대로 답하는지 본다.
// 이 검사가 틀리면 e2e의 기대도 틀린다. 브라우저 없이 Vitest(Node)에서 돈다. 성질은 fast-check로 많은 입력에 대해 본다.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FakeApi, ME, q, seedsWithoutMe, type Call } from "../flow-03/fake-api";
import {
  RATE_LIMIT,
  RATE_WINDOW_MS,
  isRateLimited,
  retryAfterSeconds,
  COMMENT_MAX,
  canToggleHidden,
  cleanCommentBody,
  commentsFor,
  countLeaks,
  isHiddenFor,
  sortComments,
  type StoredComment,
} from "./comment-rules";
import {
  COMMENT_ITEM_KEYS,
  DELETE_COMMENT,
  FakeComments,
  GET_COMMENTS,
  PATCH_COMMENT,
  POST_COMMENT,
  commentRouteKey,
  type CommentItem,
} from "./fake-comments";
import {
  C,
  GARAM_Q0,
  MY_Q0,
  manyMineOnGaram,
  rateLimitedByMe,
  onMyAnswer,
  othersOnGaram,
  withMineOnGaram,
  withMineOnMyAnswer,
} from "./scenarios";

const ORIGIN = "http://localhost:4173";

function call(method: string, path: string, body: unknown = null): Call {
  return {
    method,
    path,
    url: `https://api.example${path}`,
    body,
    headers: { "x-client": "web", origin: ORIGIN },
  };
}

const items = (fake: FakeComments, answerId: string): CommentItem[] => {
  const r = fake.defaultReply(call("GET", `/answers/${answerId}/comments`));
  expect(r.status).toBe(200);
  return (r.body as { items: CommentItem[] }).items;
};

const post = (fake: FakeComments, answerId: string, body: unknown) =>
  fake.defaultReply(call("POST", `/answers/${answerId}/comments`, body));

const NAMES = ["털실", "가람", "하늘", "눈오리"] as const;

const commentArb = fc.record({
  id: fc.uuid(),
  answerId: fc.constant("a"),
  by: fc.constantFrom(...NAMES),
  body: fc.string({ minLength: 1, maxLength: 5 }),
  createdAt: fc
    .integer({ min: Date.parse("2026-12-25T10:00:00Z"), max: Date.parse("2026-12-31T00:00:00Z") })
    .map((t) => new Date(t).toISOString()),
  isHidden: fc.boolean(),
});

describe("comment body rule", () => {
  it("accepts_exactly_200_characters_and_rejects_201", () => {
    expect(cleanCommentBody("가".repeat(COMMENT_MAX))).toBe("가".repeat(COMMENT_MAX));
    expect(cleanCommentBody("가".repeat(COMMENT_MAX + 1))).toBeNull();
  });

  it("rejects_empty_whitespace_and_non_strings", () => {
    for (const v of ["", "   ", "　", 3, null, undefined, ["가"], { body: "가" }]) {
      expect(cleanCommentBody(v)).toBeNull();
    }
  });

  it("padded_text_is_trimmed_and_counted_without_padding", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: COMMENT_MAX }),
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 30 }),
        (n, left, right) => {
          const core = "눈".repeat(n);
          expect(cleanCommentBody(`${" ".repeat(left)}${core}${" ".repeat(right)}`)).toBe(core);
        },
      ),
    );
  });

  it("counts_code_points_not_utf16_units", () => {
    // 이모지 하나는 UTF-16 두 단위지만 한 글자다
    expect(cleanCommentBody("🎄".repeat(COMMENT_MAX))).toBe("🎄".repeat(COMMENT_MAX));
    expect(cleanCommentBody("🎄".repeat(COMMENT_MAX + 1))).toBeNull();
  });
});

describe("who sees which comment", () => {
  it("a_third_person_never_sees_a_hidden_comment", () => {
    fc.assert(
      fc.property(fc.array(commentArb, { maxLength: 20 }), (xs) => {
        // 답 주인 가람, 보는 사람 하늘: 하늘이 쓴 것이 아니면 숨긴 것은 없다
        for (const c of commentsFor("하늘", "가람", xs)) {
          expect(!c.isHidden || c.by === "하늘").toBe(true);
        }
      }),
    );
  });

  it("the_answer_owner_sees_every_comment", () => {
    fc.assert(
      fc.property(fc.array(commentArb, { maxLength: 20 }), (xs) => {
        expect(commentsFor("가람", "가람", xs)).toHaveLength(xs.length);
      }),
    );
  });

  it("the_author_sees_own_hidden_comment", () => {
    fc.assert(
      fc.property(fc.array(commentArb, { maxLength: 20 }), (xs) => {
        const mine = xs.filter((c) => c.by === ME);
        const shown = commentsFor(ME, "가람", xs).filter((c) => c.by === ME);
        expect(shown).toHaveLength(mine.length);
      }),
    );
  });

  it("is_hidden_is_null_for_everyone_but_the_answer_owner", () => {
    fc.assert(
      fc.property(commentArb, fc.constantFrom(...NAMES), (c, viewer) => {
        const v = isHiddenFor(viewer, "가람", c);
        if (viewer === "가람") expect(v).toBe(c.isHidden);
        else expect(v).toBeNull();
      }),
    );
  });

  it("comments_are_sorted_newest_first_then_id_descending", () => {
    fc.assert(
      fc.property(fc.array(commentArb, { maxLength: 20 }), (xs) => {
        const s = sortComments(xs);
        for (let i = 1; i < s.length; i += 1) {
          const a = s[i - 1] as StoredComment;
          const b = s[i] as StoredComment;
          const d = Date.parse(a.createdAt) - Date.parse(b.createdAt);
          expect(d > 0 || (d === 0 && a.id >= b.id)).toBe(true);
        }
      }),
    );
  });

  it("only_the_answer_owner_may_hide_and_never_their_own_comment", () => {
    fc.assert(
      fc.property(commentArb, fc.constantFrom(...NAMES), (c, viewer) => {
        expect(canToggleHidden(viewer, "가람", c)).toBe(viewer === "가람" && c.by !== "가람");
      }),
    );
  });
});

describe("count leak checker", () => {
  it("finds_the_count_written_anywhere_in_text_without_digits", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 30 }).map((s) => s.replace(/\d/g, "")),
        fc.string({ maxLength: 30 }).map((s) => s.replace(/\d/g, "")),
        fc.integer({ min: 1, max: 99 }),
        (a, b, n) => {
          expect(countLeaks(`${a} ${n} ${b}`, n).length).toBeGreaterThan(0);
        },
      ),
    );
  });

  it("finds_hanmadi_number_and_number_gae_patterns_for_any_number", () => {
    expect(countLeaks("한마디 7", 3)).not.toEqual([]);
    expect(countLeaks("한마디(12)", 3)).not.toEqual([]);
    expect(countLeaks("5개", 3)).not.toEqual([]);
  });

  it("ignores_allowed_date_text", () => {
    const text = "가람 12월 25일 하늘 12월 26일";
    expect(countLeaks(text, 25, ["12월 25일", "12월 26일"])).toEqual([]);
    expect(countLeaks(text, 3, ["12월 25일", "12월 26일"])).toEqual([]);
  });
});

describe("fake comments api follows the contract", () => {
  it("route_keys_match_the_contract_paths", () => {
    expect(commentRouteKey("GET", "/answers/x/comments")).toBe(GET_COMMENTS);
    expect(commentRouteKey("POST", "/answers/x/comments")).toBe(POST_COMMENT);
    expect(commentRouteKey("DELETE", "/comments/x")).toBe(DELETE_COMMENT);
    expect(commentRouteKey("PATCH", "/comments/x")).toBe(PATCH_COMMENT);
    expect(commentRouteKey("GET", "/answers/x")).toBeNull();
    expect(commentRouteKey("GET", "/invites/x/answers")).toBeNull();
  });

  it("item_keys_are_exactly_the_contract_keys", () => {
    const fake = new FakeComments(new FakeApi(), withMineOnGaram());
    for (const x of items(fake, fake.answerIdOf(GARAM_Q0.by, GARAM_Q0.q))) {
      expect(Object.keys(x).sort()).toEqual([...COMMENT_ITEM_KEYS]);
    }
  });

  it("list_is_newest_first_and_marks_mine", () => {
    const fake = new FakeComments(new FakeApi(), withMineOnGaram());
    const xs = items(fake, fake.answerIdOf("가람", 0));
    expect(xs.map((x) => x.body)).toEqual([C.meOnGaram, C.duckOnGaram, C.skyOnGaram]);
    expect(xs.map((x) => x.is_mine)).toEqual([true, false, false]);
    expect(xs.every((x) => x.is_hidden === null)).toBe(true);
  });

  it("owner_gets_hidden_flags_and_hidden_ones", () => {
    const fake = new FakeComments(new FakeApi(), onMyAnswer(["가람"]));
    const xs = items(fake, fake.answerIdOf(MY_Q0.by, MY_Q0.q));
    expect(xs).toHaveLength(3);
    expect(xs.find((x) => x.body === C.garamOnMe)?.is_hidden).toBe(true);
    expect(xs.find((x) => x.body === C.skyOnMe)?.is_hidden).toBe(false);
  });

  it("post_trims_and_appends_with_is_hidden_null", () => {
    const fake = new FakeComments(new FakeApi(), othersOnGaram());
    const id = fake.answerIdOf("가람", 0);
    const r = post(fake, id, { body: "  고마워요  " });
    expect(r.status).toBe(201);
    const made = r.body as CommentItem;
    expect(made.body).toBe("고마워요");
    expect(made.is_mine).toBe(true);
    expect(made.is_hidden).toBeNull();
    expect(items(fake, id)[0]?.body).toBe("고마워요");
  });

  it("post_body_errors", () => {
    const fake = new FakeComments(new FakeApi(), []);
    const id = fake.answerIdOf("가람", 0);
    expect(post(fake, id, {}).body).toEqual({ error: "invalid_body" });
    expect(post(fake, id, "text").body).toEqual({ error: "invalid_body" });
    expect(post(fake, id, { body: "   " }).body).toEqual({ error: "invalid_comment_body" });
    expect(post(fake, id, { body: "가".repeat(COMMENT_MAX + 1) }).body).toEqual({ error: "invalid_comment_body" });
    expect(post(fake, id, { body: "가".repeat(COMMENT_MAX) }).status).toBe(201);
  });

  it("post_on_own_answer_is_201_with_is_hidden_false_and_comes_first", () => {
    const fake = new FakeComments(new FakeApi(), onMyAnswer());
    const id = fake.answerIdOf(ME, 0);
    const r = post(fake, id, { body: "나에게" });
    expect(r.status).toBe(201);
    const made = r.body as CommentItem;
    expect(made.is_mine).toBe(true);
    expect(made.is_hidden).toBe(false);
    const xs = items(fake, id);
    expect(xs[0]?.body).toBe("나에게");
    expect(xs[0]?.is_hidden).toBe(false);
  });

  it("no_response_is_ever_own_answer", () => {
    const fake = new FakeComments(new FakeApi(), onMyAnswer());
    for (const body of [{ body: "가" }, { body: "" }, {}]) {
      expect(post(fake, fake.answerIdOf(ME, 0), body).body).not.toEqual({ error: "own_answer" });
    }
  });

  it("comment_on_my_private_answer_is_201_and_seen_only_by_me", () => {
    const api = new FakeApi();
    const fake = new FakeComments(api, onMyAnswer());
    api.makePrivate(ME, q(0));
    const id = fake.answerIdOf(ME, 0);
    expect(post(fake, id, { body: "나만 보는 답에 나만" }).status).toBe(201);
    expect(items(fake, id).map((x) => x.body)).toContain("나만 보는 답에 나만");
    // 다른 계정(가람이 보는 계정)에게는 그 답이 없는 답과 같다: 털실이 자기 나만 보는 답에 쓴 한마디는 가람에게 가지 않는다
    const garamApi = new FakeApi({ nickname: "가람" });
    const garamView = new FakeComments(garamApi, withMineOnMyAnswer());
    garamApi.makePrivate(ME, q(0));
    const tId = garamView.answerIdOf(ME, 0);
    expect(garamView.defaultReply(call("GET", `/answers/${tId}/comments`)).status).toBe(404);
    expect(post(garamView, tId, { body: "몰래" }).status).toBe(404);
  });

  it("there_is_no_count_limit_per_answer", () => {
    const fake = new FakeComments(new FakeApi(), manyMineOnGaram());
    const id = fake.answerIdOf("가람", 0);
    expect(fake.commentsOn(id)).toHaveLength(21);
    expect(post(fake, id, { body: "스물두 번째" }).status).toBe(201);
  });

  it("no_response_is_ever_comment_limit_or_solo_season", () => {
    const fake = new FakeComments(new FakeApi(), [...manyMineOnGaram(), ...rateLimitedByMe()]);
    for (const id of [fake.answerIdOf("가람", 0), fake.answerIdOf(ME, 0)]) {
      const body = post(fake, id, { body: "가" }).body as { error?: string } | undefined;
      expect(["comment_limit", "solo_season"]).not.toContain(body?.error);
    }
  });

  it("eleventh_comment_within_sixty_seconds_across_answers_is_429_with_retry_after", () => {
    const fake = new FakeComments(new FakeApi(), rateLimitedByMe());
    const r = post(fake, fake.answerIdOf("눈오리", 0), { body: "하나 더" });
    expect(r.status).toBe(429);
    expect(r.body).toEqual({ error: "too_many_requests" });
    const ra = Number(r.headers?.["retry-after"]);
    expect(Number.isInteger(ra) && ra >= 1 && ra <= 60).toBe(true);
  });

  it("tenth_is_201_eleventh_is_429_and_rejected_requests_are_not_counted", () => {
    let now = Date.parse("2026-12-26T12:00:00+09:00");
    const fake = new FakeComments(new FakeApi({ clock: () => new Date(now) }), []);
    const ids = [fake.answerIdOf("가람", 0), fake.answerIdOf("하늘", 0), fake.answerIdOf(ME, 0)];
    for (let i = 0; i < RATE_LIMIT; i += 1) {
      expect(post(fake, ids[i % ids.length] ?? "", { body: `한마디 ${"가나다라마바사아자차"[i] ?? ""}` }).status).toBe(201);
      now += 1_000;
    }
    expect(post(fake, ids[0] ?? "", { body: "넘침" }).status).toBe(429);
    expect(post(fake, ids[0] ?? "", { body: "또 넘침" }).status).toBe(429);
    expect(fake.comments).toHaveLength(RATE_LIMIT);
    // 첫 한마디가 창을 벗어나면 하나 쓸 수 있다(거절된 두 요청은 세지 않았다)
    now = Date.parse("2026-12-26T12:00:00+09:00") + RATE_WINDOW_MS;
    expect(post(fake, ids[0] ?? "", { body: "창이 지남" }).status).toBe(201);
    expect(post(fake, ids[0] ?? "", { body: "다시 넘침" }).status).toBe(429);
  });

  it("other_accounts_comments_are_not_counted", () => {
    const seeds = rateLimitedByMe().map((x) => ({ ...x, by: "눈오리" }));
    const fake = new FakeComments(new FakeApi(), seeds);
    expect(post(fake, fake.answerIdOf("가람", 0), { body: "내 첫 한마디" }).status).toBe(201);
  });

  it("rate_window_rule_properties", () => {
    const now = Date.parse("2026-12-26T12:00:00+09:00");
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -120_000, max: 0 }), { maxLength: 15 }), (offsets) => {
        const xs: StoredComment[] = offsets.map((o, i) => ({
          id: `id-${i}`,
          answerId: `a-${i % 3}`,
          by: ME,
          body: "가",
          createdAt: new Date(now + o).toISOString(),
          isHidden: i % 2 === 0,
        }));
        const inside = offsets.filter((o) => o > -RATE_WINDOW_MS).length;
        expect(isRateLimited(ME, now, xs)).toBe(inside >= RATE_LIMIT);
        const ra = retryAfterSeconds(ME, now, xs);
        expect(ra).toBeGreaterThanOrEqual(1);
        expect(ra).toBeLessThanOrEqual(60);
      }),
    );
  });

  it("before_reveal_get_and_post_are_409_not_revealed", () => {
    const api = new FakeApi({ revealAt: "2026-12-31T19:00:00+09:00" });
    const fake = new FakeComments(api, []);
    const id = fake.answerIdOf("가람", 0);
    expect(fake.defaultReply(call("GET", `/answers/${id}/comments`)).body).toEqual({ error: "not_revealed" });
    expect(post(fake, id, { body: "일찍" }).body).toEqual({ error: "not_revealed" });
  });

  it("reveal_boundary_one_ms_before_is_409_and_at_reveal_is_200", () => {
    const revealAt = "2026-12-25T19:00:00+09:00";
    const before = new FakeComments(new FakeApi({ clock: () => new Date(Date.parse(revealAt) - 1) }), []);
    const at = new FakeComments(new FakeApi({ clock: () => new Date(revealAt) }), []);
    const path = (f: FakeComments) => `/answers/${f.answerIdOf("가람", 0)}/comments`;
    expect(before.defaultReply(call("GET", path(before))).status).toBe(409);
    expect(at.defaultReply(call("GET", path(at))).status).toBe(200);
  });

  it("person_who_has_not_joined_gets_403_not_participant", () => {
    const fake = new FakeComments(new FakeApi({ seeds: seedsWithoutMe() }), []);
    const id = fake.answerIdOf("가람", 0);
    expect(fake.defaultReply(call("GET", `/answers/${id}/comments`)).body).toEqual({ error: "not_participant" });
    expect(post(fake, id, { body: "몰래" }).body).toEqual({ error: "not_participant" });
  });

  it("not_logged_in_gets_401", () => {
    const fake = new FakeComments(new FakeApi({ loggedIn: false, seeds: seedsWithoutMe() }), []);
    const id = fake.answerIdOf("가람", 0);
    expect(fake.defaultReply(call("GET", `/answers/${id}/comments`)).status).toBe(401);
  });

  it("others_private_answer_is_404_and_owner_still_gets_its_comments", () => {
    const api = new FakeApi();
    const fake = new FakeComments(api, [...othersOnGaram(), ...onMyAnswer()]);
    api.makePrivate("가람", q(0));
    const garam = fake.answerIdOf("가람", 0);
    expect(fake.defaultReply(call("GET", `/answers/${garam}/comments`)).status).toBe(404);
    expect(post(fake, garam, { body: "늦었다" }).status).toBe(404);
    api.makePrivate(ME, q(0));
    expect(items(fake, fake.answerIdOf(ME, 0))).toHaveLength(3);
  });

  it("delete_only_my_comment_and_twice_is_404", () => {
    const fake = new FakeComments(new FakeApi(), withMineOnGaram());
    const others = fake.comments.find((c) => c.by !== ME) as StoredComment;
    const mine = fake.comments.find((c) => c.by === ME) as StoredComment;
    expect(fake.defaultReply(call("DELETE", `/comments/${others.id}`)).status).toBe(404);
    expect(fake.defaultReply(call("DELETE", `/comments/${mine.id}`)).status).toBe(204);
    expect(fake.defaultReply(call("DELETE", `/comments/${mine.id}`)).status).toBe(404);
  });

  it("patch_only_by_the_answer_owner_and_author_gets_404", () => {
    const fake = new FakeComments(new FakeApi(), [...withMineOnGaram(), ...onMyAnswer()]);
    const onMine = fake.comments.find((c) => c.body === C.garamOnMe) as StoredComment;
    const myOnGaram = fake.comments.find((c) => c.body === C.meOnGaram) as StoredComment;
    const r = fake.defaultReply(call("PATCH", `/comments/${onMine.id}`, { is_hidden: true }));
    expect(r.status).toBe(200);
    expect((r.body as CommentItem).is_hidden).toBe(true);
    expect(fake.defaultReply(call("PATCH", `/comments/${myOnGaram.id}`, { is_hidden: true })).status).toBe(404);
    expect(fake.defaultReply(call("PATCH", `/comments/${onMine.id}`, { is_hidden: "yes" })).status).toBe(400);
    expect(fake.defaultReply(call("PATCH", `/comments/${onMine.id}`, {})).status).toBe(400);
  });

  it("patch_on_my_own_comment_on_my_answer_is_404", () => {
    const fake = new FakeComments(new FakeApi(), withMineOnMyAnswer());
    const own = fake.comments.find((c) => c.body === C.meOnMe) as StoredComment;
    expect(fake.defaultReply(call("PATCH", `/comments/${own.id}`, { is_hidden: true })).status).toBe(404);
    expect(own.isHidden).toBe(false);
    expect(fake.defaultReply(call("DELETE", `/comments/${own.id}`)).status).toBe(204);
  });

  it("state_changing_request_without_web_headers_is_403", () => {
    const fake = new FakeComments(new FakeApi(), []);
    const id = fake.answerIdOf("가람", 0);
    const bare: Call = { ...call("POST", `/answers/${id}/comments`, { body: "가" }), headers: {} };
    expect(fake.defaultReply(bare)).toEqual({ status: 403, body: { error: "forbidden" } });
  });
});
