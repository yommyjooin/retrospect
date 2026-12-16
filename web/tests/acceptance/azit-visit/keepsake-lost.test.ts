// 기념품이 빠지는 지우기 판정(#501, 순수 함수): MyKeepsake 목록(GET /me/azit의 keepsakes)과 지우려는 답 id → 빠지는 기념품
// (object_type, year) 또는 없음. 빠지는 것 = state가 "received"이고 sole_answer_id가 그 답 id인 항목.
// 확인 창에 붙이는 일(다이어리 #480, 마당 내 답 #488)은 이번 범위가 아니다. 이 테스트는 함수의 계약 모양만 본다.
// 명세: contracts/azits.md "`MyKeepsake` (내 아지트)"(sole_answer_id의 뜻, upcoming은 늘 null, (object_type, year) 하나), flows 11
// "기념품이 빠지는 지우기"(조건 표: 빠지는 지우기 / 다른 근거 답이 있음 / 근거 답이 아님 / 공개 전 시즌의 마지막 답 → 줄 없음).
// 공개 이름(README "구현이 맞춰야 할 공개 이름"): `#lib/features/azit/index.ts`의 `keepsakeLostByDeleting(keepsakes, answerId)`.
// 없음은 null 또는 undefined 둘 다 받는다. 빠지는 기념품은 object_type·year가 맞으면 다른 키가 더 있어도 된다.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

/** contracts/azits.md MyKeepsake(키는 정확히 이것뿐) */
interface MyKeepsake {
	object_type: string;
	year: number;
	state: 'received' | 'upcoming';
	reveal_at: string | null;
	sole_answer_id: string | null;
}

/** 빠지는 기념품: object_type·year가 맞으면 된다. 없음은 null 또는 undefined */
type Lost = { object_type: string; year: number } | null | undefined;
type LostFn = (keepsakes: readonly MyKeepsake[], answerId: string) => Lost;

// 구현 전에도 타입 검사(svelte-check)와 lint가 이 파일에서 막히지 않게 모듈 이름을 값으로 두고 불러온다.
// 구현이 없으면 이 줄에서 테스트가 실패한다(모듈 없음).
const MODULE = '#lib/features/azit/index.js';
const { keepsakeLostByDeleting } = (await import(/* @vite-ignore */ MODULE)) as { keepsakeLostByDeleting: LostFn };

const A1 = '0b7f5d0e-1c2a-4e8b-9a51-3f0c2d1e4a01';
const A2 = '0b7f5d0e-1c2a-4e8b-9a51-3f0c2d1e4a02';
const A3 = '0b7f5d0e-1c2a-4e8b-9a51-3f0c2d1e4a03';

const received = (year: number, sole: string | null, object_type = 'tree'): MyKeepsake => ({
	object_type,
	year,
	state: 'received',
	reveal_at: null,
	sole_answer_id: sole
});
const upcoming = (year: number, revealAt: string, object_type = 'tree'): MyKeepsake => ({
	object_type,
	year,
	state: 'upcoming',
	reveal_at: revealAt,
	sole_answer_id: null
});

const lost = (ks: MyKeepsake[], id: string) => keepsakeLostByDeleting(ks, id) ?? null;

describe('keepsake lost by deleting an answer (#501)', () => {
	it('deleting_the_sole_answer_of_a_received_keepsake_loses_that_keepsake', () => {
		expect(lost([received(2026, A1)], A1)).toMatchObject({ object_type: 'tree', year: 2026 });
	});

	it('picks_the_keepsake_whose_sole_answer_is_the_deleted_one_among_several', () => {
		const ks = [upcoming(2027, '2027-12-25T10:00:00+00:00'), received(2026, A2), received(2025, A1)];
		expect(lost(ks, A1)).toMatchObject({ object_type: 'tree', year: 2025 });
		expect(lost(ks, A2)).toMatchObject({ object_type: 'tree', year: 2026 });
	});

	it('keeps_the_object_type_of_the_matched_keepsake', () => {
		const ks = [received(2026, A1, 'tree'), received(2026, A2, 'snowman')];
		expect(lost(ks, A2)).toMatchObject({ object_type: 'snowman', year: 2026 });
	});

	it('received_keepsake_with_other_supporting_answers_is_not_lost', () => {
		// 같은 해·같은 오브제의 다른 근거 답이 있으면 서버가 sole_answer_id를 null로 준다 → 줄 없음
		expect(lost([received(2026, null)], A1)).toBeNull();
	});

	it('answer_that_is_not_the_sole_answer_of_any_keepsake_loses_nothing', () => {
		// 나만 보는 답, 보관·지운 질문의 답, 다른 기념품의 답
		expect(lost([received(2026, A1), received(2025, A2)], A3)).toBeNull();
	});

	it('upcoming_keepsake_is_never_reported_as_lost', () => {
		// 공개 전 시즌의 마지막 답: 아직 받지 않은 것은 "사라져요"라고 하지 않는다
		expect(lost([upcoming(2026, '2026-12-25T10:00:00+00:00')], A1)).toBeNull();
	});

	it('empty_keepsake_list_loses_nothing', () => {
		expect(lost([], A1)).toBeNull();
	});

	it('answer_id_must_match_exactly', () => {
		expect(lost([received(2026, A1)], A1.toUpperCase())).toBeNull();
		expect(lost([received(2026, A1)], `${A1} `)).toBeNull();
		expect(lost([received(2026, A1)], '')).toBeNull();
	});

	it('does_not_change_the_given_list', () => {
		const ks = [received(2026, A1), upcoming(2027, '2027-12-25T10:00:00+00:00')];
		const copy = structuredClone(ks);
		keepsakeLostByDeleting(ks, A1);
		expect(ks).toEqual(copy);
	});

	it('property_lost_keepsake_is_exactly_the_received_item_whose_sole_answer_is_the_id', () => {
		const ids = [A1, A2, A3];
		// 계약 모양의 목록: (object_type, year)는 하나, upcoming의 sole_answer_id는 null, 한 답은 한 기념품의 근거
		const item = fc.record({
			object_type: fc.constantFrom('tree', 'snowman'),
			year: fc.integer({ min: 2024, max: 2028 }),
			upcoming: fc.boolean(),
			sole: fc.option(fc.constantFrom(...ids), { nil: null })
		});
		const list = fc
			.uniqueArray(item, { selector: (x) => `${x.object_type}:${x.year}`, maxLength: 8 })
			.map((xs) => {
				const used = new Set<string>();
				return xs.map((x): MyKeepsake => {
					if (x.upcoming) return upcoming(x.year, `${x.year}-12-25T10:00:00+00:00`, x.object_type);
					const sole = x.sole !== null && !used.has(x.sole) ? x.sole : null;
					if (sole !== null) used.add(sole);
					return received(x.year, sole, x.object_type);
				});
			});
		fc.assert(
			fc.property(list, fc.constantFrom(...ids, 'no-such-answer'), (ks, id) => {
				const want = ks.find((k) => k.state === 'received' && k.sole_answer_id === id);
				const got = lost(ks, id);
				if (want === undefined) expect(got).toBeNull();
				else expect(got).toMatchObject({ object_type: want.object_type, year: want.year });
			}),
			{ numRuns: 300 }
		);
	});
});
