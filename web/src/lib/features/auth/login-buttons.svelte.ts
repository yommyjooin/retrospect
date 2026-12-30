// 로그인 방법 버튼의 판단을 웹 첫 주소와 로그인 시트의 처음 단계가 같이 쓴다(#120, flows landing-120.md "상태표"·"기다림 표").
// - 방법 결과 전에는 누를 수 있는 카카오만 있다. 결과가 오면 따른다.
// - 카카오로 떠나는 중에는 버튼 자리를 바꾸지 않는다. 떠나지 못하면 그때의 결과를 그린다.
// - 화면이 떠나면(컴포넌트가 사라짐, 앞 화면이 되살아남) 늦은 start 응답으로 옮기지 않는다.
import { tick, untrack } from 'svelte';
import { authMethods } from './auth-methods.svelte';
import { goKakao, type KakaoAction } from './kakao';

interface Methods {
	known: boolean;
	phone: boolean;
	kakao: boolean;
}

const now = (): Methods => ({ known: authMethods.known, phone: authMethods.phone, kakao: authMethods.kakao });

export class LoginButtons {
	/** 카카오로 떠나는 중(start 요청 ~ 페이지 이동). 두 번 눌러도 한 번 */
	leaving = $state(false);
	/** 카카오 실패 문장 */
	failed = $state(false);
	#held = $state.raw<Methods | null>(null);
	#request: AbortController | null = null;
	/** 누를 때 초점이 카카오에 있었다. 누르면 버튼이 꺼져 초점이 body로 가므로 적어 둔다 */
	pressedWithFocus = false;
	#hasKakao: () => boolean;

	/** hasKakao: 카카오를 주지 않은 시트에는 카카오 버튼이 없다 */
	constructor(hasKakao: () => boolean, failed: boolean) {
		this.#hasKakao = hasKakao;
		this.failed = failed;
		$effect(() => () => this.#request?.abort());
	}

	#methods = $derived.by(() => this.#held ?? now());
	phone = $derived(this.#methods.known && this.#methods.phone);
	kakao = $derived.by(() => this.#hasKakao() && (!this.#methods.known || this.#methods.kakao));
	/** 두 계정 안내 */
	notice = $derived(this.phone && this.kakao);
	/** "지금은 로그인할 수 없어요." */
	none = $derived(this.#methods.known && !this.phone && !this.kakao);
	/** 다시 누를 버튼이 하나도 없으면 실패 문장도 없다 */
	showFailed = $derived(this.failed && !this.none);

	/** `before`가 false면 이어 가지 않는다(세션 확인 실패 뒤 다시 확인) */
	async startKakao(action: KakaoAction, from: string, before?: () => Promise<boolean>): Promise<void> {
		if (this.leaving) return;
		this.failed = false;
		this.pressedWithFocus = !!document.activeElement?.closest('[data-kakao]');
		this.#held = untrack(now);
		this.leaving = true;
		const request = (this.#request = new AbortController());
		if (before && !(await before())) return this.#stop();
		if (request.signal.aborted) return;
		const res = await goKakao(action, from, { signal: request.signal });
		if (res !== 'failed') return;
		this.failed = true;
		this.#stop();
	}

	/** 카카오에 갔다 브라우저 뒤로 와 앞 화면이 되살아났다 */
	restored = (e: PageTransitionEvent): void => {
		if (!e.persisted || !this.leaving) return;
		this.#request?.abort();
		this.failed = false;
		this.#stop();
	};

	#stop(): void {
		this.#held = null;
		this.leaving = false;
	}
}

/**
 * 카카오에 둔 포커스는 결과가 카카오를 없애면 새로 온 번호 버튼이나 꺼짐 문장으로 옮긴다. 컴포넌트를 만들 때 부른다.
 * 누른 뒤에 없어지면(start 실패) 누를 때의 초점을 보고, 그사이 다른 곳으로 옮겼으면 두지 않는다. 두 자리는 `data-kakao-next`로 표시한다
 */
export function keepFocusWhenKakaoLeaves(root: () => HTMLElement | undefined, buttons: LoginButtons): void {
	$effect.pre(() => {
		if (buttons.kakao) return;
		const kakao = untrack(root)?.querySelector('[data-kakao]');
		const at = document.activeElement;
		if (!kakao?.contains(at) && !(kakao && buttons.pressedWithFocus && at === document.body)) return;
		buttons.pressedWithFocus = false;
		void tick().then(() => root()?.querySelector<HTMLElement>('[data-kakao-next]')?.focus());
	});
}
