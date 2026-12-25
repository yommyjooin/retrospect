// 땅 사건의 자리(#765 Q2-765a B, 순수 함수): 맞는 자리가 하나라도 있으면 어느 씨앗에서도 그 사건이 나온다. 없으면 건너뛴다.
// 명세: docs/design/flows/07-after-reveal.md 시험 문장 26, 23. 공개 모양은 ../feedback-714-scene/contract.ts.
// 자리가 있는지는 시험이 짐작하지 않는다: 씨앗 하나에서라도 나왔으면 자리가 있다는 증거다. 그러면 모든 씨앗에서 나와야 한다.
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { LivingBox, LivingKind, LivingYardApi, LivingYardInput } from '../feedback-714-scene/contract';
import { loadLivingYard } from '../feedback-714-scene/load';

let api: LivingYardApi;
beforeAll(async () => {
	api = await loadLivingYard();
});

type Place = Omit<LivingYardInput, 'seed'>;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** 자리를 모두 훑는 구현도 느린 CI에서 끝나게 */
const SLOW = 60_000;
const FIRST: readonly LivingKind[] = ['rabbit', 'snowball_kids'];

/** 이 씨앗에서 첫 칸·둘째 칸의 사건이 그 칸 안에 그려졌나 */
function shows(place: Place, seed: number): Record<string, boolean> {
	const y = api.createLivingYard({ ...place, seed });
	const slots = y.slots(30_000);
	return Object.fromEntries(
		FIRST.map((kind, i) => {
			const from = slots[i]?.start ?? 0;
			const to = slots[i + 1]?.start ?? from + 5_000;
			for (let t = from; t < to; t += 125) if (y.frame(t).moving.some((m) => m.kind === kind)) return [kind, true];
			return [kind, false];
		})
	);
}

/** 앞줄 사람 버튼이 가득 찬 마당: 사람 줄 아래와 아래 탭 사이의 높이가 gap이다 */
const crowded = (width: number, height: number, gap: number): Place => {
	const tabs = height - 60;
	return { width, height, blocked: [{ x: 0, y: 0, w: width, h: tabs - gap }, { x: 0, y: tabs, w: width, h: 60 }] };
};

const overlaps = (a: LivingBox, b: LivingBox) =>
	a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;

/** 사건마다 나온 씨앗 수. 0이거나 전부여야 한다 */
function shownCounts(place: Place, seeds: readonly number[]): Record<string, number> {
	const all = seeds.map((s) => shows(place, s));
	return Object.fromEntries(FIRST.map((k) => [k, all.filter((x) => x[k]).length]));
}

describe('a place that fits is always used (07 시험 26)', () => {
	it('for_every_gap_height_an_event_comes_for_all_seeds_or_for_none', () => {
		const bad: string[] = [];
		for (const [w, h] of [
			[375, 667],
			[360, 640],
			[390, 844]
		] as const)
			for (let gap = 20; gap <= 120; gap += 5) {
				const n = shownCounts(crowded(w, h, gap), SEEDS);
				for (const k of FIRST) if (n[k] !== 0 && n[k] !== SEEDS.length) bad.push(`${w}x${h} 틈 ${gap}: ${k} ${n[k]}/${SEEDS.length}`);
			}
		expect(bad, '자리가 있는데 건너뛴 씨앗이 있는 경우').toEqual([]);
	}, SLOW);

	it('scattered_people_leave_the_same_choice_for_all_seeds', () => {
		const people = fc.array(
			fc.record({ x: fc.integer({ min: 0, max: 330 }), y: fc.integer({ min: 380, max: 560 }) }).map(({ x, y }) => ({ x, y, w: 48, h: 64 })),
			{ minLength: 4, maxLength: 12 }
		);
		fc.assert(
			fc.property(people, (boxes) => {
				const place: Place = {
					width: 375,
					height: 667,
					blocked: [{ x: 0, y: 0, w: 375, h: 56 }, { x: 90, y: 100, w: 195, h: 280 }, { x: 0, y: 607, w: 375, h: 60 }, ...boxes]
				};
				const n = shownCounts(place, SEEDS.slice(0, 20));
				for (const k of FIRST) expect([0, 20], `${k} ${n[k]}/20`).toContain(n[k]);
			}),
			{ numRuns: 40, seed: 765 }
		);
	}, SLOW);

	it('with_a_wide_gap_the_rabbit_and_the_snowball_kids_come_for_every_seed', () => {
		// 반례: 늘 건너뛰는 구현은 위 두 시험을 통과한다
		expect(shownCounts(crowded(390, 844, 120), SEEDS)).toEqual({ rabbit: SEEDS.length, snowball_kids: SEEDS.length });
	});

	it('without_any_gap_both_are_skipped', () => {
		expect(shownCounts(crowded(375, 667, 0), SEEDS)).toEqual({ rabbit: 0, snowball_kids: 0 });
	});

	it('events_squeezed_into_a_small_gap_never_overlap_a_blocked_box', () => {
		for (const gap of [40, 45, 50, 60])
			for (const seed of SEEDS.slice(0, 20)) {
				const place = crowded(375, 667, gap);
				const y = api.createLivingYard({ ...place, seed });
				for (let t = 0; t <= 60_000; t += 125) {
					const f = y.frame(t);
					for (const b of [...f.moving.map((m) => m.box), ...f.footprints])
						for (const z of place.blocked) expect(overlaps(b, z), `틈 ${gap} seed ${seed} t=${t}`).toBe(false);
				}
			}
	});
});
