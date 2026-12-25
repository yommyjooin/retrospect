// 닉네임 짓기의 얼굴 고르기(web-client-scene.md 3-3·3-4, requirements/person-icon-nickname.md A절, 이슈 #118).
// - 웹은 아이콘을 뽑지 않는다. 서버 후보(POST /me/icon-candidates, 최대 8개)의 첫째를 보이고, "다른 얼굴"은 다음 후보.
//   8개를 다 보인 뒤에만 새로 요청한다(미리 받지 않는다).
// - 후보 429: 보이던 얼굴 그대로, "다른 얼굴"만 Retry-After 동안 쉰다. 쉬는 길이(rest.seconds)는 화면이 47·48 안내에 쓴다.
//   남은 횟수는 보이지 않는다(12-07 2차).
// - 처음 후보를 받지 못했고 기기 얼굴도 없으면 'missing'. "다른 얼굴"(next)로 다시 받는다(face-policy firstFailure).
// - icon_taken·invalid_icon: 새 후보를 요청해 그 첫째를 보인다. 저절로 다시 저장하지 않는다.
// - 기기 유지·처음 실패 정책은 face-policy.ts 한 곳.
// 화면(Svelte)을 모르는 순수 로직이다. 바뀔 때마다 onchange로 FaceView를 넘긴다.
import type { IconWire } from '#lib/api/index.js';
import type { IconDraft } from '#lib/platform/index.js';
import { isPersonIcon } from '#lib/scene/index.js';
import { facePolicy } from './face-policy';
import type { IconCandidatesResult } from './login';

/** "다른 얼굴"이 쉬는 중(429). seconds는 Retry-After(쉼을 시작할 때의 길이). 새 쉼마다 새 객체 */
export type FaceRest = { readonly seconds: number };

export type FaceView =
	/** 처음 후보를 받는 중 */
	| { kind: 'loading' }
	/** 보일 얼굴이 없다: 처음 후보를 받지 못했고 기기 얼굴도 없다(face-policy firstFailure). busy: 다시 받는 중 */
	| { kind: 'missing'; rest: FaceRest | null; busy: boolean }
	/** rest: "다른 얼굴"이 쉬는 중(429). busy: 새 후보를 받는 중 */
	| { kind: 'shown'; icon: IconWire; rest: FaceRest | null; busy: boolean };

/** 얼굴 임시 저장(iconDraft 키 하나). platform.storage를 감싼다 */
export interface FaceStore {
	get(): Promise<IconDraft | null>;
	set(value: IconDraft): Promise<void>;
	remove(): Promise<void>;
}

export interface FacePickerDeps {
	fetchCandidates(): Promise<IconCandidatesResult>;
	store: FaceStore;
	/** 지금 로그인한 계정(임시 저장의 주인) */
	userId: string;
	onchange(view: FaceView): void;
	/** 401: 로그인이 풀렸다 */
	onunauthorized?(): void;
	/** 테스트가 가짜를 넣는다 */
	setTimer?: (fn: () => void, ms: number) => () => void;
	keepOnReturn?: boolean;
}

const defaultTimer = (fn: () => void, ms: number) => {
	const t = setTimeout(fn, ms);
	return () => clearTimeout(t);
};

function validDraft(d: unknown, userId: string): d is IconDraft {
	if (d === null || typeof d !== 'object') return false;
	const o = d as Partial<IconDraft>;
	return (
		o.v === 1 &&
		o.ownerUserId === userId &&
		Array.isArray(o.candidates) &&
		o.candidates.length > 0 &&
		o.candidates.every((c) => isPersonIcon(c)) &&
		typeof o.index === 'number' &&
		Number.isInteger(o.index) &&
		o.index >= 0 &&
		o.index < o.candidates.length
	);
}

export class FacePicker {
	private candidates: IconWire[] = [];
	private index = 0;
	private rest: FaceRest | null = null;
	private busy = false;
	private failed = false;
	private stopRest: (() => void) | null = null;
	private disposed = false;
	private readonly keep: boolean;
	private readonly timer: (fn: () => void, ms: number) => () => void;

	constructor(private readonly deps: FacePickerDeps) {
		this.keep = deps.keepOnReturn ?? facePolicy.keepOnReturn;
		this.timer = deps.setTimer ?? defaultTimer;
	}

	/** 지금 보이는 얼굴(저장에 보낼 값). 없으면 null */
	get icon(): IconWire | null {
		return this.candidates[this.index] ?? null;
	}

	get view(): FaceView {
		const icon = this.icon;
		if (icon) return { kind: 'shown', icon, rest: this.rest, busy: this.busy };
		return this.failed ? { kind: 'missing', rest: this.rest, busy: this.busy } : { kind: 'loading' };
	}

	/** 화면에 들어올 때. 유지한 얼굴이 있으면 그것, 없으면 서버 후보 */
	async start(): Promise<void> {
		if (this.keep) {
			const saved = await this.deps.store.get().catch(() => null);
			if (validDraft(saved, this.deps.userId)) {
				this.candidates = saved.candidates.map((c) => ({ ...c }));
				this.index = saved.index;
				this.emit();
				return;
			}
			if (saved !== null) await this.deps.store.remove().catch(() => undefined);
		}
		await this.load();
	}

	/** "다른 얼굴": 다음 후보. 다 보였거나 보일 얼굴이 없으면 새로 요청(쉬는 중이면 하지 않는다) */
	async next(): Promise<void> {
		if (this.busy || this.rest !== null) return;
		if (this.icon !== null && this.index + 1 < this.candidates.length) {
			this.index += 1;
			this.emit();
			await this.persist();
			return;
		}
		await this.load();
	}

	/**
	 * 저장이 icon_taken·invalid_icon으로 거절됐다: 새 후보의 첫째를 보인다(쉬는 중이어도 요청한다).
	 * forget: 기기 임시 저장을 먼저 지운다(invalid_icon, web-client-scene.md 3-4). 새 후보를 받지 못해도 다시 쓰지 않게.
	 */
	async replace(options: { forget?: boolean } = {}): Promise<void> {
		if (this.busy) return;
		if (options.forget) await this.deps.store.remove().catch(() => undefined);
		await this.load(true);
	}

	/**
	 * 받은 후보를 다시 첫째부터 본다(요청하지 않는다). 프로필 수정의 얼굴 시트를 닫았다가 다시 열 때(#644 C1).
	 * 받는 중이거나 후보가 없으면 아무것도 하지 않는다.
	 */
	rewind(): void {
		if (this.busy || this.candidates.length === 0) return;
		this.index = 0;
		this.emit();
	}

	/** 프로필 저장 성공: 임시 저장을 지운다 */
	async saved(): Promise<void> {
		await this.deps.store.remove().catch(() => undefined);
	}

	dispose(): void {
		this.disposed = true;
		this.stopRest?.();
		this.stopRest = null;
	}

	private async load(force = false): Promise<void> {
		if (this.busy || (this.rest !== null && !force)) return;
		this.busy = true;
		this.emit();
		const res = await this.deps.fetchCandidates();
		this.busy = false;
		if (this.disposed) return;
		if (res.kind === 'ok' && res.candidates.length > 0) {
			this.candidates = res.candidates;
			this.index = 0;
			this.failed = false;
			this.emit();
			await this.persist();
			return;
		}
		if (res.kind === 'unauthorized') this.deps.onunauthorized?.();
		if (res.kind === 'wait') this.startRest(res.seconds);
		// 받지 못함: 보이던 얼굴이 있으면 그대로, 없으면 처음 실패(face-policy firstFailure)
		if (this.icon === null) this.failed = true;
		this.emit();
	}

	private startRest(seconds: number): void {
		this.stopRest?.();
		const rest: FaceRest = { seconds: Math.max(1, Math.ceil(seconds)) };
		this.rest = rest;
		this.stopRest = this.timer(
			() => {
				if (this.rest !== rest) return;
				this.rest = null;
				this.stopRest = null;
				if (!this.disposed) this.emit();
			},
			rest.seconds * 1000
		);
	}

	private async persist(): Promise<void> {
		if (!this.keep || this.candidates.length === 0) return;
		const value: IconDraft = {
			v: 1,
			candidates: this.candidates,
			index: this.index,
			ownerUserId: this.deps.userId
		};
		await this.deps.store.set(value).catch(() => undefined);
	}

	private emit(): void {
		this.deps.onchange(this.view);
	}
}
