// 사람 그림(web-client-scene.md 3-5): 결정적, 격자 크기, 범위 밖 → 기본 아이콘, 낭독 이름에 피부 없음,
// 작은 그림·얼굴은 머리 실루엣만(안경 없음), 뒷모습에 피부색 없음.
import { describe, expect, it } from 'vitest';
import {
	CLOTH,
	DEFAULT_ICON,
	FIG_BACK,
	HAIR,
	PART_KEYS,
	PART_SIZES,
	SKIN,
	describePerson,
	randomBackColors,
	renderBack,
	renderPerson,
	withOutline,
	type PersonIcon
} from './index';
import { seeded } from '../grid';

const base: PersonIcon = {
	skin: 2,
	hair_style: 1,
	hair_color: 1,
	headwear: 3,
	headwear_color: 2,
	accessory: 1,
	accessory_color: 6,
	outfit_color: 1,
	scarf_color: 4
};

/** 부위마다 끝값을 하나씩 바꾼 아이콘들 */
function edges(): PersonIcon[] {
	const out: PersonIcon[] = [DEFAULT_ICON];
	for (const k of PART_KEYS) {
		out.push({ ...base, [k]: 0 });
		out.push({ ...base, [k]: PART_SIZES[k] - 1 });
	}
	return out;
}

const colorsOf = (icon: PersonIcon, size: 'large' | 'small' | 'face') => {
	const art = renderPerson(icon, size);
	const used = new Set<string>();
	for (const row of art.map) for (const ch of row) if (ch !== '.') used.add(art.colors[ch] ?? '?');
	return used;
};

describe('renderPerson', () => {
	it('is_deterministic_for_the_same_icon', () => {
		for (const icon of edges()) {
			for (const size of ['large', 'small', 'face'] as const) {
				expect(renderPerson(icon, size)).toEqual(renderPerson({ ...icon }, size));
			}
		}
	});

	it('has_the_grid_sizes_of_the_parts_table', () => {
		for (const icon of edges()) {
			const sizes = (['large', 'small', 'face'] as const).map((s) => {
				const m = withOutline(renderPerson(icon, s).map);
				return [m[0]?.length, m.length];
			});
			expect(sizes).toEqual([
				[20, 22],
				[9, 13],
				[14, 14]
			]);
		}
	});

	it('every_cell_has_a_color', () => {
		const rnd = seeded(42);
		for (let n = 0; n < 300; n += 1) {
			const icon = Object.fromEntries(PART_KEYS.map((k) => [k, Math.floor(rnd() * PART_SIZES[k])])) as PersonIcon;
			for (const size of ['large', 'small', 'face'] as const) expect(colorsOf(icon, size).has('?')).toBe(false);
		}
	});

	it('out_of_range_or_missing_keys_draw_the_default_icon', () => {
		const bad = [{ ...base, skin: 5 }, { ...base, hair_color: -1 }, { ...base, headwear: 1.5 }, { skin: 1 }];
		for (const v of bad) {
			expect(renderPerson(v as PersonIcon, 'large')).toEqual(renderPerson(DEFAULT_ICON, 'large'));
		}
	});

	it('large_shows_skin_and_glasses', () => {
		const used = colorsOf(base, 'large');
		expect(used.has(SKIN[2]?.[0] ?? '')).toBe(true);
		expect(used.has(CLOTH[6]?.[0] ?? '')).toBe(true);
	});

	it('small_and_face_have_no_glasses_and_add_only_side_hair', () => {
		const pinkGlasses = CLOTH[6]?.[0] ?? '';
		const knit = { ...base, headwear: 1, headwear_color: 3, hair_color: 7, accessory: 1, accessory_color: 6 };
		for (const size of ['small', 'face'] as const) {
			expect(colorsOf(knit, size).has(pinkGlasses)).toBe(false);
			// 털모자 + 짧은 머리: 머리색이 보이지 않는다. 긴 머리: 양옆 실루엣으로 보인다
			expect(colorsOf({ ...knit, hair_style: 0 }, size).has(HAIR[7]?.[0] ?? '')).toBe(false);
			expect(colorsOf({ ...knit, hair_style: 1 }, size).has(HAIR[7]?.[0] ?? '')).toBe(true);
		}
	});
});

describe('describePerson', () => {
	it('reads_hair_headwear_accessory_outfit_and_scarf_but_not_skin', () => {
		expect(describePerson(base)).toBe('갈색 긴 머리, 초록 베레모, 분홍 안경, 파란 옷, 보라 목도리');
		expect(describePerson({ ...base, skin: 0 })).toBe(describePerson({ ...base, skin: 4 }));
		expect(describePerson({ ...base, headwear: 0, accessory: 0 }, { scarf: false })).toBe('갈색 긴 머리, 파란 옷');
	});
});

describe('back figure', () => {
	it('has_no_skin_and_picks_colors_from_the_lists', () => {
		const skins = new Set(SKIN.flat());
		const lists = new Set([...HAIR, ...CLOTH].map((c) => c[0]));
		const rnd = seeded(7);
		const seen = new Set<string>();
		for (let i = 0; i < 20; i += 1) {
			const art = renderBack(randomBackColors(rnd));
			expect(art.map).toEqual(FIG_BACK);
			const used = Object.values(art.colors);
			expect(used.some((c) => skins.has(c))).toBe(false);
			expect(used.some((c) => lists.has(c))).toBe(true);
			seen.add(JSON.stringify(art.colors));
		}
		expect(seen.size).toBeGreaterThan(1);
	});
});
