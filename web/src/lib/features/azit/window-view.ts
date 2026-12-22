// 아지트 방 창밖(#714 F3, flows 11 "아지트 방 F2·F3·F4"): 보는 기기의 지역 시각·지역 월로 하늘과 눈을 정한다.
// 서버 값도 저장도 없다. 남의 방도 보는 사람의 기기 시계다. 그림은 `room-art.ts`, 움직임은 `Room.svelte`가 맡는다.

export type WindowTime = 'dawn' | 'day' | 'dusk' | 'night';
export type WindowSnow = 'falls' | 'sometimes' | 'none';
export type WindowView = { time: WindowTime; snow: WindowSnow };

/** 새벽 5–8시, 낮 8–16시, 노을 16–19시, 밤 19–5시. 경계 시각은 뒤 칸에 든다(8:00은 낮) */
export function timeOfDay(hour: number): WindowTime {
	if (hour >= 5 && hour < 8) return 'dawn';
	if (hour >= 8 && hour < 16) return 'day';
	if (hour >= 16 && hour < 19) return 'dusk';
	return 'night';
}

/** 12·1·2월 내림, 3월 가끔, 4–11월 없음. month는 0–11(Date#getMonth) */
export function snowOfMonth(month: number): WindowSnow {
	if (month === 11 || month === 0 || month === 1) return 'falls';
	if (month === 2) return 'sometimes';
	return 'none';
}

export function windowView(at: Date): WindowView {
	return { time: timeOfDay(at.getHours()), snow: snowOfMonth(at.getMonth()) };
}

/** 창이 바뀔 수 있는 다음 때: 지역 시각 0·5·8·16·19시 정각. 월은 0시에 바뀐다 */
const CHANGE_HOURS = [0, 5, 8, 16, 19] as const;
export function nextWindowChange(at: Date): Date {
	for (const h of CHANGE_HOURS) {
		const next = new Date(at.getFullYear(), at.getMonth(), at.getDate(), h, 0, 0, 0);
		if (next.getTime() > at.getTime()) return next;
	}
	return new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1, 0, 0, 0, 0);
}

/** 눈 한 알: 창 안 가로 위치 0–1, 떨어지는 속도(창 높이/초), 시작 위치, 크기(그림 칸) */
export type Flake = { x: number; speed: number; phase: number; size: 1 | 2 };

const FLAKE_COUNT = 14;
/** 눈송이 값은 고정이다(난수 없음): 방을 열 때마다 같은 눈이 같은 박자로 내린다 */
export const FLAKES: readonly Flake[] = Array.from({ length: FLAKE_COUNT }, (_v, k) => ({
	x: ((k * 0.381966) % 1) * 0.92 + 0.04,
	speed: 0.16 + ((k * 7) % 5) * 0.035,
	phase: (k * 0.618034) % 1,
	size: (k % 3 === 0 ? 2 : 1) as 1 | 2
}));

/** 눈 한 알의 자리(창 안 0–1): 시간 t(ms)에 위에서 아래로 내려오며 좌우로 살짝 흔들린다 */
export function flakeAt(f: Flake, t: number): { x: number; y: number } {
	const y = (f.phase + (f.speed * t) / 1000) % 1;
	const sway = Math.sin((t / 1000) * 1.3 + f.phase * 6.28) * 0.025;
	return { x: Math.min(0.97, Math.max(0.03, f.x + sway)), y };
}

/** 3월 "가끔": 60초 중 앞 20초만 내린다. t는 방이 보인 뒤 ms */
export const SOMETIMES_CYCLE_MS = 60_000;
export const SOMETIMES_ON_MS = 20_000;
export function snowFalling(snow: WindowSnow, t: number): boolean {
	if (snow === 'none') return false;
	if (snow === 'falls') return true;
	return t % SOMETIMES_CYCLE_MS < SOMETIMES_ON_MS;
}
