// web-client-ui.md 1-1(픽셀 그림 고유 색은 palette.ts, 색 테마 색은 tokens.css), 1-3(.theme-night·.theme-fir),
// web-client-scene.md 2-2(하늘 띠 #0C1230), proto-yard.md "공개일 연출 구도"(눈밭 #ECEEFB).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { readVars } from '../../rules/css-vars';
import type { PaletteApi, SceneColorTheme } from './contract';
import { loadPalette } from './load';

const tokens = readVars(readFileSync(new URL('../../../src/lib/ui/tokens.css', import.meta.url), 'utf8'));
const THEMES: SceneColorTheme[] = ['night', 'fir'];
const HEX = /^#[0-9a-fA-F]{6}$/;

let palette: PaletteApi;
beforeAll(async () => {
	palette = await loadPalette();
});

describe('palette: 픽셀 그림 고유 색', () => {
	it('sky_band_color_is_0C1230', () => {
		expect(palette.SKY.toLowerCase()).toBe('#0c1230');
	});

	it('snow_field_color_is_ECEEFB', () => {
		expect(palette.SNOW.toLowerCase()).toBe('#eceefb');
	});

	it('tree_colors_are_six_digit_hex_and_not_empty', () => {
		expect(palette.TREE_COLORS.length).toBeGreaterThan(0);
		for (const c of palette.TREE_COLORS) expect(c).toMatch(HEX);
	});

	it('tree_colors_do_not_include_the_sky_or_snow_so_the_overlay_check_means_something', () => {
		const tree = palette.TREE_COLORS.map((c) => c.toLowerCase());
		expect(tree).not.toContain('#0c1230');
		expect(tree).not.toContain('#eceefb');
	});
});

describe('palette: 색 테마와 맞춤', () => {
	it.each(THEMES)('theme_%s_maps_to_a_tokens_css_class_with_a_background', (theme) => {
		const cls = palette.THEME_CLASS[theme];
		expect(cls).toBe(`theme-${theme}`);
		const vars = tokens.get(`.${cls}`);
		expect(vars, `tokens.css에 .${cls}가 없다`).toBeDefined();
		expect(vars?.get('--bg')).toMatch(/^#[0-9a-f]{6}$/);
	});

	it('every_theme_class_in_tokens_css_is_a_scene_color_theme', () => {
		const inTokens = [...tokens.keys()].filter((s) => /^\.theme-[\w-]+$/.test(s)).sort();
		const inPalette = Object.values(palette.THEME_CLASS)
			.map((c) => `.${c}`)
			.sort();
		expect(inPalette).toEqual(inTokens);
	});
});
