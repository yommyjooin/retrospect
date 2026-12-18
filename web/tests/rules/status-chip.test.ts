// 상태 칩 모양은 한 곳(src/lib/ui/chip.css의 .status-chip)에만 있다(system.md 9-8 "상태 칩", #541, #553).
// 칩을 쓰는 화면은 class="status-chip"만 붙이고, 칩 모양(여백·테두리·둥근 모서리·면·글자)을 따로 주지 않는다.
// 작성: test-designer(#553). 구현이 이 파일을 고치지 않는다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = new URL('../../src', import.meta.url).pathname;
const CHIP_CSS = join(src, 'lib/ui/chip.css');

/** 상태 칩을 그리는 화면(#553 이슈 + 다이어리 시즌 장) */
const CHIP_SCREENS = [
	'lib/features/diary/AnswerCard.svelte',
	'lib/features/diary/Cover.svelte',
	'lib/features/diary/SeasonPage.svelte',
	'lib/features/season/ManageSeason.svelte'
];

/** 화면에 상태 칩 글로 나오는 문구 식(닫힘·지운 시즌·나만 보는 답·보관된/지워진 질문) */
const TAG_TEXT = /\{\s*(?:messages\.(?:privateTag|deletedSeason|closedSeason)|m\.closedTag|questionStateTag\([^)]*\))\s*\}/;

/** 칩과 함께 붙은 클래스에 둬도 되는 속성: 칩 바깥 자리 잡기만 */
const PLACEMENT = /^(?:align-self|justify-self|place-self|order|flex(?:-[\w-]+)?|grid(?:-[\w-]+)?|margin(?:-[\w-]+)?|vertical-align)$/;

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) return files(p);
		return /\.(css|svelte)$/.test(name) ? [p] : [];
	});
}

/** .svelte면 <style> 안만, .css면 전체. 주석은 뺀다 */
function cssOf(path: string): string {
	const text = readFileSync(path, 'utf8');
	const css = path.endsWith('.svelte')
		? [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1] ?? '').join('\n')
		: text;
	return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

type Rule = { selector: string; decls: { prop: string; value: string }[] };

/** 가장 안쪽 블록(선택자 { 선언 })만 읽는다. @media 안의 규칙도 잡힌다 */
function rulesOf(css: string): Rule[] {
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
		selector: (m[1] ?? '').trim().replace(/\s+/g, ' '),
		decls: [...(m[2] ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map((d) => ({
			prop: (d[1] ?? '').toLowerCase(),
			value: (d[2] ?? '').trim()
		}))
	}));
}

/** 마크업(스타일 밖)에서 상태 칩 글을 담은 요소의 여는 태그 */
function tagElements(svelte: string): string[] {
	const markup = svelte.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '').replace(/<script[^>]*>[\s\S]*?<\/script>/g, '');
	const out: string[] = [];
	for (const m of markup.matchAll(/<(\w+)((?:\s[^>]*)?)>([^<]*)<\/\1>/g)) {
		if (TAG_TEXT.test(m[3] ?? '')) out.push(`<${m[1]}${m[2]}>`);
	}
	return out;
}

function classesOf(openTag: string): string[] {
	const m = /\bclass="([^"]*)"/.exec(openTag);
	return (m?.[1] ?? '').split(/\s+/).filter(Boolean);
}

describe('상태 칩은 한 곳', () => {
	it('status_chip_rule_lives_only_in_chip_css', () => {
		const bad: string[] = [];
		for (const f of files(src)) {
			if (f === CHIP_CSS) continue;
			for (const r of rulesOf(cssOf(f))) {
				if (/\.status-chip\b/.test(r.selector)) bad.push(`${f.slice(src.length)}: ${r.selector}`);
			}
		}
		expect(bad).toEqual([]);
	});

	it('chip_css_defines_the_status_chip_rule', () => {
		const rules = rulesOf(cssOf(CHIP_CSS)).filter((r) => r.selector === '.status-chip');
		expect(rules).toHaveLength(1);
	});

	it.each(CHIP_SCREENS)('every_status_tag_text_in_%s_uses_the_status_chip_class', (rel) => {
		const els = tagElements(readFileSync(join(src, rel), 'utf8'));
		expect(els.length).toBeGreaterThan(0);
		expect(els.filter((e) => !classesOf(e).includes('status-chip'))).toEqual([]);
	});

	it.each(CHIP_SCREENS)('%s_gives_its_chips_no_shape_of_their_own', (rel) => {
		const text = readFileSync(join(src, rel), 'utf8');
		// 칩 요소에 같이 붙은 클래스(예: 자리 잡기용 .dtag)와, 칩 글을 담은 요소의 클래스 전부
		const chipClasses = new Set(
			tagElements(text)
				.flatMap(classesOf)
				.filter((c) => c !== 'status-chip')
		);
		const bad: string[] = [];
		for (const r of rulesOf(cssOf(join(src, rel)))) {
			const hit = [...chipClasses].some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(r.selector));
			if (!hit) continue;
			for (const d of r.decls) if (!PLACEMENT.test(d.prop)) bad.push(`${r.selector} { ${d.prop}: ${d.value} }`);
		}
		expect(bad).toEqual([]);
	});

	it.each(CHIP_SCREENS)('%s_has_no_pill_shaped_rule', (rel) => {
		// 칩 모양(알약 둥근 모서리)은 chip.css에만 있다. 이 화면들에는 다른 알약 모양이 없다
		const bad = rulesOf(cssOf(join(src, rel)))
			.flatMap((r) => r.decls.filter((d) => d.prop === 'border-radius').map((d) => ({ r, d })))
			.filter(({ d }) => /999|--r-pill|50vh|100vh/.test(d.value))
			.map(({ r, d }) => `${r.selector} { border-radius: ${d.value} }`);
		expect(bad).toEqual([]);
	});
});
