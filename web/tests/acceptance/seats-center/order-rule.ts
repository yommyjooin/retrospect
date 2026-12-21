// 공개 전 마당에서 사람이 자리에 들어가는 차례(이슈 #678, PM 기본값). 구현을 보지 않고 이슈 문장을 옮긴 기준 모델이다.
// - 자리 0–9의 칸 위치는 그대로다(web-client-scene.md 4-3, 이 폴더는 칸을 다시 정하지 않는다).
// - 바뀌는 것: 사람 → 자리 차례. 앞줄은 가운데에서 바깥으로 번갈아, 가운데가 둘이면 왼쪽 먼저.
//   nF = 8: 3,4,2,5,1,6,0,7 / nF = 7: 3,2,4,1,5,0,6 / nF = 6: 2,3,1,4,0,5.
// - 앞줄이 다 차면 뒷줄 안쪽(B1·B2, 그 폭에서 쓰일 때) → 바깥(B0·B3). 한 쌍 안에서는 왼쪽 먼저(모호점 1, README).
//   자리 번호로: B1 = 6(6+4), B2 = 7(7+3·6+4), B0 = 8, B3 = 9.

/** 앞줄 자리 수 nF = min(8, max(6, floor(W / 48)))(web-client-scene.md 4-3) */
export const frontCount = (width: number): number => Math.min(8, Math.max(6, Math.floor(width / 48)));

/** 이슈 본문의 앞줄 차례를 그대로 적은 표 */
export const FRONT_ORDER: Readonly<Record<6 | 7 | 8, readonly number[]>> = {
	8: [3, 4, 2, 5, 1, 6, 0, 7],
	7: [3, 2, 4, 1, 5, 0, 6],
	6: [2, 3, 1, 4, 0, 5]
};

/** 뒷줄 차례: 안쪽(쓰일 때) 왼쪽·오른쪽, 그다음 바깥 왼쪽·오른쪽 */
export const BACK_ORDER: Readonly<Record<6 | 7 | 8, readonly number[]>> = {
	8: [8, 9],
	7: [7, 8, 9],
	6: [6, 7, 8, 9]
};

/** 폭 W에서 1번째 … 10번째 사람이 서는 자리 */
export function fillOrder(width: number): number[] {
	const nF = frontCount(width) as 6 | 7 | 8;
	return [...FRONT_ORDER[nF], ...BACK_ORDER[nF]];
}

/** 뒷줄 자리를 왼쪽 칸부터 늘어놓은 것(B0, B1, B2, B3 중 그 폭에서 쓰는 칸) */
export function backSeatsLeftToRight(width: number): number[] {
	const nF = frontCount(width);
	if (nF === 8) return [8, 9];
	if (nF === 7) return [8, 7, 9];
	return [8, 6, 7, 9];
}
