// node에서 canvas 2D 그리기 결과를 픽셀로 읽기 위한 작은 가짜 캔버스.
// 지원: fillStyle, fillRect, clearRect, drawImage(가짜 캔버스·OffscreenCanvas 원본, 가장 가까운 픽셀),
// save/restore, translate/scale/setTransform/resetTransform(회전 없음), imageSmoothingEnabled.
// 그 밖의 메서드(path, fillText 등)는 불러도 오류 없이 아무것도 그리지 않는다.
// 칠하는 규칙: 사각형 안에 픽셀 가운데가 들어가면 칠한다(안티에일리어싱 없음).

type Matrix = { a: number; d: number; e: number; f: number };

const TRANSPARENT = 0;

export class FakeCanvas {
	width: number;
	height: number;
	private ctx: FakeContext | null = null;

	constructor(width = 300, height = 150) {
		this.width = width;
		this.height = height;
	}

	getContext(kind: string): FakeContext | null {
		if (kind !== '2d') return null;
		this.ctx ??= new FakeContext(this);
		return this.ctx;
	}
}

export class FakeContext {
	readonly canvas: FakeCanvas;
	imageSmoothingEnabled = true;
	fillStyle: unknown = '#000000';
	strokeStyle: unknown = '#000000';
	globalAlpha = 1;
	private pixels: Uint16Array;
	private pw: number;
	private ph: number;
	private colors: string[] = ['transparent'];
	private colorIds = new Map<string, number>([['transparent', TRANSPARENT]]);
	private m: Matrix = { a: 1, d: 1, e: 0, f: 0 };
	private stack: { m: Matrix; fillStyle: unknown; alpha: number; smooth: boolean }[] = [];
	readonly calls: string[] = [];

	constructor(canvas: FakeCanvas) {
		this.canvas = canvas;
		this.pw = canvas.width;
		this.ph = canvas.height;
		this.pixels = new Uint16Array(this.pw * this.ph);
		return new Proxy(this, {
			get(target, prop, receiver) {
				if (prop in target) return Reflect.get(target, prop, receiver) as unknown;
				if (typeof prop === 'string') {
					return (...args: unknown[]) => {
						target.calls.push(`${prop}(${args.length})`);
						return undefined;
					};
				}
				return undefined;
			}
		});
	}

	private sync() {
		if (this.canvas.width !== this.pw || this.canvas.height !== this.ph) {
			this.pw = this.canvas.width;
			this.ph = this.canvas.height;
			this.pixels = new Uint16Array(this.pw * this.ph);
		}
	}

	private colorId(style: unknown): number {
		const key = normalizeColor(style);
		let id = this.colorIds.get(key);
		if (id === undefined) {
			id = this.colors.length;
			this.colors.push(key);
			this.colorIds.set(key, id);
		}
		return id;
	}

	private span(x: number, w: number, max: number): [number, number] {
		const x0 = Math.min(x, x + w);
		const x1 = Math.max(x, x + w);
		return [Math.max(0, Math.ceil(x0 - 0.5)), Math.min(max, Math.ceil(x1 - 0.5))];
	}

	private paint(x: number, y: number, w: number, h: number, id: number) {
		this.sync();
		const { a, d, e, f } = this.m;
		const [cx0, cx1] = this.span(a * x + e, a * w, this.pw);
		const [cy0, cy1] = this.span(d * y + f, d * h, this.ph);
		for (let py = cy0; py < cy1; py++) {
			this.pixels.fill(id, py * this.pw + cx0, py * this.pw + cx1);
		}
	}

	fillRect(x: number, y: number, w: number, h: number) {
		this.calls.push('fillRect');
		if (this.globalAlpha <= 0) return;
		this.paint(x, y, w, h, this.colorId(this.fillStyle));
	}

	clearRect(x: number, y: number, w: number, h: number) {
		this.calls.push('clearRect');
		this.paint(x, y, w, h, TRANSPARENT);
	}

	drawImage(src: unknown, ...n: number[]) {
		this.calls.push('drawImage');
		const ctx = sourceContext(src);
		if (!ctx) return;
		const sw0 = ctx.canvas.width;
		const sh0 = ctx.canvas.height;
		// 인자 2개(dx, dy), 4개(dx, dy, dw, dh), 8개(sx, sy, sw, sh, dx, dy, dw, dh)
		const full = n.length >= 8 ? n : [0, 0, sw0, sh0, ...n, sw0, sh0].slice(0, 8);
		const [sx = 0, sy = 0, sw = sw0, sh = sh0, dx = 0, dy = 0, dw = sw0, dh = sh0] = full;
		this.sync();
		const { a, d, e, f } = this.m;
		const X = a * dx + e;
		const Y = d * dy + f;
		const W = a * dw;
		const H = d * dh;
		const [cx0, cx1] = this.span(X, W, this.pw);
		const [cy0, cy1] = this.span(Y, H, this.ph);
		for (let py = cy0; py < cy1; py++) {
			const v = sy + Math.floor(((py + 0.5 - Y) / H) * sh);
			for (let px = cx0; px < cx1; px++) {
				const u = sx + Math.floor(((px + 0.5 - X) / W) * sw);
				const col = ctx.colorAt(u, v);
				if (col !== 'transparent') this.pixels[py * this.pw + px] = this.colorId(col);
			}
		}
	}

	save() {
		this.stack.push({
			m: { ...this.m },
			fillStyle: this.fillStyle,
			alpha: this.globalAlpha,
			smooth: this.imageSmoothingEnabled
		});
	}

	restore() {
		const s = this.stack.pop();
		if (!s) return;
		this.m = s.m;
		this.fillStyle = s.fillStyle;
		this.globalAlpha = s.alpha;
		this.imageSmoothingEnabled = s.smooth;
	}

	translate(x: number, y: number) {
		this.m = { ...this.m, e: this.m.e + this.m.a * x, f: this.m.f + this.m.d * y };
	}

	scale(x: number, y: number) {
		this.m = { ...this.m, a: this.m.a * x, d: this.m.d * y };
	}

	setTransform(
		a?: number | { a: number; d: number; e: number; f: number },
		_b?: number,
		_c?: number,
		d?: number,
		e?: number,
		f?: number
	) {
		if (a === undefined) this.m = { a: 1, d: 1, e: 0, f: 0 };
		else if (typeof a === 'object') this.m = { a: a.a, d: a.d, e: a.e, f: a.f };
		else this.m = { a, d: d ?? 1, e: e ?? 0, f: f ?? 0 };
	}

	resetTransform() {
		this.m = { a: 1, d: 1, e: 0, f: 0 };
	}

	/** 기기 픽셀 (x, y)의 색: 소문자 '#rrggbb' 또는 'transparent' */
	colorAt(x: number, y: number): string {
		this.sync();
		if (x < 0 || y < 0 || x >= this.pw || y >= this.ph) return 'transparent';
		return this.colors[this.pixels[Math.floor(y) * this.pw + Math.floor(x)] ?? 0] ?? 'transparent';
	}

	/** 한 줄의 색 목록 */
	row(y: number, x0 = 0, x1 = this.pw): string[] {
		const out: string[] = [];
		for (let x = x0; x < x1; x++) out.push(this.colorAt(x, y));
		return out;
	}

	/** 같은 크기 두 그림이 픽셀까지 같은가 */
	sameAs(other: FakeContext): boolean {
		this.sync();
		other.sync();
		if (this.pw !== other.pw || this.ph !== other.ph) return false;
		for (let i = 0; i < this.pixels.length; i++) {
			if (this.colors[this.pixels[i] ?? 0] !== other.colors[other.pixels[i] ?? 0]) return false;
		}
		return true;
	}
}

function sourceContext(src: unknown): FakeContext | null {
	if (src instanceof FakeCanvas) return src.getContext('2d');
	if (src instanceof FakeContext) return src;
	return null;
}

/** '#RGB', '#RRGGBB', '#RRGGBBAA', 'rgb(r, g, b)', 'rgba(r,g,b,a)' → '#rrggbb' (알파 0이면 'transparent') */
export function normalizeColor(style: unknown): string {
	if (typeof style !== 'string') return 'unknown';
	const s = style.trim().toLowerCase();
	let m = /^#([0-9a-f]{3})$/.exec(s);
	if (m?.[1]) return '#' + [...m[1]].map((c) => c + c).join('');
	m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
	if (m?.[1]) return m[2] === '00' ? 'transparent' : `#${m[1]}`;
	const r = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
	if (r) {
		if (r[4] !== undefined && parseFloat(r[4]) === 0) return 'transparent';
		return '#' + [r[1], r[2], r[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
	}
	if (s === 'transparent') return 'transparent';
	return s;
}

/** OffscreenCanvas가 없는 node에서 구현이 쓸 수 있게 가짜를 전역에 둔다. 돌려준 함수가 되돌린다. */
export function installOffscreenCanvas(): () => void {
	const g = globalThis as Record<string, unknown>;
	const prev = g.OffscreenCanvas;
	g.OffscreenCanvas = FakeCanvas;
	return () => {
		if (prev === undefined) delete g.OffscreenCanvas;
		else g.OffscreenCanvas = prev;
	};
}

export function makeContext(width: number, height: number): FakeContext {
	const ctx = new FakeCanvas(width, height).getContext('2d');
	if (!ctx) throw new Error('2d context');
	return ctx;
}
