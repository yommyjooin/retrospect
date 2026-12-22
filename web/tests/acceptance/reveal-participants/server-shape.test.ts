// 이슈 #679: 가짜 API(모의 API MSW, 흐름 03 인수 테스트 가짜)의 시즌 요약이 진짜 서버 모양을 넘지 않는다.
// 기준은 서버가 만든 web/src/lib/api/openapi.json의 SummaryResult(→ SeasonSummary·SummaryParticipant·SummaryViewer).
// 앞 판의 모의 API·가짜는 서버에 없는 summary.ornament_roster를 줘서 그 키만 읽는 화면의 버그(공개 후 마당에 사람 없음)를 숨겼다.
import { readFileSync } from "node:fs";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_BASE_URL, createApiClient } from "#lib/api/index.js";
import { handlers } from "../../../src/mocks/handlers";
import { FakeApi, REVEAL_AT, seedsWithoutMe } from "../flow-03/fake-api";
import { SUMMARY_RESULT, extraKeys, schemaKeys } from "./server-shape";

const WEB = { "x-client": "web", origin: "http://localhost:4173" };

/**
 * 서버가 아직 보내지 않는데 모의 API가 주는 키 가운데, 이 이슈 밖에서 따로 다룰 것(README 모호한 점 1).
 * ornament_roster는 여기에 넣지 않는다.
 */
const KNOWN_MOCK_ONLY = new Set(["$.summary.has_new_answers"]);

/** 모의 API의 초대 코드(src/mocks/seasons.ts 머리말): 공개 전·공개 후·닫힌·나만 보는 답만 있는 시즌 */
const MOCK_CODES = [
  "7K3M-Q9TD",
  "M1NE-AAAA",
  "M1NE-BBBB",
  "M1NE-CCCC",
  "M1NE-DDDD",
  "M1NE-EEEE",
  "M1NE-FFFF",
  "J01N-AAAA",
  "J01N-BBBB",
  "J01N-CCCC",
] as const;

describe("the server summary shape from openapi", () => {
  it("summary_endpoint_answers_with_summary_result", () => {
    const doc = JSON.parse(
      readFileSync(
        new URL("../../../src/lib/api/openapi.json", import.meta.url),
        "utf8",
      ),
    ) as {
      paths: Record<
        string,
        {
          get?: {
            responses: Record<
              string,
              { content?: Record<string, { schema?: { $ref?: string } }> }
            >;
          };
        }
      >;
    };
    const ref =
      doc.paths["/invites/{code}/summary"]?.get?.responses["200"]?.content?.[
        "application/json"
      ]?.schema?.$ref;
    expect(ref).toBe(`#/components/schemas/${SUMMARY_RESULT}`);
  });

  it("season_summary_has_exactly_questions_and_participants_and_no_ornament_roster", () => {
    expect(schemaKeys("SeasonSummary")).toEqual(["participants", "questions"]);
    expect(schemaKeys("SummaryParticipant")).toEqual([
      "icon",
      "is_me",
      "nickname",
    ]);
  });

  it("the_checker_flags_ornament_roster_as_a_key_the_server_does_not_send", () => {
    const body = {
      season: {},
      viewer: { is_owner: true, is_participant: true, reveal_seen: true },
      summary: {
        questions: [],
        participants: [],
        ornament_roster: [],
      },
    };
    expect(extraKeys(SUMMARY_RESULT, body)).toEqual([
      "$.summary.ornament_roster",
    ]);
  });

  it("the_checker_flags_extra_keys_inside_participant_items_and_viewer", () => {
    const body = {
      season: {},
      viewer: { is_owner: true, is_participant: true, reveal_seen: true, x: 1 },
      summary: {
        questions: [{ question_id: "q", has_mine: false, count: 2 }],
        participants: [{ nickname: "털실", icon: {}, is_me: true, seat: 3 }],
      },
    };
    expect(extraKeys(SUMMARY_RESULT, body).sort()).toEqual(
      [
        "$.viewer.x",
        "$.summary.questions[0].count",
        "$.summary.participants[0].seat",
      ].sort(),
    );
  });

  it("the_checker_accepts_a_null_summary_and_a_server_shaped_one", () => {
    const viewer = {
      is_owner: false,
      is_participant: false,
      reveal_seen: false,
    };
    expect(
      extraKeys(SUMMARY_RESULT, { season: {}, viewer, summary: null }),
    ).toEqual([]);
    expect(
      extraKeys(SUMMARY_RESULT, {
        season: {},
        viewer,
        summary: {
          questions: [{ question_id: "q", has_mine: true }],
          participants: [{ nickname: "털실", icon: {}, is_me: true }],
        },
      }),
    ).toEqual([]);
  });
});

describe("acceptance fake api (flow 03) sends the server summary shape", () => {
  function summaryBody(api: FakeApi): unknown {
    const r = api.defaultReply({
      method: "GET",
      path: "/invites/7K3MQ9TD/summary",
      url: "https://api.retro.dogu.im/invites/7K3MQ9TD/summary",
      body: null,
      headers: { ...WEB },
    });
    expect(r.status).toBe(200);
    return r.body;
  }

  const BEFORE = new Date(Date.parse(REVEAL_AT) - 1);
  const cases: [string, () => FakeApi][] = [
    ["participant_after_reveal", () => new FakeApi()],
    [
      "participant_at_reveal",
      () => new FakeApi({ clock: () => new Date(REVEAL_AT) }),
    ],
    [
      "participant_1ms_before_reveal",
      () => new FakeApi({ clock: () => BEFORE }),
    ],
    [
      "answerless_owner_after_reveal",
      () => new FakeApi({ viewerIsOwner: true, seeds: seedsWithoutMe() }),
    ],
    ["outsider_after_reveal", () => new FakeApi({ seeds: seedsWithoutMe() })],
  ];
  for (const [name, make] of cases) {
    it(`fake_summary_has_no_key_the_server_does_not_send_for_${name}`, () => {
      expect(extraKeys(SUMMARY_RESULT, summaryBody(make()))).toEqual([]);
    });
  }
});

describe("msw mock api sends no summary key the server does not send", () => {
  const server = setupServer(...handlers);
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterAll(() => server.close());

  const api = createApiClient({
    baseUrl: API_BASE_URL,
    transport: {
      credentials: "include",
      client: "web",
      authorization: () => Promise.resolve(null),
    },
  });

  async function collect(): Promise<string[]> {
    const found: string[] = [];
    for (const code of MOCK_CODES) {
      const res = await api.request("GET", "/invites/{code}/summary", {
        params: { code },
      });
      if (res.status !== 200) continue;
      for (const k of extraKeys(SUMMARY_RESULT, res.data))
        found.push(`${code} ${k}`);
    }
    return found;
  }

  it("mock_summaries_after_login_have_no_ornament_roster_or_other_unknown_key", async () => {
    await api.request("POST", "/auth/otp/verify", {
      body: { phone: "01012340000", code: "123456" },
    });
    const found = await collect();
    const unknown = found.filter(
      (x) => !KNOWN_MOCK_ONLY.has(x.split(" ")[1] ?? ""),
    );
    expect(unknown).toEqual([]);
    expect(found.filter((x) => x.includes("ornament_roster"))).toEqual([]);
  });

  it("mock_summaries_after_login_cover_a_revealed_season_with_participants", async () => {
    // 위 검사가 빈 말이 되지 않게: 공개 후 내 시즌(M1NE-CCCC) 요약에 participants가 있고 나 하나가 is_me다
    const res = await api.request("GET", "/invites/{code}/summary", {
      params: { code: "M1NE-CCCC" },
    });
    expect(res.status).toBe(200);
    const summary = (
      res.data as { summary: { participants: { is_me: boolean }[] } | null }
    ).summary;
    expect(summary).not.toBeNull();
    expect(summary?.participants.length ?? 0).toBeGreaterThan(0);
    expect(summary?.participants.filter((p) => p.is_me)).toHaveLength(1);
  });
});
