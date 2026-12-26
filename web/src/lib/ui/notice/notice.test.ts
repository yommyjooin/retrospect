import { beforeEach, describe, expect, it } from 'vitest';
import { bindNoticeLogin, discardStaleNotices, hideNotice, notice, showNotice, takeNotice } from './notice.svelte';

let ticket = 'anon';
beforeEach(() => {
	ticket = 'anon';
	bindNoticeLogin(() => ticket);
	while (takeNotice() !== null);
});

describe('토스트 담기(ui/notice)', () => {
	it('온 차례로 하나씩 올린다', () => {
		showNotice('가');
		showNotice('나');
		expect(notice.text).toBe('가');
		hideNotice();
		expect(notice.text).toBe('나');
		hideNotice();
		expect(notice.text).toBeNull();
	});

	it('받아 가면 다음 글이 올라온다', () => {
		showNotice('가');
		showNotice('나');
		expect(takeNotice()).toBe('가');
		expect(takeNotice()).toBe('나');
		expect(takeNotice()).toBeNull();
	});

	it('같은 글도 둘이다', () => {
		showNotice('가');
		showNotice('가');
		expect(takeNotice()).toBe('가');
		expect(takeNotice()).toBe('가');
	});

	it('로그인이 바뀌면 그 전에 담은 글을 버리고, 바뀐 뒤에 담은 글은 남긴다', () => {
		ticket = 'in|a';
		showNotice('앞 계정');
		showNotice('앞 계정 둘');
		ticket = 'anon';
		showNotice('로그아웃했어요');
		discardStaleNotices();
		expect(takeNotice()).toBe('로그아웃했어요');
		expect(takeNotice()).toBeNull();
	});
});
