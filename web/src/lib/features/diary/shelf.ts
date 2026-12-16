// 시즌 목록 화면(책장)의 묶음 규칙(flows 11절 "책장 보강" 1·1b, design/current/diary-1216.md 2차 1).
// 해는 공개일의 해(Asia/Seoul). 지운 시즌은 해 머리에 들지 않고 맨 아래 "지운 시즌" 머리 하나에 든다.
// 처음에는 가장 최근 두 해만 펼친다. 나머지 해와 "지운 시즌"은 접는다. 해 머리에 시즌 수를 쓰지 않는다.
import type { DiarySeason } from './model';

const SEOUL_OFFSET_MS = 9 * 3_600_000;

/** 공개일의 해(서울 기준) */
export function seoulYear(iso: string): number {
	return new Date(Date.parse(iso) + SEOUL_OFFSET_MS).getUTCFullYear();
}

export type ShelfGroup =
	| { kind: 'year'; key: string; year: number; seasons: DiarySeason[] }
	| { kind: 'deleted'; key: 'deleted'; seasons: DiarySeason[] };

/** 이 해보다 앞(최근) 해 몇 개까지 처음에 펼치는가 */
export const OPEN_YEARS = 2;

/**
 * 받은 시즌을 서버 순서 그대로 해 머리로 묶는다. 해는 처음 나온 차례, 지운 시즌 묶음은 늘 맨 끝.
 * 서버 순서가 공개일 내림차순이라 해는 위에서 아래로 한 번만 바뀐다(계약 diary.md "순서").
 */
export function groupShelf(seasons: readonly DiarySeason[]): ShelfGroup[] {
	const years = new Map<number, DiarySeason[]>();
	const deleted: DiarySeason[] = [];
	for (const s of seasons) {
		if (s.isDeleted) {
			deleted.push(s);
			continue;
		}
		const y = seoulYear(s.revealAt);
		const list = years.get(y);
		if (list) list.push(s);
		else years.set(y, [s]);
	}
	const out: ShelfGroup[] = [...years.entries()].map(([year, list]) => ({
		kind: 'year' as const,
		key: `y${year}`,
		year,
		seasons: list
	}));
	if (deleted.length > 0) out.push({ kind: 'deleted', key: 'deleted', seasons: deleted });
	return out;
}

/**
 * 머리가 펼쳐져 있는가. 사람이 눌러 바꾼 값(toggled)이 먼저, 없으면 처음 규칙:
 * 해 머리는 위에서 OPEN_YEARS번째까지 펼침, "지운 시즌"은 접힘.
 */
export function isOpen(groups: readonly ShelfGroup[], index: number, toggled: Readonly<Record<string, boolean>>): boolean {
	const g = groups[index];
	if (!g) return false;
	const set = toggled[g.key];
	if (set !== undefined) return set;
	return g.kind === 'year' && index < OPEN_YEARS;
}

/** 시즌 줄을 한 선반에 두 권씩 놓는다 */
export function shelves<T>(items: readonly T[], per = 2): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += per) out.push(items.slice(i, i + per));
	return out;
}
