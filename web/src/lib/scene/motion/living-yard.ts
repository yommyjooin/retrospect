// 살아 있는 마당 1단계(#714, flows 07 "살아 있는 마당 (12-22 #714)", 시안 design/explorations/1222-714/azit-714-r2.md R2).
// 씨앗 → 출연진 → 사건 순서표 → 그 시각의 그림을 짜는 순수 함수다. DOM·캔버스·시계·`Math.random`을 모른다.
// 씨앗(열 때마다 한 번 뽑는 정수)과 마당 크기·금지 구역이 같으면 어디서 몇 번을 불러도 같은 값이다.
//
// 규칙(1단계)
// - 출연진: 땅 후보(토끼, 눈싸움 아이 둘)에서 하나 이상 + 하늘 후보(별똥별) 0~1. 그 방문에는 고른 것만 나온다. 4분마다 하나를 바꾼다.
// - 순서표: 8~14초 칸마다 사건 하나(또는 쉼). 같은 사건이 연달아 오지 않고, 출연진이 하나뿐이면 사건과 쉼이 번갈아 온다.
// - 한 사건은 5초 안에 끝나고 칸은 8초 이상이라 사건끼리 겹치지 않는다: 땅 사건은 한 번에 하나, 움직이는 그림은 3개 이하.
// - 사건이 지나는 모든 자리와 발자국은 금지 구역과 겹치지 않는다. 겹쳐야 하면 그 사건은 건너뛴다(칸은 남는다).
// - 걸음은 8fps(125ms 칸 걸음). 발자국은 동시에 24개 이하이고 시간이 지나면 사라진다.

export type LivingKind = 'rabbit' | 'snowball_kids' | 'shooting_star';
export type LivingLayer = 'ground' | 'sky';

/** 상자(CSS px, 마당 장면 상자 왼쪽 위가 (0, 0)) */
export type LivingBox = { x: number; y: number; w: number; h: number };

/** 그림에 칠하는 점 하나(마당 좌표 CSS px) */
export type LivingPixel = { x: number; y: number; w: number; h: number; color: string; alpha: number };

export type LivingYardInput = {
	/** 마당을 열 때마다 한 번 뽑는 씨앗(0 이상 2^32 미만 정수) */
	seed: number;
	width: number;
	height: number;
	/** 금지 구역(트리, 얼굴 공과 둘레, 이름표·말풍선, 눈길 사람·팻말, 머리 띠, 칩, 아래 탭, 단추) */
	blocked: readonly LivingBox[];
};

export type LivingSlot = { start: number; kind: LivingKind | null };

/** 그 순간 움직이는 그림 하나. `box`는 그림이 그리는 모든 것을 품는 상자다 */
export type LivingSprite = {
	layer: LivingLayer;
	kind: LivingKind;
	box: LivingBox;
	/** 칸 그림 이름과 모습(`sprites/living.ts`). 점으로만 그리면 null */
	art: LivingArt | null;
	pose: string;
	flip: boolean;
	/** 칸 그림의 왼쪽 위 */
	at: { x: number; y: number };
	alpha: number;
	pixels: LivingPixel[];
};

export type LivingFootprint = LivingBox & { alpha: number };

export type LivingFrame = { moving: LivingSprite[]; footprints: LivingFootprint[] };
export type LivingStill = { figure: LivingSprite | null; footprints: LivingFootprint[] };

export type LivingArt = 'rabbit' | 'kid_a' | 'kid_b';

export type LivingYard = {
	castAt(t: number): LivingKind[];
	slots(untilMs: number): LivingSlot[];
	frame(t: number): LivingFrame;
	still(): LivingStill;
};

// ---------------------------------------------------------------- 값

/** 걸음 한 칸(ms): 8fps */
export const STEP_MS = 125;
/** 그림 한 칸의 한 변(CSS px) */
export const UNIT = 3;
const SLOT_MIN = 8_000;
const SLOT_SPAN = 6_000;
const FIRST_MAX = 14_000;
const SWAP_MS = 240_000;
const REST_CHANCE = 0.2;
const ATTEMPTS = 12;
/** 금지 구역에서 떨어진 여유(CSS px): 기기 픽셀 반올림이 구역을 넘지 않게 */
const MARGIN = 2;
const EDGE = 4;
const MAX_FOOTPRINTS = 24;
/** 발자국이 남는 시간과 사라지는 시간(ms) */
const PRINT_LIFE = 6_000;
const PRINT_FADE = 1_000;
/** 사건 하나와 그 발자국이 마당에 남는 가장 긴 시간(ms). 이보다 오래 지난 칸은 보지 않는다 */
const REACH_MS = 14_000;
const PRINT = UNIT;

export const GROUND_KINDS = ['rabbit', 'snowball_kids'] as const satisfies readonly LivingKind[];
export const SKY_KINDS = ['shooting_star'] as const satisfies readonly LivingKind[];
const ALL_KINDS: readonly LivingKind[] = [...GROUND_KINDS, ...SKY_KINDS];
const isGround = (k: LivingKind) => (GROUND_KINDS as readonly LivingKind[]).includes(k);

/** 땅·하늘 사건이 있는 높이 띠(마당 높이의 비율) */
export function livingBands(height: number): { ground: { y0: number; y1: number }; sky: { y0: number; y1: number } } {
	return {
		ground: { y0: Math.round(height * 0.78), y1: Math.round(height * 0.97) },
		sky: { y0: Math.round(height * 0.065), y1: Math.round(height * 0.21) }
	};
}

/** 캔버스가 덮는 세로 띠(CSS px): 사건 띠보다 조금 넓다. 칸 그림이 뛰어오르는 높이를 담는다 */
export function livingStrips(height: number): { ground: { y0: number; y1: number }; sky: { y0: number; y1: number } } {
	return {
		ground: { y0: Math.round(height * 0.7), y1: height },
		sky: { y0: 0, y1: Math.round(height * 0.27) }
	};
}

// ---------------------------------------------------------------- 난수(씨앗만 쓴다)

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function mix(...parts: number[]): number {
	let h = 2166136261;
	for (const p of parts) {
		h = Math.imul(h ^ (p >>> 0), 16777619);
		h = Math.imul(h ^ (h >>> 15), 2246822507);
		h ^= h >>> 13;
	}
	return h >>> 0;
}

const rngOf = (seed: number, ...salts: number[]) => mulberry32(mix(seed, ...salts));
const int = (r: () => number, n: number) => Math.floor(r() * n);
const pick = <T>(r: () => number, list: readonly T[]): T => list[int(r, list.length)]!;

// ---------------------------------------------------------------- 상자

const overlaps = (a: LivingBox, b: LivingBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function bounds(list: readonly LivingBox[]): LivingBox {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const b of list) {
		x0 = Math.min(x0, b.x);
		y0 = Math.min(y0, b.y);
		x1 = Math.max(x1, b.x + b.w);
		y1 = Math.max(y1, b.y + b.h);
	}
	return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------------------------------------------------------------- 사건 모양

type Step = { sprites: LivingSprite[] };
type Print = { box: LivingBox; at: number; life: number };
type EventPlan = { kind: LivingKind; duration: number; steps: Step[]; prints: Print[]; all: LivingBox[] };

type Ctx = {
	width: number;
	height: number;
	bands: ReturnType<typeof livingBands>;
	zones: readonly LivingBox[];
};

/** 칸 그림 크기(칸 수 × UNIT) */
const RABBIT = { w: 9 * UNIT, h: 7 * UNIT };
const KID = { w: 8 * UNIT, h: 11 * UNIT };

function sprite(
	layer: LivingLayer,
	kind: LivingKind,
	art: LivingArt | null,
	pose: string,
	flip: boolean,
	at: { x: number; y: number },
	box: LivingBox,
	alpha = 1,
	pixels: LivingPixel[] = []
): LivingSprite {
	return { layer, kind, art, pose, flip, at, box, alpha, pixels };
}

const FADE_TAIL = [0.6, 0.3];

/** 마지막 걸음 몇 개의 투명도(서서히 사라짐) */
function fadeOf(k: number, total: number): number {
	const left = total - 1 - k;
	return left < FADE_TAIL.length ? FADE_TAIL[left]! : 1;
}

function fits(boxes: readonly LivingBox[], ctx: Ctx): boolean {
	for (const b of boxes) {
		if (b.x < 0 || b.y < 0 || b.x + b.w > ctx.width || b.y + b.h > ctx.height) return false;
		for (const z of ctx.zones) if (overlaps(b, z)) return false;
	}
	return true;
}

function buildRabbit(r: () => number, ctx: Ctx): EventPlan | null {
	const dir = r() < 0.5 ? -1 : 1;
	const hops = 3 + int(r, 3);
	const L = 10 * UNIT;
	const span = hops * L + RABBIT.w;
	const xMin = EDGE;
	const xMax = ctx.width - EDGE - span;
	const jump = 3 * UNIT;
	const bMin = ctx.bands.ground.y0 + RABBIT.h + jump;
	const bMax = ctx.bands.ground.y1;
	if (xMax < xMin || bMax < bMin) return null;
	const x0 = xMin + int(r, xMax - xMin + 1);
	const bottom = bMin + int(r, bMax - bMin + 1);
	const left = (p: number) => Math.round(dir === 1 ? x0 + p : x0 + span - RABBIT.w - p);

	type K = { p: number; dy: number; pose: 'sit' | 'hop' };
	const ks: K[] = [
		{ p: 0, dy: 0, pose: 'sit' },
		{ p: 0, dy: 0, pose: 'sit' }
	];
	const landings: number[] = [];
	for (let h = 0; h < hops; h += 1) {
		const b = h * L;
		ks.push({ p: b + L * 0.25, dy: -UNIT * 2, pose: 'hop' });
		ks.push({ p: b + L * 0.5, dy: -jump, pose: 'hop' });
		ks.push({ p: b + L * 0.75, dy: -UNIT * 2, pose: 'hop' });
		landings.push(ks.length);
		ks.push({ p: b + L, dy: 0, pose: 'sit' });
		ks.push({ p: b + L, dy: 0, pose: 'sit' });
	}
	for (let k = 0; k < 10; k += 1) ks.push({ p: hops * L, dy: 0, pose: 'sit' });

	const all: LivingBox[] = [];
	const steps: Step[] = ks.map((s, k) => {
		const x = left(s.p);
		const y = bottom - RABBIT.h + s.dy;
		const box = { x, y, w: RABBIT.w, h: RABBIT.h };
		all.push(box);
		return { sprites: [sprite('ground', 'rabbit', 'rabbit', s.pose, dir === -1, { x, y }, box, fadeOf(k, ks.length))] };
	});
	const prints: Print[] = [];
	for (const k of landings) {
		const x = left(ks[k]!.p);
		// 뒷발 두 점, 앞발 두 점
		const offs = [3, 6, 15, 18];
		offs.forEach((o, n) => {
			const px = dir === 1 ? x + o * 1 : x + RABBIT.w - o - PRINT;
			const py = bottom - PRINT - (n % 2) * 2;
			const box = { x: Math.round(px), y: py, w: PRINT, h: PRINT };
			prints.push({ box, at: k * STEP_MS, life: PRINT_LIFE });
			all.push(box);
		});
	}
	const plan: EventPlan = { kind: 'rabbit', duration: ks.length * STEP_MS, steps, prints, all };
	return fits(all, ctx) ? plan : null;
}

function buildKids(r: () => number, ctx: Ctx): EventPlan | null {
	const gap = 12 * UNIT + UNIT * int(r, 7);
	const dist = KID.w + gap;
	const span = dist + KID.w;
	const xMin = EDGE;
	const xMax = ctx.width - EDGE - span;
	const air = 2 * UNIT;
	const bMin = ctx.bands.ground.y0 + KID.h + air;
	const bMax = ctx.bands.ground.y1;
	if (xMax < xMin || bMax < bMin) return null;
	const xa = xMin + int(r, xMax - xMin + 1);
	const bottom = bMin + int(r, bMax - bMin + 1);
	const xb = xa + dist;
	const top = bottom - KID.h;
	const THROWS = 3;
	const ids = [
		{ x: xa, art: 'kid_a' as const, flip: false },
		{ x: xb, art: 'kid_b' as const, flip: true }
	];

	type S = { thrower: 0 | 1 | -1; pose: 'idle' | 'wind' | 'throw'; ball: number | null; puff: number | null };
	const seq: S[] = [];
	for (let k = 0; k < 2; k += 1) seq.push({ thrower: -1, pose: 'idle', ball: null, puff: null });
	for (let n = 0; n < THROWS; n += 1) {
		const t = (n % 2) as 0 | 1;
		seq.push({ thrower: t, pose: 'wind', ball: null, puff: null });
		seq.push({ thrower: t, pose: 'wind', ball: null, puff: null });
		seq.push({ thrower: t, pose: 'throw', ball: 0, puff: null });
		for (let k = 1; k <= 4; k += 1) seq.push({ thrower: t, pose: 'idle', ball: k / 5, puff: null });
		for (let k = 0; k < 3; k += 1) seq.push({ thrower: t, pose: 'idle', ball: null, puff: k });
	}
	for (let k = 0; k < 4; k += 1) seq.push({ thrower: -1, pose: 'idle', ball: null, puff: null });

	const all: LivingBox[] = [];
	const steps: Step[] = seq.map((s, k) => {
		const alpha = fadeOf(k, seq.length);
		const sprites = ids.map((kid, who) => {
			const at = { x: kid.x, y: top };
			let box: LivingBox = { x: kid.x, y: top, w: KID.w, h: KID.h };
			const pixels: LivingPixel[] = [];
			const isThrower = s.thrower === who;
			const isTarget = s.thrower === 1 - who;
			const pose = isThrower ? s.pose : 'idle';
			if (isThrower && s.ball !== null) {
				// 눈덩이: 던진 사람 손에서 받는 사람 가슴으로 호를 그린다. 눈덩이는 던진 사람 그림의 한 부분이라 상자가 둘 사이를 품는다
				const from = who === 0 ? kid.x + KID.w - UNIT : kid.x + UNIT - 2 * UNIT;
				const target = who === 0 ? ids[1]!.x + UNIT : ids[0]!.x + KID.w - 3 * UNIT;
				const bx = from + (target - from) * s.ball;
				const by = top + 3 * UNIT - Math.sin(Math.PI * s.ball) * 3 * UNIT + s.ball * 3 * UNIT;
				// 눈밭 위에서 보이도록 눈덩이에 푸른 테두리를 두른다
				pixels.push({ x: Math.round(bx), y: Math.round(by), w: 2 * UNIT, h: 2 * UNIT, color: '#7F8CC8', alpha });
				pixels.push({ x: Math.round(bx) + 1, y: Math.round(by) + 1, w: 2 * UNIT - 2, h: 2 * UNIT - 2, color: '#FFFFFF', alpha });
				const left = Math.min(kid.x, bx);
				const right = Math.max(kid.x + KID.w, bx + 2 * UNIT);
				box = { x: Math.round(left), y: top - air, w: Math.round(right - left), h: KID.h + air };
			}
			if (isTarget && s.puff !== null) {
				// 눈가루: 가슴 앞에서 퍼진다(그림 상자 안)
				const cx = who === 1 ? kid.x + UNIT : kid.x + KID.w - UNIT;
				const spread = (s.puff + 1) * UNIT;
				const offs: [number, number][] = [
					[0, -spread],
					[-spread, 0],
					[spread, 0],
					[0, spread]
				];
				for (const [dx, dy] of offs) {
					const px = Math.min(kid.x + KID.w - UNIT, Math.max(kid.x, cx + dx));
					pixels.push({ x: Math.round(px), y: top + 4 * UNIT + dy, w: UNIT, h: UNIT, color: '#9FAAE0', alpha: alpha * (1 - s.puff * 0.3) });
				}
			}
			all.push(box);
			return sprite('ground', 'snowball_kids', kid.art, pose, kid.flip, at, box, alpha, pixels);
		});
		return { sprites };
	});
	const prints: Print[] = [];
	for (const kid of ids) {
		for (const o of [UNIT * 2, UNIT * 5]) {
			const box = { x: kid.x + o, y: bottom - PRINT, w: PRINT, h: PRINT };
			prints.push({ box, at: 0, life: PRINT_LIFE + 2_000 });
			all.push(box);
		}
	}
	const plan: EventPlan = { kind: 'snowball_kids', duration: seq.length * STEP_MS, steps, prints, all };
	return fits(all, ctx) ? plan : null;
}

function buildStar(r: () => number, ctx: Ctx): EventPlan | null {
	const dir = r() < 0.5 ? -1 : 1;
	const travel = 150 + int(r, 81);
	const slope = 0.12 + r() * 0.2;
	const n = 9;
	const trail = 8;
	const TL = trail * UNIT;
	const drop = Math.ceil(slope * (travel + TL)) + UNIT;
	const xMin = EDGE + TL;
	const xMax = ctx.width - EDGE - travel - UNIT - TL;
	const yMin = ctx.bands.sky.y0;
	const yMax = ctx.bands.sky.y1 - drop;
	if (xMax < xMin || yMax < yMin) return null;
	const xs = xMin + int(r, xMax - xMin + 1);
	const ys = yMin + int(r, yMax - yMin + 1);

	const all: LivingBox[] = [];
	const steps: Step[] = [];
	for (let k = 0; k < n; k += 1) {
		const dx = (travel * k) / (n - 1);
		const hx = dir === 1 ? xs + dx : xs + travel - dx;
		const hy = ys + slope * dx;
		const fade = k === 0 || k === n - 1 ? 0.5 : 1;
		const pixels: LivingPixel[] = [{ x: Math.round(hx), y: Math.round(hy), w: UNIT, h: UNIT, color: '#FFFFFF', alpha: fade }];
		for (let q = 1; q <= trail; q += 1) {
			const bx = hx - dir * q * UNIT;
			const by = hy - slope * q * UNIT;
			pixels.push({
				x: Math.round(bx),
				y: Math.round(by),
				w: UNIT,
				h: UNIT,
				color: q < 4 ? '#FFF3C2' : '#C9D3FF',
				alpha: fade * (1 - q / (trail + 1))
			});
		}
		const box = bounds(pixels);
		all.push(box);
		steps.push({ sprites: [sprite('sky', 'shooting_star', null, 'streak', false, { x: box.x, y: box.y }, box, 1, pixels)] });
	}
	const plan: EventPlan = { kind: 'shooting_star', duration: n * STEP_MS, steps, prints: [], all };
	return fits(all, ctx) ? plan : null;
}

function buildEvent(kind: LivingKind, seed: number, index: number, ctx: Ctx): EventPlan | null {
	const r = rngOf(seed, 4, index);
	for (let a = 0; a < ATTEMPTS; a += 1) {
		const plan = kind === 'rabbit' ? buildRabbit(r, ctx) : kind === 'snowball_kids' ? buildKids(r, ctx) : buildStar(r, ctx);
		if (plan) return plan;
	}
	return null;
}

// ---------------------------------------------------------------- 출연진

function firstCast(seed: number): LivingKind[] {
	const r = rngOf(seed, 1);
	const both = r() < 2 / 3;
	const one = pick(r, GROUND_KINDS);
	const sky = r() < 2 / 3;
	return [...(both ? GROUND_KINDS : [one]), ...(sky ? SKY_KINDS : [])];
}

/** 4분마다 하나를 바꾼다: 빠지는 것과 들어오는 것의 짝 가운데 땅 후보가 남는 것을 씨앗으로 고른다 */
function swapped(cast: readonly LivingKind[], seed: number, era: number): LivingKind[] {
	const r = rngOf(seed, 2, era);
	const pairs: [LivingKind, LivingKind][] = [];
	for (const out of cast)
		for (const inn of ALL_KINDS) {
			if (cast.includes(inn)) continue;
			if (cast.filter((k) => k !== out).some(isGround) || isGround(inn)) pairs.push([out, inn]);
		}
	if (pairs.length === 0) return [...cast];
	const [out, inn] = pick(r, pairs);
	return cast.map((k) => (k === out ? inn : k));
}

// ---------------------------------------------------------------- 마당

export function createLivingYard(input: LivingYardInput): LivingYard {
	const { seed, width, height } = input;
	const ctx: Ctx = {
		width,
		height,
		bands: livingBands(height),
		zones: input.blocked.map((b) => ({ x: b.x - MARGIN, y: b.y - MARGIN, w: b.w + 2 * MARGIN, h: b.h + 2 * MARGIN }))
	};

	const casts: LivingKind[][] = [firstCast(seed)];
	const castAt = (t: number): LivingKind[] => {
		const era = Math.floor(Math.max(0, t) / SWAP_MS);
		while (casts.length <= era) casts.push(swapped(casts[casts.length - 1]!, seed, casts.length));
		return [...casts[era]!];
	};

	const list: LivingSlot[] = [];
	let lastEvent: LivingKind | null = null;
	let lastRest = false;
	const nextSlot = () => {
		const i = list.length;
		const r = rngOf(seed, 3, i);
		const start = i === 0 ? int(r, FIRST_MAX + 1) : list[i - 1]!.start + SLOT_MIN + int(r, SLOT_SPAN + 1);
		const cast = castAt(start);
		let kind: LivingKind | null;
		if (cast.length === 1) kind = i % 2 === 0 ? cast[0]! : null;
		else if (i > 0 && !lastRest && r() < REST_CHANCE) kind = null;
		else kind = pick(r, cast.filter((k) => k !== lastEvent));
		lastRest = kind === null;
		if (kind !== null) lastEvent = kind;
		list.push({ start, kind });
	};
	const extend = (until: number) => {
		if (list.length === 0) nextSlot();
		while (list[list.length - 1]!.start <= until) nextSlot();
	};
	const slots = (untilMs: number): LivingSlot[] => {
		extend(untilMs);
		return list.filter((s) => s.start <= untilMs).map((s) => ({ ...s }));
	};

	const events = new Map<number, EventPlan | null>();
	const eventOf = (i: number): EventPlan | null => {
		if (!events.has(i)) {
			const s = list[i]!;
			events.set(i, s.kind === null ? null : buildEvent(s.kind, seed, i, ctx));
		}
		return events.get(i) ?? null;
	};

	const frame = (t: number): LivingFrame => {
		const q = Math.max(0, t);
		extend(q);
		const moving: LivingSprite[] = [];
		const footprints: LivingFootprint[] = [];
		for (let i = list.length - 1; i >= 0; i -= 1) {
			const s = list[i]!;
			if (s.start > q) continue;
			if (q - s.start > REACH_MS) break;
			const ev = eventOf(i);
			if (!ev) continue;
			const rel = q - s.start;
			if (rel < ev.duration) moving.push(...ev.steps[Math.floor(rel / STEP_MS)]!.sprites);
			for (const p of ev.prints) {
				if (rel < p.at || rel >= p.at + p.life) continue;
				const left = p.at + p.life - rel;
				footprints.push({ ...p.box, alpha: left < PRINT_FADE ? left / PRINT_FADE : 1 });
			}
		}
		// 가장 늦게 생긴 것부터 24개만(오래된 발자국이 먼저 사라진다)
		return { moving, footprints: footprints.slice(0, MAX_FOOTPRINTS) };
	};

	const still = (): LivingStill => {
		const r = rngOf(seed, 5);
		const figures = castAt(0).filter(isGround);
		const kind = pick(r, figures);
		const size = kind === 'rabbit' ? RABBIT : KID;
		const bMin = ctx.bands.ground.y0 + size.h;
		const bMax = ctx.bands.ground.y1;
		for (let a = 0; a < ATTEMPTS; a += 1) {
			const x = EDGE + int(r, Math.max(1, width - 2 * EDGE - size.w + 1));
			const bottom = bMin + int(r, Math.max(1, bMax - bMin + 1));
			// 발자국은 자리가 넉넉한 쪽 뒤에 남긴다
			const side = x > width / 2 ? 1 : -1;
			const box = { x, y: bottom - size.h, w: size.w, h: size.h };
			const art: LivingArt = kind === 'rabbit' ? 'rabbit' : 'kid_a';
			const figure = sprite('ground', kind, art, kind === 'rabbit' ? 'sit' : 'idle', side === 1, { x, y: box.y }, box);
			const count = 2 + int(r, 2);
			const prints: LivingFootprint[] = [];
			for (let n = 0; n < count; n += 1) {
				const dx = (n + 1) * 3 * UNIT;
				const px = side === 1 ? x - dx - PRINT : x + size.w + dx;
				const pb = { x: px, y: bottom - PRINT - (n % 2) * 2, w: PRINT, h: PRINT, alpha: 1 };
				prints.push(pb);
			}
			if (fits([box, ...prints], ctx)) return { figure, footprints: prints };
		}
		return { figure: null, footprints: [] };
	};

	return { castAt, slots, frame, still };
}
