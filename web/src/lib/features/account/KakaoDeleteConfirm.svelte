<!--
  카카오 계정의 계정 삭제 다시 확인 부분(#30, flows 12절 "카카오 계정의 다시 확인" 화면 순서 1–3).
  계정 삭제 미리 보기 화면(지울 것 목록, 되돌릴 수 없다는 한 줄, "그만두기")이 login_method === 'kakao'일 때 문자 인증 대신 넣는다.
  - 설명 한 줄 + 주 버튼 "카카오로 확인하기". 누르면 돌아갈 곳(계정 삭제 다시 확인, 시작한 곳 = 지금 경로)만 탭 저장소에 두고
    POST /auth/kakao/start {"purpose":"account_delete"} → 카카오로 전체 페이지 이동. 따로 누르는 "지우기" 버튼은 없다.
  - start 실패면 옮기지 않고 "아직 아무것도 지워지지 않았어요."
  - 돌아온 뒤의 한 문장(line)은 돌아온 주소 처리(kakaoDelete.ts finishKakaoDelete)가 정해 미리 보기에 넘긴다.
  DeleteAccount(/more/delete)의 미리 보기 .actions에 들어간다(#30 웹 마무리). "그만두기"는 DeleteAccount가 그대로 둔다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { goKakao } from '#lib/features/auth/index.js';
	import { messages } from './messages';

	type Props = {
		/** 시작한 곳(미리 보기) 경로 */
		from: string;
		/** 돌아온 뒤 보일 한 문장. null이면 없음 */
		line?: 'mismatch' | 'failed' | null;
	};

	let { from, line = null }: Props = $props();
	let shown = $state(untrack(() => line));
	let leaving = $state(false);

	const text = $derived(
		shown === 'mismatch'
			? messages.errors['POST /me/delete/kakao kakao_mismatch']
			: shown === 'failed'
				? messages.deleteKakaoFailed
				: ''
	);

	async function confirm() {
		if (leaving) return;
		shown = null;
		leaving = true;
		const res = await goKakao({ kind: 'account_delete' }, from);
		if (res === 'failed') {
			leaving = false;
			shown = 'failed';
		}
	}
</script>

<div class="confirm">
	<p class="line">{messages.deleteKakaoLine}</p>
	<button type="button" class="btn primary" disabled={leaving} aria-busy={leaving} onclick={confirm}
		>{messages.deleteKakaoConfirm}</button
	>
	{#if text}
		<p class="errtag" role="alert">{text}</p>
	{/if}
</div>

<style>
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.line {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--btn-h);
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
		box-shadow: var(--shadow);
	}
	.btn:disabled {
		background: transparent;
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
	.errtag {
		padding: 10px 12px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--err);
		font: var(--t-error);
	}
</style>
