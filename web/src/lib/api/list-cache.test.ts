import { afterEach, describe, expect, it } from 'vitest';
import { changesLists, clearLists, keepList, listTicket, listTicketValid, readList } from './list-cache';
import { setSessionEpochReader } from './session-epoch';

let epoch = 0;
setSessionEpochReader(() => epoch);

afterEach(() => {
	epoch = 0;
	clearLists();
});

describe('목록 캐시', () => {
	it('받은 목록을 두고 읽는다', () => {
		expect(readList('seasons')).toBeUndefined();
		expect(keepList('seasons', ['a'], listTicket())).toBe(true);
		expect(readList('seasons')).toEqual(['a']);
	});

	it('비운 뒤에는 읽히지 않고, 비우기 전에 보낸 요청의 응답은 두지 못한다', () => {
		const sent = listTicket();
		keepList('azit', { n: 1 }, sent);
		clearLists();
		expect(readList('azit')).toBeUndefined();
		expect(keepList('azit', { n: 0 }, sent)).toBe(false);
		expect(readList('azit')).toBeUndefined();
	});

	it('보낸 뒤 세션이 바뀌었으면(다른 계정의 늦은 응답) 두지 못한다', () => {
		const sent = listTicket();
		epoch += 1;
		expect(listTicketValid(sent)).toBe(false);
		expect(keepList('seasons', ['앞 계정'], sent)).toBe(false);
	});

	it('GET이 아닌 요청은 목록을 바꾼다고 보되, 목록과 상관없는 요청은 거른다', () => {
		expect(changesLists('GET', '/seasons')).toBe(false);
		expect(changesLists('POST', '/seasons')).toBe(true);
		expect(changesLists('PUT', '/me/azit/bubbles')).toBe(true);
		expect(changesLists('POST', '/auth/otp/request')).toBe(false);
		expect(changesLists('POST', '/invites/{code}/reveal-seen')).toBe(false);
	});
});
