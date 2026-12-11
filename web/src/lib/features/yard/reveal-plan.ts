// 공개일 연출의 단계·시간·움직임 계산(#282, docs/design/reveal-spec.md 1·2절, design/current/flow-03-reveal.html openReveal).
// 화면 없는 순수 함수만. 시간은 부르는 쪽이 페이지 시계(performance.now)로 센 dt를 넘긴다. animationend·transitionend로 단계를 넘기지 않는다.
// 모든 시간은 ms(밖으로 나가는 값)이고, 움직임 계산은 초(시안 단위)를 쓴다.

/** 시안 seeded: 씨앗을 주면 늘 같은 수열(장면 엔진의 것과 같은 식) */
function seeded(seed: number): () => number {
	let s = seed;
	return () => {
		s = (s * 16807) % 2147483647;
		return s / 2147483647;
	};
}

export type PhaseName = 'walk' | 'dark' | 'lights' | 'ask' | 'mine' | 'fly' | 'star';
/** ms가 null이면 4단계 안내: 탭이나 ASK_MS 중 먼저 오는 쪽이 끝낸다 */
export type Phase = { readonly name: PhaseName; readonly ms: number | null };

/** 4단계 무반응 5.0초(reveal-spec 2절) */
export const ASK_MS = 5000;
/** 1단계 최대(reveal-spec 1절) */
export const WALK_MAX_MS = 3200;
/** 걸음 칸/초 */
export const WALK_SPEED = 34;

/**
 * 단계 목록. 걸어올 사람이 없으면(공개 전 참여 0명) 어두워짐 → 별·눈가루뿐이다(총 약 2초).
 * 내 사람이 없으면 4·5단계가 없다. walkMs는 walkPlan이 준 값.
 */
export function phasesFor(o: { people: number; hasMe: boolean; walkMs: number }): Phase[] {
	if (o.people === 0)
		return [
			{ name: 'dark', ms: 600 },
			{ name: 'star', ms: 1400 }
		];
	return [
		...(o.walkMs > 0 ? [{ name: 'walk', ms: o.walkMs } as const] : []),
		{ name: 'dark', ms: 600 },
		{ name: 'lights', ms: 1800 },
		...(o.hasMe ? ([{ name: 'ask', ms: null }, { name: 'mine', ms: 1000 }] as const) : []),
		{ name: 'fly', ms: 2500 },
		{ name: 'star', ms: 1400 }
	];
}

/** 진행 상태: 지금 단계 번호, 그 단계에서 지난 ms, 끝 장면 여부 */
export type Run = { readonly idx: number; readonly elapsed: number; readonly done: boolean };

export const START: Run = { idx: 0, elapsed: 0, done: false };
export const FINISHED: Run = { idx: -1, elapsed: 0, done: true };

const limitOf = (p: Phase): number => p.ms ?? ASK_MS;

/** dt(ms)만큼 흐른다. 단계가 끝나면 남은 시간을 다음 단계로 넘긴다. 끝 장면에서는 그대로 */
export function advance(run: Run, dt: number, phases: readonly Phase[]): Run {
	if (run.done) return run;
	let idx = run.idx;
	let elapsed = run.elapsed + Math.max(0, dt);
	while (idx < phases.length && elapsed >= limitOf(phases[idx]!)) {
		elapsed -= limitOf(phases[idx]!);
		idx += 1;
	}
	return idx >= phases.length ? FINISHED : { idx, elapsed, done: false };
}

/** 화면 탭·내 사람 버튼·Enter·Space: 지금 단계를 끝내고 다음으로(7단계에서는 끝 장면으로) */
export function tap(run: Run, phases: readonly Phase[]): Run {
	if (run.done) return run;
	return run.idx + 1 >= phases.length ? FINISHED : { idx: run.idx + 1, elapsed: 0, done: false };
}

/** 건너뛰기: 끝 장면으로 바로(4단계 중이어도 5단계를 보이지 않는다) */
export function skip(): Run {
	return FINISHED;
}

/** 단계 name에서 지난 초. 아직 안 왔으면 −1, 지났으면 1000(시안 el) */
export function sinceStart(run: Run, phases: readonly Phase[], name: PhaseName): number {
	const k = phases.findIndex((p) => p.name === name);
	if (k < 0) return -1;
	if (run.done) return 1000;
	if (run.idx < k) return -1;
	if (run.idx > k) return 1000;
	return run.elapsed / 1000;
}

/** 단계 name의 진행 0–1(안 왔으면 0, 지났으면 1) */
export function progressOf(run: Run, phases: readonly Phase[], name: PhaseName): number {
	const k = phases.findIndex((p) => p.name === name);
	if (k < 0) return 0;
	if (run.done || run.idx > k) return 1;
	if (run.idx < k) return 0;
	const d = phases[k]!.ms;
	return d ? Math.min(1, run.elapsed / d) : 0;
}

// ----- 1단계 걸어옴 -----

export type WalkStep = { from: number; delay: number; dur: number };

/**
 * 눈길 사람마다 출발 칸·늦게 출발하는 초·걷는 초. x = 그림 왼쪽 칸, back = 뒷줄.
 * 가운데에서 가까울수록 0–0.9초 늦고(시안), 뒷줄은 0.35초 더 늦다. 걸음 34칸/초.
 */
export function walkPlan(people: readonly { x: number; back: boolean }[]): WalkStep[] {
	return people.map((p) => {
		const from = p.x < 65 ? -12 : 136;
		const d = Math.abs(65 - p.x);
		return {
			from,
			delay: (1 - Math.min(d, 55) / 55) * 0.9 + (p.back ? 0.35 : 0),
			dur: Math.abs(p.x - from) / WALK_SPEED
		};
	});
}

/** 1단계 길이(ms): 가장 늦은 사람이 선 뒤 0.3초, 최대 3.2초. 걸어올 사람이 없으면 0 */
export function walkMs(plan: readonly WalkStep[]): number {
	if (plan.length === 0) return 0;
	return Math.min(WALK_MAX_MS, Math.round((Math.max(...plan.map((q) => q.delay + q.dur)) + 0.3) * 1000));
}

// ----- 불빛 날아감 -----

export type Flight = {
	/** 어느 단계에서 나는가 */
	phase: 'mine' | 'fly';
	/** 그 단계 시작 뒤 날기 시작하는 초 */
	st: number;
	/** 나는 데 걸리는 초 */
	du: number;
};

/** 장식이 되는 비율(날아가다 이만큼 지나면 빛이 사라지고 장식이 켜진다) */
export const ARRIVE = 0.92;

/** 시안 shuf: 씨앗을 주면 같은 섞기 */
export function shuffled<T>(list: readonly T[], seed: number): T[] {
	const a = [...list];
	const r = seeded(seed);
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(r() * (i + 1));
		const t = a[i]!;
		a[i] = a[j]!;
		a[j] = t;
	}
	return a;
}

export type Light = {
	me: boolean;
	/** 눈길 밖 사람(화면 아래에서 빛만 올라온다) */
	off: boolean;
};

/**
 * 사람마다 날아가는 때. 내 불빛은 5단계(0.9초), 눈길 사람은 6단계에서 0.2초 간격(16명 이상은 0.17초)으로 0.75초씩,
 * 눈길 밖 사람의 빛은 6단계 1.3초 뒤부터 0.9초씩(시안). 순서는 씨앗으로 섞는다.
 */
export function flightPlan(people: readonly Light[], many: boolean): Flight[] {
	const out: Flight[] = people.map(() => ({ phase: 'fly', st: 0, du: 0.75 }));
	const ind: number[] = [];
	const off: number[] = [];
	people.forEach((p, i) => {
		if (p.me) out[i] = { phase: 'mine', st: 0, du: 0.9 };
		else (p.off ? off : ind).push(i);
	});
	shuffled(ind, 31).forEach((i, k) => (out[i] = { phase: 'fly', st: k * (many ? 0.17 : 0.2), du: 0.75 }));
	shuffled(off, 47).forEach((i, k) => (out[i] = { phase: 'fly', st: 1.3 + ((k * 7) % 10) / 50, du: 0.9 }));
	return out;
}

/** 손에 불빛이 켜지는 때(3단계 0–1.6초 사이에 하나씩, 순서는 섞임) */
export function lightOnAt(count: number): number[] {
	const at: number[] = [];
	shuffled(
		Array.from({ length: count }, (_v, i) => i),
		23
	).forEach((i, k) => (at[i] = k * (1.6 / count)));
	return at;
}

/** 날아가는 진행: fe = 날기 시작 뒤 지난 초(음수면 아직), q = 0–1 */
export function flightAt(f: Flight, sinceStage: number): { fe: number; q: number } {
	const fe = sinceStage < 0 ? -1000 : sinceStage - f.st;
	return { fe, q: Math.max(0, Math.min(1, fe / f.du)) };
}

/** 두 점 사이 부드러운 호(시안 arcPt) */
export function arcPoint(a: readonly [number, number], b: readonly [number, number], q: number): [number, number] {
	const k = q < 0.5 ? 2 * q * q : 1 - 2 * (1 - q) * (1 - q);
	return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 10 * Math.sin(Math.PI * k)];
}

// ----- 7단계 별·눈가루 -----

export const DUST_COUNT = 22;
/** 눈가루 퍼짐 초 */
export const DUST_SECONDS = 1.6;

/** 눈가루 한 알: 별 번쩍임 가운데에서 퍼지는 끝(칸 배율 k) */
export function dustVector(k: number, scale: number): { dx: number; dy: number; delay: number } {
	const ang = (k / DUST_COUNT) * Math.PI * 2 + (k % 3) * 0.2;
	const r = ((60 + ((k * 37) % 70)) * scale) / 4;
	return { dx: Math.cos(ang) * r, dy: Math.sin(ang) * r + (40 * scale) / 4, delay: (k % 5) * 0.05 };
}
