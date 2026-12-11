// 픽셀 글꼴(--f-pixel, Galmuri14 하위 집합)로 그리는 문구의 글자가 모두 하위 집합에 있어야 한다(#312).
// 없으면 그 글자만 대체 글꼴로 그려져 칩 안에서 글꼴이 섞인다.
// 문구는 각 messages 모듈에서 가져온다. 새 픽셀 글꼴 자리를 CSS에 더하면 아래 목록에도 더한다.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { messages as answer } from '../../src/lib/features/answer/messages';
import { createMessages, manageMessages } from '../../src/lib/features/season/owner-messages';
import { messages as yard } from '../../src/lib/features/yard/messages';

/** woff(zlib)에서 cmap이 가진 코드 포인트를 읽는다(형식 4·12). */
function woffCodePoints(path: URL): Set<number> {
	const buf = readFileSync(path);
	const numTables = buf.readUInt16BE(12);
	let cmap: Buffer | null = null;
	for (let i = 0; i < numTables; i++) {
		const o = 44 + i * 20;
		if (buf.toString('latin1', o, o + 4) !== 'cmap') continue;
		const off = buf.readUInt32BE(o + 4);
		const compLen = buf.readUInt32BE(o + 8);
		const origLen = buf.readUInt32BE(o + 12);
		const raw = buf.subarray(off, off + compLen);
		cmap = compLen < origLen ? inflateSync(raw) : raw;
	}
	if (!cmap) throw new Error('cmap 표가 없다');
	const set = new Set<number>();
	const n = cmap.readUInt16BE(2);
	for (let i = 0; i < n; i++) {
		const s = cmap.readUInt32BE(4 + i * 8 + 4);
		const format = cmap.readUInt16BE(s);
		if (format === 4) {
			const segX2 = cmap.readUInt16BE(s + 6);
			const ends = s + 14;
			const starts = ends + segX2 + 2;
			for (let k = 0; k < segX2 / 2; k++) {
				const end = cmap.readUInt16BE(ends + k * 2);
				for (let c = cmap.readUInt16BE(starts + k * 2); c <= end && c < 0xffff; c++) set.add(c);
			}
		} else if (format === 12) {
			const groups = cmap.readUInt32BE(s + 12);
			for (let g = 0; g < groups; g++) {
				const p = s + 16 + g * 12;
				const end = cmap.readUInt32BE(p + 4);
				for (let c = cmap.readUInt32BE(p); c <= end; c++) set.add(c);
			}
		}
	}
	return set;
}

// 날짜 자리는 "12월 25일"(seoulDay), "12.25"(seoulStamp) 모양이다.
const sampleDay = '12월 25일';

/** 픽셀 글꼴 자리와 그 자리에 들어가는 문구 */
const pixelTexts: Record<string, string[]> = {
	'YardTop .chip (공개 전)': [yard.revealChip(sampleDay)],
	'YardTop .chip (공개 후)': [yard.revealedChip],
	'AnswerFlip .own (나 표)': [answer.me],
	'AnswerFlip .pmark (소인)': ['12.25', answer.stampArrived],
	'ManageSeason .me (나 표)': [manageMessages.me],
	'CreateSeason .c-open (공개일 칩)': [createMessages.revealChip],
	'CreateSeason .stamp (준비 중)': [createMessages.preparing],
};

describe('픽셀 글꼴 하위 집합', () => {
	const have = woffCodePoints(new URL('../../static/fonts/galmuri14-stamp.woff', import.meta.url));

	for (const [where, texts] of Object.entries(pixelTexts)) {
		it(`${where}의 모든 글자가 있다`, () => {
			const missing = [...new Set(texts.join('').replace(/\s/g, ''))].filter((ch) => !have.has(ch.codePointAt(0)!));
			expect(missing).toEqual([]);
		});
	}
});
