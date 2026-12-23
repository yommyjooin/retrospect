<!--
  아직 못 보는 아지트(flows 11 "아직 못 보는 아지트", 12-22 #714, 시안 `azit-714-r2.md` R6 G1 + 팻말).
  아지트 조회가 404(없는 닉네임·함께한 시즌 없음·옛 닉네임·끔)일 때 네 경우가 모두 이 화면이다. 서버 값을 쓰지 않는다: 닉네임은 주소의 것을 다시 보일 뿐이다.
  - 머리: ← + 보이는 제목(h1) "{닉네임}의 아지트". 방 자리: 닫힌 문 + 창 불빛 + 문 옆 팻말(닉네임, 길면 …). 눌리지 않는다.
  - 카드 하나: 한 줄 + "돌아가기"(머리 ←와 같은 곳). 다시 시도 없음. 닉네임은 카드에 다시 쓰지 않는다.
  - 문 열림 연출·기억(기기·서버)이 없다. 움직임 줄이기면 창 불빛도 정지 그림이다(global.css가 애니메이션을 끈다).
-->
<script lang="ts">
	import BackHead from '#lib/ui/BackHead.svelte';
	import { messages } from './messages';

	let { nickname, back }: { nickname: string; back: () => void } = $props();
</script>

<div class="screen surface-theme">
	<BackHead label={messages.backLabel} onclick={back}>
		<h1>{nickname}<span>{messages.roomTitleSuffix}</span></h1>
	</BackHead>
	<main class="gone">
		<div class="art" aria-hidden="true">
			<svg viewBox="0 0 48 30" shape-rendering="crispEdges" focusable="false">
				<rect width="48" height="30" fill="#2b3050" />
				<rect y="26" width="48" height="4" fill="#1d2038" />
				<!-- 창 불빛 -->
				<g class="glow">
					<rect x="30" y="6" width="10" height="9" fill="#f5c842" opacity="0.35" />
					<rect x="31" y="7" width="8" height="7" fill="#f5c842" />
				</g>
				<rect x="34" y="7" width="1" height="7" fill="#2b3050" />
				<rect x="31" y="10" width="8" height="1" fill="#2b3050" />
				<!-- 닫힌 문 -->
				<rect x="16" y="8" width="10" height="18" fill="#4a321f" />
				<rect x="17" y="9" width="8" height="17" fill="#6b4a2f" />
				<rect x="23" y="18" width="1" height="2" fill="#f5c842" />
			</svg>
			<span class="sign"><span class="sn">{nickname}</span></span>
		</div>
		<div class="card">
			<p>{messages.lockedLine}</p>
			<button type="button" class="btn line sm" onclick={back}>{messages.back}</button>
		</div>
	</main>
</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
		padding-bottom: calc(var(--tab-h) + env(safe-area-inset-bottom, 0px));
		background: var(--bg);
		color: var(--on-bg);
	}
	.screen :global(.bh) {
		color: var(--on-bg);
		flex: none;
		padding: 0 var(--pad);
	}
	h1 {
		flex: 1;
		min-width: 0;
		font: var(--t-scene);
		color: var(--on-bg);
		text-shadow: var(--title-shadow);
		overflow-wrap: anywhere;
	}
	.gone {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 20px;
		padding: 0 var(--pad);
	}
	.art {
		position: relative;
		width: 100%;
	}
	.art svg {
		display: block;
		width: 100%;
		height: auto;
		border: 2px solid var(--ink);
	}
	/* 팻말: 문 왼쪽, 닉네임 한 줄(길면 …) */
	.sign {
		position: absolute;
		left: 6%;
		top: 38%;
		display: block;
		max-width: 26%;
		padding: 4px 6px;
		border: 2px solid var(--ink);
		background: var(--paper);
		color: var(--ink);
		font: 700 15px/1.3 var(--f-body);
	}
	.sn {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.glow {
		animation: flicker 3.2s steps(2, jump-none) infinite;
	}
	@keyframes flicker {
		50% {
			opacity: 0.8;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.glow {
			animation: none;
		}
	}
	.card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		padding: 16px 14px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		text-align: center;
		box-shadow: var(--shadow);
	}
	.card p {
		font: var(--t-body);
	}
</style>
