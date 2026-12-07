// web-client-scene.md 2-4(DOM 덮개 맞추기), 2-5 2(누르는 곳 48×48px 이상, 장면 상자 안),
// proto-yard.md "누르는 영역 규칙"(트리 버튼 x 40–90칸 + 좌우 4px, y 12–80칸, 사람 버튼 48 × (11·S + 12)).
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CssBox, LayoutApi, SceneGeom } from './contract';
import { loadLayout } from './load';
import { SCREENS, TEN_PEOPLE, beforeReveal, screenId, waitingPerson } from './screens';

const TOL = 0.5;
let layout: LayoutApi;
beforeAll(async () => {
	layout = await loadLayout();
});

const near = (got: number, want: number, tol = TOL) =>
	expect(Math.abs(got - want), `got ${got}, want ${want}`).toBeLessThanOrEqual(tol);

const overlap = (a: CssBox, b: CssBox) => {
	const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
	const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
	return w > TOL && h > TOL;
};

const tree = (boxes: CssBox[]) => {
	const t = boxes.find((b) => b.id === 'tree');
	expect(t, 'id "tree" 누르는 곳이 없다').toBeDefined();
	return t as CssBox;
};

const people = (boxes: CssBox[]) => boxes.filter((b) => b.id.startsWith('seat:'));

function expectInsideAndBigEnough(boxes: CssBox[], g: SceneGeom) {
	for (const b of boxes) {
		expect(b.width, `${b.id} 폭`).toBeGreaterThanOrEqual(48);
		expect(b.height, `${b.id} 높이`).toBeGreaterThanOrEqual(48);
		expect(b.left, `${b.id} 왼쪽`).toBeGreaterThanOrEqual(-TOL);
		expect(b.top, `${b.id} 위`).toBeGreaterThanOrEqual(-TOL);
		expect(b.left + b.width, `${b.id} 오른쪽`).toBeLessThanOrEqual(g.width + TOL);
		expect(b.top + b.height, `${b.id} 아래`).toBeLessThanOrEqual(g.height + TOL);
	}
}

describe('toCssBox: 칸 → CSS px', () => {
	it.each(SCREENS.map((s) => [screenId(s), s] as const))(
		'large_rect_maps_with_scene_left_plus_cells_times_css_cell_on_%s',
		(_id, s) => {
			const g = layout.sceneGeom(s);
			const rect = { id: 'r', x: 50, y: 20, w: 20, h: 30, label: '테스트' };
			const b = layout.toCssBox(rect, g);
			near(b.left, (rect.x - g.visibleLeft) * g.cell);
			near(b.top, g.top + rect.y * g.cell);
			near(b.width, rect.w * g.cell);
			near(b.height, rect.h * g.cell);
			expect([b.id, b.label]).toEqual(['r', '테스트']);
		}
	);

	it('uses_the_css_cell_D_over_dpr_not_S_on_fractional_dpr', () => {
		const g = layout.sceneGeom({ width: 360, height: 740, dpr: 2.625 });
		const b = layout.toCssBox({ id: 'r', x: 30, y: 10, w: 40, h: 40, label: '' }, g);
		// 40칸 × 4.952 = 198.1 (S=5로 곱하면 200)
		near(b.width, 40 * (13 / 2.625));
		near(b.left, (30 - g.visibleLeft) * (13 / 2.625));
	});

	it('small_rect_grows_to_48px_around_the_same_center', () => {
		const g = layout.sceneGeom({ width: 320, height: 568, dpr: 2 }); // S = 4
		const rect = { id: 'r', x: 60, y: 40, w: 2, h: 3, label: '' }; // 8×12px
		const b = layout.toCssBox(rect, g);
		near(b.width, 48);
		near(b.height, 48);
		near(b.left + b.width / 2, g.left + 61 * g.cell);
		near(b.top + b.height / 2, g.top + 41.5 * g.cell);
	});

	it('rect_exactly_48px_is_left_as_is_and_one_side_short_grows_only_that_side', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 }); // S = 6
		const b = layout.toCssBox({ id: 'r', x: 60, y: 30, w: 8, h: 7, label: '' }, g); // 48×42
		near(b.width, 48);
		near(b.left, g.left + 60 * g.cell);
		near(b.height, 48);
		near(b.top + b.height / 2, g.top + 33.5 * g.cell);
	});
});

describe('sceneHitBoxes: 트리 버튼', () => {
	it('empty_yard_tree_button_on_390x800_spans_41_to_349_and_150_to_558', () => {
		const g = layout.sceneGeom({ width: 390, height: 800, dpr: 3 });
		const t = tree(layout.sceneHitBoxes(beforeReveal(), g));
		near(t.left, 41);
		near(t.left + t.width, 349);
		near(t.top, 150);
		near(t.top + t.height, 558);
	});

	it.each(SCREENS.map((s) => [screenId(s), s] as const))(
		'empty_yard_tree_button_covers_cells_40_to_90_plus_4px_and_12_to_80_on_%s',
		(_id, s) => {
			const g = layout.sceneGeom(s);
			const t = tree(layout.sceneHitBoxes(beforeReveal(), g));
			near(t.left, g.left + 40 * g.cell - 4);
			near(t.left + t.width, g.left + 90 * g.cell + 4);
			near(t.top, g.top + 12 * g.cell);
			near(t.top + t.height, g.top + 80 * g.cell);
		}
	);

	it('tree_button_before_reveal_is_named_tree_see_questions', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		expect(tree(layout.sceneHitBoxes(beforeReveal(TEN_PEOPLE), g)).label).toBe('트리: 질문 보기');
	});

	it('tree_button_exists_after_reveal_too', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		const t = tree(
			layout.sceneHitBoxes({ ...beforeReveal(TEN_PEOPLE), phase: 'after_reveal' }, g)
		);
		expect(t.label.length).toBeGreaterThan(0);
	});
});

describe('sceneHitBoxes: 사람 버튼 (공개 전)', () => {
	it('each_of_ten_waiting_people_gets_one_button_by_seat', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		const ids = people(layout.sceneHitBoxes(beforeReveal(TEN_PEOPLE), g))
			.map((b) => b.id)
			.sort();
		expect(ids).toEqual(TEN_PEOPLE.map((p) => `seat:${p.seat}`).sort());
	});

	it.each(
		SCREENS.filter((s) => Number.isInteger(s.dpr)).map((s) => [screenId(s), s] as const)
	)('person_button_is_48_wide_and_11S_plus_12_tall_on_%s', (_id, s) => {
		const g = layout.sceneGeom(s);
		for (const b of people(layout.sceneHitBoxes(beforeReveal(TEN_PEOPLE), g))) {
			near(b.width, 48);
			near(b.height, 11 * g.S + 12);
		}
	});

	it('person_without_nickname_is_named_waiting_person', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		const boxes = layout.sceneHitBoxes(beforeReveal([waitingPerson(4)]), g);
		expect(boxes.find((b) => b.id === 'seat:4')?.label).toBe('기다리는 사람');
	});

	it('person_with_nickname_is_named_by_nickname_and_me_is_marked', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		const boxes = layout.sceneHitBoxes(beforeReveal(TEN_PEOPLE), g);
		expect(boxes.find((b) => b.id === 'seat:1')?.label).toContain('눈오리');
		const me = boxes.find((b) => b.id === 'seat:2')?.label ?? '';
		expect(me).toContain('털실');
		expect(me).toContain('나');
	});

	it('tree_button_on_390x844_with_ten_people_is_trimmed_not_overlapping_any_person', () => {
		const g = layout.sceneGeom({ width: 390, height: 844, dpr: 3 });
		const boxes = layout.sceneHitBoxes(beforeReveal(TEN_PEOPLE), g);
		const t = tree(boxes);
		for (const p of people(boxes)) expect(overlap(t, p), `트리와 ${p.id}`).toBe(false);
		// 깎여도 트리 꼭대기(12칸)는 그대로다
		near(t.top, g.top + 12 * g.cell);
	});
});

describe('sceneHitBoxes: 모든 화면에서 (2-5 2)', () => {
	it.each(SCREENS.map((s) => [screenId(s), s] as const))(
		'every_hit_box_is_at_least_48px_and_inside_the_scene_on_%s',
		(_id, s) => {
			const g = layout.sceneGeom(s);
			for (const input of [
				beforeReveal(),
				beforeReveal(TEN_PEOPLE),
				{ ...beforeReveal(TEN_PEOPLE), phase: 'after_reveal' as const }
			]) {
				expectInsideAndBigEnough(layout.sceneHitBoxes(input, g), g);
			}
		}
	);

	it('ids_are_unique', () => {
		const g = layout.sceneGeom({ width: 360, height: 740, dpr: 2.625 });
		const ids = layout.sceneHitBoxes(beforeReveal(TEN_PEOPLE), g).map((b) => b.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	const peopleArb = fc
		.subarray([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], { minLength: 0 })
		.chain((seats) =>
			fc.tuple(
				fc.constant(seats),
				fc.array(fc.option(fc.constantFrom('귤껍질', '눈오리', '단팥', 'a'), { nil: undefined }), {
					minLength: seats.length,
					maxLength: seats.length
				}),
				fc.integer({ min: -1, max: seats.length - 1 })
			)
		)
		.map(([seats, names, meIndex]) =>
			seats.map((seat, i) =>
				waitingPerson(seat, {
					isMe: i === meIndex,
					...(names[i] === undefined ? {} : { nickname: names[i] })
				})
			)
		);

	it('property_any_seat_mix_on_any_phone_keeps_boxes_48px_inside_and_tree_clear_of_people', () => {
		fc.assert(
			fc.property(
				peopleArb,
				fc.record({
					width: fc.integer({ min: 320, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(ppl, s) => {
					const g = layout.sceneGeom(s);
					const boxes = layout.sceneHitBoxes(beforeReveal(ppl), g);
					expectInsideAndBigEnough(boxes, g);
					const t = tree(boxes);
					for (const p of people(boxes)) expect(overlap(t, p)).toBe(false);
					expect(people(boxes)).toHaveLength(ppl.length);
				}
			),
			{ numRuns: 60 }
		);
	});
});
