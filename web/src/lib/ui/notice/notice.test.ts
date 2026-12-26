// 화면을 옮긴 뒤 띄우는 토스트(notice.svelte.ts): `next`로 담은 글은 떠나는 화면이 띄우지 않고 옮겨 간 화면이 한 번 받는다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { heldForNext, notice, showNotice, takeNotice } from './notice.svelte';

const at = (pathname: string) => vi.stubGlobal('location', { pathname });

afterEach(() => {
	notice.text = null;
	vi.unstubAllGlobals();
});

describe('showNotice next', () => {
	it('떠나는 화면은 띄우지도 꺼내지도 않고, 옮겨 간 화면이 꺼낸다', () => {
		at('/more');
		showNotice('로그아웃했어요', { next: true });
		expect(heldForNext()).toBe(true);
		expect(takeNotice()).toBeNull();
		at('/');
		expect(heldForNext()).toBe(false);
		expect(takeNotice()).toBe('로그아웃했어요');
		expect(takeNotice()).toBeNull();
	});

	it('next가 없으면 지금 화면이 띄운다(앞의 next 표시를 이어받지 않는다)', () => {
		at('/more');
		showNotice('로그아웃했어요', { next: true });
		showNotice('처리하지 못했어요');
		expect(heldForNext()).toBe(false);
		expect(takeNotice()).toBe('처리하지 못했어요');
	});
});
