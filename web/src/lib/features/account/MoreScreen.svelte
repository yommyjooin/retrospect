<!--
  더보기(web-client.md 1-2 `/more`, flows 12 "항목"·"닉네임 바꾸기 흐름", #283). 로그인한 사람만. 아래 탭은 부르는 쪽(routes)이 둔다.
  PM 범위(12-12): 맨 위 "닉네임" 줄, 맨 아래 "계정 삭제" 링크. "연결된 로그인"·"로그아웃" 줄은 후속(#338).
  - 닉네임 줄: 지금 닉네임(`auth.nickname`)이 값이다. 짓기 전이면 "정하기"이고 누르면 닉네임 짓기(4-B, `LoginSheet`의 닉네임 단계)를
    기록 하나로 연다(pushState, 닫기·끝 = history.back()). 끝나면 더보기에 그대로 있다(짓기 끝 → 더보기).
  - 바꾸기 화면에서 돌아오면 한 번짜리 알림(handoff.ts)을 꺼낸다: 바꿨다 → 되돌리기 토스트(5초) + `GET /me/profile` 다시,
    불러오기 실패 → 토스트 + 다시 시도(바꾸기 화면을 다시 연다), 짓기 전 → 닉네임 짓기를 연다.
  - 되돌리기: 시트 없이 바로 `PUT /me/nickname {보내기 전 닉네임}`. 되돌린 결과 토스트에는 버튼이 없다. 실패는 "다시 시도하기"(같은 요청).
  - 더보기를 떠나면 토스트와 버튼이 함께 사라진다(컴포넌트가 사라진다).
  - 더보기를 다시 열면 닉네임을 다시 읽는다. 되돌리기 버튼을 누르면 포커스는 닉네임 줄로 간다.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, LoginSheet, markNickname, refreshProfile } from '#lib/features/auth/index.js';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import { takeMoreHandoff } from './handoff';
	import { changeNickname } from './nickname';
	import { moreMessages, nicknameMessages as m } from './nickname-messages';

	type Props = {
		/** 세션이 끝났다(401): 부르는 쪽이 웹 첫 주소로 보낸다 */
		onunauthorized: () => void;
		/** 바꾸기 화면을 연다(닉네임 줄, 불러오기 실패의 다시 시도하기) */
		onchange: () => void;
	};

	let { onunauthorized, onchange }: Props = $props();

	/** 되돌리기 토스트가 5초(flows 12, PM 12-12). 다른 토스트는 기본 길이 */
	const UNDO_MS = 5000;

	type ToastView = {
		text: string;
		key: number;
		duration?: number;
		action?: { label: string; onclick: () => void };
	};
	let toast = $state<ToastView | null>(null);
	let toastKey = 0;
	let nicknameRow: HTMLAnchorElement | HTMLButtonElement | undefined = $state();
	let active = true;
	let profileRequest: AbortController | undefined;

	function reloadProfile() {
		profileRequest?.abort();
		profileRequest = new AbortController();
		void refreshProfile(profileRequest.signal);
	}

	function show(text: string, opts: Pick<ToastView, 'duration' | 'action'> = {}) {
		toastKey += 1;
		toast = { text, key: toastKey, ...opts };
	}

	async function undo(previous: string) {
		profileRequest?.abort();
		nicknameRow?.focus();
		toast = null;
		const res = await changeNickname(previous);
		if (!active) return;
		if (res.kind === 'ok') {
			markNickname(res.nickname);
			show(m.toast.undone);
			reloadProfile();
		} else if (res.kind === 'unauthorized') {
			onunauthorized();
		} else if (res.kind === 'invalid') {
			show(m.toast.undoBlocked);
		} else {
			// 503·끊김, 생기지 않는 409: 같은 요청을 다시 보내는 길만 둔다. 줄은 서버 값으로 맞춘다
			show(m.toast.undoFailed, { action: { label: commonMessages.retry, onclick: () => void undo(previous) } });
			reloadProfile();
		}
	}

	const handoff = takeMoreHandoff();

	onMount(() => {
		if (handoff === null) {
			reloadProfile();
		} else if (handoff.kind === 'changed') {
			const previous = handoff.previous;
			show(m.toast.changed, {
				duration: UNDO_MS,
				action: { label: m.toast.undo, onclick: () => void undo(previous) }
			});
			reloadProfile();
		} else if (handoff.kind === 'load-failed') {
			show(m.toast.loadFailed, { action: { label: commonMessages.retry, onclick: onchange } });
		} else {
			openNaming();
		}
		return () => {
			active = false;
			profileRequest?.abort();
		};
	});

	// --- 닉네임 짓기(4-B) ---
	const naming = $derived(page.state.login !== undefined);

	function openNaming() {
		void pushState('', { login: { start: 'nickname', purpose: 'login' } });
	}

	function closeNaming() {
		history.back();
	}
</script>

<main class="screen surface-paper">
	<header class="head"><h1>{moreMessages.title}</h1></header>
	<div class="body">
		<div class="card">
			{#if auth.nickname !== null}
				<a
					bind:this={nicknameRow}
					class="row"
					href={resolve('/more/nickname')}
					aria-label={m.row.aria(auth.nickname)}
				>
					<span class="tx" aria-hidden="true">{m.row.label}</span>
					<span class="val" aria-hidden="true">{auth.nickname}</span>
					<span class="chev" aria-hidden="true">›</span>
				</a>
			{:else}
				<button bind:this={nicknameRow} type="button" class="row" aria-label={m.row.ariaUnset} onclick={openNaming}>
					<span class="tx" aria-hidden="true">{m.row.label}</span>
					<span class="val" aria-hidden="true">{m.row.unset}</span>
					<span class="chev" aria-hidden="true">›</span>
				</button>
			{/if}
		</div>
		<div class="dzone">
			<a class="tlink danger" href={resolve('/more/delete')}>{moreMessages.deleteLink}</a>
		</div>
	</div>
</main>

<ActionToast
	text={toast?.text ?? null}
	key={toast?.key}
	duration={toast?.duration}
	action={toast?.action}
	onhide={() => (toast = null)}
/>

{#if naming}
	<LoginSheet start="nickname" purpose="login" onclose={closeNaming} ondone={closeNaming} />
{/if}

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	.head {
		display: flex;
		align-items: center;
		min-height: 56px;
		padding: 0 var(--pad);
	}
	h1 {
		font: var(--t-scene);
		color: var(--ink);
	}
	.body {
		display: flex;
		flex-direction: column;
		padding: 8px var(--pad) 0;
	}
	.card {
		padding: 0 16px;
		background: var(--paper);
		border: 2px solid var(--ink);
		border-radius: var(--r);
		box-shadow: var(--shadow);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: var(--row-h);
		padding: 8px 0;
		border: 0;
		background: none;
		text-align: left;
		text-decoration: none;
		font: var(--t-row);
		color: var(--ink);
		cursor: pointer;
	}
	.tx {
		flex: 1;
		min-width: 0;
	}
	.val {
		font: var(--t-body);
		color: var(--sub);
		overflow-wrap: anywhere;
	}
	.chev {
		color: var(--meta);
		font: var(--t-body);
	}
	.dzone {
		margin-top: 24px;
	}
	.danger {
		color: var(--err);
	}
</style>
