// 둘러보기 말풍선의 차례와 가리킬 것 고르기(#462, flows 02 "공개 전 판이 가리키는 것", 07 "마당 구성" 공개 후 판). 화면 없이 계산만 한다.
import { messages } from './messages';

const t = messages.tour;

export type TourAnchor =
	| { kind: 'tree'; box: { left: number; top: number; width: number; height: number } }
	/** 사람·얼굴: 가운데 x와 위 y(내 사람 표를 포함한 위끝) */
	| { kind: 'person'; cx: number; top: number }
	/** 칩: 왼쪽 위 칩의 가운데 x와 아래 y */
	| { kind: 'chip'; cx: number; bottom: number };

export type TourStep = { key: string; text: string; anchor: TourAnchor };

export type Target = { id: string; cx: number; top: number; bottom: number; isMe: boolean };

/**
 * 차례 2의 대상: 내가 아닌 누를 수 있는 사람(얼굴) 중 앞줄에서 화면 가로 가운데에 가장 가까운 하나.
 * 앞줄 = 위끝이 가장 아래인 줄(뒷줄은 더 위에 있다). 앞줄에 내가 아닌 사람이 없으면 뒷줄에서 고른다.
 */
export function pickTarget(targets: readonly Target[], centerX: number): Target | null {
	const others = targets.filter((x) => !x.isMe);
	if (others.length === 0) return null;
	const frontTop = Math.max(...others.map((x) => x.top));
	const near = (list: Target[]) =>
		[...list].sort((a, b) => Math.abs(a.cx - centerX) - Math.abs(b.cx - centerX) || a.id.localeCompare(b.id))[0] ?? null;
	return near(others.filter((x) => Math.abs(x.top - frontTop) < 8)) ?? near(others);
}

/** 공개 전 판: 트리 → (사람) → 칩 */
export function beforeSteps(args: {
	tree: { left: number; top: number; width: number; height: number };
	person: { cx: number; top: number; named: boolean } | null;
	chip: { cx: number; bottom: number } | null;
}): TourStep[] {
	const steps: TourStep[] = [{ key: 'tree', text: t.tree, anchor: { kind: 'tree', box: args.tree } }];
	if (args.person) {
		steps.push({
			key: 'person',
			text: args.person.named ? t.personFront : t.personBack,
			anchor: { kind: 'person', cx: args.person.cx, top: args.person.top }
		});
	}
	if (args.chip) steps.push({ key: 'chip', text: t.chip, anchor: { kind: 'chip', ...args.chip } });
	return steps;
}

/** 공개 후 판: 트리 → (얼굴). 칩 말풍선은 없다 */
export function afterSteps(args: {
	tree: { left: number; top: number; width: number; height: number };
	face: { cx: number; top: number } | null;
	reader: boolean;
}): TourStep[] {
	const steps: TourStep[] = [
		{ key: 'tree', text: args.reader ? t.treeReader : t.treeOutsider, anchor: { kind: 'tree', box: args.tree } }
	];
	if (args.face) {
		steps.push({
			key: 'face',
			text: args.reader ? t.faceReader : t.faceOutsider,
			anchor: { kind: 'person', cx: args.face.cx, top: args.face.top }
		});
	}
	return steps;
}
