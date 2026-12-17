<!--
  시즌 줄 = 책장의 책 한 권, 표지(design/current/diary-1216.md 안 A, 2차 2·3·4). 전체가 링크라 누르면 그 시즌 안 화면(`/diary/{시즌 id}`)이다.
  - 보이는 것: 시즌 이름(3줄까지, 넘치면 "…"), 오브제 그림(12/25는 트리 하나), 공개일 한 줄, 꼬리표 "닫힘" 또는 "지운 시즌"(지운 시즌이면서 닫혔어도 "지운 시즌"만, Q-322a).
  - 답 개수·답 본문·질문은 없다(Q11-480a A). 새 한마디 점은 #481 계약 뒤.
  - 표지 높이는 이름 길이와 상관없이 같다. 색은 그 시즌의 색 테마다(지금 모두 남색, Q11-480e A): 시즌 id·차례로 색을 고르지 않는다.
  - 읽는 이름은 안의 글 전체(시즌 이름 전체, 공개일, 꼬리표)다.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { dayLabel } from '#lib/ui/day.js';
	import { messages } from './messages';
	import { seasonTag, type DiarySeason } from './model';

	let { season }: { season: DiarySeason } = $props();

	const tag = $derived(seasonTag(season));
	const day = $derived(dayLabel(season.revealAt));
	const line = $derived(season.revealed ? messages.revealDone(day) : messages.revealPlanned(day));
</script>

<a class="cover" class:gone={season.isDeleted} href={resolve('/diary/[seasonId]', { seasonId: season.id })}>
	<span class="cn">{season.title}</span>
	{#if tag === 'deleted'}<span class="dtag">{messages.deletedSeason}</span>
	{:else if tag === 'closed'}<span class="dtag">{messages.closedSeason}</span>{/if}
	<!-- 오브제 그림: 12/25는 트리 하나(앱이 모르는 오브제는 책 그림, 서버 값은 새 오브제 전에) -->
	<svg class="cico" width="34" height="34" viewBox="-1 -1 9 11" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
		<path d="M3 0h1v1H3zM2 1h3v1H2zM3 2h1v1H3zM2 3h3v1H2zM1 4h5v1H1zM2 5h3v1H2zM1 6h5v1H1zM0 7h7v1H0zM3 8h1v1H3z" fill="currentColor" />
	</svg>
	{#if season.revealed}
		<span class="cst">{line}</span>
	{:else}
		<span class="band">{line}</span>
	{/if}
</a>

<style>
	.cover {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
		height: 224px;
		padding: 14px 10px 12px 24px;
		border: 2px solid var(--ink);
		border-radius: 4px 10px 10px 4px;
		background: var(--bg);
		color: var(--on-bg);
		text-decoration: none;
		overflow: hidden;
	}
	.cover::before {
		content: '';
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		width: 13px;
		background: var(--bg2);
		border-right: 2px solid var(--ink);
	}
	.cover:active {
		transform: translateY(2px);
	}
	.cover:focus-visible {
		outline: 3px solid var(--cta);
		outline-offset: 2px;
	}
	.cn {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
		overflow-wrap: anywhere;
		font: var(--t-title);
		color: var(--on-bg);
	}
	.dtag {
		align-self: flex-start;
		padding: 1px 10px;
		border: 1.5px solid var(--ink);
		border-radius: 999px;
		background: var(--paper2);
		font: var(--t-label);
		color: var(--ink);
	}
	.cico {
		margin-top: auto;
		color: var(--gold);
		image-rendering: pixelated;
	}
	.cst {
		font: var(--t-meta-strong);
		color: var(--on-bg-sub);
	}
	/* 공개 전: 봉인 띠 */
	.band {
		margin: 0 -10px 0 -24px;
		padding: 5px 10px 5px 24px;
		border-top: 2px solid var(--ink);
		border-bottom: 2px solid var(--ink);
		background: repeating-linear-gradient(135deg, var(--paper) 0 7px, var(--paper2) 7px 14px);
		font: var(--t-meta-strong);
		color: var(--ink);
	}
	/* 지운 시즌: 바랜 표지 */
	.cover.gone {
		border-style: dashed;
		background: var(--paper2);
		color: var(--ink);
	}
	.cover.gone::before {
		background: var(--hair);
	}
	.cover.gone .cn {
		color: var(--ink);
	}
	.cover.gone .cico {
		color: var(--meta);
	}
	.cover.gone .cst {
		color: var(--sub);
	}
</style>
