// 웹 첫 주소의 우체통 장면(#120, flows landing-120.md "장면"). 시각 t(초)의 그림 하나를 높이 92칸 캔버스에 그린다.
// 그림은 너비 200칸의 가운데에 있다. 캔버스가 더 넓으면 가운데 두고 땅만 양 끝까지 잇는다.
// 시간을 재고 멈추는 일은 부르는 화면이 한다. 그림은 design/explorations/1230-landing2/landing3.html을 옮겼다.
// 장면표: 0–2.0 질문 도착, 2.0–4.6 각자 씀, 4.6–7.2 우체통에 넣음, 7.2–9.6 같이 엶(landing2.md 8절).
import { Grid } from './sprites/grid';
import { personSprite, type PersonIcon } from './sprites/person/index';
import { MOON, STAR, STAR_DIM, STAR_HALO } from './palette';

export const MAIL_W = 200;
export const MAIL_H = 92;
/** 가로로 잘리면 안 되는 너비(칸). 가장 먼 것은 오른쪽 연필 끝(165칸)이라 가운데에서 양쪽 65칸이다 */
export const MAIL_CONTENT_W = 130;
/** 한 번의 길이(초). 마지막 모습의 시각 */
export const MAIL_END = 9.6;
/** 그림 아래 문장이 바뀌는 시각(초) */
const WRITE_AT = 2;
const SEND_AT = 4.6;
const OPEN_AT = 7.2;
/** 쓰는 장면의 길이, 생각하며 멈추는 시간 */
const WRITE = SEND_AT - WRITE_AT;
const PAUSE = 0.55;

const INK = '#141414';
const PAPER = '#FFFDF6';
const RED = '#D7263D';

type Ctx = CanvasRenderingContext2D;

interface Person {
	x: number;
	y: number;
	icon: PersonIcon;
	/** 모자를 썼으면 모자 색 */
	hat: string;
	lines: readonly number[];
	from: number;
	to: number;
	think: number | null;
	/** 넣는 차례 */
	order: number;
}

const icon = (skin: number, hair_style: number, hair_color: number, scarf_color: number, outfit_color: number): PersonIcon => ({
	skin,
	hair_style,
	hair_color,
	headwear: 0,
	headwear_color: 0,
	accessory: 0,
	accessory_color: 0,
	outfit_color,
	scarf_color
});

const PEOPLE: readonly Person[] = [
	{ x: 47, y: 66, icon: icon(0, 1, 1, 0, 2), hat: '', lines: [9, 6, 10], from: 0.06, to: 0.97, think: 0.34, order: 3 },
	{ x: 68, y: 70, icon: icon(2, 0, 0, 1, 5), hat: '#F5C842', lines: [11, 11, 6], from: 0.18, to: 0.86, think: null, order: 1 },
	{ x: 125, y: 70, icon: icon(1, 2, 2, 7, 1), hat: '', lines: [7, 11, 9], from: 0.02, to: 0.68, think: null, order: 0 },
	{ x: 146, y: 66, icon: icon(3, 0, 4, 6, 6), hat: '#8E5BB5', lines: [11, 5], from: 0.34, to: 0.92, think: null, order: 2 }
];

const STARS: readonly (readonly [number, number])[] = [
	[24, 6], [52, 20], [70, 3], [131, 8], [176, 6], [40, 40], [164, 44], [112, 2], [86, 16], [152, 24]
];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t);

function box(c: Ctx, x: number, y: number, w: number, h: number, fill: string): void {
	c.fillStyle = fill;
	c.fillRect(Math.round(x), Math.round(y), w, h);
}

/** 먹 테두리 한 칸이 있는 상자 */
function outlined(c: Ctx, x: number, y: number, w: number, h: number, fill: string): void {
	box(c, x - 1, y, w + 2, h, INK);
	box(c, x, y - 1, w, h + 2, INK);
	box(c, x, y, w, h, fill);
}

/** 눈이 위를 보는 생각 모양. 머리 옆칸은 그대로 둔다 */
function lookUp(map: string[]): string[] {
	const row = (y: number, middle: string) => `${map[y]?.[0] ?? '.'}${middle}${map[y]?.[6] ?? '.'}`;
	return map.map((line, y) => (y === 4 ? row(y, 'SESES') : y === 5 ? row(y, 'SSSSS') : line));
}

function person(c: Ctx, p: Person, o: { look: boolean; arms: boolean; hop: number }): void {
	const x = p.x;
	const y = p.y - o.hop;
	const sprite = personSprite(p.icon, 'small');
	const colors = p.hat ? { ...sprite.colors, W: p.hat, H: p.hat, j: p.hat, h: p.hat } : sprite.colors;
	box(c, x, p.y + 11, 7, 1, 'rgba(180,174,223,.45)');
	const grid = new Grid(9, 13);
	grid.sprite(o.look ? lookUp(sprite.map) : sprite.map, 1, 1, colors, INK);
	for (let gy = 0; gy < grid.h; gy++) {
		for (let gx = 0; gx < grid.w; gx++) {
			const fill = grid.get(gx, gy);
			if (fill !== '') box(c, x - 1 + gx, y - 1 + gy, 1, 1, fill);
		}
	}
	if (!o.arms) return;
	for (const ax of [x - 1, x + 7]) {
		outlined(c, ax, y + 6, 1, 3, colors['O'] ?? PAPER);
		box(c, ax, y + 6, 1, 1, colors['S'] ?? PAPER);
	}
}

/** 종이: 글자가 아니라 줄만. n = 지금까지 쓴 길이(칸). 접는 중(fold > 0)이면 연필 끝이 없다 */
function sheet(c: Ctx, x: number, y: number, w: number, h: number, lines: readonly number[], n: number, fold: number): [number, number] | null {
	if (fold > 0) {
		const folded = Math.max(7, Math.round(h - (h - 7) * fold));
		outlined(c, x + 2, y + h - folded, w - 4, folded, PAPER);
		box(c, x + 2, y + h - folded + Math.floor(folded / 2), w - 4, 1, '#D9D4C7');
		return null;
	}
	outlined(c, x, y, w, h, PAPER);
	let left = n;
	let tip: [number, number] = [x + 2, y + 3];
	lines.forEach((length, i) => {
		const done = Math.max(0, Math.min(length, Math.floor(left)));
		left -= length;
		if (done === 0) return;
		box(c, x + 2, y + 3 + i * 4, done, 1, '#1F5FA8');
		box(c, x + 2, y + 4 + i * 4, done, 1, '#8FB0D4');
		tip = [x + 2 + done, y + 3 + i * 4];
	});
	return tip;
}

/** 연필(8×8, 지우개 없음). 끝이 (x, y) */
const PENCIL: readonly (readonly [number, number])[] = [[6, 7], [5, 7], [4, 6], [3, 5], [2, 4], [1, 3], [1, 2], [0, 0]];
function pencil(c: Ctx, x: number, y: number): void {
	const top = y - 7;
	const cells: [number, number][] = [];
	PENCIL.forEach(([a, b], j) => {
		for (let i = a; i <= b; i++) cells.push([x + i, top + j]);
	});
	for (const [a, b] of cells) {
		box(c, a - 1, b, 3, 1, INK);
		box(c, a, b - 1, 1, 3, INK);
	}
	for (const [a, b] of cells) box(c, a, b, 1, 1, b >= top + 6 ? (b === top + 7 ? INK : '#F2E3C6') : '#F5C842');
}

function envelope(c: Ctx, x: number, y: number): void {
	outlined(c, x, y, 11, 7, PAPER);
	for (let i = 0; i < 5; i++) {
		box(c, x + i, y + i * 0.7, 1, 1, '#B9B3A4');
		box(c, x + 10 - i, y + i * 0.7, 1, 1, '#B9B3A4');
	}
	box(c, x + 4, y + 3, 3, 2, RED);
}

function mailbox(c: Ctx, x: number, y: number, open: boolean): void {
	box(c, x + 2, y + 34, 19, 2, 'rgba(0,0,0,.35)');
	outlined(c, x + 9, y + 24, 5, 10, '#6B4126');
	outlined(c, x + 1, y + 3, 21, 21, RED);
	outlined(c, x + 4, y, 15, 4, RED);
	box(c, x + 2, y + 4, 2, 19, '#F0596C');
	box(c, x + 18, y + 4, 3, 19, '#A81B2E');
	box(c, x + 5, y + 8, 13, 3, '#1B1530');
	if (open) {
		outlined(c, x + 5, y + 15, 13, 8, '#3A0A12');
		box(c, x + 7, y + 18, 9, 5, '#FFE07A');
	} else {
		outlined(c, x + 8, y + 15, 7, 6, PAPER);
		box(c, x + 10, y + 17, 3, 2, '#1F5FA8');
	}
}

/** '#' 칸만 색칠한다 */
function stamp(c: Ctx, rows: readonly string[], x: number, y: number, size: number, fill: string): void {
	rows.forEach((row, j) => {
		for (let i = 0; i < row.length; i++) if (row[i] === '#') box(c, x + i * size, y + j * size, size, size, fill);
	});
}

function questionCard(c: Ctx, x: number, y: number): void {
	outlined(c, x, y, 19, 15, PAPER);
	stamp(c, ['.###.', '#...#', '...#.', '..#..', '.....', '..#..'], x + 4, y + 2, 2, INK);
}

function calendar(c: Ctx, x: number, y: number): void {
	outlined(c, x, y, 19, 17, PAPER);
	box(c, x, y, 19, 4, RED);
	box(c, x + 4, y - 2, 2, 4, STAR_DIM);
	box(c, x + 13, y - 2, 2, 4, STAR_DIM);
	stamp(c, ['...#...', '..###..', '#######', '.#####.', '.##.##.', '#.....#'], x + 6, y + 7, 1, '#FF8A1F');
}

function spark(c: Ctx, x: number, y: number, fill: string): void {
	box(c, x, y - 2, 1, 5, fill);
	box(c, x - 2, y, 5, 1, fill);
}

const total = (p: Person) => p.lines.reduce((a, b) => a + b, 0);
const thinkAt = (think: number) => WRITE_AT + think * WRITE;
const isThinking = (p: Person, t: number) => p.think !== null && t > thinkAt(p.think) && t < thinkAt(p.think) + PAUSE;

/** 지금까지 쓴 길이 */
function written(p: Person, t: number): number {
	const from = WRITE_AT + p.from * WRITE;
	const span = (p.to - p.from) * WRITE - (p.think !== null ? PAUSE : 0);
	let done = t - from;
	if (p.think !== null && t > thinkAt(p.think)) done -= Math.min(t - thinkAt(p.think), PAUSE);
	return clamp(done / span) * total(p);
}

/** side: 200칸 양옆으로 더 잇는 칸 */
function ground(c: Ctx, side: number): void {
	const from = -2 * Math.ceil(side / 2);
	const width = MAIL_W - 2 * from;
	box(c, from, 76, width, 12, '#24435E');
	box(c, from, 76, width, 2, '#3E6A86');
	box(c, from, 84, width, 4, '#1B324B');
	for (let x = from; x < MAIL_W - from; x += 2) {
		box(c, x + Math.abs((x / 2) % 2), 88, 1, 1, '#1B324B');
		box(c, x, 87, 1, 1, '#24435E');
		box(c, x + 1, 90, 1, 1, '#1B324B');
	}
	for (const x of [8, 30, 88, 113, 172, 190]) {
		box(c, x, 74, 1, 3, '#4FA865');
		box(c, x + 2, 73, 1, 4, '#4FA865');
	}
}

/** 시각 t의 그림을 그리고 그때의 장면 번호(0–3, 그림 아래 문장)를 돌려준다 */
export function drawMailScene(c: Ctx, t: number): number {
	const side = Math.max(0, (c.canvas.width - MAIL_W) / 2);
	c.setTransform(1, 0, 0, 1, side, 0);
	c.clearRect(-side, 0, c.canvas.width, MAIL_H);
	const phase = t < WRITE_AT ? 0 : t < SEND_AT ? 1 : t < OPEN_AT ? 2 : 3;
	const step = Math.floor(t * 10) / 10;
	STARS.forEach(([x, y], i) => box(c, x, y, 1, 1, i % 3 ? STAR_DIM : STAR));
	[[2, 6], [1, 8], [0, 10], [0, 10], [0, 10], [0, 10], [0, 10], [0, 10], [1, 8], [2, 6]].forEach(([x = 0, w = 0], j) =>
		box(c, 151 + x, 2 + j, w, 1, MOON)
	);
	ground(c, side);
	mailbox(c, 89, 45, phase === 3);
	if (phase < 3) questionCard(c, 91, phase === 0 ? Math.round(lerp(-18, 22, step / 1.2)) : 22);

	const cheering = phase === 3 && t > OPEN_AT + 0.4;
	PEOPLE.forEach((p, i) => {
		const thinking = isThinking(p, t);
		const n = written(p, step);
		const foldAt = SEND_AT + 0.1 + p.order * 0.35;
		const fold = clamp((step - foldAt) / 0.4);
		const fly = clamp((step - foldAt - 0.4) / 0.9);
		const hop = cheering && t < MAIL_END - 0.6 && Math.floor(t * 4 + i) % 2 ? 1 : 0;
		person(c, p, { look: thinking, arms: cheering, hop });
		if (phase === 0) return;
		const x = p.x - 4;
		const y = p.y - 20;
		if (phase === 1 || (phase === 2 && step < foldAt + 0.4)) {
			const tip = sheet(c, x, y + (t < WRITE_AT + 0.25 ? 2 : 0), 15, 15, p.lines, n, phase === 2 ? fold : 0);
			if (!tip || phase !== 1) return;
			if (thinking) {
				const on = Math.floor(t * 2.5) % 3;
				for (let d = 0; d < 3; d++) box(c, x + 3 + d * 3, y - 4, 1, 1, d === on ? PAPER : STAR_HALO);
			}
			const writing = !thinking && n > 0 && n < total(p);
			if (n < total(p)) pencil(c, tip[0] + (writing && Math.floor(t * 12) % 2 ? 1 : 0), tip[1] - (thinking ? 2 : 0));
		} else if (phase === 2 && fly < 1) {
			envelope(c, lerp(x + 2, 95, fly), lerp(y + 6, 50, fly) - Math.sin(fly * Math.PI) * 24);
		}
	});

	if (phase === 3) {
		const k = clamp((step - OPEN_AT) / 1.1);
		for (const [x, y] of [[50, 30], [72, 12], [113, 12], [135, 30]] as const) {
			sheet(c, lerp(93, x, k), lerp(52, y, k), 15, 15, [11, 8, 10], 99, 0);
		}
		if (k >= 1) {
			calendar(c, 91, 22);
			spark(c, 101, 8, '#FFD34D');
			spark(c, 66, 40, '#FFF4C2');
			spark(c, 134, 8, '#FFF4C2');
			spark(c, 44, 18, '#9EE6FF');
			spark(c, 157, 40, '#FF8FA0');
		}
	}
	return phase;
}
