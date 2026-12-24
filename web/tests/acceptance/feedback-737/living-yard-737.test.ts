// #737 F7a: 공개 후 살아 있는 마당의 새 값(순수 함수). 씨앗과 난수 값을 시험이 넣는다. 통계로 보지 않는다.
// 명세: docs/design/flows/07-after-reveal.md "살아 있는 마당 (12-22 #714)" 사건 차례·출연진·움직임 줄이기 줄,
// "마당 값 (12-24 #737 F7a)"(값 표, 눈 내림 표, 상황 표, 시험하는 법, 시험 문장 2·7·8·9·13·14·15·16). e31a11d6.
// 대표 원문(12-24 #737 7): "눈싸움/토끼도 더 빨리 나오게 해줘. 지금 너무 오래 기다려야함." 값은 시안 scene-1224.md 7a.
// 씨앗·순서표 모양은 ../feedback-714-scene/contract.ts(createLivingYard), 새 이름은 ./living-contract.ts.
import { beforeAll, describe, expect, it } from "vitest";
import type {
  LivingYardApi,
  LivingYardInput,
} from "../feedback-714-scene/contract";
import { loadLivingYard } from "../feedback-714-scene/load";
import { loadLivingValues, type LivingValuesApi } from "./living-contract";

let yard: LivingYardApi;
let values: LivingValuesApi;
beforeAll(async () => {
  yard = await loadLivingYard();
  values = await loadLivingValues();
});

/** 시험하는 법: 범위 문장은 씨앗 여러 개(1–500)에서 모두 맞아야 한다 */
const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);
const plain = (seed: number): LivingYardInput => ({
  seed,
  width: 390,
  height: 700,
  blocked: [],
});
const HORIZON = 5 * 60_000;

describe("first slots and cast (07 시험 7·8)", () => {
  it("every_seed_from_1_to_500_starts_with_both_rabbit_and_snowball_kids_in_the_cast", () => {
    const bad = SEEDS.filter((seed) => {
      const cast = yard.createLivingYard(plain(seed)).castAt(0);
      return !cast.includes("rabbit") || !cast.includes("snowball_kids");
    });
    expect(bad, "처음 출연진에 토끼·눈싸움이 없는 씨앗").toEqual([]);
  });

  it("every_seed_from_1_to_500_has_the_rabbit_at_1_5_seconds_and_snowball_kids_next", () => {
    const bad: string[] = [];
    for (const seed of SEEDS) {
      const [a, b] = yard.createLivingYard(plain(seed)).slots(20_000);
      if (a?.start !== 1_500 || a.kind !== "rabbit")
        bad.push(`seed ${seed} 첫 칸 ${JSON.stringify(a)}`);
      if (b?.kind !== "snowball_kids")
        bad.push(`seed ${seed} 둘째 칸 ${JSON.stringify(b)}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("slot gaps and rests (07 시험 2·13)", () => {
  it("every_seed_from_1_to_500_has_slot_gaps_from_5_to_8_seconds_and_no_event_twice_in_a_row", () => {
    const bad: string[] = [];
    for (const seed of SEEDS) {
      const slots = yard.createLivingYard(plain(seed)).slots(HORIZON);
      for (let i = 1; i < slots.length; i += 1) {
        const gap = (slots[i]?.start ?? 0) - (slots[i - 1]?.start ?? 0);
        if (gap < 5_000 || gap > 8_000)
          bad.push(`seed ${seed} 칸 ${i}: ${gap}ms`);
        const k = slots[i]?.kind ?? null;
        if (k !== null && k === (slots[i - 1]?.kind ?? null))
          bad.push(`seed ${seed} 칸 ${i}: ${k} 연달아`);
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("the_gap_is_5000_at_r_0_and_below_8000_as_r_nears_1", () => {
    expect(values.livingGapMs(0)).toBe(5_000);
    expect(values.livingGapMs(0.5)).toBe(6_500);
    const top = values.livingGapMs(1 - Number.EPSILON);
    expect(top).toBeLessThan(8_000);
    expect(top).toBeGreaterThan(7_999);
  });

  it("a_slot_is_a_rest_when_r_is_below_0_1_and_an_event_at_0_1", () => {
    expect(values.livingSlotIsRest(0.09, 2), "r = 0.09 → 쉼").toBe(true);
    expect(values.livingSlotIsRest(0, 5), "r = 0 → 쉼").toBe(true);
    expect(values.livingSlotIsRest(0.1, 2), "r = 0.1 → 사건").toBe(false);
    expect(values.livingSlotIsRest(0.5, 7)).toBe(false);
  });

  it("the_first_two_slots_are_never_rests", () => {
    for (const r of [0, 0.05, 0.09, 0.0999]) {
      expect(values.livingSlotIsRest(r, 0), `첫 칸 r=${r}`).toBe(false);
      expect(values.livingSlotIsRest(r, 1), `둘째 칸 r=${r}`).toBe(false);
    }
  });
});

describe("stars (07 시험 9)", () => {
  it("band_star_count_is_round_130_times_rows_times_0_02", () => {
    for (let n = 1; n <= 60; n += 1)
      expect(values.bandStarCount(n), `띠 줄 ${n}`).toBe(
        Math.round(130 * n * 0.02),
      );
  });

  it("twenty_four_scene_stars_twinkle", () => {
    expect(values.sceneTwinklingStarCount()).toBe(24);
  });
});

describe("snow (07 시험 14)", () => {
  const input = { seed: 20261225, width: 390, height: 700 };

  it("the_back_layer_has_26_flakes_looping_in_24s_behind_the_tree", () => {
    const { back } = values.livingSnow(input);
    expect(back.flakes).toHaveLength(26);
    expect(back.loopMs).toBe(24_000);
    expect(back.depth).toBe("behind_tree");
  });

  it("the_front_layer_has_12_flakes_looping_in_11s_in_front_of_the_tree_with_one_in_four_two_cells", () => {
    const { front } = values.livingSnow(input);
    expect(front.flakes).toHaveLength(12);
    expect(front.loopMs).toBe(11_000);
    expect(front.depth).toBe("front_of_tree");
    // 1칸, 4개 중 1개는 2×2칸: 가장 작은 눈송이 폭의 두 배인 것이 3개
    const unit = Math.min(...front.flakes.map((f) => f.w));
    expect(
      front.flakes.filter((f) => Math.abs(f.w - unit * 2) < 1e-6),
    ).toHaveLength(3);
    expect(
      front.flakes.filter((f) => Math.abs(f.w - unit) < 1e-6),
    ).toHaveLength(9);
  });

  it("the_same_seed_gives_the_same_flake_places_and_flakes_stay_inside_the_yard", () => {
    for (const seed of [1, 2, 77, 500]) {
      const a = values.livingSnow({ ...input, seed });
      expect(values.livingSnow({ ...input, seed })).toEqual(a);
      for (const f of [...a.back.flakes, ...a.front.flakes]) {
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x + f.w).toBeLessThanOrEqual(input.width);
      }
    }
  });
});

describe("reduced motion and slow devices (07 시험 15·16)", () => {
  it("every_seed_from_1_to_500_has_a_still_rabbit_and_two_or_three_footprints", () => {
    const bad = SEEDS.filter((seed) => {
      const s = yard.createLivingYard(plain(seed)).still();
      return (
        s.figure?.kind !== "rabbit" ||
        s.footprints.length < 2 ||
        s.footprints.length > 3
      );
    });
    expect(bad).toEqual([]);
  });

  it("slow_devices_drop_front_snow_then_sky_then_ground_and_keep_back_snow", () => {
    const set = (n: number) => [...values.livingLayersAfterDrops(n)].sort();
    expect(set(0)).toEqual(["ground", "sky", "snow_back", "snow_front"]);
    expect(set(1)).toEqual(["ground", "sky", "snow_back"]);
    expect(set(2)).toEqual(["ground", "snow_back"]);
    expect(set(3)).toEqual(["snow_back"]);
    expect(set(4), "뒤 눈 겹은 끄지 않는다").toEqual(["snow_back"]);
  });
});
