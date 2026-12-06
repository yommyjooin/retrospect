// 닉네임 제안 꾸밈말(#123 5, 12-06 8차·10차): 목록은 시안 MODS 155개("몽실한" 없음), 고르기는 무작위.
// 명세: design/current/flow-01-entry.md "꾸밈말"·5-2, 시안 flow-01-entry.html `MODS`·`NOUNS`·`suggest`,
// docs/design/mobile-a4.md 12-06 8차("꾸밈말: 초안 152개 + 졸린·엉뚱한·배고픈"), 10차("목록에서 무작위로 고른다").
// 공개 이름(구현이 맞춘다): `#lib/features/auth/messages.js`의 `messages.nicknameModifiers`(목록),
// `#lib/features/auth/nickname.js`의 `nicknameSuggestions(taken: string, random?: () => number): string[]`(제안 2–3개).
import { describe, expect, it } from 'vitest';
import { messages } from '#lib/features/auth/messages.js';
import { nicknameSuggestions } from '#lib/features/auth/nickname.js';
import { MODS, NOUNS } from './modifiers';

/** 씨앗이 있는 난수(mulberry32). 같은 씨앗이면 같은 수열 */
function seeded(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

const MOD_SET = new Set(MODS);

/** "꾸밈말 낱말"을 꾸밈말과 낱말로 나눈다. 꾸밈말은 띄어쓰기를 품을 수 있다("꿈 많은 털실") */
function split(s: string, base: string): string | null {
	if (!s.endsWith(` ${base}`)) return null;
	return s.slice(0, s.length - base.length - 1);
}

describe('modifier list', () => {
	const list = messages.nicknameModifiers as readonly string[];

	it('has_exactly_the_155_modifiers_of_the_mockup', () => {
		expect(list).toHaveLength(155);
		expect(new Set(list)).toEqual(MOD_SET);
	});

	it('has_no_duplicates', () => {
		expect(new Set(list).size).toBe(list.length);
	});

	it('no_longer_has_mongsilhan', () => {
		expect(list).not.toContain('몽실한');
	});

	it('includes_the_three_added_in_the_8th_decision', () => {
		for (const w of ['졸린', '엉뚱한', '배고픈']) expect(list).toContain(w);
	});
});

describe('nickname suggestions', () => {
	it('each_suggestion_is_a_listed_modifier_a_space_and_the_taken_nickname', () => {
		for (let seed = 1; seed <= 30; seed += 1) {
			const out = nicknameSuggestions('털실', seeded(seed));
			expect(out.length).toBeGreaterThanOrEqual(2);
			expect(out.length).toBeLessThanOrEqual(3);
			expect(new Set(out).size).toBe(out.length);
			for (const s of out) {
				const mod = split(s, '털실');
				expect(mod, s).not.toBeNull();
				expect(MOD_SET.has(mod ?? ''), s).toBe(true);
			}
		}
	});

	it('modifiers_are_picked_at_random_not_always_the_first_three', () => {
		const firstThree = MODS.slice(0, 3).map((m) => `${m} 털실`);
		const seen = new Set<string>();
		let sameAsFirstThree = 0;
		for (let seed = 1; seed <= 20; seed += 1) {
			const out = nicknameSuggestions('털실', seeded(seed));
			for (const s of out) seen.add(s);
			if (out.join('|') === firstThree.join('|')) sameAsFirstThree += 1;
		}
		// 차례로 고르면 늘 "포근한·따끈한·따스한" 셋뿐이다(시안). 무작위면 20번에 훨씬 많다.
		expect(seen.size).toBeGreaterThan(10);
		expect(sameAsFirstThree).toBeLessThan(20);
	});

	it('the_random_source_decides_the_pick', () => {
		const runs = new Set<string>();
		for (let seed = 1; seed <= 10; seed += 1) runs.add(nicknameSuggestions('털실', seeded(seed)).join('|'));
		expect(runs.size).toBeGreaterThan(1);
		// 같은 난수 수열이면 같은 제안(난수 말고 다른 것에 기대지 않는다)
		expect(nicknameSuggestions('털실', seeded(7))).toEqual(nicknameSuggestions('털실', seeded(7)));
	});

	it('default_random_works_without_an_argument', () => {
		const out = nicknameSuggestions('털실');
		expect(out.length).toBeGreaterThanOrEqual(2);
		for (const s of out) expect(MOD_SET.has(split(s, '털실') ?? '')).toBe(true);
	});

	it('spaces_in_the_taken_nickname_are_dropped_before_adding_a_modifier', () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			for (const s of nicknameSuggestions('털 실', seeded(seed))) {
				expect(split(s, '털실'), s).not.toBeNull();
			}
		}
	});

	it('a_nickname_longer_than_15_characters_is_replaced_by_a_listed_noun', () => {
		const long = '가'.repeat(16);
		for (let seed = 1; seed <= 20; seed += 1) {
			for (const s of nicknameSuggestions(long, seeded(seed))) {
				expect(s).not.toContain(long);
				const noun = NOUNS.find((n) => split(s, n) !== null && MOD_SET.has(split(s, n) ?? ''));
				expect(noun, s).toBeDefined();
				expect([...s].length).toBeLessThanOrEqual(20);
			}
		}
	});

	it('a_nickname_of_exactly_15_characters_is_kept', () => {
		const name = '나'.repeat(15);
		for (const s of nicknameSuggestions(name, seeded(3))) {
			expect(split(s, name), s).not.toBeNull();
			expect([...s].length).toBeLessThanOrEqual(20);
		}
	});

	it('a_modifier_equal_to_the_nickname_is_skipped', () => {
		// "별빛"은 꾸밈말이기도 하다. "별빛 별빛"은 내지 않는다.
		for (let seed = 1; seed <= 200; seed += 1) {
			expect(nicknameSuggestions('별빛', seeded(seed))).not.toContain('별빛 별빛');
		}
	});

	it('every_suggestion_fits_the_20_character_limit', () => {
		const name = '다'.repeat(15);
		for (let seed = 1; seed <= 50; seed += 1) {
			for (const s of nicknameSuggestions(name, seeded(seed))) expect([...s].length).toBeLessThanOrEqual(20);
		}
	});
});
