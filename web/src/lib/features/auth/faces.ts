// 닉네임 짓기의 얼굴 고르기(web-client-scene.md 3-3·3-4, requirements/person-icon-nickname.md A절, 이슈 #118).
// - 웹은 아이콘을 뽑지 않는다. 서버 후보(POST /me/icon-candidates, 최대 8개)의 첫째를 보이고, "다른 얼굴"은 다음 후보.
//   8개를 다 보인 뒤에만 새로 요청한다(미리 받지 않는다).
// - 후보 429: 보이던 얼굴 그대로, "다른 얼굴"만 Retry-After 동안 쉰다. 초·횟수는 보이지 않는다.
// - icon_taken·invalid_icon: 새 후보를 요청해 그 첫째를 보인다. 저절로 다시 저장하지 않는다.
// - 기기 유지·처음 실패 정책은 face-policy.ts 한 곳.
// 화면(Svelte)을 모르는 순수 로직이다. 바뀔 때마다 onchange로 FaceView를 넘긴다.
import type { IconWire } from '#lib/api/index.js';
import type { IconDraft } from '#lib/platform/index.js';
import { isPersonIcon } from '#lib/scene/index.js';
import { facePolicy } from './face-policy';
import type { IconCandidatesResult } from './login';

export type FaceView =
	/** 처음 후보를 받는 중 */
	| { kind: 'loading' }
	/** 처음 후보를 받지 못했다(face-policy firstFailure) */
	| { kind: 'failed' }
	/** resting: "다른 얼굴"이 쉬는 중(429). busy: 새 후보를 받는 중 */
	| { kind: 'shown'; icon: IconWire; resting: boolean; busy: boolean };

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
	private resting = false;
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
		if (icon) return { kind: 'shown', icon, resting: this.resting, busy: this.busy };
		return this.failed && !this.busy ? { kind: 'failed' } : { kind: 'loading' };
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

	/** 처음 실패 뒤 "다시 시도하기"(쉬는 중이어도 요청한다. 다시 429면 그대로 실패) */
	retry(): Promise<void> {
		return this.load(true);
	}

	/** "다른 얼굴": 다음 후보. 다 보였으면 새로 요청 */
	async next(): Promise<void> {
		if (this.busy || this.resting || this.icon === null) return;
		if (this.index + 1 < this.candidates.length) {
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
		if (this.busy || (this.resting && !force)) return;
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
		if (res.kind === 'wait') this.rest(res.seconds);
		// 받지 못함: 보이던 얼굴이 있으면 그대로, 없으면 처음 실패(face-policy firstFailure)
		if (this.icon === null) this.failed = true;
		this.emit();
	}

	private rest(seconds: number): void {
		this.stopRest?.();
		this.resting = true;
		this.stopRest = this.timer(
			() => {
				this.resting = false;
				this.stopRest = null;
				if (!this.disposed) this.emit();
			},
			Math.max(1, seconds) * 1000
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
