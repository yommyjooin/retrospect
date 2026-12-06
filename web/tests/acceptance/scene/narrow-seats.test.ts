// 좁은 화면 사람 자리 배치(이슈 #95). 명세: design/current/proto-yard.md "좁은 화면 자리 배치" 1–7,
// "누르는 영역 규칙"(트리 버튼 깎기 순서), 8 "화면별 자리 표". 대표 결정(#95): 앞줄 자리 수 = floor(W/48)(6–8),
// 남는 자리는 뒷줄로, 48px 하한 유지.
// 기준 모델은 seat-rule.ts(명세 문장을 옮긴 것). 표 값은 명세에 적힌 숫자를 그대로 쓴다.
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CssBox, DrawApi, LayoutApi, SceneGeom, ScenePerson, ScreenSize } from './contract';
import { type FakeContext, installOffscreenCanvas, makeContext } from './fake-canvas';
import { loadDraw, loadLayout } from './load';
import { beforeReveal, screenId, waitingPerson } from './screens';
import { type Box, figureCell, frontCount, seatButtons, slotOf, treeBox } from './seat-rule';

let layout: LayoutApi;
let draw: DrawApi;
let uninstall: () => void;
beforeAll(async () => {
	uninstall = installOffscreenCanvas();
	[layout, draw] = await Promise.all([loadLayout(), loadDraw()]);
});
afterAll(() => uninstall());

/** 표 값(소수 한 자리)의 반올림 오차 */
const TABLE_TOL = 0.051;
/** 기준 모델과 비교하는 오차 */
const MODEL_TOL = 0.05;
/** "겹침 0"·"장면 안"의 계산 오차 */
const EPS = 0.01;

const ALL_SEATS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const tenPeople = (me = -1): ScenePerson[] =>
	ALL_SEATS.map((seat) => waitingPerson(seat, { nickname: `n${seat}`, isMe: seat === me }));

const near = (got: number, want: number, tol: number, what = '') =>
	expect(Math.abs(got - want), `${what} got ${got}, want ${want}`).toBeLessThanOrEqual(tol);

const seatOf = (b: CssBox) => Number(b.id.slice('seat:'.length));
const personBoxes = (boxes: CssBox[]) => boxes.filter((b) => b.id.startsWith('seat:'));
const byId = (boxes: CssBox[], id: string) => {
	const b = boxes.find((x) => x.id === id);
	expect(b, `${id} 누르는 곳이 없다`).toBeDefined();
	return b as CssBox;
};

const overlapW = (a: Box, b: Box) =>
	Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
const overlapH = (a: Box, b: Box) =>
	Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
const overlaps = (a: Box, b: Box, eps = EPS) => overlapW(a, b) > eps && overlapH(a, b) > eps;

function hitBoxes(s: ScreenSize, people: ScenePerson[] = tenPeople()) {
	const g = layout.sceneGeom(s);
	return { g, boxes: layout.sceneHitBoxes(beforeReveal(people), g) };
}

function expectBoxNear(got: Box, want: Box, tol: number, what: string) {
	near(got.left, want.left, tol, `${what} left`);
	near(got.top, want.top, tol, `${what} top`);
	near(got.width, want.width, tol, `${what} width`);
	near(got.height, want.height, tol, `${what} height`);
}

/** 사람 버튼끼리 겹침 0, 48px 이상, 장면 안 */
function expectPeopleClear(boxes: CssBox[], g: SceneGeom, where: string) {
	const ps = personBoxes(boxes);
	for (const b of ps) {
		expect(b.width, `${where} ${b.id} 폭`).toBeGreaterThanOrEqual(48 - EPS);
		expect(b.height, `${where} ${b.id} 높이`).toBeGreaterThanOrEqual(48 - EPS);
		expect(b.left, `${where} ${b.id} 왼쪽`).toBeGreaterThanOrEqual(-EPS);
		expect(b.top, `${where} ${b.id} 위`).toBeGreaterThanOrEqual(-EPS);
		expect(b.left + b.width, `${where} ${b.id} 오른쪽`).toBeLessThanOrEqual(g.width + EPS);
		expect(b.top + b.height, `${where} ${b.id} 아래`).toBeLessThanOrEqual(g.height + EPS);
	}
	for (let i = 0; i < ps.length; i++) {
		for (let j = i + 1; j < ps.length; j++) {
			const a = ps[i] as CssBox;
			const b = ps[j] as CssBox;
			expect(overlaps(a, b), `${where} ${a.id}·${b.id} 겹침`).toBe(false);
		}
	}
}

describe('1. 줄별 자리 수: nF = min(8, max(6, floor(W/48))), nB = 10 − nF', () => {
	const CASES: [number, number][] = [
		[480, 8],
		[430, 8],
		[390, 8],
		[384, 8],
		[383, 7],
		[375, 7],
		[360, 7],
		[336, 7],
		[335, 6],
		[320, 6],
		[300, 6],
		[288, 6],
		[287, 6],
		[280, 6],
		[260, 6],
		[240, 6]
	];

	it.each(CASES.map(([w, n]) => [`w${w}`, w, n] as const))(
		'front_row_holds_seats_0_to_nF_minus_1_and_the_rest_stand_in_the_back_row_on_%s',
		(_id, width, nF) => {
			for (const dpr of [1, 2, 2.625, 3]) {
				const { boxes } = hitBoxes({ width, height: 800, dpr });
				const ps = personBoxes(boxes);
				expect(ps).toHaveLength(10);
				const frontTop = Math.max(...ps.map((b) => b.top));
				const front = ps
					.filter((b) => Math.abs(b.top - frontTop) <= EPS)
					.map(seatOf)
					.sort((a, b) => a - b);
				expect(front, `w${width} dpr${dpr} 앞줄`).toEqual(ALL_SEATS.slice(0, nF));
				// 뒷줄은 모두 같은 높이이고 앞줄 위끝 위에 있다(4: 뒷줄 위끝 ≤ 앞줄 위끝 − 높이)
				for (const b of ps.filter((x) => seatOf(x) >= nF)) {
					expect(b.top + b.height, `w${width} dpr${dpr} ${b.id} 아래끝`).toBeLessThanOrEqual(
						frontTop + EPS
					);
				}
			}
		}
	);

	it.each(CASES.map(([w, n]) => [`w${w}`, w, n] as const))(
		'drawn_figures_of_seats_0_to_nF_minus_1_stand_on_row_83_and_the_rest_on_row_70_on_%s',
		(_id, width, nF) => {
			const g = layout.sceneGeom({ width, height: 800, dpr: 2 });
			for (const seat of ALL_SEATS) {
				const cell = layout.waitingSeatCell(seat, g);
				expect(cell?.[1], `자리 ${seat}`).toBe(seat < nF ? 83 : 70);
			}
		}
	);

	it('the_model_matches_the_decided_counts', () => {
		expect([384, 383, 336, 335, 288, 287, 100].map(frontCount)).toEqual([8, 7, 7, 6, 6, 6, 6]);
	});
});

describe('2. 자리 → 뒷줄 칸 (B0 x26, B1 x40, B2 x79, B3 x93 / y70)', () => {
	it('back_row_left_to_right_is_8_6_7_9_on_6_plus_4', () => {
		const { boxes } = hitBoxes({ width: 320, height: 568, dpr: 2 });
		const back = personBoxes(boxes)
			.filter((b) => seatOf(b) >= 6)
			.sort((a, b) => a.left - b.left)
			.map(seatOf);
		expect(back).toEqual([8, 6, 7, 9]);
	});

	it('back_row_left_to_right_is_8_7_9_on_7_plus_3_with_seat_7_right_of_the_trunk', () => {
		const g = layout.sceneGeom({ width: 360, height: 740, dpr: 2.625 });
		const back = [7, 8, 9].map((seat) => [seat, layout.waitingSeatCell(seat, g)?.[0] ?? NaN]);
		back.sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0));
		expect(back.map((s) => s[0])).toEqual([8, 7, 9]);
		// 7+3은 뒷줄이 왼쪽 1, 오른쪽 2: 자리 7은 트리 가운데(65칸)보다 오른쪽
		expect(layout.waitingSeatCell(7, g)?.[0]).toBeGreaterThan(65);
	});

	it('seat_7_uses_the_same_slot_B2_on_7_plus_3_and_6_plus_4', () => {
		// 같은 배율(S=4, dpr 2)이면 뒷줄 칸은 W와 무관하게 같은 곳이다: 7+3(340)과 6+4(320)에서 자리 7 그림 칸이 같다
		const a = layout.sceneGeom({ width: 340, height: 568, dpr: 2 });
		const b = layout.sceneGeom({ width: 320, height: 568, dpr: 2 });
		expect([a.S, b.S]).toEqual([4, 4]);
		expect(layout.waitingSeatCell(7, a)).toEqual(figureCell(7, a));
		expect(layout.waitingSeatCell(7, b)).toEqual(figureCell(7, b));
		expect(slotOf(7, 340)).toEqual(slotOf(7, 320));
	});

	it('property_every_seat_figure_cell_follows_the_slot_rule_on_any_width', () => {
		fc.assert(
			fc.property(
				fc.record({
					width: fc.integer({ min: 240, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(s) => {
					const g = layout.sceneGeom(s);
					for (const seat of ALL_SEATS) {
						expect(layout.waitingSeatCell(seat, g), `${screenId(s)} 자리 ${seat}`).toEqual(
							figureCell(seat, g)
						);
					}
				}
			),
			{ numRuns: 300 }
		);
	});

	it('screens_384px_or_wider_keep_the_old_seat_cells', () => {
		// 예전(4-3) 값: 앞줄 x 19, 31, …, 103 / y 83(줄 가운데 65), 뒷줄 x 26, 93 / y 70(줄 가운데 63), fitRows로 줄인다
		const OLD_FRONT = [19, 31, 43, 55, 67, 79, 91, 103];
		const OLD_BACK: Record<number, number> = { 8: 26, 9: 93 };
		for (const width of [384, 390, 400, 430, 434, 480]) {
			for (const dpr of [1, 2, 2.625, 3]) {
				const g = layout.sceneGeom({ width, height: 844, dpr });
				const vu = width / g.cell;
				for (const seat of ALL_SEATS) {
					const front = seat < 8;
					const x0 = front ? (OLD_FRONT[seat] ?? 0) : (OLD_BACK[seat] ?? 0);
					const [a, b, m] = front ? [22.5, 106.5, 64.5] : [29.5, 96.5, 63];
					const k = Math.min(1, (vu - 7 - 2.4) / (b - a));
					const want = Math.round(65 + (x0 + 3.5 - m) * k - 3.5);
					expect(layout.waitingSeatCell(seat, g), `w${width} dpr${dpr} 자리 ${seat}`).toEqual([
						want,
						front ? 83 : 70
					]);
				}
			}
		}
	});

	it('property_other_people_keep_their_buttons_whatever_the_join_order_and_count', () => {
		fc.assert(
			fc.property(
				fc.shuffledSubarray(ALL_SEATS, { minLength: 1 }),
				fc.record({
					width: fc.integer({ min: 240, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(seats, s) => {
					const g = layout.sceneGeom(s);
					const full = layout.sceneHitBoxes(beforeReveal(tenPeople()), g);
					const some = layout.sceneHitBoxes(
						beforeReveal(seats.map((seat) => waitingPerson(seat, { nickname: `n${seat}` }))),
						g
					);
					expect(personBoxes(some)).toHaveLength(seats.length);
					for (const b of personBoxes(some)) {
						expectBoxNear(b, byId(full, b.id), 1e-9, `${screenId(s)} ${b.id}`);
					}
				}
			),
			{ numRuns: 200 }
		);
	});

	it('a_seat_alone_has_the_same_button_as_in_the_full_yard_on_6_plus_4', () => {
		// 들어온 순서로 뒷줄 칸을 채우면 자리 9 혼자일 때 B0(왼쪽)으로 간다. 자리 9는 언제나 B3(오른쪽 바깥)
		const s = { width: 320, height: 568, dpr: 2 };
		const g = layout.sceneGeom(s);
		const full = layout.sceneHitBoxes(beforeReveal(tenPeople()), g);
		for (const seat of [9, 7, 6, 8]) {
			const alone = layout.sceneHitBoxes(beforeReveal([waitingPerson(seat)]), g);
			expectBoxNear(byId(alone, `seat:${seat}`), byId(full, `seat:${seat}`), 1e-9, `자리 ${seat}`);
		}
	});
});

/** proto-yard.md 8 "화면별 자리 표". 버튼 x는 왼쪽–오른쪽, y는 줄마다 위–아래(CSS px, 소수 한 자리) */
type Row = { seat: number; cell: [number, number]; x: [number, number] };
type Table = {
	s: ScreenSize;
	S: number;
	nF: number;
	frontY: [number, number];
	backY: [number, number];
	rows: Row[];
};

const TABLES: Table[] = [
	{
		s: { width: 320, height: 568, dpr: 2 },
		S: 4,
		nF: 6,
		frontY: [393.5, 449.5],
		backY: [337.5, 393.5],
		rows: [
			{ seat: 0, cell: [32, 83], x: [16.0, 64.0] },
			{ seat: 1, cell: [44, 83], x: [64.0, 112.0] },
			{ seat: 2, cell: [56, 83], x: [112.0, 160.0] },
			{ seat: 3, cell: [68, 83], x: [160.0, 208.0] },
			{ seat: 4, cell: [80, 83], x: [208.0, 256.0] },
			{ seat: 5, cell: [92, 83], x: [256.0, 304.0] },
			{ seat: 8, cell: [28, 70], x: [2.0, 50.0] },
			{ seat: 6, cell: [42, 70], x: [58.0, 106.0] },
			{ seat: 7, cell: [81, 70], x: [214.0, 262.0] },
			{ seat: 9, cell: [95, 70], x: [270.0, 318.0] }
		]
	},
	{
		s: { width: 360, height: 740, dpr: 2.625 },
		S: 5,
		nF: 7,
		frontY: [505.2, 571.7],
		backY: [438.8, 505.2],
		rows: [
			{ seat: 0, cell: [30, 83], x: [0.0, 48.0] },
			{ seat: 1, cell: [40, 83], x: [52.0, 100.0] },
			{ seat: 2, cell: [51, 83], x: [104.0, 152.0] },
			{ seat: 3, cell: [62, 83], x: [156.0, 204.0] },
			{ seat: 4, cell: [72, 83], x: [208.0, 256.0] },
			{ seat: 5, cell: [83, 83], x: [260.0, 308.0] },
			{ seat: 6, cell: [93, 83], x: [312.0, 360.0] },
			{ seat: 8, cell: [30, 70], x: [0.0, 48.0] },
			{ seat: 7, cell: [80, 70], x: [247.0, 295.0] },
			{ seat: 9, cell: [93, 70], x: [312.0, 360.0] }
		]
	},
	{
		s: { width: 375, height: 812, dpr: 3 },
		S: 6,
		nF: 7,
		frontY: [575.3, 653.3],
		backY: [497.3, 575.3],
		rows: [
			{ seat: 0, cell: [35, 83], x: [4.4, 52.4] },
			{ seat: 1, cell: [44, 83], x: [57.5, 105.5] },
			{ seat: 2, cell: [53, 83], x: [110.6, 158.6] },
			{ seat: 3, cell: [62, 83], x: [163.7, 211.7] },
			{ seat: 4, cell: [70, 83], x: [216.8, 264.8] },
			{ seat: 5, cell: [79, 83], x: [269.9, 317.9] },
			{ seat: 6, cell: [88, 83], x: [323.0, 371.0] },
			{ seat: 8, cell: [35, 70], x: [4.4, 52.4] },
			{ seat: 7, cell: [77, 70], x: [256.4, 304.4] },
			{ seat: 9, cell: [88, 70], x: [323.0, 371.0] }
		]
	},
	...(
		[
			[800, [570.0, 648.0], [492.0, 570.0]],
			[844, [589.7, 667.7], [511.7, 589.7]]
		] as const
	).map(([height, frontY, backY]): Table => ({
		s: { width: 390, height, dpr: 3 },
		S: 6,
		nF: 8,
		frontY: [...frontY],
		backY: [...backY],
		rows: [
			...[34, 42, 50, 58, 65, 73, 81, 89].map((cx, seat): Row => ({
				seat,
				cell: [cx, 83],
				x: [3 + 48 * seat, 51 + 48 * seat]
			})),
			{ seat: 8, cell: [34, 70], x: [4.2, 52.2] },
			{ seat: 9, cell: [89, 70], x: [337.8, 385.8] }
		]
	})),
	{
		s: { width: 430, height: 932, dpr: 3 },
		S: 6,
		nF: 8,
		frontY: [629.3, 707.3],
		backY: [551.3, 629.3],
		rows: [
			...[30, 39, 48, 57, 66, 75, 84, 93].map((cx, seat): Row => {
				const l = [4.2, 57.6, 110.9, 164.3, 217.7, 271.1, 324.4, 377.8][seat] ?? NaN;
				return { seat, cell: [cx, 83], x: [l, l + 48] };
			}),
			{ seat: 8, cell: [30, 70], x: [4.2, 52.2] },
			{ seat: 9, cell: [93, 70], x: [377.8, 425.8] }
		]
	}
];

describe('8. 화면별 자리 표', () => {
	const CASES = TABLES.map((t) => [screenId(t.s), t] as const);

	it.each(CASES)('scale_and_row_split_match_the_table_on_%s', (_id, t) => {
		const g = layout.sceneGeom(t.s);
		expect(g.S).toBe(t.S);
		expect(frontCount(t.s.width)).toBe(t.nF);
	});

	it.each(CASES)('drawn_figure_cells_match_the_table_on_%s', (_id, t) => {
		const g = layout.sceneGeom(t.s);
		for (const r of t.rows) {
			expect(layout.waitingSeatCell(r.seat, g), `자리 ${r.seat}`).toEqual(r.cell);
		}
	});

	it.each(CASES)('person_button_x_and_y_match_the_table_on_%s', (_id, t) => {
		const { boxes } = hitBoxes(t.s);
		for (const r of t.rows) {
			const b = byId(boxes, `seat:${r.seat}`);
			near(b.left, r.x[0], TABLE_TOL, `자리 ${r.seat} 왼쪽`);
			near(b.left + b.width, r.x[1], TABLE_TOL, `자리 ${r.seat} 오른쪽`);
			const y = r.cell[1] === 83 ? t.frontY : t.backY;
			near(b.top, y[0], TABLE_TOL, `자리 ${r.seat} 위`);
			near(b.top + b.height, y[1], TABLE_TOL, `자리 ${r.seat} 아래`);
		}
	});

	it.each(CASES)('the_reference_model_agrees_with_the_table_on_%s', (_id, t) => {
		// 표와 seat-rule.ts가 같은 명세를 읽었는지(테스트 자체 확인)
		const g = layout.sceneGeom(t.s);
		const model = seatButtons(g);
		for (const r of t.rows) {
			expect(figureCell(r.seat, g)).toEqual(r.cell);
			const b = model.get(r.seat) as Box;
			near(b.left, r.x[0], TABLE_TOL, `모델 자리 ${r.seat}`);
			near(b.top, (r.cell[1] === 83 ? t.frontY : t.backY)[0], TABLE_TOL, `모델 자리 ${r.seat} 위`);
		}
	});
});

describe('3·4. 사람 버튼끼리 겹치지 않음 (288px 이상)', () => {
	const DPRS = [1, 2, 2.625, 3];
	const HEIGHTS = [560, 568, 668, 740, 812, 844, 932, 1000];

	it('every_width_288_to_480_every_dpr_and_height_has_48px_buttons_inside_with_no_overlap', () => {
		for (let width = 288; width <= 480; width++) {
			for (const dpr of DPRS) {
				for (const height of HEIGHTS) {
					const s = { width, height, dpr };
					const { g, boxes } = hitBoxes(s);
					expectPeopleClear(boxes, g, screenId(s));
				}
			}
		}
	});

	it('property_any_people_on_any_phone_288_to_480_have_no_overlapping_buttons', () => {
		fc.assert(
			fc.property(
				fc.shuffledSubarray(ALL_SEATS, { minLength: 1 }),
				fc.integer({ min: -1, max: 9 }),
				fc.record({
					width: fc.integer({ min: 288, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 1.5, 2, 2.625, 3, 3.5)
				}),
				(seats, me, s) => {
					const ppl = seats.map((seat) => waitingPerson(seat, { isMe: seat === me }));
					const { g, boxes } = hitBoxes(s, ppl);
					expect(personBoxes(boxes)).toHaveLength(seats.length);
					expectPeopleClear(boxes, g, screenId(s));
				}
			),
			{ numRuns: 400 }
		);
	});

	it('property_person_buttons_follow_the_button_rule_on_any_width', () => {
		// 4: 앞줄 간격 p = min(max(그림 간격, 48), (W − 48)/(nF − 1)), 줄째로 민다. 뒷줄은 하나씩 민 뒤 B1·B2를 B0·B3에서 48px 떨어뜨린다.
		// 세로: 앞줄 위끝 = 88.5칸 − 높이/2, 뒷줄 위끝 = min(75.5칸 − 높이/2, 앞줄 위끝 − 높이)
		fc.assert(
			fc.property(
				fc.record({
					width: fc.integer({ min: 240, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 1.5, 2, 2.625, 3, 3.5)
				}),
				(s) => {
					const { g, boxes } = hitBoxes(s);
					const model = seatButtons(g);
					for (const b of personBoxes(boxes)) {
						expectBoxNear(b, model.get(seatOf(b)) as Box, MODEL_TOL, `${screenId(s)} ${b.id}`);
					}
				}
			),
			{ numRuns: 400 }
		);
	});

	it('back_row_rises_4px_at_scale_4_so_it_ends_where_the_front_row_starts', () => {
		const { boxes } = hitBoxes({ width: 320, height: 568, dpr: 2 });
		const front = byId(boxes, 'seat:0');
		for (const seat of [6, 7, 8, 9]) {
			const b = byId(boxes, `seat:${seat}`);
			near(b.top + b.height, front.top, MODEL_TOL, `자리 ${seat}`);
			near(b.top, 337.5, TABLE_TOL, `자리 ${seat}`);
		}
	});

	it('inner_back_seats_stay_48px_from_the_outer_ones_where_the_scene_edge_pushes_them', () => {
		// 240px: B0는 장면 왼쪽 끝으로, B3은 오른쪽 끝으로 밀린다. B1·B2는 그 바깥에서 48px 이상
		const { boxes } = hitBoxes({ width: 240, height: 600, dpr: 2 });
		const [b0, b1, b2, b3] = [8, 6, 7, 9].map((seat) => byId(boxes, `seat:${seat}`)) as [
			CssBox,
			CssBox,
			CssBox,
			CssBox
		];
		near(b0.left, 0, EPS, 'B0');
		near(b3.left + b3.width, 240, EPS, 'B3');
		expect(b1.left).toBeGreaterThanOrEqual(b0.left + 48 - EPS);
		expect(b2.left).toBeLessThanOrEqual(b3.left - 48 + EPS);
	});
});

describe('6. 288px 미만: 앞줄 이웃만 (288 − W)/5 px 겹친다, 버튼은 줄이지 않는다', () => {
	it.each([287, 280, 270, 260, 250, 240].map((w) => [`w${w}`, w] as const))(
		'only_front_neighbours_overlap_by_288_minus_w_over_5_on_%s',
		(_id, width) => {
			for (const dpr of [1, 2, 2.625, 3]) {
				const s = { width, height: 640, dpr };
				const { g, boxes } = hitBoxes(s);
				const ps = personBoxes(boxes);
				expect(ps).toHaveLength(10);
				for (const b of ps) {
					expect(b.width).toBeGreaterThanOrEqual(48 - EPS);
					expect(b.height).toBeGreaterThanOrEqual(48 - EPS);
					expect(b.left).toBeGreaterThanOrEqual(-EPS);
					expect(b.left + b.width).toBeLessThanOrEqual(g.width + EPS);
				}
				for (let i = 0; i < ps.length; i++) {
					for (let j = i + 1; j < ps.length; j++) {
						const a = ps[i] as CssBox;
						const b = ps[j] as CssBox;
						const [sa, sb] = [seatOf(a), seatOf(b)];
						const neighbours = sa < 6 && sb < 6 && Math.abs(sa - sb) === 1;
						if (neighbours) {
							near(overlapW(a, b), (288 - width) / 5, MODEL_TOL, `${screenId(s)} ${a.id}·${b.id}`);
						} else {
							expect(overlaps(a, b), `${screenId(s)} ${a.id}·${b.id}`).toBe(false);
						}
					}
				}
			}
		}
	);
});

describe('5. 트리 버튼: 아래끝 깎기 먼저(앞줄·B1·B2), 그다음 옆 깎기(B0·B3)', () => {
	const tree = (boxes: CssBox[]) => byId(boxes, 'tree');

	it('on_320x568_tree_bottom_is_cut_to_the_inner_back_seats_and_its_sides_stay', () => {
		const { g, boxes } = hitBoxes({ width: 320, height: 568, dpr: 2 });
		const t = tree(boxes);
		near(t.left, g.left + 40 * g.cell - 4, MODEL_TOL, 'left'); // 56
		near(t.left + t.width, g.left + 90 * g.cell + 4, MODEL_TOL, 'right'); // 264
		near(t.top, g.top + 12 * g.cell, MODEL_TOL, 'top');
		near(t.top + t.height, 337.5, TABLE_TOL, 'bottom = B1·B2 위끝');
	});

	it('on_375x812_seat_7_in_B2_lifts_the_tree_bottom_so_B0_and_B3_no_longer_cut_its_sides', () => {
		// 아래끝이 뒷줄 위끝(497.3)까지 올라가면 B0(4.4–52.4)·B3(323.0–371.0)과 세로로 안 겹친다 → 옆은 그대로
		const s = { width: 375, height: 812, dpr: 3 };
		const { g, boxes } = hitBoxes(s);
		const t = tree(boxes);
		near(t.top + t.height, 497.3, TABLE_TOL, 'bottom');
		near(t.left, g.left + 40 * g.cell - 4, MODEL_TOL, 'left');
		near(t.left + t.width, g.left + 90 * g.cell + 4, MODEL_TOL, 'right');
	});

	it('on_375x812_without_seat_7_the_outer_back_seats_cut_the_sides', () => {
		const s = { width: 375, height: 812, dpr: 3 };
		const ppl = tenPeople().filter((p) => p.seat !== 7);
		const { g, boxes } = hitBoxes(s, ppl);
		const t = tree(boxes);
		near(t.left, 52.4, TABLE_TOL, 'left = B0 오른쪽 끝');
		near(t.left + t.width, 323.0, TABLE_TOL, 'right = B3 왼쪽 끝');
		near(t.top + t.height, g.top + 80 * g.cell, MODEL_TOL, 'bottom (앞줄은 트리 아래)');
	});

	it('on_360x740_seat_7_in_B2_cuts_the_tree_bottom_to_438_8', () => {
		const { boxes } = hitBoxes({ width: 360, height: 740, dpr: 2.625 });
		const t = tree(boxes);
		near(t.top + t.height, 438.8, TABLE_TOL, 'bottom');
	});

	it('390x800_ten_people_keeps_the_old_tree_button_52_2_to_337_8', () => {
		const t = tree(hitBoxes({ width: 390, height: 800, dpr: 3 }).boxes);
		near(t.left, 52.2, TABLE_TOL, 'left');
		near(t.left + t.width, 337.8, TABLE_TOL, 'right');
		near(t.top, 150, TABLE_TOL, 'top');
	});

	it.each([6, 7])(
		'when_me_is_seat_%i_in_B1_or_B2_the_tree_bottom_rises_16px_more_for_the_me_tag',
		(me) => {
			const { boxes } = hitBoxes({ width: 320, height: 568, dpr: 2 }, tenPeople(me));
			near(tree(boxes).top + tree(boxes).height, 337.5 - 16, TABLE_TOL, 'bottom');
		}
	);

	it('property_tree_button_follows_the_trim_rule_and_clears_every_person', () => {
		fc.assert(
			fc.property(
				fc.shuffledSubarray(ALL_SEATS, { minLength: 0 }),
				fc.integer({ min: -1, max: 9 }),
				fc.record({
					width: fc.integer({ min: 240, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(seats, me, s) => {
					const ppl = seats.map((seat) => waitingPerson(seat, { isMe: seat === me }));
					const { g, boxes } = hitBoxes(s, ppl);
					const t = tree(boxes);
					expectBoxNear(
						t,
						treeBox(g, seats, seats.includes(me) ? me : null),
						MODEL_TOL,
						screenId(s)
					);
					for (const p of personBoxes(boxes)) {
						expect(overlaps(t, p, 0.5), `${screenId(s)} 트리·${p.id}`).toBe(false);
					}
				}
			),
			{ numRuns: 400 }
		);
	});

	it('property_tree_button_does_not_depend_on_the_order_of_people', () => {
		fc.assert(
			fc.property(
				fc.shuffledSubarray(ALL_SEATS, { minLength: 1 }),
				fc.record({
					width: fc.integer({ min: 240, max: 480 }),
					height: fc.integer({ min: 560, max: 1000 }),
					dpr: fc.constantFrom(1, 2, 2.625, 3)
				}),
				(seats, s) => {
					const g = layout.sceneGeom(s);
					const a = seats.map((seat) => waitingPerson(seat));
					const sorted = [...a].sort((x, y) => x.seat - y.seat);
					const reversed = [...sorted].reverse();
					const ta = tree(layout.sceneHitBoxes(beforeReveal(a), g));
					expectBoxNear(ta, tree(layout.sceneHitBoxes(beforeReveal(sorted), g)), 1e-9, screenId(s));
					expectBoxNear(
						ta,
						tree(layout.sceneHitBoxes(beforeReveal(reversed), g)),
						1e-9,
						screenId(s)
					);
				}
			),
			{ numRuns: 200 }
		);
	});

	it('tree_with_outer_seat_listed_before_inner_seat_is_still_cut_at_the_bottom_first', () => {
		// 375×812(7+3): 사람 순서대로 깎으면(8 다음 7) 트리 왼쪽이 B0 오른쪽 끝(52.4)으로 들어간다. 규칙은 아래끝 먼저라 옆은 그대로다
		const s = { width: 375, height: 812, dpr: 3 };
		const g = layout.sceneGeom(s);
		for (const order of [
			[8, 7],
			[7, 8],
			[9, 7],
			[8, 9, 7],
			[7, 9, 8]
		]) {
			const t = tree(
				layout.sceneHitBoxes(beforeReveal(order.map((seat) => waitingPerson(seat))), g)
			);
			expectBoxNear(t, treeBox(g, order, null), MODEL_TOL, `순서 ${order.join(',')}`);
			near(t.left, g.left + 40 * g.cell - 4, MODEL_TOL, `순서 ${order.join(',')} left`);
			near(t.left + t.width, g.left + 90 * g.cell + 4, MODEL_TOL, `순서 ${order.join(',')} right`);
		}
	});
});

describe('그림이 표의 칸에 그려진다', () => {
	/** 칸 (x, y) 가운데 기기 픽셀의 색 */
	const cellColor = (ctx: FakeContext, g: SceneGeom, x: number, y: number) =>
		ctx.colorAt(
			Math.floor((g.left + (x + 0.5) * g.cell) * g.dpr),
			Math.floor((g.top + (y + 0.5) * g.cell) * g.dpr)
		);

	function render(g: SceneGeom, people: ScenePerson[]) {
		const ctx = makeContext(g.pixelWidth, g.pixelHeight);
		draw.drawScene(ctx as unknown as CanvasRenderingContext2D, beforeReveal(people), g, {
			reducedMotion: true,
			time: 0
		});
		return ctx;
	}

	/** 사람 하나만 그렸을 때 빈 마당과 색이 다른 칸들의 왼쪽 위(그림 행 y..y+10 범위에서) */
	function figureOrigin(g: SceneGeom, seat: number, guess: [number, number]) {
		const empty = render(g, []);
		const one = render(g, [waitingPerson(seat)]);
		let minX = Infinity;
		let minY = Infinity;
		let changed = 0;
		for (let y = guess[1] - 4; y <= guess[1] + 10; y++) {
			for (let x = guess[0] - 6; x <= guess[0] + 12; x++) {
				if (cellColor(one, g, x, y) !== cellColor(empty, g, x, y)) {
					changed++;
					minX = Math.min(minX, x);
					minY = Math.min(minY, y);
				}
			}
		}
		return { dx: minX - guess[0], dy: minY - guess[1], changed };
	}

	it('figures_on_narrow_screens_sit_on_the_table_cells_like_seat_0_on_390', () => {
		// 390×800 자리 0(그림 칸 34, 83)은 예전과 같은 값이다. 그 그림의 칸 위치 차이를 기준으로 삼는다
		const base = figureOrigin(layout.sceneGeom({ width: 390, height: 800, dpr: 3 }), 0, [34, 83]);
		expect(base.changed).toBeGreaterThanOrEqual(20);
		for (const t of TABLES.slice(0, 3)) {
			const g = layout.sceneGeom(t.s);
			for (const r of t.rows.filter((x) => x.seat >= 5)) {
				const o = figureOrigin(g, r.seat, r.cell);
				expect(o.changed, `${screenId(t.s)} 자리 ${r.seat}`).toBeGreaterThanOrEqual(20);
				expect([o.dx, o.dy], `${screenId(t.s)} 자리 ${r.seat}`).toEqual([base.dx, base.dy]);
			}
		}
	});
});
