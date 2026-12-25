import { describe, expect, it } from 'vitest';
import { abilitiesOf, type ListRow } from './question-list';

const base: ListRow = { id: 'q', text: '글', zone: 'past', note: null, kind: 'plain' };

describe('abilitiesOf: 줄이 하는 일(#737 안 A)', () => {
	it('참여자 줄: plain·locked는 아무것도 못 하고, mine은 보태기 열림을 따른다', () => {
		const none = { openable: false, text: false, zone: false, action: null, movable: false };
		expect(abilitiesOf({ ...base, kind: 'plain' }, true)).toEqual(none);
		expect(abilitiesOf({ ...base, kind: 'locked' }, true)).toEqual(none);
		expect(abilitiesOf({ ...base, kind: 'mine' }, true)).toEqual({ openable: true, text: true, zone: true, action: 'delete', movable: false });
		expect(abilitiesOf({ ...base, kind: 'mine' }, false)).toEqual(none);
	});

	it('주인 줄: 열림 여부(open)를 보지 않고 필드를 따른다. 필드가 없으면 열 수만 있다', () => {
		expect(abilitiesOf({ ...base, kind: 'owner' }, false)).toEqual({ openable: true, text: false, zone: false, action: null, movable: false });
		expect(
			abilitiesOf({ ...base, kind: 'owner', textEditable: true, zoneEditable: true, action: 'archive', movable: true }, false)
		).toEqual({ openable: true, text: true, zone: true, action: 'archive', movable: true });
	});
});
