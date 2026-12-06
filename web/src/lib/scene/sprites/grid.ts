// 칸 격자: 칸마다 '#RRGGBB' 색 하나(빈 칸은 ''). canvas 없이 그림을 만들고, draw가 기기 픽셀로 옮긴다.
// 투명 겹침(시안의 globalAlpha)은 칠할 때 아래 색과 미리 섞어 단색으로 둔다. 그래서 캔버스에는 늘 불투명 단색만 칠한다.

export class Grid {
	readonly w: number;
	readonly h: number;
	readonly cells: string[];

	constructor(w: number, h: number, fill = '', cells?: string[]) {
		this.w = w;
		this.h = h;
		this.cells = cells ?? new Array<string>(w * h).fill(fill);
	}

	clone(): Grid {
		return new Grid(this.w, this.h, '', this.cells.slice());
	}

	inside(x: number, y: number): boolean {
		return x >= 0 && y >= 0 && x < this.w && y < this.h;
	}

	get(x: number, y: number): string {
		return this.inside(x, y) ? (this.cells[y * this.w + x] ?? '') : '';
	}

	/** 한 칸. alpha가 1보다 작으면 지금 색과 섞는다(빈 칸이면 그대로 칠한다). */
	px(x: number, y: number, color: string, alpha = 1): void {
		const cx = Math.round(x);
		const cy = Math.round(y);
		if (!this.inside(cx, cy)) return;
		const i = cy * this.w + cx;
		this.cells[i] = alpha >= 1 ? color : mix(this.cells[i] ?? '', color, alpha);
	}

	rect(x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
		for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.px(xx, yy, color, alpha);
	}

	/** 시안의 ell(): 줄마다 가로 막대로 채운 타원 */
	ellipse(
		cx: number,
		cy: number,
		rx: number,
		ry: number,
		color: string,
		alpha = 1,
		skip?: (x: number, y: number) => boolean
	): void {
		for (let dy = -ry; dy <= ry; dy++) {
			const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.01))));
			for (let x = cx - w; x <= cx + w; x++) {
				if (skip?.(x, cy + dy)) continue;
				this.px(x, cy + dy, color, alpha);
			}
		}
	}

	/** 시안의 glow(): 세 겹 원 */
	glow(
		cx: number,
		cy: number,
		r: number,
		color: string,
		alpha: number,
		skip?: (x: number, y: number) => boolean
	): void {
		for (const k of [1, 0.66, 0.36]) {
			const rr = Math.round(r * k);
			this.ellipse(cx, cy, rr, rr, color, alpha, skip);
		}
	}

	/** 글자 지도 그림(시안의 spr): '.'은 비운다. outline이 있으면 그림 둘레 한 칸을 그 색으로 */
	sprite(
		map: readonly string[],
		x: number,
		y: number,
		colors: Readonly<Record<string, string>>,
		outline?: string
	): void {
		const h = map.length;
		const w = map[0]?.length ?? 0;
		const at = (xx: number, yy: number) => {
			const ch = map[yy]?.[xx];
			return ch !== undefined && ch !== '.';
		};
		if (outline) {
			for (let yy = -1; yy <= h; yy++) {
				for (let xx = -1; xx <= w; xx++) {
					if (at(xx, yy)) continue;
					if (at(xx, yy + 1) || at(xx, yy - 1) || at(xx + 1, yy) || at(xx - 1, yy)) {
						this.px(x + xx, y + yy, outline);
					}
				}
			}
		}
		for (let j = 0; j < h; j++) {
			for (let i = 0; i < w; i++) {
				const ch = map[j]?.[i];
				if (ch === undefined || ch === '.') continue;
				const color = colors[ch];
				if (color) this.px(x + i, y + j, color);
			}
		}
	}
}

/** 두 '#RRGGBB'를 섞는다(source-over, 아래가 불투명할 때와 같다). 아래가 비었으면 위 색 그대로. */
export function mix(base: string, top: string, alpha: number): string {
	if (!/^#[0-9a-fA-F]{6}$/.test(base)) return top;
	const a = parseInt(base.slice(1), 16);
	const b = parseInt(top.slice(1), 16);
	const ch = (v: number, s: number) => (v >> s) & 255;
	const out = [16, 8, 0].map((s) => Math.round(ch(a, s) * (1 - alpha) + ch(b, s) * alpha));
	return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** 시안이 쓰는 결정적 난수(파크-밀러). 같은 씨앗이면 늘 같은 그림 */
export function seeded(seed: number): () => number {
	let s = seed;
	return () => {
		s = (s * 16807) % 2147483647;
		return s / 2147483647;
	};
}
