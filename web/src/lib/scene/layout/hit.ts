// 누르는 곳(web-client-scene.md 2-4, proto-yard.md "누르는 영역 규칙").
import type { CellRect, CssBox, SceneGeom, SceneInput, ScenePerson } from '../types';
import { cssX, cssY } from './scale';
import { PERSON_H, WAITING_SEATS, waitingSeatCenterX } from './seats';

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

type Slot = { left: number; top: number };

/**
 * 10자리 모두의 사람 버튼 자리(왼쪽 위, CSS px). 폭 48, 높이 11·칸 + 12. 누가 있는지와 상관없다.
 * 가로(줄마다): 버튼 가운데 간격 p = min(max(그림 간격, 48), (W − 48) / (줄 자리 수 − 1)).
 *   줄 가운데(그림 가운데들의 가운데)를 두고 p 간격으로 놓고, 줄이 장면 밖이면 줄째로 안으로 민다.
 *   그래서 W ≥ 384면 앞줄 버튼끼리 겹치지 않는다. W < 384면 이웃끼리 (384 − W) / 7 px 겹친다(48px 하한이 먼저).
 * 세로: 뒷줄 버튼이 앞줄 버튼과 가로로 겹치면 뒷줄 버튼을 앞줄 버튼 위끝까지 올린다.
 * 그림 가운데는 반올림 전 값을 쓴다(그림은 반올림한 칸에 그린다. 차이는 반 칸 이하).
 */
function seatSlots(g: SceneGeom): Slot[] {
	const height = PERSON_H * g.cell + 12;
	const slots: Slot[] = [];
	const rows = [...new Set(WAITING_SEATS.map((s) => s[1]))];
	for (const y of rows) {
		const seats = WAITING_SEATS.map((s, i) => [i, s[1]] as const)
			.filter(([, sy]) => sy === y)
			.map(([i]) => ({ i, cx: cssX(g, waitingSeatCenterX(i, g) ?? 0) }))
			.sort((a, b) => a.cx - b.cx);
		const n = seats.length;
		const first = seats[0]?.cx ?? 0;
		const last = seats[n - 1]?.cx ?? 0;
		const mid = (first + last) / 2;
		const p = n > 1 ? Math.min(Math.max((last - first) / (n - 1), MIN_TARGET), (g.width - MIN_TARGET) / (n - 1)) : 0;
		const spanL = mid - ((n - 1) * p) / 2 - MIN_TARGET / 2;
		const shift = Math.max(0, -spanL) - Math.max(0, spanL + (n - 1) * p + MIN_TARGET - g.width);
		const top = cssY(g, y + PERSON_H / 2) - height / 2;
		seats.forEach(({ i }, j) => {
			slots[i] = { left: spanL + shift + j * p, top };
		});
	}
	// 뒷줄(위에 있는 줄)을 앞줄 버튼 위끝까지 올린다
	const frontY = Math.max(...rows);
	const frontTop = cssY(g, frontY + PERSON_H / 2) - height / 2;
	WAITING_SEATS.forEach((s, i) => {
		const slot = slots[i];
		if (!slot || s[1] === frontY) return;
		const hitsFront = WAITING_SEATS.some((f, j) => {
			const o = slots[j];
			return f[1] === frontY && o && o.left < slot.left + MIN_TARGET && slot.left < o.left + MIN_TARGET;
		});
		if (hitsFront) slot.top = Math.min(slot.top, frontTop - height);
	});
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

type Edges = { l: number; t: number; r: number; b: number };

/**
 * 트리 버튼: 캔버스 x 40–90칸(좌우 4px 더), y 12–80칸.
 * 사람 버튼과 겹치면 깎는다: 사람 버튼 위끝이 76칸보다 아래면 아래끝을 거기까지,
 * 아니면 가운데보다 왼쪽 사람은 왼쪽 끝을, 오른쪽 사람은 오른쪽 끝을 사람 버튼 끝까지. 내 사람은 "나" 표까지 피한다.
 */
function treeBox(g: SceneGeom, avoid: Edges[]): CssBox {
	let l = cssX(g, 40) - 4;
	let r = cssX(g, 90) + 4;
	const t = cssY(g, 12);
	let b = cssY(g, 80);
	const mid = cssX(g, 65);
	for (const a of avoid) {
		if (a.b <= t || a.t >= b || a.r <= l || a.l >= r) continue;
		if (a.t > cssY(g, 76)) b = Math.min(b, a.t);
		else if ((a.l + a.r) / 2 < mid) l = Math.max(l, a.r);
		else r = Math.min(r, a.l);
	}
	return keepInside({ id: 'tree', label: TREE_LABEL, left: l, top: t, width: r - l, height: b - t }, g);
}

/**
 * 장면의 누르는 곳(CSS px). 순서 = Tab 순서: 트리 → 사람(이름 가나다순).
 * 공개 전: 트리 + 기다리는 사람마다 하나. 공개 후: 트리 하나(얼굴 장식 버튼은 사람 아이콘 이슈에서 더한다).
 */
export function sceneHitBoxes(input: SceneInput, g: SceneGeom): CssBox[] {
	const people: CssBox[] = [];
	const avoid: Edges[] = [];
	if (input.phase === 'before_reveal') {
		const seen = new Set<number>();
		const slots = seatSlots(g);
		for (const p of input.people) {
			if (p.state !== 'waiting' || seen.has(p.seat)) continue;
			const box = waitingBox(p, slots, g);
			if (!box) continue;
			seen.add(p.seat);
			people.push(box);
			avoid.push({
				l: box.left,
				r: box.left + box.width,
				t: box.top - (p.isMe ? ME_TAG : 0),
				b: box.top + box.height
			});
		}
	}
	people.sort((a, b) => a.label.localeCompare(b.label, 'ko') || a.id.localeCompare(b.id));
	return [treeBox(g, avoid), ...people];
}
