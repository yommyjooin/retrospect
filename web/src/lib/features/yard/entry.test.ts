import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import { historyIndex, leaveToOrigin, noteYardNavigation, yardBackLabel, yardOrigin } from './entry';

const at = (index: number) => ({ 'sveltekit:metadata': { historyIndex: index } });
const go = vi.fn();

function setHistory(index: number | null) {
	vi.stubGlobal('history', { state: index === null ? {} : at(index), go });
}

beforeEach(() => {
	go.mockReset();
	setHistory(null);
	noteYardNavigation('enter', 'AAAA-BBBB', undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('마당에 들어온 곳(#544)', () => {
	it('기록 자리를 못 읽으면 null', () => {
		expect(historyIndex({})).toBeNull();
		expect(historyIndex(null)).toBeNull();
		expect(historyIndex(at(7))).toBe(7);
	});

	it('다이어리에서 연 마당: 이름이 "다이어리 시즌으로", 마당 안 기록이 쌓여도 한 번에 연 곳 앞으로 간다', () => {
		setHistory(11);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'diary' });
		expect(yardBackLabel(yardOrigin('AAAA-BBBB'))).toBe('다이어리 시즌으로');
		setHistory(13); // 시트 기록 둘이 더 쌓였다
		expect(leaveToOrigin('AAAA-BBBB')).toBe(true);
		expect(go).toHaveBeenCalledWith(-3);
	});

	it('남의 아지트에서 연 마당: 닉네임 그대로(띄어쓰기 포함)', () => {
		setHistory(5);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'azit', nickname: '가람 이' });
		expect(yardBackLabel(yardOrigin('AAAA-BBBB'))).toBe('가람 이의 아지트 시즌으로');
	});

	it('다른 마당의 코드는 들어온 곳이 아니다', () => {
		setHistory(5);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'diary' });
		expect(yardOrigin('CCCC-DDDD')).toBeNull();
		expect(leaveToOrigin('CCCC-DDDD')).toBe(false);
		expect(go).not.toHaveBeenCalled();
	});

	it('새로 고침(enter)·링크·시즌 탭으로 연 마당은 비어 있다: 이름은 시즌 목록으로, 돌아가지 않는다', () => {
		setHistory(5);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'diary' });
		noteYardNavigation('enter', 'AAAA-BBBB', { kind: 'diary' });
		expect(yardOrigin('AAAA-BBBB')).toBeNull();
		expect(yardBackLabel(null)).toBe('시즌 목록으로');
		expect(leaveToOrigin('AAAA-BBBB')).toBe(false);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'diary' });
		noteYardNavigation('link', 'AAAA-BBBB', undefined);
		expect(yardOrigin('AAAA-BBBB')).toBeNull();
	});

	it('시트 기록으로 되돌아온 popstate(상태 없음)는 들어온 곳을 지우지 않는다', () => {
		setHistory(5);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'diary' });
		setHistory(6);
		noteYardNavigation('popstate', 'AAAA-BBBB', undefined);
		expect(yardOrigin('AAAA-BBBB')).toEqual({ kind: 'diary' });
	});

	it('shallow 이동(내 답 읽기·고치기의 keepState)은 상태에 yardFrom이 없어도 들어온 곳을 지우지 않는다', () => {
		setHistory(5);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'azit', nickname: '가람' });
		setHistory(6);
		noteYardNavigation('goto', 'AAAA-BBBB', undefined, true);
		expect(yardOrigin('AAAA-BBBB')).toEqual({ kind: 'azit', nickname: '가람' });
		setHistory(7);
		noteYardNavigation('popstate', 'AAAA-BBBB', { kind: 'diary' }, true); // 펼쳐진 yardFrom이 딸려 온 시트 기록
		expect(yardOrigin('AAAA-BBBB')).toEqual({ kind: 'azit', nickname: '가람' });
		expect(leaveToOrigin('AAAA-BBBB')).toBe(true);
		expect(go).toHaveBeenCalledWith(-3);
	});

	it('기록 자리를 못 읽으면 들어온 곳을 모르는 것으로 둔다(이름을 거짓으로 말하지 않는다)', () => {
		setHistory(null);
		noteYardNavigation('goto', 'AAAA-BBBB', { kind: 'diary' });
		expect(yardOrigin('AAAA-BBBB')).toBeNull();
	});
});
