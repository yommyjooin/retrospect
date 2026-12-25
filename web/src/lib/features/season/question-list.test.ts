import { describe, expect, it } from 'vitest';
import { abilitiesOf,
	applyMove, dropIndex, type ListRow } from './question-list';

const base: ListRow = { id: 'q', text: '글', zone: 'past', note: null, kind: 'plain' };

describe('abilitiesOf: 줄이 하는 일(#737 안 A)', () => {
	it('참여자 줄: plain·locked는 아무것도 못 하고, mine은 보태기 열림을 따른다', () => {
		const none = { openable: false, text: false, zone: false, action: null, actions: [], movable: false };
		expect(abilitiesOf({ ...base, kind: 'plain' }, true)).toEqual(none);
		expect(abilitiesOf({ ...base, kind: 'locked' }, true)).toEqual(none);
		expect(abilitiesOf({ ...base, kind: 'mine' }, true)).toEqual({ openable: true, text: true, zone: true, action: 'delete', actions: ['delete'], movable: false });
		expect(abilitiesOf({ ...base, kind: 'mine' }, false)).toEqual(none);
	});

	it('주인 줄: 열림 여부(open)를 보지 않고 필드를 따른다. 필드가 없으면 열 수만 있다', () => {
		expect(abilitiesOf({ ...base, kind: 'owner' }, false)).toEqual({ openable: true, text: false, zone: false, action: null, actions: [], movable: false });
		expect(
			abilitiesOf({ ...base, kind: 'owner', textEditable: true, zoneEditable: true, action: 'archive', movable: true }, false)
		).toEqual({ openable: true, text: true, zone: true, action: 'archive', actions: ['archive'], movable: true });
		// 관리는 밀면 하나, 열린 줄에는 둘
		expect(abilitiesOf({ ...base, kind: 'owner', action: 'delete', actions: ['archive', 'delete'] }, false)).toMatchObject({ action: 'delete', actions: ['archive', 'delete'] });
	});
});

describe('dropIndex: 끈 줄이 놓일 자리(#737 안 A)', () => {
	const mids = [100, 200, 300, 400];
	it('조금 끌면 제자리, 다음 줄의 가운데를 넘으면 그 자리', () => {
		expect(dropIndex(mids, 1, 20)).toBe(1);
		expect(dropIndex(mids, 1, 110)).toBe(2);
		expect(dropIndex(mids, 1, 250)).toBe(3);
		expect(dropIndex(mids, 1, 5000)).toBe(3);
	});
	it('위로 끌면 위 줄의 가운데를 넘을 때 그 자리, 맨 위에서 멈춘다', () => {
		expect(dropIndex(mids, 2, -20)).toBe(2);
		expect(dropIndex(mids, 2, -110)).toBe(1);
		expect(dropIndex(mids, 2, -5000)).toBe(0);
	});
});

describe('applyMove: 응답을 기다리는 동안 보이는 차례', () => {
	const r = (id: string, zone: string) => ({ id, zone });
	const rows = [r('a', 'past'), r('b', 'past'), r('c', 'past'), r('x', 'present')];
	it('같은 구역 안에서만 옮기고 다른 구역은 그대로다', () => {
		expect(applyMove(rows, { id: 'a', to: 2 }).map((x) => x.id)).toEqual(['b', 'c', 'a', 'x']);
		expect(applyMove(rows, { id: 'c', to: 0 }).map((x) => x.id)).toEqual(['c', 'a', 'b', 'x']);
	});
	it('없거나 null이면 그대로다', () => {
		expect(applyMove(rows, null)).toBe(rows);
		expect(applyMove(rows, { id: 'zz', to: 1 })).toBe(rows);
	});
});
