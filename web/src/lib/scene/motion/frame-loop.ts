// 움직임의 시계(#714, 대표 12-22 "표준방식으로": 상태를 짐작하는 타이머 대신 `requestAnimationFrame`).
// 그릴 때마다 지난 시간(dt)만 쌓는다: 탭이 숨겨졌다 돌아오거나 멈췄다 이어도 움직임이 그 자리에서 이어진다(dt는 100ms에서 자른다).
// 시작·멈춤은 부르는 쪽이 정한다(보이지 않을 때 멈춤: 탭 숨김은 브라우저가 rAF를 세우고, 시트가 덮거나 멈춤 단추는 부르는 쪽이 stop).

/** 한 번에 쌓는 시간의 상한(ms). 느린 프레임·탭 복귀가 움직임을 건너뛰게 하지 않는다 */
export const MAX_DT_MS = 100;

export type FrameLoop = {
	start(): void;
	stop(): void;
	readonly running: boolean;
};

export function createFrameLoop(step: (dtMs: number) => void): FrameLoop {
	let id = 0;
	let last = -1;
	const tick = (now: number) => {
		id = requestAnimationFrame(tick);
		const dt = last < 0 ? 0 : Math.min(MAX_DT_MS, Math.max(0, now - last));
		last = now;
		step(dt);
	};
	return {
		start() {
			if (id !== 0) return;
			last = -1;
			id = requestAnimationFrame(tick);
		},
		stop() {
			if (id === 0) return;
			cancelAnimationFrame(id);
			id = 0;
		},
		get running() {
			return id !== 0;
		}
	};
}
