<!--
  시즌 만들기 4단계(flows 10 "단계", flow-04-season.md 1-1–4-5, 시안 flow-04-season.html).
  1 무엇을 돌아볼까요?(질문 세트 카드 넷, n일 챌린지는 "준비 중"으로 누를 수 없음, 테마 칸)
  2 질문 다듬기(구역 머리글로 묶은 카드, 고치기 시트, 맨 아래 "질문 더하기" → 구역 시트, 1–30개·200자, 0개로 다음이면 오류)
  3 공개일 · 시즌 이름(터치 기기는 기기 선택기, 컴퓨터는 달력·시각 목록 #461, 기본 12월 25일 저녁 7시 서울, 시즌 이름 1–40자, 공개일 질문 0–3개)
  4 누가 들어올까요?(링크가 있는 사람 / 나만) → 시즌 만들기
  - 진행 막대·단계 번호 없음(원칙). 바탕은 모두 종이, 머리는 1단계 빈칸 · ×, 2–4단계 ← · ×.
  - 단계와 시트는 이 화면 안 상태다(기록을 쌓지 않는다). 만든 뒤 이 주소는 마당으로 바뀐다(replaceState).
  - 만들기 실패는 시트(적은 내용 유지, 다시 만들기), 하루 20개는 길이로("{N}시간쯤", 시각 없음). 저절로 다시 보내지 않는다.
-->
<script lang="ts">
	import BackHead from '#lib/ui/BackHead.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { tick, untrack } from 'svelte';
	import BottomAction from '#lib/ui/BottomAction.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import {
		createBody,
		createSeason,
		draftQuestion,
		draftRevealQuestion,
		insertAtZoneEnd,
		moveWithinZone,
		QUESTION_MAX,
		REVEAL_QUESTION_MAX,
		questionsOf,
		replaceQuestion,
		revealIsFuture,
		THEME_MAX,
		TITLE_MAX,
		type CreateResult,
		type DraftQuestion,
		type DraftRevealQuestion,
		type SeasonDraft
	} from './create';
	import type { SeasonOptionsWire } from '#lib/api/index.js';
	import type { CreateSeasonBodyWire, VisibilityWire, ZoneWire } from './manage-wire';
	import { createMessages as m, visibilityNames, zoneNames } from './owner-messages';
	import QuestionEditSheet from './QuestionEditSheet.svelte';
	import SetArt from './SetArt.svelte';
	import { isAvailable, questionSetCopy, ZONES, type AvailableQuestionSet, type QuestionSetId } from './question-sets';
	import { radioKeydown } from './radio';
	import { DAY_MS, dateRange, dayLabel, defaultRevealAt, timeLabel } from './when';
	import DateTimeRows from './DateTimeRows.svelte';
	import WhoCards from './WhoCards.svelte';

	type Props = {
		options: SeasonOptionsWire;
		initialSet: AvailableQuestionSet;
		/** 만들었다. 링크 시즌이면 여는 쪽이 초대 시트를 띄운다 */
		oncreated: (code: string, visibility: VisibilityWire) => void;
		/** 그만두기(×) */
		onquit: () => void;
		/** 401: 세션이 끝났다 */
		onunauthorized: () => void;
	};

	let { options, initialSet, oncreated, onquit, onunauthorized }: Props = $props();
	const initial = untrack(() => initialSet);

	type Step = 1 | 2 | 3 | 4;
	let step = $state<Step>(1);
	const titles: Record<Step, string> = { 1: m.step1Title, 2: m.step2Title, 3: m.step3Title, 4: m.step4Title };
	const lines: Record<Step, string | null> = { 1: m.step1Line, 2: m.step2Line, 3: m.step3Line, 4: null };

	// --- 초안 ---
	const startedAt = Date.now();
	let set = $state<QuestionSetId>(initial.key);
	let theme = $state(questionSetCopy[initial.key].theme);
	let themeTouched = $state(false);
	let questions = $state<DraftQuestion[]>(questionsOf(initial));
	let questionsTouched = $state(false);
	let title = $state('');
	let revealAt = $state(untrack(() => defaultRevealAt(startedAt, options.default_reveal_time)));
	let revealQuestions = $state<DraftRevealQuestion[]>([draftRevealQuestion(initial.reveal_question)]);
	let revealQuestionsTouched = $state(false);
	let visibility = $state<VisibilityWire>('link');

	const range = dateRange(startedAt);
	let nowMs = $state(startedAt);

	/** 적은 것이 있나(× 그만두기 확인) */
	const written = $derived(
		title.trim() !== '' || themeTouched || questionsTouched || revealQuestionsTouched || step > 2
	);

	function pickSet(option: AvailableQuestionSet) {
		if (option.key === set) return;
		set = option.key;
		if (!themeTouched) theme = questionSetCopy[option.key].theme;
		// 세트를 바꾸면 질문은 새 세트로. 주인이 고친 공개일 질문은 그대로(시안 3-1R, 디자이너)
		questions = questionsOf(option);
		questionsTouched = false;
		if (!revealQuestionsTouched) revealQuestions = [draftRevealQuestion(option.reveal_question)];
	}

	// --- 단계 옮기기 ---
	let zeroError = $state(false);
	let titleError = $state('');
	let timeError = $state('');
	let main = $state<HTMLElement>();

	async function show(next: Step) {
		step = next;
		await tick();
		main?.scrollTo({ top: 0 });
		window.scrollTo({ top: 0 });
	}

	async function next() {
		if (step === 1) await show(2);
		else if (step === 2) {
			if (questions.length === 0) {
				zeroError = true;
				await tick();
				document.getElementById('add-question')?.scrollIntoView({ block: 'center' });
				return;
			}
			await show(3);
		} else if (step === 3) {
			nowMs = Date.now();
			titleError = title.trim() === '' ? m.emptyTitle : '';
			timeError = revealIsFuture(revealAt, nowMs) ? '' : m.pastTime;
			if (titleError || timeError) return;
			await show(4);
		}
	}

	function back() {
		if (step > 1) void show((step - 1) as Step);
	}

	// --- 시트 ---
	type SheetState =
		| { kind: 'add' }
		| { kind: 'edit'; q: DraftQuestion }
		| { kind: 'addReveal' }
		| { kind: 'editReveal'; q: DraftRevealQuestion }
		| { kind: 'failed' }
		| { kind: 'limited'; hours: number }
		| { kind: 'quit' }
		| null;
	let sheet = $state<SheetState>(null);
	const closeSheet = () => (sheet = null);

	function quit() {
		if (written) sheet = { kind: 'quit' };
		else onquit();
	}

	let highlight = $state<number | null>(null);

	function addDone(text: string, zone: ZoneWire | null) {
		const q = draftQuestion(text, zone ?? 'present');
		questions = insertAtZoneEnd(questions, q);
		questionsTouched = true;
		zeroError = false;
		sheet = null;
		highlight = q.key;
		setTimeout(() => {
			if (highlight === q.key) highlight = null;
		}, 1400);
	}

	function editDone(key: number, text: string, zone: ZoneWire | null) {
		questions = replaceQuestion(questions, key, text, zone ?? 'present');
		questionsTouched = true;
		sheet = null;
	}

	function removeQuestion(key: number) {
		// 만들기 중 빼기는 확인 없이 바로(저장 전이라 남는 것이 없다, 시안 디자이너)
		questions = questions.filter((x) => x.key !== key);
		questionsTouched = true;
		sheet = null;
	}

	function move(key: number, delta: -1 | 1) {
		questions = moveWithinZone(questions, key, delta);
		questionsTouched = true;
	}

	function addReveal(text: string) {
		if (revealQuestions.length >= REVEAL_QUESTION_MAX) return;
		revealQuestions.push(draftRevealQuestion(text));
		revealQuestionsTouched = true;
		closeSheet();
	}

	function editReveal(q: DraftRevealQuestion, text: string) {
		if (text !== q.text) {
			revealQuestions = revealQuestions.map((item) => (item.key === q.key ? { ...item, text } : item));
			revealQuestionsTouched = true;
		}
		closeSheet();
	}

	function removeReveal(q: DraftRevealQuestion) {
		revealQuestions = revealQuestions.filter((item) => item.key !== q.key);
		revealQuestionsTouched = true;
		closeSheet();
	}

	// --- 만들기 ---
	let busy = $state(false);
	let lastBody: CreateSeasonBodyWire | null = null;

	function draft(): SeasonDraft {
		return { set, theme, questions, title, revealAt, revealQuestions, visibility };
	}

	async function create(retry = false) {
		if (busy) return;
		busy = true;
		const body = retry && lastBody ? lastBody : createBody(draft());
		lastBody = body;
		const res: CreateResult = await createSeason(body);
		busy = false;
		if (res.kind === 'created') {
			oncreated(res.code, res.visibility);
			return;
		}
		if (res.kind === 'unauthorized') onunauthorized();
		else if (res.kind === 'limited') sheet = { kind: 'limited', hours: res.hours };
		else if (res.kind === 'reveal_passed') {
			sheet = null;
			nowMs = Date.now();
			timeError = m.pastTime;
			await show(3);
		} else sheet = { kind: 'failed' };
	}

	function retry() {
		sheet = null;
		void create(true);
	}

	const grouped = $derived(ZONES.map((z) => ({ zone: z, list: questions.filter((q) => q.zone === z) })));
</script>

<div class="flow surface-paper paper-screen">
	<BackHead label={m.back} onclick={step === 1 ? undefined : back} sticky>
		{#snippet end()}
			<button type="button" class="icon" aria-label={m.quit} onclick={quit}>
				<PixelIcon glyph="close" />
			</button>
		{/snippet}
	</BackHead>

	<main class="fscroll" bind:this={main}>
		<div class="ftitle">
			<h1>{titles[step]}</h1>
			{#if lines[step]}<p class="lead">{lines[step]}</p>{/if}
		</div>

		{#if step === 1}
			<div class="tiles" role="radiogroup" aria-label={m.setsLabel}>
				{#each options.question_sets as option (option.key)}
					{@const s = questionSetCopy[option.key]}
					{#if !isAvailable(option)}
						<button
							type="button"
							role="radio"
							class="tset off"
							aria-checked="false"
							aria-disabled="true"
							aria-label="{s.name}, {m.preparing}"
							tabindex="-1"
						>
							<span class="face off"><SetArt art={option.key} /></span>
							<span class="nm2">
								<span class="tname">{s.name}</span>
								<span class="tline">{s.line}</span>
							</span>
							<span class="stamp">{m.preparing}</span>
						</button>
					{:else}
						{@const id = option.key}
						<button
							type="button"
							role="radio"
							class="tset"
							aria-checked={set === id}
							tabindex={set === id ? 0 : -1}
							onclick={() => pickSet(option)}
							onkeydown={radioKeydown}
						>
							<span class="face"><SetArt art={option.key} /></span>
							<span class="nm2">
								<span class="tname">{s.name}</span>
								<span class="tline">{s.line}</span>
							</span>
							{#if set === id}<span class="chk" aria-hidden="true">✓</span>{/if}
						</button>
					{/if}
				{/each}
			</div>
			<Field
				label={m.themeLabel}
				maxlength={THEME_MAX}
				autocomplete="off"
				bind:value={theme}
				oninput={() => (themeTouched = true)}
			/>
		{:else if step === 2}
			<div class="qlist">
				{#each grouped as g (g.zone)}
					<section class="zone" aria-labelledby="zone-{g.zone}">
						<h2 class="zh" id="zone-{g.zone}">{zoneNames[g.zone]}</h2>
						<ul>
							{#each g.list as q, i (q.key)}
								<li class="q13" class:hl={highlight === q.key}>
									<button type="button" class="qbtn" onclick={() => (sheet = { kind: 'edit', q })}>
										<span class="qt">{q.text}</span>
										<span class="arr" aria-hidden="true">›</span>
									</button>
									{#if g.list.length > 1}
										<!-- 구역 안에서만 옮긴다(12-04 선택지 5-2). 옮길 수 없는 쪽 단추는 두지 않는다(흐린 버튼 없음) -->
										<span class="moves">
											{#if i > 0}
												<button
													type="button"
													class="mv"
													aria-label="{q.text} {m.moveUp}"
													onclick={() => move(q.key, -1)}>▲</button
												>
											{:else}
												<span class="mvgap" aria-hidden="true"></span>
											{/if}
											{#if i < g.list.length - 1}
												<button
													type="button"
													class="mv"
													aria-label="{q.text} {m.moveDown}"
													onclick={() => move(q.key, 1)}>▼</button
												>
											{:else}
												<span class="mvgap" aria-hidden="true"></span>
											{/if}
										</span>
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/each}
				{#if questions.length < QUESTION_MAX}
					<button type="button" id="add-question" class="btn line addq" onclick={() => (sheet = { kind: 'add' })}
						>{m.addQuestion}</button
					>
				{:else}
					<p class="thirty">{m.thirty}</p>
				{/if}
				{#if zeroError}<p class="error" role="alert">{m.noQuestions}</p>{/if}
			</div>
		{:else if step === 3}
			<div class="stack">
				<DateTimeRows
					bind:value={revealAt}
					{nowMs}
					min={range.min}
					max={range.max}
					minAt={nowMs + 1}
					maxAt={nowMs + 365 * DAY_MS}
					error={timeError}
					onchange={() => (timeError = '')}
				/>
				<Field
					label={m.titleLabel}
					maxlength={TITLE_MAX}
					autocomplete="off"
					enterkeyhint="done"
					bind:value={title}
					error={titleError}
					oninput={() => (titleError = '')}
				/>
				<section class="rq" aria-labelledby="create-reveal-questions">
					<h2 class="label" id="create-reveal-questions">{m.revealQuestionLabel}</h2>
					<span class="c-open">{m.revealChip}</span>
					{#if revealQuestions.length}
						<ul class="rq-list" role="list">
							{#each revealQuestions as q (q.key)}
								<li>
									<button type="button" class="rqcard" onclick={() => (sheet = { kind: 'editReveal', q })}>
										<span class="qt">{q.text}</span>
										<span class="arr" aria-hidden="true">›</span>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
					{#if revealQuestions.length < REVEAL_QUESTION_MAX}
						<button type="button" class="btn line" onclick={() => (sheet = { kind: 'addReveal' })}>{m.addQuestion}</button>
					{/if}
				</section>
			</div>
		{:else}
			<div class="stack">
				<WhoCards bind:value={visibility} label={m.step4Title} />
				<section class="summary">
					<h2 class="label">{m.summaryLabel}</h2>
					<dl>
						<div><dt>{m.titleLabel}</dt><dd>{title.trim()}</dd></div>
						{#if theme.trim() !== ''}<div><dt>{m.themeLabel}</dt><dd>{theme.trim()}</dd></div>{/if}
						<div>
							<dt>{m.questionLabel}</dt>
							<dd>{questions[0]?.text ?? ''}{questions.length > 1 ? ' …' : ''}</dd>
						</div>
						<div><dt>{m.dateKey}</dt><dd>{dayLabel(revealAt, nowMs)} {timeLabel(revealAt)}</dd></div>
						<div><dt>{m.step4Title}</dt><dd>{visibilityNames[visibility].name}</dd></div>
					</dl>
				</section>
			</div>
		{/if}
	</main>

	<BottomAction>
		{#if step < 4}
			<button type="button" class="btn primary" onclick={next}>{m.next}</button>
		{:else}
			<button type="button" class="btn primary" disabled={busy} onclick={() => create()}
				>{busy ? m.creating : m.create}</button
			>
		{/if}
	</BottomAction>
</div>

{#if sheet?.kind === 'add'}
	<QuestionEditSheet
		title={m.addTitle}
		text=""
		zone="present"
		zoneLabel={m.addZoneLabel}
		submit={m.add}
		onsubmit={addDone}
		onclose={closeSheet}
	/>
{:else if sheet?.kind === 'edit'}
	{@const q = sheet.q}
	<QuestionEditSheet
		title={m.editTitle}
		text={q.text}
		zone={q.zone}
		submit={m.keep}
		onsubmit={(text: string, zone: ZoneWire | null) => editDone(q.key, text, zone)}
		onclose={closeSheet}
	>
		{#snippet actions()}
			<button type="button" class="btn dl" onclick={() => removeQuestion(q.key)}>{m.remove}</button>
		{/snippet}
	</QuestionEditSheet>
{:else if sheet?.kind === 'addReveal'}
	<QuestionEditSheet
		title={m.addRevealTitle}
		line={m.revealQuestionLine}
		text=""
		zone={null}
		submit={m.add}
		onsubmit={addReveal}
		onclose={closeSheet}
	/>
{:else if sheet?.kind === 'editReveal'}
	{@const q = sheet.q}
	<QuestionEditSheet
		title={m.revealQuestionLabel}
		line={m.revealQuestionLine}
		text={q.text}
		zone={null}
		submit={m.keep}
		onsubmit={(text: string) => editReveal(q, text)}
		onclose={closeSheet}
	>
		{#snippet actions()}
			<button type="button" class="btn dl" onclick={() => removeReveal(q)}>{m.remove}</button>
		{/snippet}
	</QuestionEditSheet>
{:else if sheet?.kind === 'failed'}
	<Sheet title={m.failedTitle} onclose={closeSheet}>
		<div class="sheetbody">
			<p class="lead">{m.failedLine}</p>
			<button type="button" class="btn line" onclick={retry}>{m.retry}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'limited'}
	<Sheet title={m.limitedTitle} onclose={closeSheet}>
		<div class="sheetbody">
			<p class="lead">{m.limitedLine(sheet.hours)}</p>
		</div>
	</Sheet>
{:else if sheet?.kind === 'quit'}
	<Sheet title={m.quitTitle} onclose={closeSheet}>
		<div class="sheetbody">
			<p class="lead">{m.quitLine}</p>
			<button type="button" class="btn line" onclick={closeSheet}>{m.quitKeep}</button>
			<button type="button" class="btn danger" onclick={onquit}>{m.quitConfirm}</button>
		</div>
	</Sheet>
{/if}

<style>
	.flow {
		min-height: 100dvh;
		background: var(--paper);
		color: var(--tx);
	}
	.icon {
		width: 48px;
		height: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.fscroll {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 8px var(--pad) calc(var(--btn-h) + 48px);
	}
	.ftitle {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h1 {
		font: var(--t-screen);
		color: var(--tx);
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px;
	}
	.tset {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		padding: 0;
		overflow: hidden;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
		text-align: left;
		box-shadow: var(--shadow);
		cursor: pointer;
	}
	.tset[aria-checked='true'] {
		outline: 3px solid var(--ink);
		outline-offset: 3px;
		transform: translateY(3px);
		box-shadow: var(--shadow-press);
	}
	.tset.off {
		background: var(--paper2);
		box-shadow: none;
		cursor: default;
	}
	.tset.off .tname {
		color: var(--meta);
	}
	/* 그림 면: 높이 84(아래 선 2 포함), 그림을 가운데 둔다(#464) */
	.face {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		height: 84px;
		background: var(--paper2);
		border-bottom: 2px solid var(--ink);
	}
	.face.off {
		opacity: 0.45;
	}
	.nm2 {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		padding: 8px 12px 10px;
	}
	.tname {
		font: var(--t-row);
	}
	.tline {
		font: var(--t-meta);
		color: var(--sub);
	}
	.stamp {
		position: absolute;
		top: 10px;
		right: 8px;
		padding: 4px 8px;
		border: 2px solid var(--ink);
		border-radius: 6px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-pixel);
		transform: rotate(-6deg);
	}
	.chk {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 30px;
		height: 30px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background: var(--ink);
		color: #fff;
		font: var(--t-button-s);
	}
	.qlist {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.zone ul {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.zh {
		margin-bottom: 8px;
		font: var(--t-label);
		color: var(--tx);
	}
	.q13 {
		display: flex;
		align-items: stretch;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		box-shadow: 0 3px 0 var(--ink);
		transition: background 300ms;
	}
	.q13.hl {
		background: var(--cta-soft, #ffe2c4);
	}
	.qbtn {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 56px;
		padding: 10px 12px;
		border: 0;
		background: none;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.qt {
		flex: 1;
		overflow-wrap: anywhere;
		font: var(--t-body);
		color: var(--ink);
	}
	.arr {
		font: var(--t-row);
		color: var(--sub);
	}
	.moves {
		display: flex;
		flex-direction: column;
		border-left: 1px dashed var(--hair);
	}
	.mv {
		width: 48px;
		height: 48px;
		border: 0;
		background: none;
		color: var(--ink);
		font: var(--t-meta);
		cursor: pointer;
	}
	.mvgap {
		width: 48px;
		height: 48px;
	}
	.thirty {
		font: var(--t-body);
		color: var(--tx);
	}
	.error {
		font: var(--t-error);
		color: var(--err);
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.label {
		font: var(--t-label);
		color: var(--tx);
	}
	.rq {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.rq-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
		list-style: none;
	}
	.rqcard {
		display: flex;
		width: 100%;
		align-items: center;
		gap: 8px;
		min-height: 56px;
		padding: 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
		text-align: left;
		box-shadow: 0 3px 0 var(--ink);
		cursor: pointer;
	}
	.c-open {
		align-self: flex-start;
		padding: 4px 8px;
		border-radius: 999px;
		background: #ffd6de;
		color: var(--ink);
		font: var(--t-pixel);
	}
	.summary {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	dl {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	dl div {
		display: flex;
		gap: 12px;
	}
	dt {
		flex: none;
		width: 88px;
		font: var(--t-label);
		color: var(--sub);
	}
	dd {
		font: var(--t-body);
		color: var(--ink);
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
	.btn.danger {
		background: var(--err);
		color: #fff;
	}
	.btn:disabled {
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
	.sheetbody {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
</style>
