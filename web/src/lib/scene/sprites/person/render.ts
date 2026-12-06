// 사람 그림(web-client-scene.md 3-2). 픽셀은 design/current/person-icon-parts.html(flow-01-entry.html의 그림을 옮김) 그대로다.
// renderPerson(icon, size)는 글자 지도(map)와 글자 → 색(colors)을 돌려준다. 테두리는 withOutline으로 붙인다.
// 결정적: 같은 icon은 늘 같은 그림이다. 무작위·시각·기기 값을 쓰지 않는다.
import {
	CLOTH,
	EYE,
	GLASS,
	HAIR,
	KNIT_WHITE,
	LEG,
	PERSON_OUTLINE,
	SKIN,
	iconToDraw,
	type PersonIcon
} from './parts';

/**
 * - `large`: 큰 그림 18×20칸(테두리 포함 20×22). 닉네임 짓기·아지트.
 * - `small`: 눈길 작은 사람 `FIG` 7×11칸(테두리 포함 9×13). 머리 양옆 실루엣만 더한다.
 * - `face`: 얼굴 `AV` 12×12칸(테두리 포함 14×14). 목록·트리 장식. 머리 양옆 실루엣만 더한다.
 */
export type PersonSize = 'large' | 'small' | 'face';

/** 글자 지도 그림. '.'은 빈 칸 */
export type PersonArt = { readonly map: readonly string[]; readonly colors: Readonly<Record<string, string>> };

export type RenderOptions = {
	/** 목도리를 두르는가(시즌 테마의 옷차림 층, 크리스마스 = 두름). 기본 true */
	readonly scarf?: boolean;
};

const FIG: readonly string[] = [
	'...W...',
	'..HHH..',
	'.HHHHH.',
	'.hjhjh.',
	'.SSSSS.',
	'.SESES.',
	'.CSSSC.',
	'FFFFFF.',
	'.OOOOF.',
	'.OOOOO.',
	'.E...E.'
];

const AV: readonly string[] = [
	'.....WW.....',
	'....HHHH....',
	'...HHHHHH...',
	'..HHHHHHHH..',
	'..hjhjhjhj..',
	'..SSSSSSSS..',
	'..SESSSSES..',
	'..SESSSSES..',
	'..SCSSSSCS..',
	'...SSSSSS...',
	'..FFFFFFFF..',
	'.OOOFFOOOOO.'
];

/** 작은 그림 머리 실루엣 줄(person-icon-parts.md 4절 "작은 그림 칸 표"). 자리 = 머리 모양 [짧은, 긴, 단발, 양갈래] */
const FIG_SIDE: readonly (readonly number[])[] = [[], [3, 4, 5, 6], [3, 4], [5, 6]];
const AV_SIDE: readonly (readonly number[])[] = [[], [4, 5, 6, 7, 8, 9], [4, 5, 6], [7, 8, 9]];

const cloth = (i: number) => CLOTH[i]?.[0] ?? CLOTH[0]![0];
const hair = (i: number) => HAIR[i]?.[0] ?? HAIR[0]![0];
const skin = (i: number) => SKIN[i] ?? SKIN[0]!;

/** 큰 그림 지도(시안 lookMap) */
function largeMap(L: PersonIcon, scarf: boolean): string[] {
	const W = 18;
	const H = 20;
	const g: string[][] = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
	const p = (x: number, y: number, c: string) => {
		if (y >= 0 && y < H && x >= 0 && x < W) g[y]![x] = c;
	};
	const hl = (x0: number, x1: number, y: number, c: string) => {
		for (let x = x0; x <= x1; x++) p(x, y, c);
	};
	const hw = L.headwear;
	const hs = L.hair_style;
	for (let y = 17; y <= 19; y++) {
		hl(6, 7, y, 'L');
		hl(10, 11, y, 'L');
	}
	for (let y = 12; y <= 16; y++) hl(4, 13, y, 'O');
	for (let y = 12; y <= 15; y++) {
		p(3, y, 'O');
		p(14, y, 'O');
	}
	p(3, 16, 'S');
	p(14, 16, 'S');
	// 목도리: 테마가 두르면 그대로. 두르지 않는 테마는 그 칸을 옷으로 채우고 목 4칸만 피부(person-icon-parts.md "옷차림 층")
	if (scarf) {
		hl(4, 13, 10, 'F');
		hl(4, 13, 11, 'F');
		for (let y = 12; y <= 14; y++) hl(10, 11, y, 'F');
	} else {
		hl(4, 13, 10, 'O');
		hl(7, 10, 10, 'S');
		hl(4, 13, 11, 'O');
	}
	if (hs === 1) {
		for (let y = 8; y <= 12; y++) {
			p(3, y, 'A');
			p(14, y, 'A');
		}
	}
	for (let y = 5; y <= 9; y++) hl(5, 12, y, 'S');
	hl(4, 13, 5, 'A');
	for (let y = 6; y <= 7; y++) {
		p(4, y, 'A');
		p(13, y, 'A');
	}
	if (hs === 1 || hs === 2) {
		for (let y = 5; y <= 9; y++) {
			p(4, y, 'A');
			p(13, y, 'A');
		}
	}
	if (hs === 2) {
		hl(5, 7, 6, 'A');
		p(12, 6, 'A');
	}
	if (hs === 3) {
		for (const [x, y] of [
			[2, 7],
			[2, 8],
			[3, 8],
			[1, 9],
			[2, 9],
			[2, 10]
		] as const) {
			p(x, y, 'A');
			p(17 - x, y, 'A');
		}
	}
	p(7, 7, 'E');
	p(10, 7, 'E');
	p(6, 8, 'C');
	p(11, 8, 'C');
	const dome = () => {
		hl(6, 11, 3, 'A');
		hl(5, 12, 4, 'A');
	};
	if (hw === 1) {
		hl(8, 9, 0, 'W');
		hl(8, 9, 1, 'W');
		hl(6, 7, 1, 'T');
		hl(10, 11, 1, 'T');
		hl(5, 12, 2, 'T');
		hl(5, 12, 3, 'T');
		hl(4, 13, 4, 'b');
	} else if (hw === 2) {
		dome();
		hl(6, 11, 2, 'T');
		p(5, 3, 'T');
		p(12, 3, 'T');
		p(4, 4, 'T');
		p(13, 4, 'T');
		for (let y = 5; y <= 7; y++) {
			hl(3, 4, y, 'T');
			hl(13, 14, y, 'T');
		}
	} else if (hw === 3) {
		dome();
		p(9, 1, 'T');
		hl(5, 12, 2, 'T');
		hl(4, 13, 3, 'T');
	} else if (hw === 4) {
		dome();
		p(11, 2, 'T');
		p(14, 2, 'T');
		hl(11, 14, 3, 'T');
		p(11, 4, 'T');
		p(14, 4, 'T');
	} else dome();
	if (L.accessory === 1) {
		hl(6, 8, 6, 'Q');
		hl(9, 11, 6, 'Q');
		p(6, 7, 'G');
		p(8, 7, 'G');
		p(9, 7, 'G');
		p(11, 7, 'G');
	}
	return g.map((r) => r.join(''));
}

/** 큰 그림 색(시안 lookPal) */
function largeColors(L: PersonIcon): Record<string, string> {
	const [s, c] = skin(L.skin);
	return {
		W: KNIT_WHITE,
		T: cloth(L.headwear_color),
		Q: cloth(L.accessory_color),
		b: KNIT_WHITE,
		A: hair(L.hair_color),
		S: s,
		C: c,
		E: EYE,
		G: GLASS,
		F: cloth(L.scarf_color),
		O: cloth(L.outfit_color),
		L: LEG,
		K: PERSON_OUTLINE
	};
}

/** 작은 그림·얼굴 색(시안 figPalOf + sidePal). 귀마개·리본은 같은 띠로 보인다. 안경은 그리지 않는다 */
function smallColors(L: PersonIcon, scarf: boolean): Record<string, string> {
	const hw = L.headwear;
	const hc = hair(L.hair_color);
	const tc = cloth(L.headwear_color);
	const hat = hw === 1 || hw === 3;
	const [s, c] = skin(L.skin);
	return {
		W: hw === 1 ? KNIT_WHITE : hc,
		H: hat ? tc : hc,
		j: hat ? tc : hc,
		h: hw === 1 ? KNIT_WHITE : hw === 2 || hw === 4 ? tc : hc,
		S: s,
		C: c,
		F: cloth(scarf ? L.scarf_color : L.outfit_color),
		O: cloth(L.outfit_color),
		E: EYE,
		A: hc,
		K: PERSON_OUTLINE
	};
}

function sideMap(base: readonly string[], rows: readonly number[], left: number, right: number): string[] {
	const g = base.map((r) => r.split(''));
	for (const y of rows) {
		const row = g[y];
		if (!row) continue;
		row[left] = 'A';
		row[right] = 'A';
	}
	return g.map((r) => r.join(''));
}

/** 사람 그림 하나(테두리 없음). 범위 밖 값은 기본 아이콘으로 그린다 */
export function renderPerson(icon: PersonIcon, size: PersonSize, options: RenderOptions = {}): PersonArt {
	const L = iconToDraw(icon);
	const scarf = options.scarf ?? true;
	if (size === 'large') return { map: largeMap(L, scarf), colors: largeColors(L) };
	const colors = smallColors(L, scarf);
	if (size === 'small') return { map: sideMap(FIG, FIG_SIDE[L.hair_style] ?? [], 0, 6), colors };
	const map = sideMap(AV, AV_SIDE[L.hair_style] ?? [], 1, 10);
	if (L.hair_style === 3) {
		// 양갈래: 끝이 바깥으로 1칸(42px에서 단발과 헷갈려 더함)
		const g = map.map((r) => r.split(''));
		for (const y of [8, 9]) {
			g[y]![0] = 'A';
			g[y]![11] = 'A';
		}
		return { map: g.map((r) => r.join('')), colors };
	}
	return { map, colors };
}

/** 그림 둘레 한 칸에 테두리 글자 'K'를 붙인 지도(시안 outline). 크기는 가로·세로 2칸씩 늘어난다 */
export function withOutline(map: readonly string[]): string[] {
	const h = map.length;
	const w = map[0]?.length ?? 0;
	const at = (x: number, y: number) => {
		const c = map[y]?.[x];
		return c !== undefined && c !== '.';
	};
	const out: string[] = [];
	for (let y = -1; y <= h; y++) {
		let row = '';
		for (let x = -1; x <= w; x++) {
			if (at(x, y)) row += map[y]![x];
			else row += at(x, y + 1) || at(x, y - 1) || at(x + 1, y) || at(x - 1, y) ? 'K' : '.';
		}
		out.push(row);
	}
	return out;
}

/** 그릴 칸 목록(테두리 포함). 같은 색이 가로로 이어지면 한 칸으로 묶는다 */
export function artRuns(art: PersonArt): { x: number; y: number; w: number; color: string }[] {
	const map = withOutline(art.map);
	const out: { x: number; y: number; w: number; color: string }[] = [];
	map.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			const color = art.colors[row[x]!] ?? (row[x] === 'K' ? PERSON_OUTLINE : '');
			if (!color) {
				x += 1;
				continue;
			}
			let w = 1;
			while (x + w < row.length && (art.colors[row[x + w]!] ?? (row[x + w] === 'K' ? PERSON_OUTLINE : '')) === color) w += 1;
			out.push({ x, y, w, color });
			x += w;
		}
	});
	return out;
}
