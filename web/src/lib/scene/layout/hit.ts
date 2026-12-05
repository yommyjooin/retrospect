// 누르는 곳(web-client-scene.md 2-4, proto-yard.md "누르는 영역 규칙").
import type { CellRect, CssBox, SceneGeom, SceneInput, ScenePerson } from '../types';
import { cssX, cssY } from './scale';
import { PERSON_H, PERSON_W, waitingSeatCell } from './seats';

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

/** 기다리는 사람 버튼: 그림 가운데에 맞춘 48 × (11·칸 + 12)px */
function waitingBox(p: ScenePerson, g: SceneGeom): CssBox | null {
	const cell = waitingSeatCell(p.seat, g);
	if (!cell) return null;
	const [x, y] = cell;
	const width = MIN_TARGET;
	const height = PERSON_H * g.cell + 12;
	const cx = cssX(g, x + PERSON_W / 2);
	const cy = cssY(g, y + PERSON_H / 2);
	return keepInside(
		{ id: `seat:${p.seat}`, label: personLabel(p), left: cx - width / 2, top: cy - height / 2, width, height },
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
		for (const p of input.people) {
			if (p.state !== 'waiting' || seen.has(p.seat)) continue;
			const box = waitingBox(p, g);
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
