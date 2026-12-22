import { afterEach, describe, expect, it, vi } from 'vitest';
import { isVirtualClick } from './virtual-click';

// React Aria `isVirtualClick` 원문과 같은 갈래(순서대로)를 표로 본다
type Fake = { pointerType?: string; isTrusted: boolean; type: string; buttons: number; detail: number };
const ev = (o: Partial<Fake>): MouseEvent => ({ isTrusted: true, type: 'click', buttons: 0, detail: 1, ...o }) as unknown as MouseEvent;

afterEach(() => vi.unstubAllGlobals());
const ua = (userAgent: string) => vi.stubGlobal('window', { navigator: { userAgent } });

describe('isVirtualClick', () => {
	it('JAWS/NVDA Firefox: pointerType 빈 글자 + 진짜 이벤트는 detail과 무관하게 가상', () => {
		ua('Mozilla/5.0 Firefox/130');
		expect(isVirtualClick(ev({ pointerType: '', detail: 1 }))).toBe(true);
	});
	it('pointerType 빈 글자라도 만든 이벤트(isTrusted false)는 다음 갈래로 간다: detail 1이면 포인터', () => {
		ua('Mozilla/5.0 Chrome/130');
		expect(isVirtualClick(ev({ pointerType: '', isTrusted: false, detail: 1 }))).toBe(false);
	});
	it('Android: pointerType이 있으면 click이고 buttons 1일 때만 가상(TalkBack)', () => {
		ua('Mozilla/5.0 (Linux; Android 14) Chrome/130');
		expect(isVirtualClick(ev({ pointerType: 'mouse', buttons: 1 }))).toBe(true);
		expect(isVirtualClick(ev({ pointerType: 'touch', buttons: 0, detail: 0 }))).toBe(false);
	});
	it('그 밖: detail 0이고 pointerType 없음이면 가상(키보드·element.click())', () => {
		ua('Mozilla/5.0 Chrome/130');
		expect(isVirtualClick(ev({ detail: 0 }))).toBe(true);
	});
	it('그 밖: detail > 0이면 포인터(옛 Safari의 MouseEvent 탭도)', () => {
		ua('Mozilla/5.0 AppleWebKit Safari/604');
		expect(isVirtualClick(ev({ detail: 1 }))).toBe(false);
		expect(isVirtualClick(ev({ pointerType: 'touch', detail: 1 }))).toBe(false);
	});
});
