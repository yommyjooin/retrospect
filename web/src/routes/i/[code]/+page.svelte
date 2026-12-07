<!--
  초대 링크 → 마당(flows 1-A·2·3·4절, design/current/flow-01-entry.md "흐름과 탭 수", web-client.md 3-3).
  이 페이지는 불러오기와 조립만 한다. 규칙은 features(season: 시즌·말풍선, answer: 시트·글쓰기·남기기, auth: 로그인)에 있다.
  기록(shallow routing, App.PageState): 마당 {} → 질문 시트 {sheet} → 글쓰기 {sheet, writer} → 로그인 시트 {sheet, writer, login}.
  닫기는 history.back(). 남기면 쌓은 기록을 한 번에 돌아가 마당으로 온다.
  시즌 주인(#171): 머리를 OwnerHead로 바꿔 끼운다(← | 이름 | 공유 | 관리, 혼자 시즌은 공유 없음). 공유는 초대 시트 {sheet: invite}.
  혼자 시즌은 GET /invites/{code}가 404라 로그인했으면 내 시즌(GET /seasons)에서 찾는다.
-->
<script lang="ts">
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { MyAnswer } from '#lib/api/index.js';
	import {
		answerMessages,
		drafts,
		hangAnswer,
		loadMyAnswers,
		PaperWriter,
		QuestionSheet,
		type HangResult
	} from '#lib/features/answer/index.js';
	import { auth, checkSession, LoginSheet, markLoggedOut } from '#lib/features/auth/index.js';
	import {
		entryBubble,
		findOwnedSeason,
		InviteSheet,
		inviteBubbleSeen,
		OwnerHead,
		ownerYard,
		type SeasonVisibility,
		LinkError,
		Loading,
		loadInvite,
		loadViewer,
		normalizeInviteCode,
		Offline,
		Yard,
		type EntryBubble,
		type InviteSeason,
		type LoadFailure,
		type SeasonQuestion,
		type SeasonViewer
	} from '#lib/features/season/index.js';
	import { notice as pending, takeNotice } from '#lib/ui/notice/notice.svelte.js';
	import Toast from '#lib/ui/Toast.svelte';

	type View = 'loading' | 'link_error' | 'load_failed' | 'yard';
	const SHEET_ID = 'questions';

	let view = $state<View>('loading');
	let failure = $state<LoadFailure>('server');
	let season = $state<InviteSeason | null>(null);
	let viewer = $state<SeasonViewer | null>(null);
	let myAnswers = $state<MyAnswer[]>([]);
	let bubble = $state<EntryBubble>(null);
	let entered: string | null = null;
	/** 시즌 주인이면 그 시즌의 "누가"(#171) */
	let owner = $state<{ visibility: SeasonVisibility } | null>(null);

	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	// 다른 화면이 남긴 토스트(시즌 관리에서 닫은 뒤 "시즌을 닫았어요", #171)
	$effect(() => {
		if (pending.text === null) return;
		const t = takeNotice();
		if (t) notice(t);
	});

	const answered = $derived(new Set([...(viewer?.answered ?? []), ...myAnswers.map((a) => a.questionId)]));

	// --- 들어오기 ---
	async function refreshViewer(code: string): Promise<void> {
		if (auth.status !== 'in') {
			viewer = null;
			myAnswers = [];
			return;
		}
		const v = await loadViewer(code);
		if (v.kind === 'unauthorized') {
			markLoggedOut();
			viewer = null;
			myAnswers = [];
			return;
		}
		if (v.kind !== 'ok') return; // 요약을 못 받아도 마당은 그린다(로그인 전과 같은 모습)
		viewer = v.value;
		myAnswers = v.value.isParticipant ? ((await loadMyAnswers(code)) ?? myAnswers) : [];
	}

	async function enter(raw: string): Promise<void> {
		view = 'loading';
		const code = normalizeInviteCode(raw);
		if (code === null) {
			view = 'link_error';
			return;
		}
		const [res] = await Promise.all([loadInvite(code), checkSession()]);
		owner = null;
		if (res.kind === 'not_found') {
			// 혼자 시즌은 주인에게만 열린다(#171): 내 시즌에서 찾는다
			const own = auth.status === 'in' ? await findOwnedSeason(code) : null;
			if (own?.kind !== 'ok') {
				view = 'link_error';
				return;
			}
			const y = ownerYard(own.season);
			season = y.season;
			viewer = y.viewer;
			myAnswers = [];
			entered = y.season.code;
			owner = { visibility: own.season.visibility };
			bubble = await entryBubble(y.season.code, { isParticipant: true, hasAnswer: false });
			view = 'yard';
			return;
		}
		if (res.kind === 'failed') {
			failure = res.reason;
			view = 'load_failed';
			return;
		}
		season = res.value;
		entered = res.value.code;
		if (raw !== res.value.code) void replaceState(resolve('/i/[code]', { code: res.value.code }), {});
		await refreshViewer(res.value.code);
		owner = viewer?.isOwner ? { visibility: 'link' } : null;
		bubble = await entryBubble(res.value.code, {
			isParticipant: (viewer?.isParticipant ?? false) || (viewer?.isOwner ?? false),
			hasAnswer: answered.size > 0
		});
		view = 'yard';
	}

	$effect(() => {
		const raw = page.params.code ?? '';
		if (entered !== null && normalizeInviteCode(raw) === entered) return;
		void enter(raw);
	});

	// --- 시즌 주인 머리·초대 시트(#171) ---
	const inviteOpen = $derived(page.state.sheet?.id === 'invite' && owner?.visibility === 'link');

	function openInvite() {
		void pushState('', { sheet: { id: 'invite', size: 'base' } });
	}

	function openManage() {
		if (season) void goto(resolve('/i/[code]/manage', { code: season.code }));
	}

	function closeBubble(kind: 'invite' | 'hint') {
		bubble = null;
		if (kind === 'invite' && season) void inviteBubbleSeen(season.code);
	}

	// --- 질문 시트 ---
	let sheetSize = $state<'base' | 'full'>('base');
	const sheetOpen = $derived(page.state.sheet?.id === SHEET_ID && !page.state.writer);

	function openSheet() {
		sheetSize = 'base';
		void pushState('', { sheet: { id: SHEET_ID, size: 'base' } });
	}

	$effect(() => {
		const s = page.state.sheet;
		if (s?.id === SHEET_ID && !page.state.writer && s.size !== sheetSize) {
			void replaceState('', { ...page.state, sheet: { id: SHEET_ID, size: sheetSize } });
		}
	});

	// --- 종이 글쓰기 ---
	type WriterInit = { question: SeasonQuestion; body: string; baseAnswerId: string | null };
	let writer = $state<WriterInit | null>(null);
	let hangFailed = $state(false);
	let busy = $state(false);

	async function prepareWriter(questionId: string): Promise<WriterInit | null> {
		const question = season?.questions.find((q) => q.id === questionId);
		if (!season || !question) return null;
		const mine = myAnswers.find((a) => a.questionId === questionId) ?? null;
		const draft = await (await drafts()).load({ code: season.code, questionId });
		return { question, body: draft?.body ?? mine?.body ?? '', baseAnswerId: mine?.id ?? null };
	}

	async function openWriter(q: SeasonQuestion) {
		const init = await prepareWriter(q.id);
		if (!init) return;
		writer = init;
		hangFailed = false;
		void pushState('', { sheet: page.state.sheet, writer: { questionId: q.id } });
	}

	// 앞으로 가기 등으로 글쓰기 기록에 돌아왔는데 준비한 글이 없으면 다시 불러온다.
	$effect(() => {
		const w = page.state.writer;
		if (!w || writer?.question.id === w.questionId) return;
		void prepareWriter(w.questionId).then((init) => {
			if (init && page.state.writer?.questionId === init.question.id) writer = init;
		});
	});

	const writerOpen = $derived(
		page.state.writer !== undefined && writer !== null && writer.question.id === page.state.writer.questionId
	);

	// --- 남기기 ---
	let pendingBody = '';

	function openLogin(start: 'intro' | 'nickname') {
		void pushState('', { ...page.state, login: { start } });
	}

	/** 쌓은 기록(시트·글쓰기·로그인)을 한 번에 돌아가 마당으로 */
	function backToYard() {
		const depth = (page.state.sheet ? 1 : 0) + (page.state.writer ? 1 : 0) + (page.state.login ? 1 : 0);
		if (depth > 0) history.go(-depth);
	}

	async function hang(body: string) {
		if (busy || !writer) return;
		busy = true; // 두 번 눌러도 한 번만 남긴다(flows 3 "남기는 중")
		pendingBody = body;
		// 남기기 직전(로그인 시트를 열기 전 포함) 쓰던 글을 바로 저장한다(web-client-parts.md 2-3 3). 남기지 못해도 글이 남는다
		await (await drafts()).flush();
		if (auth.status !== 'in' || auth.nickname === null) {
			busy = false;
			openLogin(auth.status !== 'in' ? 'intro' : 'nickname');
			return;
		}
		await send();
	}

	async function send() {
		if (!writer || !season) return;
		busy = true;
		hangFailed = false;
		const w = writer;
		const res: HangResult = await hangAnswer({
			code: season.code,
			questionId: w.question.id,
			body: pendingBody,
			baseAnswerId: w.baseAnswerId
		});
		busy = false;
		if (res.kind === 'hung') {
			await (await drafts()).discard({ code: season.code, questionId: w.question.id });
			backToYard();
			notice(res.edited ? answerMessages.releft : answerMessages.left);
			await refreshViewer(season.code);
			return;
		}
		if (page.state.login) {
			// 로그인 시트에서 이어 남긴 것이 실패: 글쓰기로 돌아가 띠를 띄운다. 이름·로그인을 다시 묻지 않는다(12-05 Q4-7)
			history.back();
			hangFailed = true;
			return;
		}
		if (res.kind === 'login') {
			markLoggedOut();
			await (await drafts()).flush();
			openLogin('intro');
		} else if (res.kind === 'nickname') {
			await (await drafts()).flush();
			openLogin('nickname');
		} else hangFailed = true;
	}

	/** 로그인 시트가 끝났다(로그인 + 닉네임 있음): 하던 남기기를 마저 한다 */
	function afterLogin() {
		void send();
	}
</script>

{#if view === 'loading'}
	<Loading />
{:else if view === 'link_error'}
	<LinkError />
{:else if view === 'load_failed'}
	<Offline reason={failure} onretry={() => void enter(page.params.code ?? '')} />
{:else if season}
	<Yard
		{season}
		participants={viewer?.participants ?? []}
		{bubble}
		onbubbleclose={closeBubble}
		onTree={openSheet}
		head={owner ? ownerHead : undefined}
	/>
	{#snippet ownerHead()}
		<OwnerHead
			title={season?.title ?? ''}
			canShare={owner?.visibility === 'link'}
			onback={() => void goto(resolve('/'))}
			onshare={openInvite}
			onmanage={openManage}
		/>
	{/snippet}
	{#if inviteOpen}
		<InviteSheet code={season.code} onclose={() => history.back()} />
	{/if}
	{#if sheetOpen}
		<QuestionSheet
			questions={season.questions}
			{answered}
			participants={viewer?.participants ?? []}
			bind:size={sheetSize}
			onclose={() => history.back()}
			onpick={(q: SeasonQuestion) => void openWriter(q)}
		/>
	{/if}
	{#if writerOpen && writer}
		{#key writer.question.id}
			<PaperWriter
				code={season.code}
				seasonTitle={season.title}
				question={writer.question}
				initialBody={writer.body}
				baseAnswerId={writer.baseAnswerId}
				failed={hangFailed}
				{busy}
				onclose={() => history.back()}
				onhang={(body: string) => void hang(body)}
				onnotice={notice}
			/>
		{/key}
	{/if}
	{#if page.state.login && writerOpen}
		<LoginSheet start={page.state.login.start} onclose={() => history.back()} ondone={afterLogin} />
	{/if}
{/if}
<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => (toast = null)} />
