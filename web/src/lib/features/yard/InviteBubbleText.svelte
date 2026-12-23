<script lang="ts">
	// 초대 말풍선 글: 말하는 이 줄(--t-label, --tx-meta) + 본문 두 줄. 공개 전 `Yard`와 공개 후 `RevealedYard`가 같이 쓴다(#717).
	import type { InviteText } from './invite-text';

	let { invite }: { invite: InviteText } = $props();
</script>

<p>
	<span class="line who">{invite.speaker}</span>
	{#each invite.lines as line (line)}<span class="line">{line}</span>{/each}
</p>

<style>
	.line {
		display: block;
	}
	.who {
		font: var(--t-label);
		color: var(--tx-meta);
	}
</style>
