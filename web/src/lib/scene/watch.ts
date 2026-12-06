// 크기가 바뀔 때(web-client-scene.md 2-3). ResizeObserver가 장면 상자를 보고, 바뀌면 다음 프레임에 구도를 다시 계산한다.
// devicePixelRatio가 바뀌면 matchMedia('(resolution: …dppx)')의 change로 다시 계산한다.
// 브라우저 API는 env로 받는다(테스트는 가짜 시계·가짜 관찰자를 넣는다).
import { sceneGeom } from './layout/index';
import type { SceneGeom } from './types';

type MediaQueryLike = {
	readonly matches: boolean;
	readonly media: string;
	addEventListener(type: 'change', listener: () => void): void;
	removeEventListener(type: 'change', listener: () => void): void;
};

type ResizeObserverLike = {
	observe(target: never): void;
	disconnect(): void;
};

export type WatchEnv = {
	ResizeObserver: new (cb: () => void) => ResizeObserverLike;
	requestAnimationFrame(cb: (time: number) => void): number;
	cancelAnimationFrame(id: number): void;
	matchMedia(query: string): MediaQueryLike;
	devicePixelRatio(): number;
};

/** 장면 상자. clientWidth·clientHeight(레이아웃 크기)를 쓴다. visualViewport는 보지 않는다(키보드가 장면을 바꾸지 않게) */
export type SceneBoxLike = {
	readonly clientWidth: number;
	readonly clientHeight: number;
};

/** 브라우저의 실제 API로 env를 만든다 */
export function browserWatchEnv(win: Window & typeof globalThis): WatchEnv {
	return {
		ResizeObserver: win.ResizeObserver,
		requestAnimationFrame: (cb) => win.requestAnimationFrame(cb),
		cancelAnimationFrame: (id) => win.cancelAnimationFrame(id),
		matchMedia: (q) => win.matchMedia(q),
		devicePixelRatio: () => win.devicePixelRatio || 1
	};
}

/**
 * 시작하면 바로(프레임을 기다리지 않고) 지금 크기의 구도를 준다. 첫 화면에 누르는 곳이 함께 나오게(web-client-scene.md 2-3).
 * 그 뒤 크기·dpr이 바뀌면 다음 프레임에 한 번 준다
 * (한 프레임 안에 여러 번 바뀌어도 마지막 크기로 한 번). 돌려준 함수가 멈춘다.
 */
export function watchSceneSize(
	box: SceneBoxLike,
	onGeom: (geom: SceneGeom) => void,
	env: WatchEnv
): () => void {
	let stopped = false;
	let frame: number | null = null;
	let media: MediaQueryLike | null = null;

	const compute = () => {
		frame = null;
		if (stopped) return;
		onGeom(
			sceneGeom({ width: box.clientWidth, height: box.clientHeight, dpr: env.devicePixelRatio() })
		);
	};
	const schedule = () => {
		if (stopped || frame !== null) return;
		frame = env.requestAnimationFrame(compute);
	};
	const onDprChange = () => {
		if (stopped) return;
		listenDpr();
		schedule();
	};
	function listenDpr() {
		media?.removeEventListener('change', onDprChange);
		media = env.matchMedia(`(resolution: ${env.devicePixelRatio()}dppx)`);
		media.addEventListener('change', onDprChange);
	}

	const observer = new env.ResizeObserver(schedule);
	observer.observe(box as never);
	listenDpr();
	compute();

	return () => {
		stopped = true;
		if (frame !== null) env.cancelAnimationFrame(frame);
		frame = null;
		observer.disconnect();
		media?.removeEventListener('change', onDprChange);
		media = null;
	};
}
