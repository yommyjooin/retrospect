// 눈길 위 사람 그리기(web-client-scene.md 3-2·3-3, 4-3). 공개 전 자리마다 작은 그림 하나.
// - 아이콘이 있는 사람(함께한 사람): 작은 그림(FIG + 머리 양옆 실루엣). 안경은 그리지 않는다.
// - 아이콘이 없는 사람(로그인 전·남기기 전에 보이는 뒷모습): FIG_BACK + 자리마다 무작위 색(backColors).
import { OUTLINE, PERSON_SHADOW } from '../palette';
import { seeded, type Grid } from './grid';
import { personSprite, randomBackColors, renderBack, type BackColors, type PersonIcon } from './person/index';

export const FIG_W = 7;
export const FIG_H = 11;

/** 뒷모습 색 고르기: 씨앗과 자리로 정한다(같은 씨앗이면 같은 그림). 씨앗은 장면을 띄울 때 한 번 뽑는다(Scene.svelte) */
export function backColorsFor(seed: number, seat: number): BackColors {
	const s = (Math.abs(Math.floor(seed)) % 2_147_483_000) + 1 + seat * 7_919;
	const rnd = seeded(s);
	rnd();
	return randomBackColors(rnd);
}

/** (x, y) = 그림 왼쪽 위 칸. 발밑 그림자 한 줄 + 테두리 + 몸 */
export function paintWaitingPerson(g: Grid, x: number, y: number, icon: PersonIcon | undefined, back: BackColors): void {
	g.rect(x, y + FIG_H, FIG_W, 1, PERSON_SHADOW, 0.7);
	if (icon) {
		const art = personSprite(icon, 'small');
		g.sprite(art.map, x, y, art.colors, OUTLINE);
		return;
	}
	const art = renderBack(back);
	g.sprite(art.map, x, y, art.colors, OUTLINE);
}
