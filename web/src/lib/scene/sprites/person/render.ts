// 사람 아이콘 그림(web-client-scene.md 3-2). 칸 격자를 돌려준다. 무작위·시각·기기 값을 쓰지 않는다(같은 아이콘 = 같은 격자).
// 픽셀은 design/current/person-icon-parts.html의 lookMap·lookPal(큰 그림), FIG·AV + figPalOf·figSide·avSide(작은 그림)를 옮겼다.
// 테두리 한 칸(#141414)을 둘레에 붙인다(outline). 그래서 격자는 큰 그림 20×22, 작은 그림 9×13, 얼굴 14×14칸이다.
import { Grid } from '../grid';
import {
	CLOTH,
	HAIR,
	PERSON_CREAM,
	PERSON_EYE,
	PERSON_GLASS,
	PERSON_INK,
	PERSON_LEG,
	SKIN,
	toPersonIcon,
	type PersonIcon
} from './parts';

/** large: 닉네임 짓기·아지트(18×20), small: 눈길 FIG(7×11), face: 목록·트리 얼굴 장식 AV(12×12). 크기는 테두리 전 */
export type PersonSize = 'large' | 'small' | 'face';

export type PersonOptions = {
	/** 목도리를 두르는가(옷차림 층, 시즌 테마가 정한다). 크리스마스 = 두름. 기본 true */
	scarf?: boolean;
};

export const PERSON_SIZES: Readonly<Record<PersonSize, { w: number; h: number }>> = {
	large: { w: 18, h: 20 },
	small: { w: 7, h: 11 },
	face: { w: 12, h: 12 }
};

/** 작은 사람(proto FIG 7×11) */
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

/** 얼굴(proto AV 12×12) */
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

/** 작은 그림 머리 실루엣(12-06 대표, person-icon-parts.md 4절): 머리 모양별 줄 */
const FIG_SIDE: readonly (readonly number[])[] = [[], [3, 4, 5, 6], [3, 4], [5, 6]];
const AV_SIDE: readonly (readonly number[])[] = [[], [4, 5, 6, 7, 8, 9], [4, 5, 6], [7, 8, 9]];

const cloth = (i: number) => CLOTH[i]?.[0] ?? PERSON_CREAM;
const hair = (i: number) => HAIR[i]?.[0] ?? PERSON_INK;
const skin = (i: number) => SKIN[i] ?? SKIN[0] ?? ['#F7DCC4', '#F2A7A0'];

/** 큰 그림 글자 지도(lookMap) */
function largeMap(L: PersonIcon, scarf: boolean): string[] {
	const W = 18;
	const H = 20;
	const g: string[][] = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
	const p = (x: number, y: number, c: string) => {
		const row = g[y];
		if (row && x >= 0 && x < W) row[x] = c;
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
	if (scarf) {
		hl(4, 13, 10, 'F');
		hl(4, 13, 11, 'F');
		for (let y = 12; y <= 14; y++) hl(10, 11, y, 'F');
	} else {
		// 나중 시즌용: 목도리 칸을 옷으로, 목 4칸만 피부(person-icon-parts.md 1절 "옷차림 층")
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

/** 큰 그림 색(lookPal) */
function largeColors(L: PersonIcon): Record<string, string> {
	const [s, c] = skin(L.skin);
	return {
		W: PERSON_CREAM,
		T: cloth(L.headwear_color),
		Q: cloth(L.accessory_color),
		b: PERSON_CREAM,
		A: hair(L.hair_color),
		S: s,
		C: c,
		E: PERSON_EYE,
		G: PERSON_GLASS,
		F: cloth(L.scarf_color),
		O: cloth(L.outfit_color),
		L: PERSON_LEG
	};
}

/** 작은 그림·얼굴 색(figPalOf + 실루엣 A). 귀마개·리본은 같은 띠, 머리 모양·장신구는 실루엣 말고는 안 보인다 */
function smallColors(L: PersonIcon, scarf: boolean): Record<string, string> {
	const hw = L.headwear;
	const hc = hair(L.hair_color);
	const tc = cloth(L.headwear_color);
	const hat = hw === 1 || hw === 3;
	const [s, c] = skin(L.skin);
	return {
		W: hw === 1 ? PERSON_CREAM : hc,
		H: hat ? tc : hc,
		j: hat ? tc : hc,
		h: hw === 1 ? PERSON_CREAM : hw === 2 || hw === 4 ? tc : hc,
		S: s,
		C: c,
		F: cloth(scarf ? L.scarf_color : L.outfit_color),
		O: cloth(L.outfit_color),
		E: PERSON_EYE,
		A: hc
	};
}

function withSide(base: readonly string[], rows: readonly number[], x0: number, x1: number): string[] {
	const g = base.map((r) => r.split(''));
	for (const y of rows) {
		const row = g[y];
		if (!row) continue;
		row[x0] = 'A';
		row[x1] = 'A';
	}
	return g.map((r) => r.join(''));
}

/** 그림의 글자 지도와 색(테두리 전). 그리는 쪽이 격자나 캔버스에 옮긴다 */
export function personSprite(
	raw: PersonIcon,
	size: PersonSize,
	options: PersonOptions = {}
): { map: string[]; colors: Record<string, string> } {
	const L = toPersonIcon(raw);
	const scarf = options.scarf ?? true;
	if (size === 'large') return { map: largeMap(L, scarf), colors: largeColors(L) };
	const colors = smallColors(L, scarf);
	if (size === 'small') return { map: withSide(FIG, FIG_SIDE[L.hair_style] ?? [], 0, 6), colors };
	const map = withSide(AV, AV_SIDE[L.hair_style] ?? [], 1, 10);
	if (L.hair_style === 3) {
		// 양갈래 끝이 바깥으로 1칸(AV만, 42px에서 단발과 헷갈려 더함)
		for (const y of [8, 9]) map[y] = `A${map[y]?.slice(1, 11) ?? ''}A`;
	}
	return { map, colors };
}

/** 사람 아이콘 격자: 테두리 한 칸을 붙인 (w + 2) × (h + 2)칸. 빈 칸은 '' */
export function renderPerson(icon: PersonIcon, size: PersonSize, options: PersonOptions = {}): Grid {
	const { w, h } = PERSON_SIZES[size];
	const { map, colors } = personSprite(icon, size, options);
	const g = new Grid(w + 2, h + 2);
	g.sprite(map, 1, 1, colors, PERSON_INK);
	return g;
}

/**
 * 그려진 칸이 차지하는 가로 범위(테두리 칸 포함, 격자 왼쪽 끝에서 센다). 그림은 머리 모양마다 좌우가 조금 다르다
 * (작은 그림은 머리 옆칸이 없으면 오른쪽 끝 칸이 빈다). 사람 아래·옆에 무엇을 맞춰 그릴 때 이 가운데를 쓴다(#714).
 * 반환: from = 첫 칸, to = 끝 칸 + 1
 */
export function personSpan(icon: PersonIcon, size: PersonSize, options: PersonOptions = {}): { from: number; to: number } {
	const grid = renderPerson(icon, size, options);
	let from = grid.w;
	let to = 0;
	for (let y = 0; y < grid.h; y++) {
		for (let x = 0; x < grid.w; x++) {
			if (grid.get(x, y) === '') continue;
			from = Math.min(from, x);
			to = Math.max(to, x + 1);
		}
	}
	return from >= to ? { from: 0, to: grid.w } : { from, to };
}
