// 시트를 놓았을 때 어디로 갈지 고른다(web-client-parts.md 1-2·1-3 "놓기"). 순수 함수, 기능을 모른다.

export type SheetSize = 'base' | 'full';
/** shallow routing의 page.state.sheet(web-client-parts.md 1-2). */
export type SheetState = { id: string; size: SheetSize };

export type SettleInput = {
	/** 끌기를 시작했을 때 높이. */
	start: SheetSize;
	/** 놓은 순간 시트 위끝(시트가 놓이는 곳 기준, px). */
	topPx: number;
	/** 기본 높이의 위끝(px). */
	baseTopPx: number;
	/** 시트가 놓이는 곳의 높이(px). */
	hostHeightPx: number;
	/** 놓기 직전 속도. 화면 아래쪽(+y)이 양수다. 멈췄다 놓으면 0이 되게 Sheet가 센다. */
	velocityPxPerMs: number;
	/** 누른 곳에서 움직인 거리(절댓값, px). */
	movedPx: number;
};
export type SettleResult = SheetSize | 'closed' | 'tap';

/** 이만큼 안 움직이면 누름이다(이하 포함). */
export const TAP_PX = 6;
/** 이 속도를 넘으면 튕김이다(같으면 튕김이 아니다). */
export const FLICK_PX_PER_MS = 0.5;
/** 천천히 놓았을 때 기본 위끝 아래로 (놓이는 곳 높이 − 기본 위끝)의 이 비율을 넘으면 닫힌다. */
export const CLOSE_RATIO = 0.25;

export function settle(input: SettleInput): SettleResult {
	const { start, topPx, baseTopPx, hostHeightPx, velocityPxPerMs, movedPx } = input;
	if (movedPx <= TAP_PX) return 'tap';

	// 튕김: 방향으로 한 단계만.
	if (velocityPxPerMs > FLICK_PX_PER_MS) return start === 'full' ? 'base' : 'closed';
	if (velocityPxPerMs < -FLICK_PX_PER_MS) return 'full';

	// 천천히 놓음: 위치로 고른다.
	const closeLine = baseTopPx + (hostHeightPx - baseTopPx) * CLOSE_RATIO;
	if (topPx > closeLine) return 'closed';
	if (topPx < baseTopPx / 2) return 'full';
	return 'base';
}
