// 사람 아이콘 모듈(web-client-scene.md 3-5). 픽셀은 design/current/person-icon-parts.html을 옮긴 것이다.
// 작은 그림·얼굴은 머리 실루엣만(안경 없음), 뒷모습에 피부색 없음.
import { describe, expect, it } from 'vitest';
import { seeded } from '../grid';
import {
	CLOTH,
	DEFAULT_ICON,
	FIG_BACK,
	HAIR,
	SKIN,
	randomBackColors,
	renderBack,
	ICON_COUNTS,
	ICON_KEYS,
	PERSON_SIZES,
	describePerson,
	isPersonIcon,
	personSprite,
	renderPerson,
	toPersonIcon,
	type PersonIcon,
	type PersonSize
} from './index';

const DOC: PersonIcon = {
	skin: 1,
	hair_style: 1,
	hair_color: 1,
	headwear: 3,
	headwear_color: 2,
	accessory: 0,
	accessory_color: 0,
	outfit_color: 1,
	scarf_color: 4
};
const SIZES: PersonSize[] = ['large', 'small', 'face'];

function ascii(icon: PersonIcon, size: PersonSize): string {
	const g = renderPerson(icon, size);
	const colors = [...new Set(g.cells.filter((c) => c !== ''))].sort();
	const rows: string[] = [];
	for (let y = 0; y < g.h; y++) {
		let r = '';
		for (let x = 0; x < g.w; x++) {
			const c = g.get(x, y);
			r += c === '' ? '.' : String.fromCharCode(97 + colors.indexOf(c));
		}
		rows.push(r);
	}
	return rows.join('\n');
}

/** 결정적 표본(난수 대신 곱셈 해시) */
function sample(n: number): PersonIcon {
	const pick = (k: number, m: number) => Math.floor(((n * 2654435761 + k * 40503) >>> 0) / 97) % m;
	const out = {} as Record<keyof PersonIcon, number>;
	ICON_KEYS.forEach((k, i) => (out[k] = pick(i + 1, ICON_COUNTS[k])));
	return out;
}

describe('부위 목록', () => {
	it('개수는 계약 "사람 아이콘" 표와 같다', () => {
		expect(ICON_COUNTS).toEqual({
			skin: 5,
			hair_style: 4,
			hair_color: 8,
			headwear: 5,
			headwear_color: 8,
			accessory: 2,
			accessory_color: 8,
			outfit_color: 8,
			scarf_color: 8
		});
	});

	it('범위 밖 값·빠진 키는 기본 아이콘으로 그린다(던지지 않는다), 더 있는 키는 버린다', () => {
		expect(toPersonIcon({ ...DOC, skin: 5 })).toEqual(DEFAULT_ICON);
		expect(toPersonIcon({ ...DOC, hair_color: 1.5 })).toEqual(DEFAULT_ICON);
		const missing: Record<string, number> = { ...DOC };
		delete missing.scarf_color;
		expect(toPersonIcon(missing)).toEqual(DEFAULT_ICON);
		expect(toPersonIcon(null)).toEqual(DEFAULT_ICON);
		expect(toPersonIcon({ ...DOC, later_part: 3 })).toEqual(DOC);
		expect(isPersonIcon(DOC)).toBe(true);
		expect(isPersonIcon({ ...DOC, accessory: 2 })).toBe(false);
		expect(() => renderPerson({ ...DOC, headwear: 99 }, 'large')).not.toThrow();
		expect(ascii({ ...DOC, headwear: 99 }, 'large')).toBe(ascii(DEFAULT_ICON, 'large'));
	});
});

describe('그림', () => {
	it('격자 크기는 테두리를 더한 20×22, 9×13, 14×14칸이다', () => {
		for (const size of SIZES) {
			const g = renderPerson(DOC, size);
			expect([g.w, g.h]).toEqual([PERSON_SIZES[size].w + 2, PERSON_SIZES[size].h + 2]);
		}
		expect(PERSON_SIZES.large).toEqual({ w: 18, h: 20 });
	});

	it('같은 아이콘은 늘 같은 격자다', () => {
		for (const size of SIZES) expect(ascii(DOC, size)).toBe(ascii({ ...DOC }, size));
	});

	it('표본 400개와 부위별 끝값이 예외 없이 그려진다', () => {
		const edges: PersonIcon[] = ICON_KEYS.flatMap((k) => [
			{ ...DEFAULT_ICON, [k]: 0 },
			{ ...DEFAULT_ICON, [k]: ICON_COUNTS[k] - 1 }
		]);
		for (const icon of [...edges, ...Array.from({ length: 400 }, (_v, n) => sample(n))]) {
			for (const size of SIZES) {
				const g = renderPerson(icon, size);
				expect(g.cells.length).toBe(g.w * g.h);
			}
		}
	});

	it('큰 그림은 견본 lookMap 그대로다(갈색 긴 머리, 초록 베레모, 파란 옷, 보라 목도리)', () => {
		const { map } = personSprite(DOC, 'large');
		expect(map).toEqual([
			'..................',
			'.........T........',
			'.....TTTTTTTT.....',
			'....TTTTTTTTTT....',
			'.....AAAAAAAA.....',
			'....AAAAAAAAAA....',
			'....ASSSSSSSSA....',
			'....ASSESSESSA....',
			'...AASCSSSSCSAA...',
			'...AASSSSSSSSAA...',
			'...AFFFFFFFFFFA...',
			'...AFFFFFFFFFFA...',
			'...AOOOOOOFFOOA...',
			'...OOOOOOOFFOOO...',
			'...OOOOOOOFFOOO...',
			'...OOOOOOOOOOOO...',
			'...SOOOOOOOOOOS...',
			'......LL..LL......',
			'......LL..LL......',
			'......LL..LL......'
		]);
	});

	it('안경은 장신구 색과 유리 칸, 털모자는 방울·띠가 크림색이다', () => {
		const glasses = personSprite({ ...DOC, accessory: 1, accessory_color: 3 }, 'large');
		expect(glasses.map[6]?.slice(6, 12)).toBe('QQQQQQ');
		expect(glasses.colors.Q).toBe('#F5C842');
		const beanie = personSprite({ ...DOC, headwear: 1 }, 'large');
		expect(beanie.map[0]?.slice(8, 10)).toBe('WW');
		expect(beanie.map[4]?.slice(4, 14)).toBe('bbbbbbbbbb');
		expect(beanie.colors.W).toBe('#FFFDF6');
	});

	it('작은 그림은 머리 모양별 실루엣만 더한다(짧은 없음, 긴 3–6, 단발 3–4, 양갈래 5–6)', () => {
		const sides = [0, 1, 2, 3].map((hs) =>
			personSprite({ ...DOC, hair_style: hs }, 'small').map.flatMap((r, y) => (r[0] === 'A' && r[6] === 'A' ? [y] : []))
		);
		expect(sides).toEqual([[], [3, 4, 5, 6], [3, 4], [5, 6]]);
	});

	it('얼굴은 x 1·10에 실루엣, 양갈래는 끝이 바깥으로 1칸', () => {
		const long = personSprite({ ...DOC, hair_style: 1 }, 'face').map;
		expect(long.flatMap((r, y) => (r[1] === 'A' && r[10] === 'A' ? [y] : []))).toEqual([4, 5, 6, 7, 8, 9]);
		const pig = personSprite({ ...DOC, hair_style: 3 }, 'face').map;
		expect(pig.flatMap((r, y) => (r[0] === 'A' && r[11] === 'A' ? [y] : []))).toEqual([8, 9]);
		expect(pig.every((r) => r.length === 12)).toBe(true);
	});

	it('목도리를 두르지 않는 테마는 목도리 칸을 옷으로, 목 4칸만 피부', () => {
		const { map } = personSprite(DOC, 'large', { scarf: false });
		expect(map[10]?.slice(4, 14)).toBe('OOOSSSSOOO');
		expect(map.join('')).not.toContain('F');
	});
});

describe('스크린리더 이름', () => {
	it('부위 표 4절 예와 같고 피부·없는 부위는 말하지 않는다', () => {
		expect(describePerson(DOC)).toBe('갈색 긴 머리, 초록 베레모, 파란 옷, 보라 목도리');
		expect(describePerson({ ...DOC, headwear: 0, accessory: 1, accessory_color: 7 })).toBe(
			'갈색 긴 머리, 크림색 안경, 파란 옷, 보라 목도리'
		);
		expect(describePerson(DOC, { scarf: false })).toBe('갈색 긴 머리, 초록 베레모, 파란 옷');
		for (let n = 0; n < 50; n++) expect(describePerson(sample(n))).not.toMatch(/피부|없음/);
	});
});

/** 그림에 쓰인 색(테두리 전) */
const colorsOf = (icon: PersonIcon, size: PersonSize) => {
	const { map, colors } = personSprite(icon, size);
	const used = new Set<string>();
	for (const row of map) for (const ch of row) if (ch !== '.') used.add(colors[ch] ?? '?');
	return used;
};

describe('색', () => {
	it('모든 칸에 색이 있다', () => {
		for (let n = 0; n < 300; n++) for (const size of SIZES) expect(colorsOf(sample(n), size).has('?')).toBe(false);
	});

	it('작은 그림·얼굴은 안경을 그리지 않고 머리는 양옆 실루엣으로만 보인다', () => {
		const pinkGlasses = CLOTH[6]?.[0] ?? '';
		const knit = { ...DOC, headwear: 1, headwear_color: 3, hair_color: 7, accessory: 1, accessory_color: 6 };
		expect(colorsOf(knit, 'large').has(pinkGlasses)).toBe(true);
		for (const size of ['small', 'face'] as const) {
			expect(colorsOf(knit, size).has(pinkGlasses)).toBe(false);
			// 털모자 + 짧은 머리: 머리색이 보이지 않는다. 긴 머리: 양옆 실루엣으로 보인다
			expect(colorsOf({ ...knit, hair_style: 0 }, size).has(HAIR[7]?.[0] ?? '')).toBe(false);
			expect(colorsOf({ ...knit, hair_style: 1 }, size).has(HAIR[7]?.[0] ?? '')).toBe(true);
		}
	});
});

describe('뒷모습', () => {
	it('피부색이 없고 색은 머리·천 색 목록에서 무작위로 고른다', () => {
		const skins = new Set(SKIN.flat());
		const lists = new Set([...HAIR, ...CLOTH].map((c) => c[0]));
		const rnd = seeded(7);
		const seen = new Set<string>();
		for (let i = 0; i < 20; i++) {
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
