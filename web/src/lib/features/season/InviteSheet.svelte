<!--
  초대 시트(flows 0-15, invite-card-737.md, flow-04-season.md 5-1·5-2, a4-season #14). 모든 입구(만든 직후, 마당 머리 공유, [함께한 사람] 맨 아래, 관리)가 같은 시트다.
  위에서 아래로 초대장 카드 미리보기(닫힌 시즌은 없음) → 안내 문장 → 주 버튼 "초대장 보내기"(카드 없으면 "공유하기") → 링크 + 복사 → 초대 코드 + 복사. 사람 수·답 수를 보이지 않는다(12-04 Q2-5).
  카드(1200×900 PNG)는 시트가 열릴 때 미리 만들어 미리보기로만 보인다. 공유는 그림 파일 없이 글과 주소만 보낸다(#766). 카드가 만드는 중·준비됨·실패 어느 때 눌러도 같은 글이다.
  공유 창이 없으면 초대 링크를 복사하고 링크 복사와 같은 토스트를 띄운다. 사용자가 공유 창을 닫으면('cancelled') 아무것도 띄우지 않는다. 카카오 SDK·카카오톡 전용 버튼은 없다(#291).
  복사 알림은 시트 안 토스트(시트 밖 알림은 시트가 열린 동안 가려진다).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { auth } from '#lib/features/auth/index.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { copyText } from './copy';
	import { christmasCard } from './invite-card-theme';
	import { cardPlan, makeInviteCard, type CardInput } from './invite-card';
	import { inviteMessages as m, inviteShareText } from './owner-messages';
	import { inviteUrl, shareInvite } from './share';

	let {
		code,
		title,
		revealAt,
		closed,
		onclose
	}: { code: string; title: string; revealAt: string; closed: boolean; onclose: () => void } = $props();

	const link = $derived(inviteUrl(location.origin, code));
	const shownLink = $derived(link.replace(/^https?:\/\//, ''));

	// 카드는 시트가 열릴 때 한 번 만든다. 시트가 열린 동안 값이 바뀌어도 다시 만들지 않는다(다시 열면 새로 만든다)
	const input: CardInput = untrack(() => ({
		title,
		revealAt,
		closed,
		sender: auth.status === 'in' && auth.nickname !== null && auth.icon !== null ? { nickname: auth.nickname, icon: auth.icon } : null
	}));
	const plan = cardPlan(input);
	let card = $state<{ phase: 'none' | 'making' | 'ready' | 'failed'; file: File | null; url: string | null }>({
		phase: plan.hasCard ? 'making' : 'none',
		file: null,
		url: null
	});
	$effect(() => {
		if (!plan.hasCard) return;
		let alive = true;
		let objectUrl: string | null = null;
		void makeInviteCard(input).then((file) => {
			// 시트가 닫힌 뒤 끝난 만들기는 버린다
			if (!alive) return;
			if (!file) {
				card = { phase: 'failed', file: null, url: null };
				return;
			}
			objectUrl = URL.createObjectURL(file);
			card = { phase: 'ready', file, url: objectUrl };
		});
		return () => {
			alive = false;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	});
	const withCard = $derived(card.phase === 'making' || card.phase === 'ready');

	/** 공유 글: 닫힌 시즌은 지금 글, 그 밖은 엽서와 같은 날짜 줄(공개 뒤에는 날짜 줄 없음) */
	const shareText = plan.hasCard ? inviteShareText(input.sender?.nickname ?? null, input.title, plan.showDate ? plan.dateLine : null) : m.shareText;

	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	async function copy(text: string, done: string) {
		notice((await copyText(text)) ? done : m.copyFailed);
	}

	// 공유 창이 열린 동안 다시 누르면 무시한다(결과가 나오면 다시 누를 수 있다, #357)
	let sharing = false;
	async function share() {
		if (sharing) return;
		sharing = true;
		try {
			// 늘 글과 주소만 보낸다(그림 파일은 보내지 않는다, #766). 카드가 만드는 중이든 준비됐든 실패했든 같은 글이다
			const res = await shareInvite(code, shareText);
			if (res === 'copied') notice(m.linkCopied);
			else if (res === 'failed') notice(m.copyFailed);
		} finally {
			sharing = false;
		}
	}
</script>

<Sheet size="fit" title={m.title} {onclose}>
	<div class="invite">
		{#if card.phase === 'making'}
			<div class="card making" role="status" style:background={christmasCard.paper}>{m.making}</div>
		{:else if card.phase === 'ready' && card.url}
			<img class="card" style:background={christmasCard.paper} src={card.url} alt={plan.alt} width="1200" height="900" />
		{/if}
		<p class="lead">{m.line}</p>
		<button type="button" class="btn primary share" onclick={share}>
			<PixelIcon glyph="share" />{withCard ? m.sendCard : m.share}
		</button>
		<div class="linkbox">
			<span class="sr-only">{m.linkLabel}</span>
			<span class="url">{shownLink}</span>
			<button type="button" class="btn line sm" aria-label={m.copyLink} onclick={() => copy(link, m.linkCopied)}
				>{m.copyLink}</button
			>
		</div>
		<div class="coderow">
			<span class="codekey">{m.codeLabel}</span>
			<span class="code">{code}</span>
			<button type="button" class="btn line sm" aria-label={m.copyCode} onclick={() => copy(code, m.codeCopied)}
				>{m.copyCode}</button
			>
		</div>
	</div>
	<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => (toast = null)} />
</Sheet>

<style>
	.invite {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.card {
		display: block;
		width: 100%;
		max-width: 280px;
		aspect-ratio: 4 / 3;
		height: auto;
		margin: 0 auto;
		border: 2px solid var(--line);
		border-radius: 10px;
	}
	.card.making {
		display: grid;
		place-items: center;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.linkbox,
	.coderow {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 64px;
		padding: 8px 8px 8px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
	}
	.url {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--t-body);
		color: var(--ink);
	}
	.codekey {
		font: var(--t-label);
		color: var(--tx-sub);
	}
	.code {
		flex: 1;
		font: 700 var(--fs-4) / var(--lh-ui) var(--f-body);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.06em;
		color: var(--ink);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--btn-h);
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.sm {
		min-width: 64px;
	}
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.btn.share {
		width: 100%;
		gap: 8px;
	}
</style>
