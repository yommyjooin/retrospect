<!--
  시즌 만들기 4단계(flows 10 "단계", flow-04-season.md 1-1–4-5, 시안 flow-04-season.html).
  1 무엇을 돌아볼까요?(질문 세트 카드 넷, n일 챌린지는 "준비 중"으로 누를 수 없음, 테마 칸)
  2 질문 다듬기(구역 머리글로 묶은 카드, 고치기 시트, 맨 아래 "질문 더하기" → 구역 시트, 1–30개·200자, 0개로 다음이면 오류)
  3 공개일 · 시즌 이름(터치 기기는 기기 선택기, 컴퓨터는 달력·시각 목록 #461, 기본 12월 25일 저녁 7시 서울, 시즌 이름 1–40자·미리 채움·지우기 ×·31자부터 "n/40" #675, 공개일 질문 0–3개)
  4 누가 들어올까요?(링크가 있는 사람 / 나만) + 요약 "이렇게 만들어요"(종이 카드, #675) → 시즌 만들기
  - 2단계 편집 모드(#675 5절): 평소 줄은 [글 ›], "편집"을 누르면 [−][글][≡]. − 는 바로 빼고 "되돌리기" 토스트(원래 구역·자리로).
  - 진행 막대·단계 번호 없음(원칙). 바탕은 모두 종이, 머리는 1단계 빈칸 · ×, 2–4단계 ← · ×.
  - 단계와 시트는 이 화면 안 상태다(기록을 쌓지 않는다). 만든 뒤 이 주소는 마당으로 바뀐다(replaceState).
  - 만들기 실패는 시트(적은 내용 유지, 다시 만들기), 하루 20개는 길이로("{N}시간쯤", 시각 없음). 저절로 다시 보내지 않는다.
-->
<script lang="ts">
	import BackHead from '#lib/ui/BackHead.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { tick, untrack } from 'svelte';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import BottomAction from '#lib/ui/BottomAction.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import {
		createBody,
		createSeason,
		defaultTitle,
		draftQuestion,
		draftRevealQuestion,
		insertAtZoneEnd,
		insertAtZoneIndex,
		moveToZoneIndex,
		QUESTION_MAX,
		REVEAL_QUESTION_MAX,
		questionsOf,
		replaceQuestion,
		rowAfterRemoval,
		revealIsFuture,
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
	import ReorderList from './ReorderList.svelte';
	import SetArt from './SetArt.svelte';
	import { isAvailable, questionSetCopy, ZONES, type AvailableQuestionSet, type QuestionSetId } from './question-sets';
	import { radioKeydown } from './radio';
	import { DAY_MS, dateRange, dayLabel, defaultRevealAt, seoulDate, timeLabel } from './when';
	import DateTimeRows from './DateTimeRows.svelte';
	import DeadlineSheet from './DeadlineSheet.svelte';
	import { clampDeadlineToReveal, deadlineRequestValue, deadlineValueText } from './contribute-deadline';
	import { deadlineMessages as dm } from './contribute-messages';
	import NameField from './NameField.svelte';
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
	let questions = $state<DraftQuestion[]>(questionsOf(initial));
	let questionsTouched = $state(false);
	// 시즌 이름: 처음 골라진 세트로 미리 채운다. 손대지 않은 이름만 세트를 따라 바뀐다(#675 4절). {올해}는 만들기를 연 때의 서울 연도
	const year = seoulDate(startedAt).slice(0, 4);
	const titleFor = (key: QuestionSetId) =>
		defaultTitle(key === 'year_end' || key === 'relationship' ? questionSetCopy[key].name : null, year);
	let title = $state(titleFor(initial.key));
	let titleTouched = $state(false);
	let revealAt = $state(untrack(() => defaultRevealAt(startedAt, options.default_reveal_time)));
	let revealQuestions = $state<DraftRevealQuestion[]>([draftRevealQuestion(initial.reveal_question)]);
	let revealQuestionsTouched = $state(false);
	let visibility = $state<VisibilityWire>('link');
	/** 질문 추가 마감(#737): 시즌 주인이 정한 시각(ms), 정하지 않았으면 null = 공개될 때까지. 만들기 초안에만 있다.
	 *  "나만"을 골라도 지우지 않는다(보내지 않을 뿐, 링크로 돌아오면 정한 값이 돌아온다) */
	let contributeChosen = $state<number | null>(null);
	/** 만들 때 서버가 정한 때를 거절했다(그사이 지남): "질문 추가하기" 줄 아래 한 줄 */
	let contributeError = $state('');
	// 공개일을 정한 마감보다 이르게 바꾸면 "공개될 때까지"로 돌아간다(저장된 값이 아직 없다, flows 10 경계)
	$effect(() => {
		const reveal = revealAt;
		untrack(() => {
			contributeChosen = clampDeadlineToReveal(contributeChosen, reveal);
		});
	});

	const range = dateRange(startedAt);
	let nowMs = $state(startedAt);

	/** 적은 것이 있나(× 그만두기 확인) */
	const written = $derived(
		titleTouched || questionsTouched || revealQuestionsTouched || step > 2
	);

	function pickSet(option: AvailableQuestionSet) {
		if (option.key === set) return;
		set = option.key;
		if (!titleTouched) title = titleFor(option.key);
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
		titleError = '';
		editing = false;
		dropToast();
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
			if (titleError || timeError) {
				await tick();
				// 화면에서 가장 위에 있는 오류 칸으로(공개일 줄이 시즌 이름 칸보다 위). 화면 밖이면 보이게 스크롤된다
				main?.querySelector<HTMLElement>('[data-error-focus], [aria-invalid="true"]')?.focus();
				return;
			}
			await show(4);
		}
	}

	/**
	 * 이어진 누름(click의 detail ≥ 2, flows 10 "이어진 누름"): 같은 자리의 아래 주 버튼을 거듭 누르면 두 번째부터는 새 단계의 버튼에 떨어진다. 버린다.
	 * 키보드 Enter·Space는 detail 0이라 늘 일을 한다
	 */
	const isRepeatPress = (e: MouseEvent) => e.detail >= 2;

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
		| { kind: 'contribute' }
		| null;
	let sheet = $state<SheetState>(null);
	const closeSheet = () => (sheet = null);

	function quit() {
		editing = false;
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

	// --- 질문 다듬기 편집 모드와 빼기·되돌리기(#675 5절) ---
	let editing = $state(false);
	let toast = $state<{ text: string; key: number; undo: boolean } | null>(null);
	let toastKey = 0;
	/** 되돌릴 수 있는 마지막 빼기: 그 질문과 구역 안 자리 */
	let removed: { q: DraftQuestion; index: number } | null = null;

	function showToast(text: string, undo: boolean) {
		toastKey += 1;
		toast = { text, key: toastKey, undo };
	}
	function dropToast() {
		toast = null;
		removed = null;
	}

	function focusRow(key: number | 'add', kind: 'minus' | 'text') {
		void tick().then(() => {
			const el =
				key === 'add'
					? document.getElementById('add-question')
					: main?.querySelector<HTMLElement>(kind === 'minus' ? `[data-minus="${key}"]` : `[data-qtext="${key}"]`);
			el?.focus();
		});
	}

	/** 만들기 중 빼기는 확인 없이 바로(저장 전이라 남는 것이 없다). 되돌리기 토스트가 뜬다 */
	function removeQuestion(key: number) {
		const q = questions.find((x) => x.key === key);
		if (!q) return;
		const index = questions.filter((x) => x.zone === q.zone).findIndex((x) => x.key === key);
		questions = questions.filter((x) => x.key !== key);
		questionsTouched = true;
		sheet = null;
		removed = { q, index };
		showToast(m.removedToast, true);
		const target = rowAfterRemoval(questions, (x) => x.zone, q.zone, index);
		if (questions.length === 0) {
			editing = false;
			focusRow('add', 'text');
		} else if (target) focusRow(target.key, editing ? 'minus' : 'text');
	}

	function undoRemove() {
		const r = removed;
		if (!r) return;
		removed = null;
		if (questions.length >= QUESTION_MAX) {
			showToast(m.thirty, false);
			return;
		}
		questions = insertAtZoneIndex(questions, r.q, r.index);
		questionsTouched = true;
		zeroError = false;
		toast = null;
		focusRow(r.q.key, editing ? 'minus' : 'text');
	}

	function move(key: string | number, toIndex: number): boolean {
		questions = moveToZoneIndex(questions, Number(key), toIndex);
		questionsTouched = true;
		return true;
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
		return { set, questions, title, revealAt, revealQuestions, visibility, contributeClosesAt: visibility === 'link' ? contributeChosen : null };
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
		else if (res.kind === 'contribute_passed') {
			// 4단계에 머문다. 적은 내용은 그대로, "질문 추가하기" 줄 아래 한 줄
			sheet = null;
			nowMs = Date.now();
			contributeError = dm.range;
		}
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

	<main class="fscroll" class:toasting={toast !== null} bind:this={main}>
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
		{:else if step === 2}
			<div class="qlist">
				{#each grouped as g, gi (g.zone)}
					<section class="zone" aria-labelledby="zone-{g.zone}">
						<div class="zhead">
							<h2 class="zh" id="zone-{g.zone}">{zoneNames[g.zone]}</h2>
							{#if gi === 0 && questions.length > 0}
								<button type="button" class="btn ghost" onclick={() => (editing = !editing)}
									>{editing ? m.editDone : m.edit}</button
								>
							{/if}
						</div>
						<ReorderList
							items={g.list}
							keyOf={(q: DraftQuestion) => q.key}
							labelOf={(q: DraftQuestion) => q.text}
							onmove={move}
							{editing}
							removeName={(q: DraftQuestion) => m.removeName(q.text)}
							onremove={(q: DraftQuestion) => removeQuestion(q.key)}
						>
							{#snippet card(q: DraftQuestion)}
								<button
									type="button"
									class="qbtn"
									class:hl={highlight === q.key}
									data-qtext={q.key}
									onclick={() => (sheet = { kind: 'edit', q })}
								>
									<span class="qt">{q.text}</span>
									<span class="arr" aria-hidden="true">›</span>
								</button>
							{/snippet}
						</ReorderList>
					</section>
				{/each}
				{#if editing}
					<!-- 편집 모드는 빼기와 순서만 한다: 더하기도 30개 문장도 없다 -->
				{:else if questions.length < QUESTION_MAX}
					<button type="button" id="add-question" class="btn line sm addq" onclick={() => (sheet = { kind: 'add' })}
						><span aria-hidden="true">+</span> {m.addQuestion}</button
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
				<NameField
					label={m.titleLabel}
					max={TITLE_MAX}
					enterkeyhint="done"
					bind:value={title}
					error={titleError}
					ontouch={() => (titleTouched = true)}
					onedit={(v: string) => {
						if (v.trim() !== '') titleError = '';
					}}
				/>
				<section class="rq" aria-labelledby="create-reveal-questions">
					<div class="rqh">
						<h2 class="label" id="create-reveal-questions">{m.revealQuestionLabel}</h2>
						<span class="c-open">{m.revealChip}</span>
					</div>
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
						<button type="button" class="btn line sm addq" onclick={() => (sheet = { kind: 'addReveal' })}
							><span aria-hidden="true">+</span> {m.addQuestion}</button
						>
					{/if}
				</section>
			</div>
		{:else}
			<div class="stack">
				<WhoCards bind:value={visibility} label={m.step4Title} />
				{#if visibility === 'link'}
					<div class="crow">
						<button
							type="button"
							class="row"
							aria-describedby={contributeError ? 'contribute-error' : undefined}
							onclick={() => {
								nowMs = Date.now();
								contributeError = '';
								sheet = { kind: 'contribute' };
							}}
						>
							<span class="key">{dm.row}</span>
							<span class="val">{deadlineValueText(contributeChosen ?? revealAt, revealAt, nowMs)}</span>
							<span class="arr" aria-hidden="true"></span>
						</button>
						{#if contributeError}<p class="error" id="contribute-error" role="alert">{contributeError}</p>{/if}
					</div>
				{/if}
				<section class="summary">
					<h2 class="label">{m.summaryLabel}</h2>
					<dl>
						<div><dt>{m.titleLabel}</dt><dd class="name">{title.trim()}</dd></div>
						<div>
							<dt>{m.questionLabel}</dt>
							<dd>
								{questions[0]?.text ?? ''}
								{#if questions.length > 1}<span class="more">{m.summaryMore(questions.length - 1)}</span>{/if}
							</dd>
						</div>
						<div><dt>{m.summaryReveal}</dt><dd>{dayLabel(revealAt, nowMs)} · {timeLabel(revealAt)}</dd></div>
						<div><dt>{m.summaryWho}</dt><dd>{visibilityNames[visibility].name}</dd></div>
					</dl>
				</section>
			</div>
		{/if}
	</main>

	<BottomAction>
		{#if step < 4}
			<button type="button" class="btn primary" onclick={(e) => !isRepeatPress(e) && next()}>{m.next}</button>
		{:else}
			<button type="button" class="btn primary" disabled={busy} onclick={(e) => !isRepeatPress(e) && create()}
				>{busy ? m.creating : m.create}</button
			>
		{/if}
	</BottomAction>
</div>

<ActionToast
	text={toast?.text ?? null}
	key={toast?.key}
	action={toast?.undo ? { label: m.undo, onclick: undoRemove } : undefined}
	onhide={dropToast}
	duration={5000}
/>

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
{:else if sheet?.kind === 'contribute'}
	<DeadlineSheet
		revealMs={revealAt}
		chosen={contributeChosen}
		{nowMs}
		onsave={(v: number | null) => {
			// 공개 시각과 같은 때를 고르면 "공개될 때까지"(null)로 둔다: 뒤에 공개일을 미뤄도 그대로 공개될 때까지다
			contributeChosen = deadlineRequestValue(v, revealAt) === null ? null : v;
			closeSheet();
		}}
		onclose={closeSheet}
	/>
{:else if sheet?.kind === 'failed'}
	<Sheet size="fit" title={m.failedTitle} onclose={closeSheet}>
		<div class="sheetbody">
			<p class="lead">{m.failedLine}</p>
			<button type="button" class="btn line" onclick={retry}>{m.retry}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'limited'}
	<Sheet size="fit" title={m.limitedTitle} onclose={closeSheet}>
		<div class="sheetbody">
			<p class="lead">{m.limitedLine(sheet.hours)}</p>
		</div>
	</Sheet>
{:else if sheet?.kind === 'quit'}
	<Sheet size="fit" title={m.quitTitle} onclose={closeSheet}>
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
	/* 토스트(고정, 아래에서 96px)가 떠 있는 동안은 맨 아래 줄·단추가 토스트 위로 올라올 만큼 더 스크롤된다 */
	.fscroll.toasting {
		padding-bottom: calc(var(--btn-h) + 48px + 80px);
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
		cursor: pointer;
	}
	.tset:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	/* 고른 카드는 이미 한 번 내려앉아 있다. 누르면 그만큼 더 내려앉는다 */
	.tset[aria-checked='true']:active:not(:disabled) {
		transform: translateY(calc(var(--btn-press-y, 2px) * 2));
	}
	/* 고른 카드: 바탕 --cta-soft + 눌림 + 체크 원. 바깥 줄은 고른 표시로 쓰지 않는다(#675 2절). 포커스 고리는 카드에서 띄운다 */
	.tset:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 4px;
	}
	.tset[aria-checked='true'] {
		background: var(--cta-soft);
		transform: translateY(var(--btn-press-y, 2px));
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
		font: var(--t-note);
		color: var(--tx-sub);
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
	.zhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 8px;
	}
	.zh {
		font: var(--t-label);
		color: var(--tx);
	}
	.addq {
		align-self: flex-start;
	}
	.zhead .btn.ghost {
		width: auto;
		padding: 0 4px;
	}
	.qbtn {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 56px;
		padding: 10px 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		transition: background 300ms;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.qbtn:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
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
	.qbtn.hl {
		background: var(--cta-soft);
	}
	.thirty {
		font: var(--t-body);
		color: var(--tx);
	}
	.error {
		font: var(--t-error);
		color: var(--err);
	}
	/* "질문 추가하기" 줄(#737): 관리의 정보 표 줄과 같은 모양, 줄 하나 */
	.crow {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.crow .row {
		display: grid;
		grid-template-columns: 1fr 18px;
		grid-template-areas: 'k k' 'v a';
		align-items: center;
		align-content: center;
		gap: 2px 8px;
		min-height: 72px;
		padding: 10px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
		text-align: left;
		font: inherit;
		cursor: pointer;
	}
	/* 테두리 면이 있는 줄은 버튼 규칙이다: 누르면 2px 내려앉고 그림자는 없다(system.md 3절) */
	.crow .row:active {
		transform: translateY(2px);
	}
	.crow .key {
		grid-area: k;
		font: var(--t-label);
		color: var(--sub);
	}
	.crow .val {
		grid-area: v;
		min-width: 0;
		font: var(--t-body);
		overflow-wrap: anywhere;
	}
	.crow .arr {
		grid-area: a;
		font: var(--t-row);
		color: var(--sub);
	}
	/* › 는 그림 글자라 글 내용에 넣지 않는다 */
	.crow .arr::after {
		content: '›';
	}
	.crow .error {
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
	.rqcard:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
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
		/* 3단계 누르는 상자는 평평하다(그림자 없음, #675 1절). 질문 다듬기 줄(.qbtn)도 평평하다 */
		box-shadow: none;
		cursor: pointer;
	}
	/* 머리글 바로 옆에 칩. 한 줄에 안 들어가면 칩이 머리글 아래로 접힌다 */
	.rqh {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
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
	/* 요약: 종이 카드 한 장. 줄마다 이름이 위, 값이 아래(#675 3절) */
	dl {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
	}
	dl div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	dt {
		font: var(--t-label);
		color: var(--sub);
	}
	dd {
		font: var(--t-body);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	dd.name {
		font: var(--t-title);
	}
	.more {
		font: var(--t-meta);
		color: var(--sub);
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
