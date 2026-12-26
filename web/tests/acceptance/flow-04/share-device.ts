// 공유 결과 표(#357)를 재는 가짜 기기: navigator.share·클립보드 API·복사 대체(document.execCommand('copy'))를
// 브라우저 API 경계에서 갈아 끼운다. 초대 시트 주 단추(invite-share.e2e.ts)와 주인 아닌 마당 머리 → 초대 시트(../flow-02/head-share.e2e.ts)가 같이 쓴다.
// #737: canShare는 파일(초대장)이 든 데이터에 false다(링크 공유). 파일 공유는 ../invite-card/card-device.ts가 본다.
// 명세: docs/design/flows/00-common-states.md 0-15 "공유 결과 표(#357)", docs/architecture/web-client.md 플랫폼 `share`.
// 실제 브라우저의 클립보드·사용자 몸짓 규칙에 기대지 않도록 복사도 모두 가짜로 둔다. installApi 뒤에 부른다(나중에 돈다).
import { expect, type Page } from '@playwright/test';

/**
 * 기기 공유 창.
 * - resolve: 부름을 적고 끝난다(앱을 골라 보냄, `shared`).
 * - abort: 부름을 적고 AbortError로 거절한다(사용자가 닫음, `cancelled`).
 * - notAllowed: 부름을 적고 NotAllowedError로 거절한다(AbortError가 아닌 오류).
 * - pending: 부름을 적고 settleShare를 부를 때까지 끝나지 않는다. 열린 동안 다시 부르면 브라우저처럼 InvalidStateError로 거절한다.
 * - none: navigator.share·canShare가 없다(브라우저가 지원하지 않음).
 */
export type DeviceShare = 'resolve' | 'abort' | 'notAllowed' | 'pending' | 'none';

/**
 * 복사.
 * - api: 클립보드 API(writeText)가 된다.
 * - apiBlocked: writeText가 NotAllowedError로 거절한다. 복사 대체(execCommand('copy'))는 된다.
 * - apiMissing: navigator.clipboard가 없다. 복사 대체는 된다.
 * - fail: writeText가 NotAllowedError로 거절하고 복사 대체도 false다.
 */
export type DeviceClipboard = 'api' | 'apiBlocked' | 'apiMissing' | 'fail';

export interface ShareCall {
	url?: string;
	text?: string;
	title?: string;
}

export interface DeviceCopy {
	via: 'api' | 'fallback';
	text: string;
}

export async function fakeShareDevice(
	page: Page,
	share: DeviceShare,
	clipboard: DeviceClipboard = 'api'
): Promise<void> {
	await page.addInitScript(
		({ share, clipboard }) => {
			const calls: unknown[] = [];
			const copies: { via: string; text: string }[] = [];
			const w = window as unknown as Record<string, unknown>;
			Object.defineProperty(window, '__deviceShareCalls', { value: calls });
			Object.defineProperty(window, '__deviceCopies', { value: copies });
			const nav = navigator as unknown as Record<string, unknown>;
			const proto = Navigator.prototype as unknown as Record<string, unknown>;

			if (share === 'none') {
				delete proto.share;
				delete proto.canShare;
				try {
					delete nav.share;
					delete nav.canShare;
				} catch {
					/* 인스턴스에 없으면 그만 */
				}
			} else {
				let open: { resolve: () => void; reject: (e: unknown) => void } | null = null;
				w.__settleShare = (how: 'resolve' | 'abort' | 'notAllowed') => {
					const o = open;
					open = null;
					if (!o) return false;
					if (how === 'resolve') o.resolve();
					else
						o.reject(
							new DOMException(
								how === 'abort' ? 'Share canceled' : 'Permission denied',
								how === 'abort' ? 'AbortError' : 'NotAllowedError'
							)
						);
					return true;
				};
				const fn = (data: unknown) => {
					calls.push(JSON.parse(JSON.stringify(data ?? null)));
					if (share === 'abort') return Promise.reject(new DOMException('Share canceled', 'AbortError'));
					if (share === 'notAllowed') return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
					if (share === 'pending') {
						if (open)
							return Promise.reject(new DOMException('An earlier share has not yet completed.', 'InvalidStateError'));
						return new Promise<void>((resolve, reject) => {
							open = { resolve, reject };
						});
					}
					return Promise.resolve();
				};
				Object.defineProperty(navigator, 'share', { value: fn, configurable: true, writable: true });
				const canShare = (d: { files?: unknown[] } | null) => !(Array.isArray(d?.files) && d.files.length > 0);
				Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true, writable: true });
			}

			const denied = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
			if (clipboard === 'apiMissing') {
				Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
			} else if (clipboard === 'api') {
				const writeText = (t: string) => {
					copies.push({ via: 'api', text: String(t) });
					return Promise.resolve();
				};
				Object.defineProperty(navigator, 'clipboard', {
					value: { writeText, write: () => Promise.resolve() },
					configurable: true
				});
			} else {
				Object.defineProperty(navigator, 'clipboard', {
					value: { writeText: denied, write: denied },
					configurable: true
				});
			}

			// 복사 대체: 숨은 칸을 골라 execCommand('copy')를 부르는 방법. 브라우저처럼 copy 이벤트를 보내고,
			// 듣는 쪽이 clipboardData에 넣은 글이 있으면 그것을, 없으면 골라 둔 글(입력 칸의 선택 또는 문서 선택)을 적는다.
			const fallbackWorks = clipboard !== 'fail';
			const selectedText = (): string => {
				const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
				if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
					const s = el.selectionStart ?? 0;
					const e = el.selectionEnd ?? el.value.length;
					return el.value.slice(s, e);
				}
				return String(document.getSelection() ?? '');
			};
			document.execCommand = (command: string) => {
				if (String(command).toLowerCase() !== 'copy') return false;
				if (!fallbackWorks) return false;
				const text = selectedText();
				let data = '';
				try {
					const dt = new DataTransfer();
					const ev = new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true });
					(document.activeElement ?? document).dispatchEvent(ev);
					data = dt.getData('text/plain');
				} catch {
					/* ClipboardEvent를 못 만들면 선택한 글만 */
				}
				copies.push({ via: 'fallback', text: data || text });
				return true;
			};
		},
		{ share, clipboard }
	);
}

/** pending 공유 창을 끝낸다 */
export async function settleShare(page: Page, how: 'resolve' | 'abort' | 'notAllowed'): Promise<void> {
	const ok = await page.evaluate(
		(h) => (window as unknown as { __settleShare: (x: string) => boolean }).__settleShare(h),
		how
	);
	expect(ok, '열린 공유 창이 없다').toBe(true);
}

export async function deviceShareCalls(page: Page): Promise<ShareCall[]> {
	return page.evaluate(() => (window as unknown as { __deviceShareCalls: ShareCall[] }).__deviceShareCalls.slice());
}

/** 가짜 기기에 실제로 복사된 글(클립보드 API 또는 복사 대체). 실패한 복사는 적지 않는다 */
export async function deviceCopies(page: Page): Promise<DeviceCopy[]> {
	return page.evaluate(() => (window as unknown as { __deviceCopies: DeviceCopy[] }).__deviceCopies.slice());
}

/** 화면에 보이는 토스트·알림(role=status·alert)의 글. 빈 글과 ignore에 걸리는 글은 뺀다 */
export async function visibleNotices(page: Page, ignore?: RegExp): Promise<string[]> {
	// 토스트는 읽는 사이 사라질 수 있다. 하나씩 innerText를 물으면 사라진 것이 다시 나타나기를 시험 시간 끝까지 기다린다.
	// 기다리지 않는 evaluateAll로 보이는지와 글을 한 번에 읽는다(#744)
	const texts = await page
		.getByRole('status')
		.or(page.getByRole('alert'))
		.evaluateAll((all) =>
			(all as HTMLElement[])
				.filter((el) => {
					const r = el.getBoundingClientRect();
					return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true });
				})
				.map((el) => el.innerText.trim())
		);
	// #737: 카드 자리의 "초대장을 만드는 중"(role=status)은 토스트가 아니다
	return texts.filter((t) => t && !t.includes('초대장을 만드는 중') && !(ignore && ignore.test(t)));
}

/** before에 없던 토스트·알림 글 */
export async function freshNotices(page: Page, before: string[], ignore?: RegExp): Promise<string[]> {
	return (await visibleNotices(page, ignore)).filter((t) => !before.includes(t));
}

/** 새 토스트·알림 하나가 뜰 때까지 기다려 그 글을 돌려준다 */
export async function awaitNotice(page: Page, before: string[], ignore?: RegExp): Promise<string> {
	let found = '';
	await expect
		.poll(async () => {
			found = (await freshNotices(page, before, ignore))[0] ?? '';
			return found;
		})
		.not.toBe('');
	return found;
}

/**
 * 결과마다 토스트는 많아야 하나(0-15 #357): 한동안 지켜보며 새로 뜬 글을 모은다.
 * 한 번에 둘이 보이거나 하나가 사라진 뒤 다른 것이 떠도 모두 잡는다.
 */
export async function watchNotices(page: Page, before: string[], ms: number, ignore?: RegExp): Promise<string[][]> {
	const seen: string[][] = [];
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const now = await freshNotices(page, before, ignore);
		if (now.length) seen.push(now);
		await page.waitForTimeout(100);
	}
	return seen;
}

/** watchNotices 결과에서 나온 서로 다른 글 */
export const distinct = (seen: string[][]): string[] => [...new Set(seen.flat())];
/** 한 번에 가장 많이 보인 새 토스트 수 */
export const mostAtOnce = (seen: string[][]): number => seen.reduce((m, s) => Math.max(m, s.length), 0);
