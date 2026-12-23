// #730 QA 반려 뒤: 모의 API 안에서 한 계정이 보는 것끼리 맞는다. 어떤 번호로 로그인하든.
// 기본 계정(끝자리 0000)만 보던 mock-keepsake.test.ts의 빈칸: 새 번호로 로그인하면 시즌 탭에 공개된 함께한 시즌(J01N-BBBB)이 있고
// 요약이 참여자인데 GET /me/azit keepsakes가 []였다(도착 장면은 뜨는데 아지트엔 시작 카드, 대표 #730 12번 증상).
//
// 명세:
// - 계약 azits.md "용어": 근거 답 = 보이는 답(보이는 질문의, is_private false), 받은 기념품 = 근거 답이 있는 공개된 시즌의
//   (object_type, 기념품 해)마다 하나, 곧 올 기념품 = 근거 답이 있는 공개 전 시즌마다 하나(같은 해 받은 것이 있으면 없음).
//   기념품 해 = reveal_at을 Asia/Seoul로 바꾼 해. 지운·닫힌 시즌의 답도 근거 답이다.
// - 계약 answers.md: 요약 viewer.is_participant = 그 시즌에 보이는 답이 있다.
// - docs/engineering/frontend.md 모의 API 상태: GET /me/azit 기념품은 답에서 계산한다(쓰던 번호 계정 말고도 같은 셈이 맞아야 한다),
//   끝자리 4891~4895는 기념품이 고정이다(근거 답 없이 받은 것이 있다) → 아래 (c)에서만 뺀다.
// - flows 11 "12/25 아지트 탭 화면": 시작 카드는 목록 없음(keepsakes [])일 때만.
//
// 지킬 성질(번호를 fast-check로 만들고, 새 번호·0000·1111을 늘 넣는다):
// (a) 시즌 탭(GET /seasons)의 공개된 시즌 중 요약이 참여자인 것마다 그 해의 받은 기념품이 있다. 그런 시즌이 있으면 keepsakes는 비지 않는다.
// (b) 다이어리(GET /me/diary)의 공개된 묶음 중 보이는 답이 있는 것마다 그 해의 받은 기념품이 있다.
// (c) 반대로(고정 번호 4891~4895 빼고) 받은 기념품의 해마다 시즌 탭(공개된 참여 시즌)이나 다이어리(공개된 묶음, 보이는 답 있음)에 그 해의 시즌이 있다.
//     공개 전 시즌은 받은 기념품으로 세지 않는다.
// 화면이 읽는 모의 응답만 본다(모의 내부 함수에 기대지 않는다). 방식: mock-keepsake.test.ts와 같다.
import fc from "fast-check";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiClient } from "#lib/api/index.js";
import { handlers } from "../../../src/mocks/handlers";

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

type Req = (
  method: string,
  path: string,
  o?: { params?: Record<string, string>; body?: unknown },
) => Promise<{ status: number; data: unknown }>;

function client(): Req {
  const api = createApiClient({
    baseUrl: "http://localhost:8080",
    transport: {
      credentials: "include",
      client: "web",
      authorization: () => Promise.resolve(null),
    },
  });
  return api.request.bind(api) as unknown as Req;
}

interface MyKeepsake {
  object_type: string;
  year: number;
  state: string;
}
interface SeasonItem {
  invite_code: string;
  reveal_at: string;
}
interface DiaryAnswer {
  question_state: string;
  is_private: boolean;
}
interface DiarySeason {
  reveal_at: string;
  revealed: boolean;
  invite_code: string | null;
  answers: DiaryAnswer[];
}

/** 계약 "기념품 해": reveal_at을 Asia/Seoul로 바꾼 날짜의 해 */
const seoulYear = (iso: string) =>
  new Date(Date.parse(iso) + 9 * 3_600_000).getUTCFullYear();

/** frontend.md: 끝자리 4891~4895는 기념품이 고정(근거 답 없음) */
const FIXED_KEEPSAKE = /489[1-5]$/;

/** 늘 넣는 번호: QA가 본 새 번호, 쓰던 번호 0000(털실), 1111(닉네임 전) */
const ALWAYS = ["01055557777", "01012340000", "01012341111"];

/** 010 + 8자리. 고정 번호(4891~4895)도 나올 수 있다 */
const phoneArb = fc.stringMatching(/^[0-9]{8}$/).map((d) => `010${d}`);

async function login(request: Req, phone: string): Promise<void> {
  await request("POST", "/auth/otp/request", { body: { phone } });
  const res = await request("POST", "/auth/otp/verify", {
    body: { phone, code: "123456" },
  });
  expect(res.status, `${phone} 로그인`).toBe(200);
}

async function allSeasons(request: Req): Promise<SeasonItem[]> {
  const items: SeasonItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const res = await request(
      "GET",
      cursor ? `/seasons?cursor=${encodeURIComponent(cursor)}` : "/seasons",
    );
    if (res.status !== 200) return items;
    const body = res.data as {
      seasons: SeasonItem[];
      next_cursor: string | null;
    };
    items.push(...body.seasons);
    cursor = body.next_cursor;
    if (!cursor) break;
  }
  return items;
}

async function allDiary(request: Req): Promise<DiarySeason[]> {
  const out: DiarySeason[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const res = await request(
      "GET",
      cursor ? `/me/diary?cursor=${encodeURIComponent(cursor)}` : "/me/diary",
    );
    if (res.status !== 200) return out;
    const body = res.data as {
      seasons: DiarySeason[];
      next_cursor: string | null;
    };
    out.push(...body.seasons);
    cursor = body.next_cursor;
    if (!cursor) break;
  }
  return out;
}

/** 시즌 탭의 공개된 시즌 중 요약 viewer.is_participant가 true인 것 */
async function revealedParticipating(
  request: Req,
  now: number,
): Promise<SeasonItem[]> {
  const out: SeasonItem[] = [];
  for (const it of await allSeasons(request)) {
    if (Date.parse(it.reveal_at) > now) continue;
    const s = await request("GET", "/invites/{code}/summary", {
      params: { code: it.invite_code },
    });
    if (s.status !== 200) continue;
    const viewer = (s.data as { viewer?: { is_participant?: boolean } } | null)
      ?.viewer;
    if (viewer?.is_participant === true) out.push(it);
  }
  return out;
}

const hasVisibleAnswer = (d: DiarySeason) =>
  d.answers.some(
    (a) => a.question_state === "visible" && a.is_private === false,
  );

interface View {
  phone: string;
  joined: SeasonItem[];
  diary: DiarySeason[];
  keepsakes: MyKeepsake[];
}

async function viewOf(phone: string): Promise<View> {
  const request = client();
  await login(request, phone);
  const now = Date.now();
  const joined = await revealedParticipating(request, now);
  const diary = await allDiary(request);
  const res = await request("GET", "/me/azit");
  // 닉네임 전 계정이 아지트를 못 열면(계약 밖 상태) 기념품은 볼 수 없다. 그때도 (a)·(b)는 "볼 시즌이 있는데 기념품 없음"으로 실패한다
  const keepsakes =
    res.status === 200
      ? (res.data as { keepsakes: MyKeepsake[] }).keepsakes
      : [];
  return { phone, joined, diary, keepsakes };
}

const received = (v: View) => v.keepsakes.filter((k) => k.state === "received");

/** (a) 시즌 탭의 공개된 참여 시즌마다 그 해의 받은 기념품 */
function checkSeasonTab(v: View): string[] {
  const out: string[] = [];
  for (const s of v.joined) {
    const year = seoulYear(s.reveal_at);
    if (!received(v).some((k) => k.year === year))
      out.push(
        `${v.phone}: 시즌 탭 ${s.invite_code}(공개 ${s.reveal_at}, 요약 참여자)인데 ${year} 받은 기념품 없음. keepsakes ${JSON.stringify(v.keepsakes)}`,
      );
  }
  if (v.joined.length > 0 && v.keepsakes.length === 0)
    out.push(
      `${v.phone}: 공개된 참여 시즌이 있는데 keepsakes가 [](시작 카드가 나온다)`,
    );
  return out;
}

/** (b) 다이어리의 공개된 묶음(보이는 답 있음)마다 그 해의 받은 기념품 */
function checkDiary(v: View): string[] {
  const out: string[] = [];
  for (const d of v.diary) {
    if (!d.revealed || !hasVisibleAnswer(d)) continue;
    const year = seoulYear(d.reveal_at);
    if (!received(v).some((k) => k.year === year))
      out.push(
        `${v.phone}: 다이어리 ${d.invite_code ?? "(지운 시즌)"}(공개됨, 보이는 답 있음)인데 ${year} 받은 기념품 없음. keepsakes ${JSON.stringify(v.keepsakes)}`,
      );
  }
  return out;
}

/**
 * (c) 받은 기념품의 해마다 그 해의 근거 시즌이 이 계정 화면에 있다: 시즌 탭의 공개된 참여 시즌, 또는 다이어리의 공개된 묶음(보이는 답 있음).
 * 둘을 합친다: 모의 다이어리는 예시 시즌 하나만 묶는다(frontend.md 모의 상태 "GET /me/diary"). 고정 번호는 뺀다
 */
function checkNoKeepsakeWithoutSeason(v: View): string[] {
  if (FIXED_KEEPSAKE.test(v.phone)) return [];
  const years = new Set([
    ...v.diary
      .filter((d) => d.revealed && hasVisibleAnswer(d))
      .map((d) => seoulYear(d.reveal_at)),
    ...v.joined.map((s) => seoulYear(s.reveal_at)),
  ]);
  return received(v)
    .filter((k) => !years.has(k.year))
    .map(
      (k) =>
        `${v.phone}: 받은 기념품 ${k.year} ${k.object_type}의 근거(공개된 시즌의 보이는 답)가 시즌 탭·다이어리에 없다. 시즌 탭 ${JSON.stringify(v.joined.map((x) => [x.invite_code, x.reveal_at]))}, 다이어리 ${JSON.stringify(v.diary.map((d) => [d.invite_code, d.reveal_at, d.revealed, hasVisibleAnswer(d)]))}`,
    );
}

describe("mock: every account sees keepsakes that match its seasons (#730 QA)", () => {
  it.each(ALWAYS)(
    "season_tab_revealed_participating_seasons_give_received_keepsakes_for_%s",
    async (phone) => {
      const v = await viewOf(phone);
      expect(checkSeasonTab(v)).toEqual([]);
    },
  );

  it.each(ALWAYS)(
    "diary_revealed_seasons_with_a_visible_answer_give_received_keepsakes_for_%s",
    async (phone) => {
      const v = await viewOf(phone);
      expect(checkDiary(v)).toEqual([]);
    },
  );

  it.each(ALWAYS)(
    "no_received_keepsake_without_a_revealed_season_on_screen_for_%s",
    async (phone) => {
      const v = await viewOf(phone);
      expect(checkNoKeepsakeWithoutSeason(v)).toEqual([]);
    },
  );

  it("the_new_number_qa_used_sees_a_revealed_participating_season_so_the_checks_are_not_empty", async () => {
    // QA가 본 상태(새 번호에도 J01N-BBBB가 공개된 참여 시즌)가 바뀌어 그런 시즌이 없어지면 위 (a)는 빈 말이 된다.
    // 그래도 괜찮은 쪽(시즌을 감추고 기념품도 없음)이면 (a)~(c)가 다 통과해야 하므로 여기서는 기본 계정만 빈 말이 아님을 본다.
    const v = await viewOf("01012340000");
    expect(
      v.joined.length,
      "기본 계정(0000)에게 공개된 참여 시즌이 있다(모의 머리말 J01N-BBBB)",
    ).toBeGreaterThan(0);
  });

  it("for_any_phone_number_season_tab_diary_and_keepsakes_agree", async () => {
    await fc.assert(
      fc.asyncProperty(phoneArb, async (phone) => {
        const v = await viewOf(phone);
        const bad = [
          ...checkSeasonTab(v),
          ...checkDiary(v),
          ...checkNoKeepsakeWithoutSeason(v),
        ];
        expect(bad).toEqual([]);
      }),
      { numRuns: 25, examples: ALWAYS.map((p) => [p] as [string]) },
    );
  }, 120_000);
});
