import { describe, expect, it } from 'vitest';
import { fromLegacy, popsAbove, popsBelow, popsToYard, pushed, redrawnLength, stackOf, swapTop, type Layer } from './layers';

describe('층 목록 (#744)', () => {
	it('목록이 있으면 그대로 읽고, 없으면 옛 기록에서 한 번 만든다', () => {
		expect(stackOf({ stack: ['sheet', 'writer'] })).toEqual(['sheet', 'writer']);
		expect(stackOf({})).toEqual([]);
		expect(stackOf({ sheet: { id: 'q', size: 'base' }, writer: { questionId: 'a' }, confirm: 'private' })).toEqual([
			'sheet',
			'writer',
			'confirm'
		]);
	});

	it('옛 기록: 고치기 기록은 읽기 기록 위에 하나 더, depth 2도 같다(새로고침이 view를 읽기로 바꾼 뒤)', () => {
		expect(fromLegacy({ writer: { questionId: 'a', view: 'edit' } })).toEqual(['writer', 'edit']);
		expect(fromLegacy({ writer: { questionId: 'a', view: 'read', depth: 2 } })).toEqual(['writer', 'edit']);
		expect(fromLegacy({ writer: { questionId: 'a', view: 'read' } })).toEqual(['writer']);
	});

	it('옛 기록: 질문 목록(contribute)도 센다', () => {
		expect(fromLegacy({ sheet: { id: 'q', size: 'base' }, contribute: true })).toEqual(['sheet', 'contribute']);
	});

	it('쌓기와 바꿔 넣기는 원본을 바꾸지 않는다', () => {
		const base: Layer[] = ['sheet'];
		expect(pushed(base, 'writer')).toEqual(['sheet', 'writer']);
		expect(swapTop(['sheet', 'confirm'], 'login')).toEqual(['sheet', 'login']);
		expect(swapTop([], 'sheet')).toEqual(['sheet']);
		expect(base).toEqual(['sheet']);
	});

	it('마당까지, 시트까지, 글쓰기 아래까지 돌아갈 칸 수', () => {
		const s: Layer[] = ['sheet', 'writer', 'edit', 'confirm'];
		expect(popsToYard(s)).toBe(4);
		expect(popsAbove(s, 'sheet')).toBe(3);
		expect(popsAbove(s, 'writer')).toBe(2);
		expect(popsBelow(s, 'writer')).toBe(3);
		expect(popsBelow(['writer'], 'writer')).toBe(1);
		expect(popsAbove(s, 'flip')).toBeNull();
		expect(popsBelow(s, 'flip')).toBeNull();
		expect(popsToYard([])).toBe(0);
	});

	it('같은 층이 둘이면 맨 위 것을 기준으로 한다(연출을 시트로 바꿔 넣은 뒤)', () => {
		expect(popsAbove(['sheet', 'sheet', 'flip'], 'sheet')).toBe(1);
	});

	it('새로고침 뒤 다시 그리는 앞쪽 칸 수: 시트·글쓰기·고치기·로그인은 남고 첫 다른 층부터 돌아간다', () => {
		expect(redrawnLength([])).toBe(0);
		expect(redrawnLength(['sheet', 'writer', 'edit', 'login'])).toBe(4);
		expect(redrawnLength(['sheet', 'writer', 'edit', 'confirm'])).toBe(3);
		expect(redrawnLength(['sheet', 'contribute'])).toBe(1);
		expect(redrawnLength(['sheet', 'flip', 'login'])).toBe(1);
		expect(redrawnLength(['reveal'])).toBe(0);
	});
});
