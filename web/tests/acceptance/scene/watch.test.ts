// web-client-scene.md 2-3(크기가 바뀔 때): ResizeObserver가 장면 상자를 보고, 바뀌면 다음 requestAnimationFrame에서
// S·D·T를 다시 계산한다. devicePixelRatio가 바뀌면 matchMedia('(resolution: …dppx)')의 change로 다시 계산한다.
// 브라우저 API는 env로 넣는다(가짜 시계·가짜 관찰자).
import { beforeAll, describe, expect, it } from 'vitest';
import type {
	MediaQueryLike,
	ResizeEntryLike,
	SceneBoxLike,
	SceneGeom,
	WatchApi,
	WatchEnv
} from './contract';
import { loadWatch } from './load';

let watch: WatchApi;
beforeAll(async () => {
	watch = await loadWatch();
});

class FakeBox implements SceneBoxLike {
	constructor(
		public clientWidth: number,
		public clientHeight: number
	) {}
	getBoundingClientRect() {
		return { width: this.clientWidth, height: this.clientHeight, left: 0, top: 0 };
	}
}

function fakeEnv(startDpr: number) {
	let dpr = startDpr;
	let nextId = 1;
	const frames = new Map<number, (t: number) => void>();
	const observers: { cb: (e: ResizeEntryLike[]) => void; targets: Set<unknown>; live: boolean }[] = [];
	const queries: { media: string; listeners: Set<() => void> }[] = [];

	const env: WatchEnv = {
		ResizeObserver: class {
			private o: (typeof observers)[number];
			constructor(cb: (e: ResizeEntryLike[]) => void) {
				this.o = { cb, targets: new Set(), live: true };
				observers.push(this.o);
			}
			observe(t: unknown) {
				this.o.targets.add(t);
			}
			unobserve(t: unknown) {
				this.o.targets.delete(t);
			}
			disconnect() {
				this.o.targets.clear();
				this.o.live = false;
			}
		},
		requestAnimationFrame(cb) {
			const id = nextId++;
			frames.set(id, cb);
			return id;
		},
		cancelAnimationFrame(id) {
			frames.delete(id);
		},
		matchMedia(media) {
			const q = { media, listeners: new Set<() => void>() };
			queries.push(q);
			const mql: MediaQueryLike = {
				get matches() {
					const m = /resolution:\s*([\d.]+)dppx/.exec(media);
					return m ? Number(m[1]) === dpr : false;
				},
				media,
				addEventListener: (_t, l) => q.listeners.add(l),
				removeEventListener: (_t, l) => q.listeners.delete(l)
			};
			return mql;
		},
		devicePixelRatio: () => dpr
	};

	return {
		env,
		/** 대기 중인 프레임을 모두 돌린다(그 안에서 새로 잡은 프레임은 다음 번) */
		flushFrames(time = 16) {
			const now = [...frames.entries()];
			frames.clear();
			for (const [, cb] of now) cb(time);
		},
		pendingFrames: () => frames.size,
		resize(box: FakeBox, width: number, height: number) {
			box.clientWidth = width;
			box.clientHeight = height;
			const size = [{ inlineSize: width, blockSize: height }];
			for (const o of observers) {
				if (!o.live || !o.targets.has(box)) continue;
				o.cb([
					{
						target: box,
						contentRect: { width, height },
						contentBoxSize: size,
						borderBoxSize: size
					}
				]);
			}
		},
		/** 브라우저처럼 matches 값이 바뀐 질의에만 change를 보낸다 */
		changeDpr(next: number) {
			const matchesAt = (media: string, at: number) => {
				const m = /resolution:\s*([\d.]+)dppx/.exec(media);
				return m ? Number(m[1]) === at : false;
			};
			const listeners = queries
				.filter((q) => matchesAt(q.media, dpr) !== matchesAt(q.media, next))
				.flatMap((q) => [...q.listeners]);
			dpr = next;
			for (const l of listeners) l();
		},
		liveObservers: () => observers.filter((o) => o.live && o.targets.size > 0).length,
		resolutionListeners: () =>
			queries.filter((q) => q.media.includes('resolution')).reduce((n, q) => n + q.listeners.size, 0)
	};
}

function start(width: number, height: number, dpr: number) {
	const f = fakeEnv(dpr);
	const box = new FakeBox(width, height);
	const seen: SceneGeom[] = [];
	const stop = watch.watchSceneSize(box, (g) => seen.push(g), f.env);
	f.flushFrames();
	return { f, box, seen, stop };
}

const last = (seen: SceneGeom[]) => seen[seen.length - 1];

describe('watchSceneSize', () => {
	it('gives_a_first_geom_for_the_starting_size_by_the_first_frame', () => {
		const { seen } = start(390, 844, 3);
		expect(seen.length).toBeGreaterThanOrEqual(1);
		expect(last(seen)?.S).toBe(6);
		expect(last(seen)?.D).toBe(18);
		expect(last(seen)?.width).toBe(390);
	});

	it('watches_the_scene_box_with_a_resize_observer', () => {
		const { f } = start(390, 844, 3);
		expect(f.liveObservers()).toBe(1);
	});

	it('recomputes_on_the_next_animation_frame_not_inside_the_resize_callback', () => {
		const { f, box, seen } = start(390, 844, 2);
		const before = seen.length;
		f.resize(box, 300, 900);
		expect(seen.length).toBe(before);
		expect(f.pendingFrames()).toBeGreaterThanOrEqual(1);
		f.flushFrames();
		expect(seen.length).toBe(before + 1);
		expect(last(seen)?.S).toBe(4);
		expect(last(seen)?.width).toBe(300);
	});

	it('several_resizes_in_one_frame_give_one_recompute_with_the_last_size', () => {
		const { f, box, seen } = start(390, 844, 2);
		const before = seen.length;
		f.resize(box, 360, 900);
		f.resize(box, 320, 900);
		f.resize(box, 300, 900);
		f.flushFrames();
		expect(seen.length).toBe(before + 1);
		expect(last(seen)?.width).toBe(300);
	});

	it('device_pixel_ratio_change_recomputes_D_and_keeps_listening_for_the_next_change', () => {
		const { f, seen } = start(390, 844, 2);
		expect(last(seen)?.D).toBe(12);
		f.changeDpr(3);
		f.flushFrames();
		expect(last(seen)?.dpr).toBe(3);
		expect(last(seen)?.D).toBe(18);
		f.changeDpr(2.625);
		f.flushFrames();
		expect(last(seen)?.dpr).toBe(2.625);
		expect(last(seen)?.D).toBe(16); // round(6 × 2.625 = 15.75)
	});

	it('stop_disconnects_and_ignores_later_changes', () => {
		const { f, box, seen, stop } = start(390, 844, 2);
		const count = seen.length;
		f.resize(box, 300, 900); // 프레임을 기다리는 중에 멈춘다
		stop();
		f.flushFrames();
		f.resize(box, 320, 900);
		f.changeDpr(3);
		f.flushFrames();
		expect(seen.length).toBe(count);
		expect(f.liveObservers()).toBe(0);
		expect(f.resolutionListeners()).toBe(0);
	});
});
