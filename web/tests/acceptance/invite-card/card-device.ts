// 초대장 시험의 가짜 기기(#737). 브라우저 API 경계만 갈아 끼우고 기록한다. 구현 파일은 보지 않는다.
// 명세: docs/design/flows/invite-card-737.md "카드 만들기"·"공유"·"시험 문장"("그린 글"은 캔버스 fillText가 받은 글이다).
//
// - 캔버스: fillText·strokeText·drawImage·toBlob을 감싸 기록한다. 카드 캔버스는 1200×900(명세 "카드 만들기" 4)이다.
//   그린 글마다 measureText 너비와 지금 변환(getTransform)으로 카드 안 자리(왼쪽·오른쪽·위·아래)를 잰다.
// - 고장(window.__inv.fault): 마당이 열린 뒤 armFault로 켠다. 마당 장면의 캔버스는 건드리지 않게
//   "1200×900이거나 문서에 붙지 않은 캔버스"에만 건다.
//   noContext: getContext('2d')가 null / toBlobNull: toBlob이 null을 준다 / throwDraw: fillText가 예외를 던진다.
// - document.fonts.load: 부름(글꼴, 그릴 글)을 적는다. fonts: 'hang'이면 끝나지 않는 약속을 준다.
// - navigator.share·canShare: 부름의 키, text, url, files(이름·type·크기·PNG 머리·가로세로)를 적는다.
//   share 'files' = canShare가 늘 true(파일 공유) / 'linkOnly' = files가 든 데이터에만 false(링크 공유) / 'none' = 둘 다 없음.
//   outcome: resolve(shared) / abort(AbortError) / notAllowed(NotAllowedError) / pending(settleShare까지 열림, 열린 동안 다시 부르면 InvalidStateError).
// - 클립보드: ok면 writeText와 복사 대체(execCommand('copy'))가 되고 적는다. fail이면 둘 다 실패한다.
// - URL.createObjectURL·revokeObjectURL, a[download] 누름, navigator.sendBeacon을 적는다.
// installApi(../flow-04/fake-api.ts) 뒤에 부른다(그쪽 복사 기록보다 나중에 돈다).
import { expect, type Page } from '@playwright/test';

export type ShareSupport = 'files' | 'linkOnly' | 'none';
export type ShareOutcome = 'resolve' | 'abort' | 'notAllowed' | 'pending';
export type CardFault = 'noContext' | 'toBlobNull' | 'throwDraw';

export interface DeviceOptions {
	share?: ShareSupport;
	outcome?: ShareOutcome;
	clipboard?: 'ok' | 'fail';
	fonts?: 'real' | 'hang';
}

export interface SharedFile {
	name: string;
	type: string;
	size: number;
	isFile: boolean;
	/** 첫 8바이트가 PNG 서명인가(비동기로 채운다) */
	png?: boolean;
	width?: number;
	height?: number;
}

export interface ShareCall {
	keys: string[];
	text?: string;
	url?: string;
	title?: string;
	files?: SharedFile[];
	/** 부른 순간 시트에 카드 미리보기 <img>가 있었나 */
	cardShownAtCall: boolean;
}

export interface DrawnText {
	kind: 'fill' | 'stroke';
	text: string;
	x: number;
	y: number;
	left: number;
	right: number;
	top: number;
	bottom: number;
	font: string;
	canvasW: number;
	canvasH: number;
}

export interface DrawnImage {
	kind: string;
	src: string;
	canvasW: number;
	canvasH: number;
}

export interface Recorded {
	shares: ShareCall[];
	canShareCalls: number;
	copies: string[];
	texts: DrawnText[];
	images: DrawnImage[];
	blobs: { type: string; w: number; h: number }[];
	created: { url: string; type: string }[];
	revoked: string[];
	fontLoads: { font: string; text: string | null }[];
	downloads: string[];
	beacons: string[];
	/** 토스트 기록: 보이는 role=status·alert 글 묶음이 바뀔 때마다 하나 */
	toasts: string[][];
}

export async function fakeDevice(page: Page, o: DeviceOptions = {}): Promise<void> {
	const opts = {
		share: o.share ?? 'files',
		outcome: o.outcome ?? 'resolve',
		clipboard: o.clipboard ?? 'ok',
		fonts: o.fonts ?? 'real'
	};
	await page.addInitScript((opts) => {
		const inv = {
			fault: null as string | null,
			shares: [] as Record<string, unknown>[],
			canShareCalls: 0,
			copies: [] as string[],
			texts: [] as Record<string, unknown>[],
			images: [] as Record<string, unknown>[],
			blobs: [] as Record<string, unknown>[],
			created: [] as Record<string, unknown>[],
			revoked: [] as string[],
			fontLoads: [] as Record<string, unknown>[],
			downloads: [] as string[],
			beacons: [] as string[],
			toasts: [] as string[][],
			settle: null as null | ((how: string) => boolean)
		};
		Object.defineProperty(window, '__inv', { value: inv });

		type AnyCanvas = { width: number; height: number; isConnected?: boolean };
		const isCard = (c: AnyCanvas | null | undefined) => !!c && c.width === 1200 && c.height === 900;
		/** 고장을 거는 캔버스: 카드 크기이거나 문서에 붙지 않았다(OffscreenCanvas 포함) */
		const faultTarget = (c: AnyCanvas | null | undefined) => !!c && (isCard(c) || c.isConnected !== true);

		// --- 캔버스 글 ---
		type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
		const place = (ctx: Ctx, text: string, x: number, y: number, maxWidth?: number) => {
			const m = ctx.measureText(text);
			let w = m.width;
			if (typeof maxWidth === 'number' && maxWidth >= 0 && maxWidth < w) w = maxWidth;
			const align = ctx.textAlign;
			const rtl = ctx.direction === 'rtl';
			let x0 = x;
			if (align === 'center') x0 = x - w / 2;
			else if (align === 'right' || (align === 'end' && !rtl) || (align === 'start' && rtl)) x0 = x - w;
			const asc = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : 0;
			const desc = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : 0;
			const t = ctx.getTransform();
			const pts = [
				[x0, y - asc],
				[x0 + w, y - asc],
				[x0, y + desc],
				[x0 + w, y + desc]
			].map(([px, py]) => [
				t.a * (px as number) + t.c * (py as number) + t.e,
				t.b * (px as number) + t.d * (py as number) + t.f
			]);
			const xs = pts.map((p) => p[0] as number);
			const ys = pts.map((p) => p[1] as number);
			return {
				left: Math.min(...xs),
				right: Math.max(...xs),
				top: Math.min(...ys),
				bottom: Math.max(...ys)
			};
		};
		const wrapText = (proto: Record<string, unknown> | undefined, name: 'fillText' | 'strokeText') => {
			if (!proto || typeof proto[name] !== 'function') return;
			const orig = proto[name] as (...a: unknown[]) => unknown;
			proto[name] = function (this: Ctx, text: unknown, x: number, y: number, maxWidth?: number) {
				const cv = this.canvas as unknown as AnyCanvas;
				if (inv.fault === 'throwDraw' && faultTarget(cv)) throw new Error('가짜 기기: 그리기 실패');
				if (isCard(cv)) {
					try {
						const s = String(text);
						inv.texts.push({
							kind: name === 'fillText' ? 'fill' : 'stroke',
							text: s,
							x,
							y,
							...place(this, s, x, y, maxWidth),
							font: this.font,
							canvasW: cv.width,
							canvasH: cv.height
						});
					} catch {
						/* 재기 실패는 그리기를 막지 않는다 */
					}
				}
				// eslint-disable-next-line prefer-rest-params
				return orig.apply(this, arguments as unknown as unknown[]);
			};
		};
		const g = globalThis as unknown as Record<string, { prototype: Record<string, unknown> } | undefined>;
		for (const cls of ['CanvasRenderingContext2D', 'OffscreenCanvasRenderingContext2D']) {
			wrapText(g[cls]?.prototype, 'fillText');
			wrapText(g[cls]?.prototype, 'strokeText');
			const proto = g[cls]?.prototype;
			if (proto && typeof proto.drawImage === 'function') {
				const orig = proto.drawImage as (...a: unknown[]) => unknown;
				proto.drawImage = function (this: Ctx, src: unknown) {
					const cv = this.canvas as unknown as AnyCanvas;
					if (isCard(cv)) {
						let kind = 'other';
						let url = '';
						if (src instanceof HTMLImageElement) {
							kind = 'img';
							url = src.currentSrc || src.src;
						} else if (typeof SVGImageElement !== 'undefined' && src instanceof SVGImageElement) {
							kind = 'svg-image';
							url = src.href.baseVal;
						} else if (src instanceof HTMLCanvasElement) kind = 'canvas';
						else if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) kind = 'bitmap';
						else if (typeof OffscreenCanvas !== 'undefined' && src instanceof OffscreenCanvas) kind = 'offscreen';
						else if (src instanceof HTMLVideoElement) {
							kind = 'video';
							url = src.currentSrc;
						}
						inv.images.push({
							kind,
							src: url,
							canvasW: cv.width,
							canvasH: cv.height
						});
					}
					// eslint-disable-next-line prefer-rest-params
					return orig.apply(this, arguments as unknown as unknown[]);
				};
			}
		}

		// --- getContext·toBlob 고장과 기록 ---
		type Fn = (...a: unknown[]) => unknown;
		const canvasProto = HTMLCanvasElement.prototype as unknown as Record<string, Fn>;
		const getCtx = canvasProto.getContext as Fn;
		canvasProto.getContext = function (this: HTMLCanvasElement, kind: unknown, ...rest: unknown[]) {
			if (inv.fault === 'noContext' && kind === '2d' && faultTarget(this)) return null;
			return getCtx.call(this, kind, ...rest);
		};
		if (typeof OffscreenCanvas !== 'undefined') {
			const offProto = OffscreenCanvas.prototype as unknown as Record<string, Fn>;
			const offGet = offProto.getContext as Fn;
			offProto.getContext = function (this: OffscreenCanvas, kind: unknown, ...rest: unknown[]) {
				if (inv.fault === 'noContext' && kind === '2d') return null;
				return offGet.call(this, kind, ...rest);
			};
			const convert = offProto.convertToBlob as Fn;
			offProto.convertToBlob = function (this: OffscreenCanvas, opt?: unknown) {
				const options = opt as ImageEncodeOptions | undefined;
				if (isCard(this))
					inv.blobs.push({
						type: String(options?.type ?? 'image/png'),
						w: this.width,
						h: this.height
					});
				if (inv.fault === 'toBlobNull') return Promise.reject(new DOMException('가짜 기기', 'EncodingError'));
				return convert.call(this, options);
			};
		}
		const toBlob = canvasProto.toBlob as Fn;
		canvasProto.toBlob = function (this: HTMLCanvasElement, cb: unknown, type?: unknown, quality?: unknown) {
			if (isCard(this)) inv.blobs.push({ type: String(type), w: this.width, h: this.height });
			if (inv.fault === 'toBlobNull' && faultTarget(this)) {
				void Promise.resolve().then(() => (cb as BlobCallback)(null));
				return;
			}
			toBlob.call(this, cb, type, quality);
		};

		// --- 글꼴 ---
		try {
			// document.fonts 객체에 덮어쓰지 않고 prototype을 바꾼다. WebKit은 참조가 없는 document.fonts 객체를 메모리 정리 때 버리고
			// 다시 만든다. 그러면 덮어쓴 load가 사라지고 진짜 글꼴이 와서, 붙잡아 둔 카드가 완성된다.
			const fontProto = Object.getPrototypeOf(document.fonts) as Record<string, Fn>;
			const load = fontProto.load as Fn;
			fontProto.load = function (this: FontFaceSet, font: unknown, text?: unknown) {
				inv.fontLoads.push({
					font: String(font),
					text: typeof text === 'string' ? text : null
				});
				if (opts.fonts === 'hang') return new Promise<FontFace[]>(() => undefined);
				return load.call(this, font, text);
			};
		} catch {
			/* document.fonts가 없으면 그대로 */
		}

		// --- 미리보기 주소 ---
		const create = URL.createObjectURL.bind(URL);
		const revoke = URL.revokeObjectURL.bind(URL);
		URL.createObjectURL = (obj: Blob | MediaSource) => {
			const u = create(obj);
			inv.created.push({ url: u, type: obj instanceof Blob ? obj.type : '' });
			return u;
		};
		URL.revokeObjectURL = (u: string) => {
			inv.revoked.push(String(u));
			revoke(u);
		};

		// --- 내려받기·이벤트 ---
		const anchorProto = HTMLAnchorElement.prototype as unknown as Record<string, Fn>;
		const aClick = anchorProto.click as Fn;
		anchorProto.click = function (this: HTMLAnchorElement) {
			if (this.hasAttribute('download')) inv.downloads.push(this.getAttribute('download') ?? '');
			aClick.call(this);
		};
		document.addEventListener(
			'click',
			(e) => {
				const a = (e.target as Element | null)?.closest?.('a[download]');
				if (a) inv.downloads.push(a.getAttribute('download') ?? '');
			},
			true
		);
		if (typeof navigator.sendBeacon === 'function') {
			const beacon = navigator.sendBeacon.bind(navigator);
			navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
				inv.beacons.push(String(url));
				return beacon(url, data);
			};
		}

		// --- 공유 ---
		const nav = navigator as unknown as Record<string, unknown>;
		const proto = Navigator.prototype as unknown as Record<string, unknown>;
		if (opts.share === 'none') {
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
			inv.settle = (how: string) => {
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
			const describe = (data: unknown) => {
				const d = (data ?? {}) as Record<string, unknown>;
				const call: Record<string, unknown> = {
					keys: Object.keys(d),
					cardShownAtCall: !!document.querySelector('[role="dialog"] img[alt*="초대장"]')
				};
				for (const k of ['text', 'url', 'title']) if (typeof d[k] === 'string') call[k] = d[k];
				if (Array.isArray(d.files)) {
					call.files = (d.files as unknown[]).map((f) => {
						const file = f as File;
						const out: Record<string, unknown> = {
							name: String(file?.name ?? ''),
							type: String(file?.type ?? ''),
							size: Number(file?.size ?? 0),
							isFile: f instanceof File
						};
						if (f instanceof Blob) {
							void f
								.slice(0, 8)
								.arrayBuffer()
								.then((b) => {
									const sig = [137, 80, 78, 71, 13, 10, 26, 10];
									const u = new Uint8Array(b);
									out.png = sig.every((v, i) => u[i] === v);
								});
							void createImageBitmap(f)
								.then((bm) => {
									out.width = bm.width;
									out.height = bm.height;
								})
								.catch(() => {
									out.width = -1;
									out.height = -1;
								});
						}
						return out;
					});
				}
				return call;
			};
			const share = (data: unknown) => {
				inv.shares.push(describe(data));
				if (opts.outcome === 'abort') return Promise.reject(new DOMException('Share canceled', 'AbortError'));
				if (opts.outcome === 'notAllowed')
					return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
				if (opts.outcome === 'pending') {
					if (open)
						return Promise.reject(new DOMException('An earlier share has not yet completed.', 'InvalidStateError'));
					return new Promise<void>((resolve, reject) => {
						open = { resolve, reject };
					});
				}
				return Promise.resolve();
			};
			const canShare = (data: unknown) => {
				inv.canShareCalls += 1;
				if (opts.share === 'files') return true;
				const files = (data as { files?: unknown[] } | null)?.files;
				return !(Array.isArray(files) && files.length > 0);
			};
			Object.defineProperty(navigator, 'share', {
				value: share,
				configurable: true,
				writable: true
			});
			Object.defineProperty(navigator, 'canShare', {
				value: canShare,
				configurable: true,
				writable: true
			});
		}

		// --- 토스트 기록: role=status·alert에 보이는 글이 바뀔 때마다 그때 보이는 글 묶음을 적는다(잠깐 떴다 사라진 것도 남는다) ---
		const snapshot = (): string[] => {
			const out: string[] = [];
			for (const el of Array.from(document.querySelectorAll('[role="status"],[role="alert"]'))) {
				const h = el as HTMLElement;
				const visible = typeof h.checkVisibility === 'function' ? h.checkVisibility() : h.offsetParent !== null;
				const t = (h.innerText ?? h.textContent ?? '').trim();
				if (visible && t && !t.includes('초대장을 만드는 중')) out.push(t);
			}
			return out;
		};
		let last = '';
		const observe = () => {
			const now = snapshot();
			const key = JSON.stringify(now);
			if (key !== last) {
				last = key;
				inv.toasts.push(now);
			}
		};
		const start = () => {
			new MutationObserver(observe).observe(document.documentElement, {
				subtree: true,
				childList: true,
				characterData: true,
				attributes: true,
				attributeFilter: ['class', 'style', 'hidden', 'role', 'aria-hidden']
			});
		};
		if (document.documentElement) start();
		else document.addEventListener('DOMContentLoaded', start);

		// --- 클립보드 ---
		const ok = opts.clipboard === 'ok';
		const writeText = (t: string) => {
			if (!ok) return Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
			inv.copies.push(String(t));
			return Promise.resolve();
		};
		const write = () =>
			ok ? Promise.resolve() : Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText, write },
			configurable: true
		});
		document.execCommand = (command: string) => {
			if (String(command).toLowerCase() !== 'copy' || !ok) return false;
			const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
			let text = String(document.getSelection() ?? '');
			if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
				text = el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? el.value.length);
			}
			let data = '';
			try {
				const dt = new DataTransfer();
				(document.activeElement ?? document).dispatchEvent(
					new ClipboardEvent('copy', {
						clipboardData: dt,
						bubbles: true,
						cancelable: true
					})
				);
				data = dt.getData('text/plain');
			} catch {
				/* ClipboardEvent를 못 만들면 선택한 글만 */
			}
			inv.copies.push(data || text);
			return true;
		};
	}, opts);
}

/** 기록을 읽는다 */
export async function recorded(page: Page): Promise<Recorded> {
	return page.evaluate(() => {
		const inv = (window as unknown as { __inv: Recorded }).__inv;
		return JSON.parse(JSON.stringify(inv)) as Recorded;
	});
}

/** 카드 캔버스(1200×900)에 그린 글 */
export async function drawnTexts(page: Page): Promise<DrawnText[]> {
	return (await recorded(page)).texts;
}

/** 지금까지 그린 글·그림·만든 그림 기록을 비운다(다음 카드만 보려고) */
export async function clearDrawn(page: Page): Promise<void> {
	await page.evaluate(() => {
		const inv = (
			window as unknown as {
				__inv: { texts: unknown[]; images: unknown[]; blobs: unknown[] };
			}
		).__inv;
		inv.texts.length = 0;
		inv.images.length = 0;
		inv.blobs.length = 0;
	});
}

/** 고장을 켠다(마당이 열린 뒤, 입구를 누르기 전에) */
export async function armFault(page: Page, fault: CardFault): Promise<void> {
	await page.evaluate((f) => {
		(window as unknown as { __inv: { fault: string } }).__inv.fault = f;
	}, fault);
}

/** pending 공유 창을 끝낸다 */
export async function settleShare(page: Page, how: 'resolve' | 'abort' | 'notAllowed'): Promise<void> {
	const ok = await page.evaluate(
		(h) => (window as unknown as { __inv: { settle: (x: string) => boolean } }).__inv.settle(h),
		how
	);
	expect(ok, '열린 공유 창이 없다').toBe(true);
}

export interface ToastMark {
	index: number;
	baseline: string[];
}

/** 지금까지의 토스트 기록 위치와 지금 보이는 글(뒤에 새로 뜬 것만 센다) */
export async function markToasts(page: Page): Promise<ToastMark> {
	const r = await recorded(page);
	return { index: r.toasts.length, baseline: r.toasts.at(-1) ?? [] };
}

/** mark 뒤에 새로 뜬 토스트: 서로 다른 글과 한 번에 가장 많이 보인 수 */
export async function toastsSince(page: Page, mark: ToastMark): Promise<{ texts: string[]; mostAtOnce: number }> {
	const r = await recorded(page);
	const fresh = r.toasts.slice(mark.index).map((s) => s.filter((t) => !mark.baseline.includes(t)));
	return {
		texts: [...new Set(fresh.flat())],
		mostAtOnce: fresh.reduce((m, s) => Math.max(m, s.length), 0)
	};
}

/**
 * "더 일어나지 않는다"를 볼 때: 결과(공유 부름·토스트)를 기록으로 확인한 뒤 화면이 그림을 몇 번 더 그리게 둔다.
 * 다음 동작을 시간으로 기다리는 데 쓰지 않는다. 토스트 기록은 MutationObserver가 남기므로 잠깐 뜬 것도 잡는다.
 */
export async function letFramesPass(page: Page, frames = 20): Promise<void> {
	await page.evaluate(
		(n) =>
			new Promise<void>((resolve) => {
				let left = n;
				const step = () => {
					left -= 1;
					if (left <= 0) resolve();
					else void Promise.resolve().then(() => requestAnimationFrame(step));
				};
				requestAnimationFrame(step);
			}),
		frames
	);
}

/** 공백을 지운 글 */
export const squash = (s: string) => s.replace(/\s+/g, '');

/** 그린 글을 그린 순서로 이어 붙인다. 같은 글을 바로 다시 그린 것(그림자 등)은 하나로 본다. 공백은 지운다 */
export function joinedDrawn(texts: DrawnText[]): string {
	const out: string[] = [];
	for (const t of texts) {
		if (out.at(-1) !== t.text) out.push(t.text);
	}
	return squash(out.join(''));
}
