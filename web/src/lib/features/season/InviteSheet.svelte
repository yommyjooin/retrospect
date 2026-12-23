<!--
  초대 시트(flows 0-15, flow-04-season.md 5-1·5-2, a4-season #14). 세 입구(만든 직후, 시즌 주인 머리 공유, 관리 "초대 링크 보내기")가 같은 시트다.
  위에서 아래로 안내 문장 → 링크 상자 + 복사 → 초대 코드 + 복사 → 맨 아래 가로 전체 주 버튼 "공유하기". 사람 수·답 수를 보이지 않는다(12-04 Q2-5).
  "공유하기"는 기기 공유 창을 연다(마당 머리 공유와 같은 shareInvite). 공유 창이 없으면 주소를 복사하고 링크 복사와 같은 토스트를 띄운다.
  사용자가 공유 창을 닫으면('cancelled') 아무것도 띄우지 않는다. 카카오 SDK·카카오톡 전용 버튼은 없다(#291).
  복사 알림은 시트 안 토스트(시트 밖 알림은 시트가 열린 동안 가려진다).
-->
<script lang="ts">
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { copyText } from './copy';
	import { inviteMessages as m } from './owner-messages';
	import { inviteUrl, shareInvite } from './share';

	let { code, onclose }: { code: string; onclose: () => void } = $props();

	const link = $derived(inviteUrl(location.origin, code));
	const shownLink = $derived(link.replace(/^https?:\/\//, ''));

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
			const res = await shareInvite(code, m.shareText);
			if (res === 'copied') notice(m.linkCopied);
			else if (res === 'failed') notice(m.copyFailed);
		} finally {
			sharing = false;
		}
	}
</script>

<Sheet size="fit" title={m.title} {onclose}>
	<div class="invite">
		<p class="lead">{m.line}</p>
		<div class="linkbox">
			<span class="sr-only">{m.linkLabel}</span>
			<span class="url">{shownLink}</span>
			<button type="button" class="btn line sm" aria-label={m.copyLink} onclick={() => copy(link, m.linkCopied)}
				>복사</button
			>
		</div>
		<div class="coderow">
			<span class="codekey">{m.codeLabel}</span>
			<span class="code">{code}</span>
			<button type="button" class="btn line sm" aria-label={m.copyCode} onclick={() => copy(code, m.codeCopied)}
				>복사</button
			>
		</div>
		<button type="button" class="btn primary share" onclick={share}>
			<PixelIcon glyph="share" />{m.share}
		</button>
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
