<!--
  "질문 추가하기" 시트(시즌 주인이 질문을 추가할 수 있는 때를 정한다, flows 10 "질문 보태기 마감 정하기", #737). 만들기 4단계와 시즌 관리가 같이 쓴다.
  카드 둘 "공개될 때까지" / "날짜 정하기"(`ChoiceCards`), 둘째를 고르면 그 아래 날짜·시각 줄(`DateTimeRows`), 맨 아래 [저장].
  - 처음 값: 정한 값이 있으면 그 값("날짜 정하기"), 없으면 "공개될 때까지"이고 날짜·시각은 공개일과 공개 시각이다.
  - 고를 수 있는 때는 지금보다 뒤, 공개 시각까지(같아도 됨). 밖이면 칸 아래 한 줄을 내고 `onsave`를 부르지 않는다.
  - 바꾼 것이 없으면 요청 없이 닫는다(`onsave`가 아니라 `onclose`). 요청은 부르는 쪽이 보내고(`busy`·`error`로 알린다), 보내는 중 다시 눌러도 한 번이다.
  - 값은 시각(ms) 또는 null(공개될 때까지). 서버 마감 값과 공개 시각을 견주는 일은 부르는 쪽이 `chosen`으로 정해 넘긴다.
-->
<script lang="ts">
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { deadlineInRange } from './contribute-deadline';
	import { deadlineMessages as m } from './contribute-messages';
	import ChoiceCards from './ChoiceCards.svelte';
	import DateTimeRows from './DateTimeRows.svelte';
	import { dateRange, seoulDate } from './when';

	type Props = {
		/** 공개 시각(ms) */
		revealMs: number;
		/** 지금 정한 값(ms). 정하지 않았으면 null */
		chosen: number | null;
		/** 지금(ms). 부르는 쪽이 시트를 열 때 정한다 */
		nowMs: number;
		busy?: boolean;
		/** 서버가 거절한 문장·실패 한 줄(요청 뒤). 고른 값은 그대로 남는다 */
		error?: string;
		onsave: (value: number | null) => void;
		onclose: () => void;
	};

	let { revealMs, chosen, nowMs, busy = false, error = '', onsave, onclose }: Props = $props();

	type Mode = 'reveal' | 'date';
	// 처음 값만 props에서 받는다. 그 뒤는 시트 안에서 바뀐다
	let mode = $state<Mode>((() => (chosen === null ? 'reveal' : 'date'))());
	let at = $state<number>((() => chosen ?? revealMs)());
	let local = $state('');

	const range = $derived(dateRange(nowMs));
	const shownError = $derived(local !== '' ? local : error);
	const minDate = $derived(range.min);
	/** 날짜 선택기의 위끝은 공개 날짜다 */
	const maxDate = $derived(seoulDate(revealMs));

	function save() {
		if (busy) return;
		if (mode === 'reveal') {
			if (chosen === null) return onclose();
			return onsave(null);
		}
		if (!deadlineInRange(at, nowMs, revealMs)) {
			local = m.range;
			return;
		}
		if (chosen === at) return onclose();
		onsave(at);
	}
</script>

<Sheet title={m.sheetTitle} {onclose}>
	<div class="sb">
		<p class="lead">{m.sheetLine}</p>
		<ChoiceCards
			bind:value={mode}
			label={m.sheetTitle}
			options={[
				{ value: 'reveal', name: m.untilReveal },
				{ value: 'date', name: m.pickDate }
			]}
			onchange={() => (local = '')}
		/>
		{#if mode === 'date'}
			<DateTimeRows
				bind:value={at}
				{nowMs}
				min={minDate}
				max={maxDate}
				minAt={nowMs}
				maxAt={revealMs}
				error={shownError}
				onchange={() => (local = '')}
			/>
		{:else if shownError}
			<p class="error" role="alert">{shownError}</p>
		{/if}
		<button type="button" class="btn primary" aria-disabled={busy} onclick={save}>{m.save}</button>
	</div>
</Sheet>

<style>
	.sb {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.error {
		font: var(--t-error);
		color: var(--err);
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
	}
	.btn[aria-disabled='true'] {
		border-style: dashed;
		color: var(--sub);
		cursor: default;
	}
</style>
