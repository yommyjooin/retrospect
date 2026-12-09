<!--
  초대 시트(flows 0-15, flow-04-season.md 5-1·5-2, a4-season #14). 세 입구(만든 직후, 시즌 주인 머리 공유, 관리 "초대 링크 보내기")가 같은 시트다.
  링크 상자 + 복사 → 카카오톡으로 보내기 → 초대 코드 + 복사. 사람 수·답 수를 보이지 않는다(12-04 Q2-5).
  카카오톡 버튼은 기기 공유 창을 연다(카카오 SDK는 앱 키가 필요해 아직 없다, #171 남은 것). 공유 창이 없으면 링크를 복사한다.
  복사 알림은 시트 안 토스트(시트 밖 알림은 시트가 열린 동안 가려진다).
-->
<script lang="ts">
	import { getPlatform } from '#lib/platform/index.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { copyText, inviteLink } from './copy';
	import { inviteMessages as m } from './owner-messages';

	let { code, onclose }: { code: string; onclose: () => void } = $props();

	const link = $derived(inviteLink(code));
	const shownLink = $derived(link.replace(/^https?:\/\//, ''));

	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	async function copy(text: string, done: string) {
		notice((await copyText(text)) ? done : m.copyFailed);
	}

	async function kakao() {
		const res = await (await getPlatform()).share.share({ text: m.shareText, url: link });
		if (res === 'copied') notice(m.linkCopied);
		else if (res === 'failed') notice(m.copyFailed);
	}
</script>

<Sheet title={m.title} {onclose}>
	<div class="invite">
		<p class="lead">{m.line}</p>
		<div class="linkbox">
			<span class="sr-only">{m.linkLabel}</span>
			<span class="url">{shownLink}</span>
			<button type="button" class="btn line sm" aria-label={m.copyLink} onclick={() => copy(link, m.linkCopied)}
				>복사</button
			>
		</div>
		<button type="button" class="btn kakao" onclick={kakao}>{m.kakao}</button>
		<div class="coderow">
			<span class="codekey">{m.codeLabel}</span>
			<span class="code">{code}</span>
			<button type="button" class="btn line sm" aria-label={m.copyCode} onclick={() => copy(code, m.codeCopied)}
				>복사</button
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
	.btn.line {
		background: var(--paper);
		color: var(--ink);
	}
	.btn.sm {
		min-height: 48px;
		min-width: 64px;
		font: var(--t-button-s);
	}
	.btn.kakao {
		width: 100%;
		background: #fee500;
		color: var(--ink);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
