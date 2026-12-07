// 움직임 줄이기(web-client-scene.md 1-4, web-client-ui.md 5절). matchMedia는 받아서 쓴다(테스트에서 가짜를 넣는다).

/** matchMedia와 같은 모양에서 쓰는 부분만 */
export type MatchMediaLike = (query: string) => { readonly matches: boolean };

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** 사용자가 움직임 줄이기를 켰는가. 켰으면 연출은 마지막 장면만, 반짝임·진동 없음 */
export function prefersReducedMotion(matchMedia: MatchMediaLike): boolean {
	return matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** 반짝임 한 박자(ms). 별이 이 간격으로 바뀐다 */
export const TWINKLE_MS = 700;

/** 지난 시간 → 반짝임 박자 번호. 움직임 줄이기면 늘 0(정지 장면) */
export function twinkleBeat(time: number, reducedMotion: boolean): number {
	return reducedMotion ? 0 : Math.floor(Math.max(0, time) / TWINKLE_MS);
}
