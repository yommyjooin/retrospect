<!--
  혼자 시즌 안내(#241, flows 0-15·0-3, 시안 flow-02-before 2-7·2-7P). [함께한 사람] 칸 맨 아래, 시즌 주인에게만(부르는 쪽이 정한다).
  - 공개 전: 문장 + 줄 전체를 누르는 링크 "시즌 관리 열기 ›"(시즌 관리로 간다. 바꾸기는 관리에서). › 는 스크린리더가 읽지 않는다.
  - 공개 뒤: 문장 "혼자 쓰는 시즌이에요."만(바꿀 수 없으므로 링크 줄 없음).
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { messages } from './messages';

	type Props = {
		/** 공개 전이면 링크 줄을 둔다 */
		beforeReveal: boolean;
		/** 초대 코드: 시즌 관리 `/i/{code}/manage`로 간다 */
		code: string;
	};

	let { beforeReveal, code }: Props = $props();

	/** 마당이 연 관리라는 표시를 기록 상태에 넣어 간다(관리 ←가 마당 기록으로 되돌아가도 되는지 아는 방법, #544). 수정키·새 탭은 브라우저에 맡긴다 */
	function open(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		void goto(resolve('/i/[code]/manage', { code }), { state: { manageFromYard: true } });
	}
</script>

<div class="solo">
	<p class="note">{beforeReveal ? messages.soloBefore : messages.soloAfter}</p>
	{#if beforeReveal}
		<a class="manage" href={resolve('/i/[code]/manage', { code })} aria-label={messages.soloLinkAria} onclick={open}>
			<span>{messages.soloLink}</span>
			<span class="chev" aria-hidden="true">›</span>
		</a>
	{/if}
</div>

<style>
	.solo {
		margin: 16px 0 24px;
		padding: 12px 16px 0;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper2);
	}
	.note {
		font: var(--t-body);
		color: var(--tx-sub);
		padding-bottom: 12px;
	}
	.manage {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		border-top: 1px solid var(--hair);
		font: var(--t-row);
		color: var(--ink);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.chev {
		color: var(--meta);
		text-decoration: none;
	}
</style>
