// web-client-scene.md 2-5 표와 proto-yard.md의 예시 화면.
import type { SceneInput, ScenePerson, ScreenSize } from './contract';

export type ScaleRow = ScreenSize & { S: number; D: number; note: string };

/** 2-5 표 그대로 */
export const SCALE_TABLE: ScaleRow[] = [
	{ width: 320, height: 568, dpr: 2, S: 4, D: 8, note: 'height-limits-to-4' },
	{ width: 360, height: 740, dpr: 3, S: 5, D: 15, note: '360-dpr3' },
	{ width: 360, height: 740, dpr: 2.625, S: 5, D: 13, note: '360-dpr2.625' },
	{ width: 390, height: 844, dpr: 3, S: 6, D: 18, note: 'proto-base' },
	{ width: 430, height: 932, dpr: 3, S: 6, D: 18, note: '7-needs-434' },
	{ width: 390, height: 844, dpr: 2, S: 6, D: 12, note: '390-dpr2' }
];

/** 표의 화면 + 연출 구도 예시(390×800, proto-yard.md "공개일 연출 구도") */
export const SCREENS: ScreenSize[] = [
	...SCALE_TABLE.map(({ width, height, dpr }) => ({ width, height, dpr })),
	{ width: 390, height: 800, dpr: 3 }
];

export const screenId = (s: ScreenSize) => `${s.width}x${s.height}-dpr${s.dpr}`;

export function waitingPerson(seat: number, extra: Partial<ScenePerson> = {}): ScenePerson {
	return { seat, isMe: false, state: 'waiting', ...extra };
}

export function beforeReveal(people: ScenePerson[] = []): SceneInput {
	return { people, colorTheme: 'night', phase: 'before_reveal' };
}

/** 공개 전 10명(닉네임 있는 사람, 나 하나, 뒷모습 둘) */
export const TEN_PEOPLE: ScenePerson[] = [
	waitingPerson(0, { nickname: '귤껍질' }),
	waitingPerson(1, { nickname: '눈오리' }),
	waitingPerson(2, { nickname: '털실', isMe: true }),
	waitingPerson(3, { nickname: '단팥' }),
	waitingPerson(4),
	waitingPerson(5, { nickname: '도토리' }),
	waitingPerson(6, { nickname: '모과' }),
	waitingPerson(7),
	waitingPerson(8, { nickname: '몽글' }),
	waitingPerson(9, { nickname: '솔방울' })
];
