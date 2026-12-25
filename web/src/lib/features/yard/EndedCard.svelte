<!--
  "이 시즌은 끝났어요" 카드(#293, flows 9 "1/8 조각" 분기표, 문구 docs/content/past-season-copy-293.md 2절).
  지난 시즌 마당 주소를 연 사람이 함께한 사람도 시즌 주인도 아닐 때(로그인 안 한 사람 포함) 마당 대신 이 카드를 그린다.
  드는 것: 시즌 이름, 공개일 칩, 제목(머리글), 한 줄. 마당 장면·질문·시즌 주인 닉네임·사람 수는 받지도 그리지도 않는다(그래서 props에 없다).
  로그인한 사람은 "시즌 탭으로 가기", 로그인 안 한 사람은 단추 없이 글자 링크 "이 시즌을 함께했다면 로그인"만(시즌 탭이 웹 첫 주소로 바뀌므로).
  ←는 두지 않는다(PM 12-26).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { messages } from './messages';

	type Props = {
		title: string;
		/** "{날짜} 공개"(0-16 날짜 규칙, 부르는 쪽이 만든다) */
		chip: string;
		loggedIn: boolean;
		onseasons: () => void;
		onlogin: () => void;
		/** 로그인 시트 같은 dialog가 위에 떠 있다: 초점을 가져가지 않는다. 닫히면 초점이 갈 곳이 없을 때(문서 바탕) 제목으로 */
		covered?: boolean;
	};

	let { title, chip, loggedIn, onseasons, onlogin, covered = false }: Props = $props();
	let heading = $state<HTMLHeadingElement>();
	// 카드가 나타나거나 위의 시트가 닫히면 초점을 제목에 둔다. 다른 요소에 초점이 있으면(시트의 입력칸 등) 가져가지 않는다(#293)
	$effect(() => {
		if (covered) return;
		void tick().then(() => {
			if (covered || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
			const a = document.activeElement;
			if (a === null || a === document.body) heading?.focus();
		});
	});
</script>

<main class="screen surface-paper">
	<div class="card">
		<p class="name">{title}</p>
		<p class="chip">{chip}</p>
		<h1 bind:this={heading} tabindex="-1">{messages.endedTitle}</h1>
		<p class="line">{messages.endedLine}</p>
		{#if loggedIn}
			<button type="button" class="btn" onclick={onseasons}>{messages.endedToSeasons}</button>
		{:else}
			<button type="button" class="login" aria-label={messages.endedLoginLabel} onclick={onlogin}>{messages.endedLogin}</button>
		{/if}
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
		align-items: flex-start;
		gap: 12px;
		padding: 24px var(--pad);
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
	}
	.name {
		font: var(--t-title);
		overflow-wrap: anywhere;
	}
	.chip {
		padding: 2px 8px;
		border-radius: 12px;
		background: var(--paper2);
		color: var(--ink);
		font: var(--t-meta);
	}
	h1 {
		outline: none;
		margin-top: 8px;
		font: var(--t-screen);
	}
	.line {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.btn {
		align-self: stretch;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: var(--btn-h);
		margin-top: 8px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: transparent;
		color: var(--tx);
		font: var(--t-button);
		cursor: pointer;
	}
	.login {
		min-height: 48px;
		margin-top: 4px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx-sub);
		font: var(--t-note);
		text-decoration: underline;
		cursor: pointer;
	}
</style>
