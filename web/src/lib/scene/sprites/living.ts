// 살아 있는 마당의 칸 그림(#714 1단계): 토끼, 눈싸움 아이 둘. 칸 하나 = `UNIT`(3px). 모두 오른쪽을 본다(왼쪽은 뒤집어 그린다).
// '.'은 비움. 글자는 아래 색 표를 따른다. 그림 크기: 토끼 9×7칸, 아이 8×11칸(`motion/living-yard.ts`의 RABBIT·KID와 같다).
import type { LivingArt } from '../motion/living-yard';

export type LivingGrid = readonly string[];

const COMMON: Record<string, string> = {
	w: '#F7F4EE',
	g: '#C9CFEA',
	p: '#F3A6B8',
	k: '#1B1530',
	s: '#F3CBA0',
	b: '#2E2A5C'
};

/** 그림마다 달라지는 색: h 모자, c 겉옷(팔) */
const PALETTE: Record<LivingArt, Record<string, string>> = {
	// 마당 바닥이 하얀 눈밭이라 토끼는 눈과 다른 밤색이다
	rabbit: { ...COMMON, w: '#B8916A', g: '#7A5A3C' },
	kid_a: { ...COMMON, h: '#D13A3A', c: '#D13A3A' },
	kid_b: { ...COMMON, h: '#3A74D1', c: '#3A74D1' }
};

export const RABBIT_SIT: LivingGrid = [
	'.....w.w.',
	'.....wpw.',
	'....wwwww',
	'....wwkwp',
	'.wwwwwwww',
	'wwwwwwwww',
	'.gwwwwwg.'
];

export const RABBIT_HOP: LivingGrid = [
	'......w.w',
	'......wpw',
	'....wwwww',
	'....wwkwp',
	'.wwwwwwww',
	'wwwwwww.w',
	'g.......g'
];

const KID_IDLE: LivingGrid = [
	'...ww...',
	'..hhhh..',
	'.hhhhhh.',
	'.ssssss.',
	'.sksskss',
	'..ssss..',
	'.cccccc.',
	'cccccccc',
	'c.cccc.c',
	'..bb.bb.',
	'.bbb.bbb'
];

/** 팔을 뒤로 들어 올린다(왼쪽 위) */
const KID_WIND: LivingGrid = [
	'...ww...',
	'..hhhh..',
	'.hhhhhh.',
	'.ssssss.',
	'.sksskss',
	'c.ssss..',
	'.cccccc.',
	'ccccccc.',
	'c.cccc.c',
	'..bb.bb.',
	'.bbb.bbb'
];

/** 팔을 앞(오른쪽)으로 뻗는다 */
const KID_THROW: LivingGrid = [
	'...ww...',
	'..hhhh..',
	'.hhhhhh.',
	'.ssssss.',
	'.sksskss',
	'..ssss.c',
	'.cccccc.',
	'cccccccc',
	'c.cccc.c',
	'..bb.bb.',
	'.bbb.bbb'
];

export const LIVING_GRIDS: Record<LivingArt, Record<string, LivingGrid>> = {
	rabbit: { sit: RABBIT_SIT, hop: RABBIT_HOP },
	kid_a: { idle: KID_IDLE, wind: KID_WIND, throw: KID_THROW },
	kid_b: { idle: KID_IDLE, wind: KID_WIND, throw: KID_THROW }
};

export function livingColor(art: LivingArt, ch: string): string | undefined {
	return PALETTE[art][ch];
}
