// 공개 전 마당: 사람은 가운데부터 선다(이슈 #678, PM 기본값). 대표 12-22 실기기 "마당에 사람은 왼쪽부터 세우지 말고,
// 가운데부터 채우기". 자리 0–9의 칸 위치(web-client-scene.md 4-3)는 그대로이고, 몇 번째 사람이 어느 자리에 서는지만 바뀐다.
// 공개 이름: `waitingSeatOrder(width)`(src/lib/scene/layout/index.ts) = 폭 W에서 1번째 … 10번째 사람이 서는 자리 번호 10개.
// 기준 모델: order-rule.ts(이슈 문장을 옮김). 화면에서 보이는 결과는 yard-seats.e2e.ts가 본다.
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CssBox, LayoutApi, ScenePerson, ScreenSize } from '../scene/contract';
import { scenePath } from '../scene/load';
import { FRONT_ORDER, backSeatsLeftToRight, fillOrder, frontCount } from './order-rule';

type SeatOrderApi = LayoutApi & {
	waitingSeatOrder: (width: number) => readonly number[];
};

let layout: SeatOrderApi;
beforeAll(async () => {
	layout = (await import(/* @vite-ignore */ scenePath('layout/index.ts'))) as SeatOrderApi;
});

const order = (width: number): number[] => {
	expect(typeof layout.waitingSeatOrder, 'layout/index.ts가 waitingSeatOrder를 내보낸다').toBe('function');
	return [...layout.waitingSeatOrder(width)];
};

const person = (seat: number, isMe = false): ScenePerson => ({
	seat,
	isMe,
	state: 'waiting'
});
const seatOf = (b: CssBox) => Number(b.id.slice('seat:'.length));
const centerX = (b: CssBox) => b.left + b.width / 2;

describe('who stands where, per width band (issue #678 PM default)', () => {
	it('at_390px_8_front_seats_fill_3_4_2_5_1_6_0_7_then_back_8_9', () => {
		expect(order(390)).toEqual([3, 4, 2, 5, 1, 6, 0, 7, 8, 9]);
	});

	it('at_360px_7_front_seats_fill_3_2_4_1_5_0_6_then_back_inner_7_then_outer_8_9', () => {
		expect(order(360)).toEqual([3, 2, 4, 1, 5, 0, 6, 7, 8, 9]);
	});

	it('at_320px_6_front_seats_fill_2_3_1_4_0_5_then_back_inner_6_7_then_outer_8_9', () => {
		expect(order(320)).toEqual([2, 3, 1, 4, 0, 5, 6, 7, 8, 9]);
	});

	it.each([
		[480, 8],
		[384, 8],
		[383, 7],
		[336, 7],
		[335, 6],
		[288, 6],
		[287, 6],
		[240, 6]
	] as const)('at_%ipx_the_order_uses_the_%i_front_seat_band', (width, nF) => {
		expect(order(width)).toEqual([...FRONT_ORDER[nF], ...fillOrder(width).slice(nF)]);
		expect(order(width)).toEqual(fillOrder(width));
	});

	it('the_first_person_alone_is_never_at_the_left_end_of_the_front_row', () => {
		for (const width of [240, 320, 335, 336, 360, 383, 384, 390, 430, 480]) {
			expect(order(width)[0], `${width}px`).not.toBe(0);
		}
	});

	it('the_same_width_always_gives_the_same_order', () => {
		expect(order(390)).toEqual(order(390));
		expect(order(360)).toEqual(order(360));
	});
});

describe('properties of the center-out order (fast-check)', () => {
	const widths = fc.oneof(
		fc.integer({ min: 200, max: 900 }),
		fc.double({ min: 200, max: 900, noNaN: true, noDefaultInfinity: true })
	);

	it('every_width_gives_each_seat_0_to_9_exactly_once', () => {
		fc.assert(
			fc.property(widths, (width) => {
				const got = order(width);
				expect(got).toHaveLength(10);
				expect([...got].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
			})
		);
	});

	it('the_front_row_is_full_before_anyone_stands_in_the_back_row', () => {
		fc.assert(
			fc.property(widths, (width) => {
				const nF = frontCount(width);
				const got = order(width);
				expect(
					got.slice(0, nF).every((s) => s < nF),
					`${width}px 앞 ${nF}명은 앞줄`
				).toBe(true);
				expect(
					got.slice(nF).every((s) => s >= nF),
					`${width}px 나머지는 뒷줄`
				).toBe(true);
			})
		);
	});

	it('any_number_of_front_people_stand_as_one_block_centered_or_half_a_seat_left_of_center', () => {
		fc.assert(
			fc.property(widths, (width) => {
				const nF = frontCount(width);
				const got = order(width);
				const mid = (nF - 1) / 2;
				for (let n = 1; n <= nF; n++) {
					const js = got.slice(0, n).sort((a, b) => a - b);
					const lo = js[0] ?? NaN;
					expect(js, `${width}px ${n}명: 빈 칸 없이 붙어 선다`).toEqual(Array.from({ length: n }, (_, i) => lo + i));
					const blockMid = lo + (n - 1) / 2;
					expect([0, -0.5], `${width}px ${n}명: 무리의 가운데 ${blockMid}, 줄 가운데 ${mid}`).toContain(blockMid - mid);
				}
			})
		);
	});

	it('back_row_fills_inner_seats_before_outer_seats_and_left_before_right', () => {
		fc.assert(
			fc.property(widths, (width) => {
				const nF = frontCount(width);
				const back = order(width).slice(nF);
				// 자리 번호: B1 = 6, B2 = 7(안쪽), B0 = 8, B3 = 9(바깥)
				const inner = back.filter((s) => s === 6 || s === 7);
				const outer = back.filter((s) => s === 8 || s === 9);
				expect(back, `${width}px 안쪽 먼저`).toEqual([...inner, ...outer]);
				expect(inner, `${width}px 안쪽은 왼쪽(B1) 먼저`).toEqual([...inner].sort((a, b) => a - b));
				expect(outer, `${width}px 바깥은 왼쪽(B0) 먼저`).toEqual([8, 9]);
				expect(backSeatsLeftToRight(width).length).toBe(back.length);
			})
		);
	});
});

describe('on screen: buttons of the first n people (sceneHitBoxes)', () => {
	const screens = fc.record({
		width: fc.integer({ min: 240, max: 480 }),
		height: fc.integer({ min: 560, max: 1000 }),
		dpr: fc.constantFrom(1, 1.5, 2, 2.625, 3)
	});

	const boxesFor = (size: ScreenSize, seats: readonly number[]) => {
		const g = layout.sceneGeom(size);
		return layout
			.sceneHitBoxes(
				{
					people: seats.map((s, i) => person(s, i === 0)),
					colorTheme: 'night',
					phase: 'before_reveal'
				},
				g
			)
			.filter((b) => b.id.startsWith('seat:'));
	};

	it('one_more_person_never_moves_the_buttons_of_people_already_standing', () => {
		fc.assert(
			fc.property(screens, fc.integer({ min: 1, max: 9 }), (size, n) => {
				const seats = order(size.width);
				const before = boxesFor(size, seats.slice(0, n));
				const after = boxesFor(size, seats.slice(0, n + 1));
				expect(before).toHaveLength(n);
				expect(after).toHaveLength(n + 1);
				for (const b of before) {
					const a = after.find((x) => x.id === b.id);
					expect(a, `${b.id}가 ${n + 1}명일 때도 있다`).toBeDefined();
					expect(a?.left, `${b.id} 가로`).toBeCloseTo(b.left, 6);
					expect(a?.top, `${b.id} 세로`).toBeCloseTo(b.top, 6);
				}
				const added = after.find((x) => !before.some((b) => b.id === x.id));
				expect(added && seatOf(added), `${n + 1}번째 사람의 자리`).toBe(seats[n]);
			}),
			{ numRuns: 200 }
		);
	});

	it('a_single_person_stands_at_the_front_button_nearest_the_scene_center_left_on_a_tie', () => {
		fc.assert(
			fc.property(screens, (size) => {
				const nF = frontCount(size.width);
				const all = boxesFor(size, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
				const front = all.filter((b) => seatOf(b) < nF).sort((a, b) => centerX(a) - centerX(b));
				const half = size.width / 2;
				const best = Math.min(...front.map((b) => Math.abs(centerX(b) - half)));
				const nearest = front.filter((b) => Math.abs(centerX(b) - half) <= best + 1);
				const want = nearest[0];
				const [only] = boxesFor(size, order(size.width).slice(0, 1));
				expect(only && seatOf(only)).toBe(want && seatOf(want));
			}),
			{ numRuns: 200 }
		);
	});
});
