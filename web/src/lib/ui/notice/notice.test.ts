import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindNoticeLogin, discardStaleNotices, finishNotice, lendNotice, notice, showNotice } from './notice.svelte';

let ticket = 'anon';
beforeEach(() => {
	ticket = 'anon';
	bindNoticeLogin(() => ticket);
	for (let n = lendNotice(); n !== null; n = lendNotice()) finishNotice(n.lent);
});

/** 빌려서 다 보이고 내린다 */
function takeNotice(): string | null {
	const n = lendNotice();
	if (n === null) return null;
	finishNotice(n.lent);
	return n.text;
}

afterEach(() => vi.unstubAllGlobals());

describe('토스트 담기(ui/notice)', () => {
	it('온 차례로 하나씩 올린다', () => {
		showNotice('가');
		showNotice('나');
		expect(notice.text).toBe('가');
		expect(takeNotice()).toBe('가');
		expect(notice.text).toBe('나');
		expect(takeNotice()).toBe('나');
		expect(notice.text).toBeNull();
	});

	it('받아 가면 다음 글이 올라온다', () => {
		showNotice('가');
		showNotice('나');
		expect(takeNotice()).toBe('가');
		expect(takeNotice()).toBe('나');
		expect(takeNotice()).toBeNull();
	});

	it('옮겨 갈 화면에서 보일 글은 떠나는 화면이 받아 가지 않는다', () => {
		vi.stubGlobal('location', { pathname: '/more' });
		showNotice('로그아웃했어요', { next: true });
		expect(takeNotice()).toBeNull();
		expect(notice.text).toBe('로그아웃했어요');
		vi.stubGlobal('location', { pathname: '/' });
		expect(takeNotice()).toBe('로그아웃했어요');
	});

	it('빌린 글은 다 보이기 전에는 목록에 남는다', () => {
		showNotice('가');
		const n = lendNotice();
		expect(n?.text).toBe('가');
		expect(lendNotice()?.text).toBe('가');
		finishNotice(n!.lent);
		expect(lendNotice()).toBeNull();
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

describe('옮겨 갈 화면의 글(#755)', () => {
	it('next가 없는 글은 지금 화면이 먼저 띄운다(앞의 next 표시를 이어받지 않는다)', () => {
		vi.stubGlobal('location', { pathname: '/more' });
		showNotice('로그아웃했어요', { next: true });
		showNotice('처리하지 못했어요');
		expect(takeNotice()).toBe('처리하지 못했어요');
		expect(takeNotice()).toBeNull();
		vi.stubGlobal('location', { pathname: '/' });
		expect(takeNotice()).toBe('로그아웃했어요');
	});
});
