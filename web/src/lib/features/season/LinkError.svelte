<!--
  링크를 열 수 없음(flow-01-entry.md 1-4, flows 1-A). 없는 코드·형식 틀림·private·모르는 경로 모두 같은 화면이다.
  어느 경우인지, 어떤 코드였는지 보이지 않는다. 주 행동은 첫 주소의 "코드로 들어가기".
  누르면 코드로 들어가기 화면이 바로 열린다(shallow 상태 code, flows 1-C 분기표 "링크 오류 화면"). 처음 온 사람은 `/`에서(웹 첫 주소 화면을 거치지 않는다), 로그인한 사람은 `/seasons`에서(#261, 시즌 탭에서 연 것과 같다).
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, checkSession } from '#lib/features/auth/index.js';
	import { messages } from './messages';

	async function enter(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		await checkSession();
		void goto(resolve(auth.status === 'in' ? '/seasons' : '/'), { state: { code: 'link-error' } });
	}
</script>

<main class="screen surface-paper">
	<div class="card">
		<h1>{messages.linkErrorTitle}</h1>
		<p>{messages.linkErrorLine}</p>
		<a class="btn" href={resolve('/')} onclick={enter}>{messages.enterByCode}</a>
	</div>
</main>

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--pad);
		background: var(--bg);
	}
	.card {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 24px var(--pad);
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
	}
	h1 {
		font: var(--t-screen);
	}
	p {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.btn {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
		text-decoration: none;
		box-shadow: var(--shadow);
	}
</style>
