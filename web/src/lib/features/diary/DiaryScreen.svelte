<!--
  다이어리 화면(web-client.md 1-2 `/diary`, flows 11 "다이어리", design/current/diary-more.md 1-1–6-4). 로그인한 사람의 내 답만.
  - 불러오기: GET /me/diary(시즌 묶음, 서버 순서). 끝까지 내리면 next_cursor로 다음 묶음을 받는다(무한 스크롤). 같은 시즌 id는 한 번만.
  - 동작: ⋯ → 동작 시트 → 고치기(같은 종이 글쓰기) / 나만 보기(확인 시트) / 다시 남기기(확인 없음) / 지우기(확인 시트).
    마지막 보이는 답(공개 전후)의 나만 보기·지우기는 시트 없이 토스트(화면이 센다). 서버 거절(409·404)은 토스트 + 목록 다시 불러오기.
    연 채 시즌이 닫혀 409 season_closed도 같다("이 시즌은 닫혔어요.", #360).
    연 채 질문이 보관·지워져 409 question_archived·question_deleted도 같다("이 질문은 이제 없어요.", #385). 글쓰기에서 받으면 글쓰기와 글을 남기고 문장만 보인다.
    닫힌 시즌의 답은 고치기 줄이 없다(#426 Q-426a). 글쓰기를 연 사이 시즌이 닫히면 토스트 + 같은 글쓰기가 읽기 전용(서버 본문)으로 바뀐다.
    일반 실패는 시트에 머문다(다시 남기기는 토스트).
  - 묶음 머리 꼬리표: 지운 시즌이면 "지운 시즌"만, 아니고 닫혔으면 "닫힘"(Q-322a, #360).
  - 남의 답·닉네임·개수를 받지도 그리지도 않는다. 이 화면은 초대 코드 요청을 하지 않는다.
  아래 탭은 부르는 쪽(routes)이 둔다(경로 표를 아는 곳).
-->
<script lang="ts">
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import { PaperWriter, PrivateSheet, answerMessages, drafts } from '#lib/features/answer/index.js';
	import Offline from '#lib/ui/Offline.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import AnswerCard from './AnswerCard.svelte';
	import ActionSheet from './ActionSheet.svelte';
	import DeleteSheet from './DeleteSheet.svelte';
	import { deleteDiaryAnswer, loadDiaryPage, patchDiaryAnswer, type ActionResult } from './api';
	import { messages } from './messages';
	import {
		findAnswer,
		isLastVisible,
		mergeSeasons,
		patchAnswer,
		refusalText,
		isQuestionGone,
		removeAnswer,
		rowsOf,
		seasonTag,
		showsPrivateTag,
		type DiarySeason,
		type Found,
		type Row
	} from './model';
	import type { LoadFailure } from '#lib/ui/messages.js';

	/** 세션이 끝났다(401): 부르는 쪽이 웹 첫 주소로 보낸다 */
	let { onunauthorized }: { onunauthorized: () => void } = $props();

	/** 쓰던 글 저장 자리(drafts의 code 칸). 마당의 초대 코드와 겹치지 않는 이름 */
	const DRAFT_CODE = 'diary';

	type View = 'loading' | 'failed' | 'ready';
	let view = $state<View>('loading');
	let failure = $state<LoadFailure>('server');
	let seasons = $state<DiarySeason[]>([]);
	let nextCursor = $state<string | null>(null);
	let moreState = $state<'idle' | 'loading' | 'failed'>('idle');
	/** 목록을 처음부터 다시 받을 때마다 올린다. 늦게 온 옛 응답을 버린다 */
	let generation = 0;
	/** 불러오는 중 글은 잠깐 걸리는 일에는 띄우지 않는다 */
	let lateLoading = $state(false);

	$effect(() => {
		if (view !== 'loading') {
			lateLoading = false;
			return;
		}
		const t = setTimeout(() => (lateLoading = true), 400);
		return () => clearTimeout(t);
	});

	/** 한 번에 받는 묶음 수의 끝(계약 diary.md limit 1–50) */
	const MIN_LIMIT = 20;
	const MAX_LIMIT = 50;

	/**
	 * 처음부터 다시 받는다. keep이면 지금 받은 묶음 수 N만큼 받고(20–50, 50 넘으면 next_cursor로 이어 받는다),
	 * 다 받은 뒤 한 번에 바꾼다(받는 동안 보이는 묶음을 지우지 않는다, #425 C-414a)
	 */
	async function loadFirst(keep: boolean) {
		const gen = ++generation;
		const want = keep ? seasons.length : 0;
		if (!keep) view = 'loading';
		moreState = 'idle';
		let res = await loadDiaryPage(null, keep ? Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, want)) : undefined);
		if (gen !== generation) return;
		let got: DiarySeason[] = res.kind === 'ok' ? res.seasons : [];
		while (res.kind === 'ok' && res.nextCursor !== null && got.length < want) {
			res = await loadDiaryPage(res.nextCursor, Math.min(MAX_LIMIT, Math.max(1, want - got.length)));
			if (gen !== generation) return;
			if (res.kind === 'ok') got = mergeSeasons(got, res.seasons);
		}
		if (res.kind === 'ok') {
			seasons = mergeSeasons([], got);
			nextCursor = res.nextCursor;
			view = 'ready';
		} else if (res.kind === 'login') {
			onunauthorized();
		} else if (!keep) {
			failure = res.reason;
			view = 'failed';
		}
	}

	async function loadMore() {
		if (nextCursor === null || moreState === 'loading') return;
		const gen = generation;
		moreState = 'loading';
		const res = await loadDiaryPage(nextCursor);
		if (gen !== generation) return;
		if (res.kind === 'ok') {
			seasons = mergeSeasons(seasons, res.seasons);
			nextCursor = res.nextCursor;
			moreState = 'idle';
		} else if (res.kind === 'login') {
			onunauthorized();
		} else {
			moreState = 'failed';
			say(messages.dropped);
		}
	}

	$effect(() => {
		void loadFirst(false);
	});

	// 목록 맨 아래 표지가 보이면 다음 묶음을 받는다. 받은 뒤에도 보이면 다시 받는다(관찰자를 새로 만든다)
	let sentinel = $state<HTMLElement>();
	$effect(() => {
		const el = sentinel;
		void nextCursor;
		void moreState;
		if (!el || moreState !== 'idle') return;
		const io = new IntersectionObserver((entries) => {
			if (entries.some((e) => e.isIntersecting)) void loadMore();
		});
		io.observe(el);
		return () => io.disconnect();
	});

	// --- 토스트 ---
	let toast = $state<{ text: string; key: number } | null>(null);
	let toastKey = 0;
	function say(text: string) {
		toastKey += 1;
		toast = { text, key: toastKey };
	}

	// --- 동작 시트·확인 시트 ---
	type Overlay = { kind: 'actions' | 'private' | 'delete'; id: string; fromWriter?: boolean };
	let overlay = $state<Overlay | null>(null);
	let busy = $state(false);
	let sheetFailure = $state<string | null>(null);

	const target = $derived<Found | null>(overlay ? findAnswer(seasons, overlay.id) : null);

	// 다시 불러온 목록에서 그 답이 없어졌으면 시트를 닫는다
	$effect(() => {
		if (overlay && !target) overlay = null;
	});

	function openOverlay(kind: Overlay['kind'], id: string, fromWriter = false) {
		sheetFailure = null;
		overlay = { kind, id, fromWriter };
	}
	function closeOverlay() {
		overlay = null;
		sheetFailure = null;
	}

	// --- 종이 글쓰기(고치기) ---
	type WriterInit = { found: Found; body: string };
	let writer = $state<WriterInit | null>(null);
	let failedBand = $state(false);
	const writerOpen = $derived(page.state.writer !== undefined && writer !== null);

	// 글쓰기 위 확인 시트는 글쓰기가 닫히면(뒤로 가기 포함) 같이 닫는다
	$effect(() => {
		if (!writerOpen && overlay?.fromWriter) closeOverlay();
	});

	// 글쓰기에서 질문이 없어졌다는 거절(409 question_archived·question_deleted)을 받았다: 글쓰기를 닫을 때 목록을 한 번 다시 불러온다(#397)
	let refusedInWriter = false;
	$effect(() => {
		if (!writerOpen && refusedInWriter) {
			refusedInWriter = false;
			void loadFirst(true);
		}
	});

	async function openWriter(found: Found) {
		const draft = await (await drafts()).load({ code: DRAFT_CODE, questionId: found.answer.questionId });
		writer = { found, body: draft?.body ?? found.answer.body };
		failedBand = false;
		void pushState('', { writer: { questionId: found.answer.questionId } });
	}

	function closeWriter() {
		if (page.state.writer !== undefined) history.back();
	}

	function writerFound(): Found | null {
		return writer ? findAnswer(seasons, writer.found.answer.id) : null;
	}

	/** 글쓰기의 시즌이 닫혔다: 읽기 전용(#426). 연 사이 닫히면 목록을 다시 받은 뒤 참이 된다 */
	const writerClosed = $derived(writer ? (writerFound()?.season.isClosed ?? writer.found.season.isClosed) : false);

	// --- 요청 결과 ---
	/** 서버가 받지 않는 요청: 열린 것을 닫고 토스트 + 목록 다시 불러오기(분기표 3) */
	function refused(code: Parameters<typeof refusalText>[0]) {
		// 글쓰기에서 질문이 없어졌다: 글쓰기와 글을 남기고 문장만 보인다(flows 3). 확인 시트에서 온 것은 아래대로
		if (isQuestionGone(code) && writerOpen && !overlay) {
			refusedInWriter = true;
			say(refusalText(code));
			return;
		}
		// 글쓰기를 연 사이 시즌이 닫힘: 글쓰기는 닫지 않고 읽기 전용으로 바꾼다(#426, 서버 본문, 쓰던 글은 기기에 남는다)
		if (code === 'season_closed' && writerOpen && !overlay) {
			// 목록을 다시 받지 못해도 그 시즌은 바로 닫힘으로 둔다(글쓰기가 고칠 수 있는 채로 남지 않게)
			const sid = writer?.found.season.id;
			if (sid) seasons = seasons.map((x) => (x.id === sid ? { ...x, isClosed: true } : x));
			say(answerMessages.seasonClosedWhileWriting);
			void loadFirst(true);
			return;
		}
		// 글쓰기 아래 확인 시트에서 마지막 보이는 답·혼자 시즌 거절: 확인 시트만 닫고 글쓰기에 머문다(글 그대로, #425 C-414b)
		if ((code === 'last_visible_answer' || code === 'solo_season') && overlay?.fromWriter && writerOpen) {
			closeOverlay();
			say(refusalText(code));
			void loadFirst(true);
			return;
		}
		closeOverlay();
		closeWriter();
		say(refusalText(code));
		void loadFirst(true);
	}

	/** 결과 하나를 다룬다. 성공이면 true */
	function settle(res: ActionResult, ok: (r: Extract<ActionResult, { kind: 'done' }>) => void, failed: () => void) {
		if (res.kind === 'done') ok(res);
		else if (res.kind === 'login') onunauthorized();
		else if (res.kind === 'refused') refused(res.code);
		else failed();
	}

	async function run(id: string, p: Parameters<typeof patchDiaryAnswer>[1], before: string) {
		busy = true;
		const res = await patchDiaryAnswer(id, p, before);
		busy = false;
		return res;
	}

	// --- 동작 시트의 줄 ---
	function pick(row: Row) {
		const t = target;
		if (!t || !overlay) return;
		const { season, answer } = t;
		if (row === 'edit') {
			closeOverlay();
			void openWriter(t);
		} else if (row === 'private' || row === 'delete') {
			if (isLastVisible(season, answer)) {
				closeOverlay();
				say(messages.lastVisible);
			} else openOverlay(row === 'private' ? 'private' : 'delete', answer.id);
		} else void leaveAgain(t);
	}

	/** 다시 남기기: 확인 없이 바로 보낸다. 실패하면 토스트 */
	async function leaveAgain(t: Found) {
		closeOverlay();
		if (busy) return;
		const res = await run(t.answer.id, { is_private: false }, t.answer.body);
		settle(
			res,
			(r) => {
				seasons = patchAnswer(seasons, t.answer.id, { body: r.body, isPrivate: r.isPrivate });
				say(answerMessages.leftAgain);
			},
			() => say(messages.leaveAgainFailed)
		);
	}

	async function confirmPrivate() {
		const t = target;
		if (!t || busy) return;
		const fromWriter = overlay?.fromWriter === true;
		sheetFailure = null;
		const res = await run(t.answer.id, { is_private: true }, t.answer.body);
		settle(
			res,
			(r) => {
				seasons = patchAnswer(seasons, t.answer.id, { body: r.body, isPrivate: r.isPrivate });
				closeOverlay();
				if (fromWriter) closeWriter();
				say(answerMessages.madePrivate);
			},
			() => (sheetFailure = messages.privateFailed)
		);
	}

	async function confirmDelete() {
		const t = target;
		if (!t || busy) return;
		sheetFailure = null;
		busy = true;
		const res = await deleteDiaryAnswer(t.answer.id);
		busy = false;
		settle(
			res,
			() => {
				seasons = removeAnswer(seasons, t.answer.id);
				closeOverlay();
				say(messages.deleted);
			},
			() => (sheetFailure = messages.deleteFailed)
		);
	}

	// --- 글쓰기 머리·아래 줄 ---
	/** 고치기 모양: 혼자 시즌은 나만 보는 상태여도 표시 없이 보이는 답이라 같은 "남기기" 모양이고 전환 링크가 없다(#281 정함) */
	const writerMode = $derived(
		writer && !writer.found.season.isSolo && writer.found.answer.isPrivate ? ('private' as const) : ('edit' as const)
	);

	/** 글쓰기에서 보낸 일이 끝났다: 쓰던 글을 지우고 값을 넣고 다이어리로 돌아와 토스트 */
	async function wroteDone(found: Found, r: { body: string; isPrivate: boolean }, text: string) {
		await (await drafts()).discard({ code: DRAFT_CODE, questionId: found.answer.questionId });
		seasons = patchAnswer(seasons, found.answer.id, r);
		closeWriter();
		say(text);
	}

	async function hang(body: string) {
		const w = writer;
		if (!w || busy) return;
		failedBand = false;
		const { found } = w;
		const done = writerMode === 'private' ? answerMessages.savedPrivate : answerMessages.releft;
		const res = await run(found.answer.id, { body }, found.answer.body);
		settle(res, (r) => void wroteDone(found, r, done), () => (failedBand = true));
	}

	async function leaveAgainFromWriter(body: string) {
		const w = writer;
		if (!w || busy) return;
		failedBand = false;
		const { found } = w;
		const res = await run(found.answer.id, { body, is_private: false }, found.answer.body);
		settle(res, (r) => void wroteDone(found, r, answerMessages.leftAgain), () => (failedBand = true));
	}

	/** 글쓰기 아래 "나만 보기로 바꾸기": 마지막 보이는 답이면 토스트, 아니면 확인 시트 */
	function privateFromWriter() {
		const f = writerFound();
		if (!f || busy) return;
		if (isLastVisible(f.season, f.answer)) say(messages.lastVisible);
		else openOverlay('private', f.answer.id, true);
	}
</script>

{#if view === 'failed'}
	<Offline title={messages.loadFailedTitle} reason={failure} line={messages.loadFailedLine} onretry={() => void loadFirst(false)} />
{:else}
	<div class="screen surface-paper paper-screen">
		<header class="head"><h1>{messages.title}</h1></header>
		<main>
			{#if view === 'loading'}
				<p class="center" aria-live="polite">{lateLoading ? messages.loading : ''}</p>
			{:else if seasons.length === 0}
				<p class="center">{messages.empty}</p>
			{:else}
				{#each seasons as season (season.id)}
					<section class="group">
						<div class="gh">
							<h2>{season.title}</h2>
							{#if seasonTag(season) === 'deleted'}<span class="dtag">{messages.deletedSeason}</span>
							{:else if seasonTag(season) === 'closed'}<span class="dtag">{messages.closedSeason}</span>{/if}
						</div>
						{#each season.answers as answer (answer.id)}
							<AnswerCard
								{answer}
								showTag={showsPrivateTag(season, answer)}
								onactions={() => openOverlay('actions', answer.id)}
							/>
						{/each}
					</section>
				{/each}
				{#if nextCursor !== null}
					{#if moreState === 'failed'}
						<button type="button" class="btn line more" onclick={() => ((moreState = 'idle'), void loadMore())}
							>{messages.loadMore}</button
						>
					{:else}
						<div class="sentinel" bind:this={sentinel} aria-hidden="true"></div>
					{/if}
				{/if}
			{/if}
		</main>
	</div>
{/if}

{#if overlay && target}
	{#if overlay.kind === 'actions'}
		<ActionSheet
			question={target.answer.questionText}
			rows={rowsOf(target.season, target.answer)}
			onpick={pick}
			onclose={closeOverlay}
		/>
	{:else if overlay.kind === 'private'}
		<PrivateSheet
			{busy}
			revealed={target.season.revealed}
			failure={sheetFailure}
			onconfirm={() => void confirmPrivate()}
			onclose={closeOverlay}
		/>
	{:else}
		<DeleteSheet
			line={messages.deleteLine}
			{busy}
			failure={sheetFailure}
			onconfirm={() => void confirmDelete()}
			onclose={closeOverlay}
		/>
	{/if}
{/if}

{#if writerOpen && writer}
	{#key `${writer.found.answer.id}:${writerClosed}`}
		<PaperWriter
			code={DRAFT_CODE}
			seasonTitle={writer.found.season.title}
			question={{
				id: writer.found.answer.questionId,
				position: 0,
				text: writer.found.answer.questionText,
				phase: writer.found.answer.phase
			}}
			initialBody={writerClosed ? (writerFound()?.answer.body ?? writer.found.answer.body) : writer.body}
			baseAnswerId={writer.found.answer.id}
			mode={writerMode}
			failed={failedBand}
			{busy}
			noSwitch={writer.found.season.isSolo}
			closed={writerClosed}
			onclose={closeWriter}
			onhang={(body: string) => void hang(body)}
			onprivate={privateFromWriter}
			onleaveagain={(body: string) => void leaveAgainFromWriter(body)}
			onnotice={say}
		/>
	{/key}
{/if}

<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => (toast = null)} />

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	.head {
		display: flex;
		align-items: center;
		min-height: 56px;
		padding: 0 var(--pad);
	}
	h1 {
		font: var(--t-scene);
		color: var(--ink);
	}
	main {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 8px var(--pad) 0;
	}
	.center {
		min-height: 50dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		text-align: center;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: 8px;
	}
	.group + .group {
		margin-top: 20px;
	}
	.gh {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		padding-bottom: 6px;
		border-bottom: 2px solid var(--ink);
	}
	h2 {
		font: var(--t-title);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.dtag {
		padding: 1px 10px;
		border: 1.5px solid var(--ink);
		border-radius: 999px;
		background: var(--paper2);
		font: var(--t-label);
		color: var(--ink);
	}
	.sentinel {
		height: 1px;
	}
	.more {
		margin-top: 8px;
	}
</style>
