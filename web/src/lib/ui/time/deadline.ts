// 남은 시간(web-client-parts.md 4-1·4-2). 기능을 모른다.
// 시작점은 만든 순간의 performance.now()(단조 시계)다. 벽시계(Date.now)는 쓰지 않는다.
// 길이는 서버가 준다(expires_in, resend_after, Retry-After). 화면은 숫자를 고정해 두지 않는다.

export interface Deadline {
	/** ceil(길이 − 지난 초), 0 아래면 0. */
	remainingSec(): number;
	/** 남은 밀리초(0 이상). 다시 그릴 때를 맞추는 데 쓴다. */
	remainingMs(): number;
	expired(): boolean;
	/** 끝나면 한 번 부른다. 이미 끝났으면 바로 부른다. 돌려준 함수를 부르면 그만 받는다. */
	onExpire(cb: () => void): () => void;
	/** 타이머와 visibilitychange 듣기를 멈춘다(화면을 떠날 때). */
	stop(): void;
}

export function startDeadline(durationSec: number): Deadline {
	const start = performance.now();
	const totalMs = Math.max(0, durationSec) * 1000;
	const listeners = new Set<() => void>();
	let fired = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const remainingMs = () => Math.max(0, totalMs - (performance.now() - start));
	const remainingSec = () => Math.max(0, Math.ceil(remainingMs() / 1000));
	const expired = () => remainingMs() <= 0;

	function stop() {
		if (timer !== undefined) clearTimeout(timer);
		timer = undefined;
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
	}

	function check() {
		if (fired) return;
		if (expired()) {
			fired = true;
			stop();
			for (const cb of [...listeners]) cb();
			return;
		}
		if (timer !== undefined) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = undefined;
			check();
		}, Math.ceil(remainingMs()));
	}

	// 숨은 동안 타이머가 멈출 수 있다. 다시 보이면 바로 다시 계산한다(4-2).
	function onVisible() {
		if (document.visibilityState === 'visible') check();
	}

	if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
	check();

	return {
		remainingSec,
		remainingMs,
		expired,
		onExpire(cb) {
			if (fired) {
				cb();
				return () => {};
			}
			listeners.add(cb);
			return () => void listeners.delete(cb);
		},
		stop
	};
}
