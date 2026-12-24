// #714 16: 살아 있는 마당 1단계의 씨앗·출연진·순서표·그림 수·금지 구역(순수 함수).
// 명세: docs/design/flows/07-after-reveal.md "살아 있는 마당 (12-22 #714)" 규칙(1단계)·시험 문장 1–4·6,
// 12-24 #737 F7a "마당 값"(e31a11d6): 칸 5–8초, 첫 칸 1.5초 토끼, 처음 출연진에 땅 둘, 정지 토끼. 새 값의 다른 시험은 ../feedback-737/living-yard-737.test.ts.
// 시안 design/explorations/1222-714/azit-714-r2.md R2("고르는 규칙", "자리", "성능 예산").
// 공개 모양은 contract.ts(README "구현이 맞춰야 할 공개 이름"). 구현 코드를 보지 않았다.
import fc from "fast-check";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  LivingBox,
  LivingKind,
  LivingYard,
  LivingYardApi,
  LivingYardInput,
} from "./contract";
import { loadLivingYard } from "./load";

let api: LivingYardApi;
beforeAll(async () => {
  api = await loadLivingYard();
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- 명세 값

/** 1단계 땅 후보(토끼, 눈싸움 아이 둘)와 하늘 후보(별똥별) */
const GROUND: readonly LivingKind[] = ["rabbit", "snowball_kids"];
const SKY: readonly LivingKind[] = ["shooting_star"];
const STAGE1: readonly LivingKind[] = [...GROUND, ...SKY];
/** 사건 칸 간격 5–8초(12-24 #737 F7a, 앞 값 8–14초. C-737k acceptance-change) */
const SLOT_MIN = 5_000;
const SLOT_MAX = 8_000;
/** 첫 칸은 마당이 보이고 1.5초 뒤(12-24 #737 F7a, 앞 판: 첫 칸 시작 명세 없음, 14초 안으로 봄) */
const FIRST_SLOT = 1_500;
/** 4분이 지나면 출연진 하나를 바꾼다 */
const SWAP_AT = 240_000;
/** 동시에 움직이는 것 3개 이하(땅 하나의 그림 둘 이하 + 하늘 하나), 발자국 24개 이하 */
const MAX_MOVING = 3;
const MAX_GROUND = 2;
const MAX_SKY = 1;
const MAX_FOOTPRINTS = 24;
/** 그림을 재는 간격: 걸음 8fps(125ms 칸 걸음, 시안 성능 예산) */
const FRAME_STEP = 125;
/** 순서표를 보는 길이 */
const HORIZON = 10 * 60_000;
/** 그림을 보는 길이(4분 바꿈을 지난다) */
const FRAME_HORIZON = 6 * 60_000;

// ---------------------------------------------------------------- 손잡이

const overlaps = (a: LivingBox, b: LivingBox) =>
  a.x < b.x + b.w - 1e-9 &&
  b.x < a.x + a.w - 1e-9 &&
  a.y < b.y + b.h - 1e-9 &&
  b.y < a.y + a.h - 1e-9;

const inside = (a: LivingBox, width: number, height: number) =>
  a.x >= -1e-9 &&
  a.y >= -1e-9 &&
  a.x + a.w <= width + 1e-9 &&
  a.y + a.h <= height + 1e-9;

const make = (input: LivingYardInput): LivingYard =>
  api.createLivingYard(input);

/** 390×700 마당의 흔한 금지 구역: 머리 띠, 칩, 트리(+얼굴 공), 이름표 하나, 아래 끝 */
const TYPICAL: LivingYardInput = {
  seed: 1,
  width: 390,
  height: 700,
  blocked: [
    { x: 0, y: 0, w: 390, h: 56 },
    { x: 150, y: 60, w: 90, h: 28 },
    { x: 95, y: 110, w: 200, h: 340 },
    { x: 220, y: 300, w: 120, h: 40 },
    { x: 0, y: 650, w: 390, h: 50 },
  ],
};

const plain = (seed: number): LivingYardInput => ({
  seed,
  width: 390,
  height: 700,
  blocked: [],
});

const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });

/** 마당 크기와 그 안의 금지 구역(0–6개, 각 상자는 폭의 40%·높이의 30% 이하) */
const inputArb: fc.Arbitrary<LivingYardInput> = fc
  .tuple(
    seedArb,
    fc.integer({ min: 320, max: 480 }),
    fc.integer({ min: 560, max: 900 }),
  )
  .chain(([seed, width, height]) =>
    fc
      .array(
        fc
          .tuple(
            fc.integer({ min: 0, max: width - 10 }),
            fc.integer({ min: 0, max: height - 10 }),
            fc.integer({ min: 10, max: Math.floor(width * 0.4) }),
            fc.integer({ min: 10, max: Math.floor(height * 0.3) }),
          )
          .map(([x, y, w, h]) => ({
            x,
            y,
            w: Math.min(w, width - x),
            h: Math.min(h, height - y),
          })),
        { maxLength: 6 },
      )
      .map((blocked) => ({ seed, width, height, blocked })),
  );

function frameTimes(until = FRAME_HORIZON): number[] {
  const out: number[] = [];
  for (let t = 0; t <= until; t += FRAME_STEP) out.push(t);
  return out;
}

const kindsOf = (y: LivingYard, until = HORIZON) =>
  y.slots(until).map((s) => s.kind);

// ---------------------------------------------------------------- 1. 씨앗

describe("seed (flows 07 시험 문장 1, 씨앗 줄)", () => {
  it("same_seed_gives_the_same_cast_and_the_same_slot_order", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const a = make(input);
        const b = make({ ...input, blocked: [...input.blocked] });
        expect(b.castAt(0)).toEqual(a.castAt(0));
        expect(b.castAt(SWAP_AT + SLOT_MAX)).toEqual(
          a.castAt(SWAP_AT + SLOT_MAX),
        );
        expect(b.slots(HORIZON)).toEqual(a.slots(HORIZON));
        for (const t of [0, 5_000, 30_000, 90_000, 250_000])
          expect(b.frame(t)).toEqual(a.frame(t));
      }),
      { numRuns: 40 },
    );
  });

  it("the_plan_depends_only_on_the_seed_not_on_math_random_or_the_clock", () => {
    // 씨앗을 넣으면 같은 출연진·같은 순서(시험은 씨앗을 넣는다). 기기 난수·시계를 바꿔도 같다
    const input = plain(20261225);
    const rnd = vi.spyOn(Math, "random").mockReturnValue(0.01);
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    const a = make(input);
    const slotsA = a.slots(HORIZON);
    const castA = a.castAt(0);
    const framesA = [0, 12_000, 60_000, 300_000].map((t) => a.frame(t));
    rnd.mockReturnValue(0.97);
    now.mockReturnValue(9_999_999_999);
    const b = make(input);
    expect(b.castAt(0)).toEqual(castA);
    expect(b.slots(HORIZON)).toEqual(slotsA);
    expect([0, 12_000, 60_000, 300_000].map((t) => b.frame(t))).toEqual(
      framesA,
    );
  });

  it("different_seeds_can_give_different_orders", () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 32; seed += 1)
      orders.add(JSON.stringify(kindsOf(make(plain(seed)))));
    expect(orders.size, "씨앗 32개의 서로 다른 순서 수").toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------- 출연진

describe("cast (flows 07 출연진·오래 머묾 줄)", () => {
  it("the_cast_is_chosen_from_stage_one_candidates_and_has_both_ground_members", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const cast = make(input).castAt(0);
        expect(cast.length).toBeGreaterThan(0);
        expect(new Set(cast).size, "같은 후보가 두 번 없다").toBe(cast.length);
        for (const k of cast) expect(STAGE1).toContain(k);
        // 12-24 #737 F7a: 처음 출연진에 땅 후보 둘(토끼, 눈싸움)이 늘 든다(앞 판: 땅 후보 하나 이상)
        for (const g of GROUND) expect(cast, `처음 출연진에 ${g}`).toContain(g);
      }),
      { numRuns: 100 },
    );
  });

  it("the_cast_stays_the_same_for_the_first_four_minutes", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const y = make(input);
        const first = y.castAt(0);
        for (let t = 0; t < SWAP_AT; t += 7_000)
          expect(y.castAt(t)).toEqual(first);
        expect(y.castAt(SWAP_AT - 1)).toEqual(first);
      }),
      { numRuns: 40 },
    );
  });

  it("after_four_minutes_one_member_of_the_cast_is_swapped", () => {
    // 1단계 후보는 셋이다. 출연진이 셋 다면 바꿀 후보가 없어 이 시험이 보지 않는다(README 모호한 점 L2)
    let checked = 0;
    for (let seed = 0; seed < 200; seed += 1) {
      const y = make(plain(seed));
      const before = y.castAt(0);
      if (before.length >= STAGE1.length) continue;
      checked += 1;
      const after = y.castAt(SWAP_AT + SLOT_MAX);
      expect(after.length, `seed ${seed}`).toBe(before.length);
      const gone = before.filter((k) => !after.includes(k));
      const added = after.filter((k) => !before.includes(k));
      expect(
        [gone.length, added.length],
        `seed ${seed}: 하나만 바뀐다`,
      ).toEqual([1, 1]);
      for (const k of after) expect(STAGE1).toContain(k);
      expect(
        after.some((k) => GROUND.includes(k)),
        "땅 후보 하나 이상",
      ).toBe(true);
    }
    expect(
      checked,
      "바꿀 수 있는 출연진(셋보다 적음)인 씨앗이 있다",
    ).toBeGreaterThan(0);
  });

  it("every_slot_event_belongs_to_the_cast_of_its_time", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const y = make(input);
        for (const s of y.slots(HORIZON))
          if (s.kind !== null) expect(y.castAt(s.start)).toContain(s.kind);
      }),
      { numRuns: 40 },
    );
  });
});

// ---------------------------------------------------------------- 2. 사건 차례

describe("slot order (flows 07 시험 문장 2, 사건 차례 줄)", () => {
  it("slot_starts_are_5_to_8_seconds_apart_and_the_first_starts_at_1_5_seconds", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const slots = make(input).slots(HORIZON);
        expect(slots.length).toBeGreaterThanOrEqual(
          Math.floor(HORIZON / SLOT_MAX),
        );
        const first = slots[0];
        expect(first?.start, "첫 칸은 1.5초(F7a)").toBe(FIRST_SLOT);
        for (let i = 1; i < slots.length; i += 1) {
          const gap = (slots[i]?.start ?? 0) - (slots[i - 1]?.start ?? 0);
          expect(gap, `칸 ${i - 1} → ${i}`).toBeGreaterThanOrEqual(SLOT_MIN);
          expect(gap, `칸 ${i - 1} → ${i}`).toBeLessThanOrEqual(SLOT_MAX);
        }
        for (const s of slots) expect(s.start).toBeLessThanOrEqual(HORIZON);
      }),
      { numRuns: 100 },
    );
  });

  it("the_same_event_never_comes_twice_in_a_row", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const kinds = kindsOf(make(input));
        for (let i = 1; i < kinds.length; i += 1)
          if (kinds[i] !== null)
            expect(kinds[i], `칸 ${i - 1}·${i}`).not.toBe(kinds[i - 1]);
      }),
      { numRuns: 100 },
    );
  });

  it("with_a_one_member_cast_the_event_and_a_rest_alternate", () => {
    // 출연진이 하나뿐인 씨앗만 본다. 그런 씨앗이 없으면 볼 것이 없다(README 모호한 점 L3)
    let checked = 0;
    for (let seed = 0; seed < 500; seed += 1) {
      const y = make(plain(seed));
      const cast = y.castAt(0);
      if (cast.length !== 1) continue;
      checked += 1;
      const kinds = y.slots(SWAP_AT - SLOT_MAX).map((s) => s.kind);
      for (let i = 1; i < kinds.length; i += 1) {
        const pair = [kinds[i - 1] ?? null, kinds[i] ?? null];
        expect(
          pair.filter((k) => k === null).length,
          `seed ${seed} 칸 ${i - 1}·${i}: 사건과 쉼이 번갈아`,
        ).toBe(1);
      }
    }
    expect(
      checked,
      "출연진이 하나뿐인 씨앗 수(0이면 볼 것이 없음)",
    ).toBeGreaterThanOrEqual(0);
  });

  it("a_yard_has_events_not_only_rests", () => {
    for (let seed = 0; seed < 16; seed += 1) {
      const kinds = kindsOf(make(plain(seed)));
      expect(
        kinds.filter((k) => k !== null).length,
        `seed ${seed}: 10분 안의 사건 수`,
      ).toBeGreaterThanOrEqual(Math.floor(HORIZON / SLOT_MAX / 2));
    }
  });
});

// ---------------------------------------------------------------- 3. 그림 수

describe("how much moves (flows 07 시험 문장 3, 동시에 움직이는 것·발자국 줄)", () => {
  it("at_any_time_at_most_three_things_move_two_on_the_ground_and_one_in_the_sky", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const y = make(input);
        for (const t of frameTimes()) {
          const { moving } = y.frame(t);
          const ground = moving.filter((m) => m.layer === "ground");
          const sky = moving.filter((m) => m.layer === "sky");
          expect(moving.length, `t=${t}`).toBeLessThanOrEqual(MAX_MOVING);
          expect(ground.length, `t=${t} 땅`).toBeLessThanOrEqual(MAX_GROUND);
          expect(sky.length, `t=${t} 하늘`).toBeLessThanOrEqual(MAX_SKY);
          expect(
            new Set(ground.map((m) => m.kind)).size,
            `t=${t} 땅 사건은 한 번에 하나`,
          ).toBeLessThanOrEqual(1);
          for (const m of ground) expect(GROUND).toContain(m.kind);
          for (const m of sky) expect(SKY).toContain(m.kind);
        }
      }),
      { numRuns: 20 },
    );
  });

  it("at_any_time_at_most_24_footprints", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const y = make(input);
        for (const t of frameTimes())
          expect(y.frame(t).footprints.length, `t=${t}`).toBeLessThanOrEqual(
            MAX_FOOTPRINTS,
          );
      }),
      { numRuns: 20 },
    );
  });

  it("something_moves_and_footprints_appear_in_an_open_yard", () => {
    // 반례: 아무것도 그리지 않는 구현은 위 두 시험을 통과한다. 금지 구역이 없으면 10분 안에 움직임과 발자국이 있다
    for (let seed = 0; seed < 8; seed += 1) {
      const y = make(plain(seed));
      const times = frameTimes(HORIZON);
      expect(
        times.some((t) => y.frame(t).moving.length > 0),
        `seed ${seed}: 움직이는 그림`,
      ).toBe(true);
      expect(
        times.some((t) => y.frame(t).footprints.length > 0),
        `seed ${seed}: 발자국`,
      ).toBe(true);
    }
  });

  it("with_typical_blocked_zones_something_still_moves", () => {
    for (let seed = 0; seed < 8; seed += 1) {
      const y = make({ ...TYPICAL, seed });
      expect(
        frameTimes(HORIZON).some((t) => y.frame(t).moving.length > 0),
        `seed ${seed}`,
      ).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- 4. 금지 구역

describe("blocked zones (flows 07 시험 문장 4, 금지 구역 줄)", () => {
  it("moving_figures_and_footprints_never_overlap_a_blocked_zone", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const y = make(input);
        for (const t of frameTimes()) {
          const f = y.frame(t);
          const boxes = [...f.moving.map((m) => m.box), ...f.footprints];
          for (const b of boxes)
            for (const z of input.blocked)
              expect(
                overlaps(b, z),
                `t=${t} ${JSON.stringify(b)} ∩ ${JSON.stringify(z)}`,
              ).toBe(false);
        }
      }),
      { numRuns: 20 },
    );
  });

  it("moving_figures_and_footprints_stay_inside_the_yard", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const y = make(input);
        for (const t of frameTimes()) {
          const f = y.frame(t);
          for (const b of [...f.moving.map((m) => m.box), ...f.footprints])
            expect(
              inside(b, input.width, input.height),
              `t=${t} ${JSON.stringify(b)}`,
            ).toBe(true);
        }
      }),
      { numRuns: 20 },
    );
  });

  it("a_yard_blocked_everywhere_draws_nothing", () => {
    // 사건이 금지 구역에 들어가야 하면 그 사건을 건너뛴다
    const y = make({
      seed: 7,
      width: 390,
      height: 700,
      blocked: [{ x: 0, y: 0, w: 390, h: 700 }],
    });
    for (const t of frameTimes(HORIZON)) {
      const f = y.frame(t);
      expect(f.moving, `t=${t}`).toEqual([]);
      expect(f.footprints, `t=${t}`).toEqual([]);
    }
  });

  it("typical_blocked_zones_are_never_crossed", () => {
    for (let seed = 0; seed < 8; seed += 1) {
      const y = make({ ...TYPICAL, seed });
      for (const t of frameTimes(HORIZON)) {
        const f = y.frame(t);
        for (const b of [...f.moving.map((m) => m.box), ...f.footprints])
          for (const z of TYPICAL.blocked)
            expect(overlaps(b, z), `seed ${seed} t=${t}`).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------- 6. 움직임 줄이기

describe("reduced motion (flows 07 시험 문장 6, 움직임 줄이기 줄)", () => {
  it("the_still_picture_is_a_rabbit_and_two_or_three_footprints", () => {
    // 12-24 #737 F7a(시험 15): 정지 토끼 한 마리 + 발자국 두세 개(앞 판: 출연진 중 하나의 정지 그림)
    fc.assert(
      fc.property(seedArb, (seed) => {
        const y = make(plain(seed));
        const s = y.still();
        expect(s.figure, "정지 그림 하나").not.toBeNull();
        expect(s.figure?.kind, "정지 토끼").toBe("rabbit");
        expect(s.footprints.length).toBeGreaterThanOrEqual(2);
        expect(s.footprints.length).toBeLessThanOrEqual(3);
      }),
      { numRuns: 100 },
    );
  });

  it("the_still_picture_avoids_blocked_zones_and_stays_inside", () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const s = make(input).still();
        const boxes = [...(s.figure ? [s.figure.box] : []), ...s.footprints];
        for (const b of boxes) {
          expect(inside(b, input.width, input.height)).toBe(true);
          for (const z of input.blocked) expect(overlaps(b, z)).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("the_still_picture_is_the_same_for_the_same_seed_and_can_differ_between_visits", () => {
    const pictures = new Set<string>();
    for (let seed = 0; seed < 32; seed += 1) {
      const a = make(plain(seed)).still();
      expect(make(plain(seed)).still()).toEqual(a);
      pictures.add(JSON.stringify(a));
    }
    expect(pictures.size, "방문마다 다름").toBeGreaterThan(1);
  });
});
