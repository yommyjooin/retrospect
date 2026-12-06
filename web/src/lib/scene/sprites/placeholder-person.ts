// 사람 아이콘이 들어오기 전 임시 그림: 뒷모습 모양(FIG_BACK, flow-01-entry.html) + 한 벌 색.
// 사람 아이콘(web-client-scene.md 3절, sprites/person/)이 들어오면 이 파일을 지운다.
import { OUTLINE, PERSON_SHADOW, PLACEHOLDER_PERSON } from '../palette';
import type { Grid } from './grid';

/** 7×11칸 */
export const FIG_BACK: readonly string[] = [
	'...W...',
	'..HHH..',
	'.HHHHH.',
	'.hjhjh.',
	'.AAAAA.',
	'.AAAAA.',
	'.AAAAA.',
	'FFFFFF.',
	'.OFOOO.',
	'.OOOOO.',
	'.E...E.'
];
export const FIG_W = 7;
export const FIG_H = 11;

/** (x, y) = 그림 왼쪽 위 칸. 발밑 그림자 한 줄 + 테두리 + 몸 */
export function paintPlaceholderPerson(g: Grid, x: number, y: number): void {
	g.rect(x, y + FIG_H, FIG_W, 1, PERSON_SHADOW, 0.7);
	g.sprite(FIG_BACK, x, y, PLACEHOLDER_PERSON, OUTLINE);
}
