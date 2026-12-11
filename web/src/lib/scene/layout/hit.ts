// 누르는 곳(web-client-scene.md 2-4, proto-yard.md "누르는 영역 규칙").
import type { CellRect, CssBox, PersonState, SceneGeom, SceneInput, ScenePerson } from '../types';
import { cssX, cssY } from './scale';
import {
	BACK_X,
	BACK_Y,
	FRONT_Y,
	PERSON_H,
	SEAT_COUNT,
	backCenterX,
	frontCount,
	waitingSeatCenterX,
	waitingSeatSlot
} from './seats';

/** 누르는 곳 하한(CSS px) */
export const MIN_TARGET = 48;
/** 내 사람 위 "나" 표 높이: 트리 버튼이 여기까지 피한다 */
export const ME_TAG = 16;

export const TREE_LABEL = '트리: 질문 보기';
export const WAITING_LABEL = '기다리는 사람';

/** 상자를 장면 상자 안으로 민다(크기는 그대로). 장면보다 크면 왼쪽·위에 붙인다. */
function keepInside(b: CssBox, g: SceneGeom): CssBox {
	const left = Math.max(0, Math.min(b.left, g.width - b.width));
	const top = Math.max(0, Math.min(b.top, g.height - b.height));
	return { ...b, left, top };
}

/** 한 축: 짧으면 가운데를 두고 48px까지 넓힌다 */
function grow(start: number, size: number): [number, number] {
	if (size >= MIN_TARGET) return [start, size];
	return [start - (MIN_TARGET - size) / 2, MIN_TARGET];
}

/**
 * 칸 사각형 → CSS px 상자. left = 장면 왼쪽 + (x − 보이는 왼쪽 칸) × 칸 크기.
 * 48px보다 작은 축은 가운데를 두고 넓히고, 장면 상자 밖으로 나가면 안으로 민다.
 */
export function toCssBox(rect: CellRect, g: SceneGeom): CssBox {
	const [left, width] = grow(cssX(g, rect.x), rect.w * g.cell);
	const [top, height] = grow(cssY(g, rect.y), rect.h * g.cell);
	return keepInside({ id: rect.id, label: rect.label, left, top, width, height }, g);
}

export function personLabel(p: ScenePerson): string {
	const name = p.nickname ?? WAITING_LABEL;
	return p.isMe ? `${name}(나)` : name;
}

type Slot = { left: number; top: number; side: boolean };

/**
 * 10자리 모두의 사람 버튼 자리(왼쪽 위, CSS px). 폭 48, 높이 11·칸 + 12. 누가 있는지와 상관없다.
 * proto-yard.md "좁은 화면 자리 배치" 4. 버튼 가운데 = 반올림 전 그림 가운데.
 * 앞줄: 버튼 가운데 간격 p = min(max(그림 간격, 48), (W − 48) / (nF − 1)). 줄 가운데를 두고 p 간격으로 놓고,
 *   줄이 장면 밖이면 줄째로 안으로 민다. W ≥ 288이면 겹치지 않는다. W < 288이면 이웃끼리 (288 − W) / 5 px 겹친다(48px 하한이 먼저).
 * 뒷줄: B0–B3 버튼마다 따로 장면 안으로 민 뒤, B1 왼쪽 ≥ B0 왼쪽 + 48, B2 왼쪽 ≤ B3 왼쪽 − 48로 민다(가운데가 비어 있다).
 * 세로: 앞줄 위끝 = 88.5칸 − 높이/2, 뒷줄 위끝 = min(75.5칸 − 높이/2, 앞줄 위끝 − 높이).
 */
function seatSlots(g: SceneGeom): Slot[] {
	const height = PERSON_H * g.cell + 12;
	const half = MIN_TARGET / 2;
	const slots: Slot[] = [];
	const nF = frontCount(g.width);

	const centers = Array.from({ length: nF }, (_, j) => cssX(g, waitingSeatCenterX(j, g) ?? 0));
	const first = centers[0] ?? 0;
	const last = centers[nF - 1] ?? 0;
	const mid = (first + last) / 2;
	const p = Math.min(Math.max((last - first) / (nF - 1), MIN_TARGET), (g.width - MIN_TARGET) / (nF - 1));
	const spanL = mid - ((nF - 1) * p) / 2 - half;
	const shift = Math.max(0, -spanL) - Math.max(0, spanL + (nF - 1) * p + MIN_TARGET - g.width);
	const frontTop = cssY(g, FRONT_Y + PERSON_H / 2) - height / 2;
	for (let j = 0; j < nF; j++) slots[j] = { left: spanL + shift + j * p, top: frontTop, side: false };

	const backTop = Math.min(cssY(g, BACK_Y + PERSON_H / 2) - height / 2, frontTop - height);
	const lefts = BACK_X.map((_, b) => {
		const cx = cssX(g, backCenterX(b, g));
		return Math.max(0, Math.min(g.width - MIN_TARGET, cx - half));
	});
	lefts[1] = Math.max(lefts[1] ?? 0, (lefts[0] ?? 0) + MIN_TARGET);
	lefts[2] = Math.min(lefts[2] ?? 0, (lefts[3] ?? 0) - MIN_TARGET);
	for (let seat = nF; seat < SEAT_COUNT; seat++) {
		const slot = waitingSeatSlot(seat, g.width);
		if (slot?.row !== 'back') continue;
		slots[seat] = { left: lefts[slot.b] ?? 0, top: backTop, side: slot.b === 0 || slot.b === 3 };
	}
	return slots;
}

/** 기다리는 사람 버튼: seatSlots 자리의 48 × (11·칸 + 12)px */
function waitingBox(p: ScenePerson, slots: Slot[], g: SceneGeom): CssBox | null {
	if (waitingSeatCenterX(p.seat, g) === null) return null;
	const slot = slots[p.seat];
	if (!slot) return null;
	const height = PERSON_H * g.cell + 12;
	return keepInside(
		{ id: `seat:${p.seat}`, label: personLabel(p), left: slot.left, top: slot.top, width: MIN_TARGET, height },
		g
	);
}

type Edges = { l: number; t: number; r: number; b: number; side: boolean };

/**
 * 트리 버튼: 캔버스 x 40–90칸(좌우 4px 더), y 12–80칸. 사람 버튼과 겹치면 깎는다(proto-yard.md "좁은 화면 자리 배치" 5).
 * 1) 앞줄·뒷줄 안쪽(B1·B2) 버튼에 걸리면 아래끝을 그 버튼 위끝까지. 2) 줄어든 상자로, 뒷줄 바깥(B0·B3) 버튼에 걸리면
 * 가운데보다 왼쪽 사람은 왼쪽 끝을, 오른쪽 사람은 오른쪽 끝을 버튼 끝까지. 순서가 정해져 있어 사람 순서와 상관없다.
 * 내 사람은 "나" 표(16px)까지 피한다.
 */
function treeBox(g: SceneGeom, avoid: Edges[]): CssBox {
	let l = cssX(g, 40) - 4;
	let r = cssX(g, 90) + 4;
	const t = cssY(g, 12);
	let b = cssY(g, 80);
	const mid = cssX(g, 65);
	const hits = (a: Edges) => a.b > t && a.t < b && a.r > l && a.l < r;
	for (const a of avoid) if (!a.side && hits(a)) b = Math.min(b, a.t);
	for (const a of avoid) {
		if (!a.side || !hits(a)) continue;
		if ((a.l + a.r) / 2 < mid) l = Math.max(l, a.r);
		else r = Math.min(r, a.l);
	}
	return keepInside({ id: 'tree', label: TREE_LABEL, left: l, top: t, width: r - l, height: b - t }, g);
}

/**
 * 누른 점(장면 상자 기준 CSS px)에 있는 사람 버튼 가운데, 버튼 가운데가 가장 가까운 것.
 * 사람 버튼끼리 겹친 곳(288px 미만)을 누를 때 쓴다(proto-yard.md "좁은 화면 자리 배치" 6). DOM 순서로 정하지 않는다.
 * 그 점에 사람 버튼이 없으면 null.
 */
export function pickPersonAt(boxes: readonly CssBox[], x: number, y: number): CssBox | null {
	let best: CssBox | null = null;
	let bestD = Infinity;
	for (const b of boxes) {
		if (!b.id.startsWith('seat:')) continue;
		if (x < b.left || x > b.left + b.width || y < b.top || y > b.top + b.height) continue;
		const d = Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2));
		if (d < bestD) {
			best = b;
			bestD = d;
		}
	}
	return best;
}

/**
 * 장면의 누르는 곳(CSS px). 순서 = Tab 순서: 트리 → 사람(이름 가나다순).
 * 공개 전: 트리 + 기다리는 사람마다 하나. 공개 후: 트리 하나(얼굴 장식 버튼은 사람 아이콘 이슈에서 더한다).
 */
export function sceneHitBoxes(input: SceneInput, g: SceneGeom): CssBox[] {
	const people: CssBox[] = [];
	const avoid: Edges[] = [];
	{
		const want: PersonState = input.phase === 'before_reveal' ? 'waiting' : 'standing';
		const seen = new Set<number>();
		const slots = seatSlots(g);
		for (const p of input.people) {
			if (p.state !== want || seen.has(p.seat)) continue;
			const box = waitingBox(p, slots, g);
			if (!box) continue;
			seen.add(p.seat);
			people.push(box);
			avoid.push({
				l: box.left,
				r: box.left + box.width,
				t: box.top - (p.isMe ? ME_TAG : 0),
				b: box.top + box.height,
				side: slots[p.seat]?.side ?? false
			});
		}
	}
	people.sort((a, b) => a.label.localeCompare(b.label, 'ko') || a.id.localeCompare(b.id));
	return [treeBox(g, avoid), ...people];
}
