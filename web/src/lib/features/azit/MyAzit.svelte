<!--
  내 아지트 방 화면 `/azit`(#489, flows 11 "12/25 아지트 탭 화면", design/current/azit-room-1216.md). 로그인한 사람만(부르는 쪽 routes가 확인한다). 아래 탭도 부르는 쪽이 둔다.
  방 그림(`Room`: 남의 아지트와 같은 부품. 빈 방 + 책장 + 내 사람 아이콘 + 받은 기념품) 아래에 상태 하나:
  - 불러오는 중: 한 줄 "불러오는 중…"(잠깐이면 띄우지 않는다). 방 그림은 그대로 보인다. 말풍선은 받은 뒤에 정한다.
  - 불러오지 못함: 한 줄 + "다시 시도하기". 방만 보인다. 실패를 "목록 없음"으로 보이지 않는다(기념품 없음으로 잘못 알리지 않는다).
  - 목록 없음(`keepsakes`가 비었다): 방 가운데 말풍선 한 줄 + 방 아래 시작하기 카드 둘(#644 B1: "새 시즌 만들기" 강조 면 + 설명, "초대 코드로 들어가기" 바탕 없음 + 흰 테두리 + 설명, 링크 요소). 목록 틀을 그리지 않는다.
  - 목록 있음: 방 아래 엽서 카드 목록(#691: 우표 칸 + 이름 줄 + 줄 하나, `Stamp`·`keepsake-names.ts`). 곧 올 기념품은 우표 그림만 흐리게 + 공개일 줄, 받은 기념품은 이름뿐. 방에는 받은 기념품만 놓는다.
  - 받은 기념품 카드는 단추 하나(#691, "{이름}, 방에서 보기"): 누르면 방 안 그 기념품이 한 번 반짝하고(`Room` `pulse`) 카드의 줄 자리에 알림 줄이 2초 보인다(`role=status`, 카드 높이 그대로).
    알림 줄은 한 번에 하나. 같은 카드를 다시 누르면 다시 반짝하고 2초를 새로 센다. 곧 올 기념품 카드는 단추가 아니다.
  배치(#543): 머리·방(높이 고정 `--azit-room-h`)·목록 칸 머리·아래 탭은 제자리, 목록 영역(`ListArea`) 하나만 스크롤된다. 방 아래 자리는 상태가 달라도 같은 크기다.
  곧 올 기념품 그림은 blur(4px)(`Stamp`).
  말풍선 자리(#552, flows 11 "분기표: 내 아지트"): 사람 머리 위 한 자리(`SpeechBubble`). 받은 뒤에만 정한다(불러오는 중·실패는 비운다).
  - 닉네임 있음 + 내 말풍선 있음: 내 말풍선(글자만, 마우스·손가락으로 누르면 쓰기 시트). 목록이 여럿이면 4초마다 끝없이 돈다.
  - 닉네임 있음 + 목록 빔 + 쓰기 안내 숨김 없음: 안내 말풍선(글자만, 마우스·손가락으로 누르면 쓰기 시트). 나타날 때 한 번 재생한다(#691, `SpeechBubble`): 기념품 목록 없음이면 ① 기념품 안내 4초 → ② 쓰기 안내로 한 번 바뀌어 서고, 기념품이 있으면 쓰기 안내만. 흔들림은 2번. 움직임 줄이기면 재생하지 않고 ①(또는 쓰기 안내)에 선다.
  - 닉네임 있음 + 목록 빔 + 쓰기 안내 숨김 있음(#691, `bubble-hint.ts`): 기념품 목록 없음이면 기념품 안내만(서 있고 누름 없음), 아니면 사람 위를 비운다. 숨김은 쓰기 시트가 닫힐 때 저장된 목록이 비어 있으면 생긴다(저장 성공 0개·빈 칸 저장·닫기·저장 실패 뒤 닫기). 그 화면에서 바로 바뀌고 알림은 없다.
  - 닉네임 짓기 전: 기념품 목록 없음일 때만 기념품 안내 하나(단추 아님, 돌지 않는다). 기념품이 있으면 아무것도 없다.
  - 숨김 판(`bubbleEnabled()` false): 말풍선·안내·시트가 없다. 기념품 목록 없음이면 기념품 안내 하나(옛 모양 그대로).
  방 아래 단추 줄(#644, #677: 방 밖 바로 아래 한 줄 오른쪽 맞춤, flows 11 "말풍선 단추 자리"): "말풍선 편집"(연필 + 글자, 쓰기 시트를 연다)은 판 보통 × 받음 × 닉네임 있음이면 늘 있고, 그 왼쪽 멈춤 단추("멈추기" ⏸ / "이어 보기" ▶, 이름 "말풍선 멈추기"/"말풍선 이어 보기")는
  내 말풍선이 여럿이고 움직임 줄이기가 꺼졌을 때만 있다(#593, #691: 안내 말풍선은 한 번 재생이 5초 안에 끝나 멈춤 단추가 없다). 오른쪽 끝에 붙여 두 단추 중 편집 단추 자리가 고정된다.
  두 단추는 도구 알약이다(#691): 누르는 영역 48(바깥 단추) 안에 보이는 면 36, 그림자 없음.
  쓰기 시트를 닫으면(저장·닫기·Esc, 말풍선을 눌러 열었어도) 초점은 편집 단추로 간다.
  쓰기 시트가 열린 동안 돌기를 멈추고 닫으면 첫 글부터. 저장하면 서버가 돌려준 목록으로 그린다(다시 부르지 않는다).
  기념품 셈은 서버가 한다(계약 azits.md `GET /me/azit`). 화면은 서버가 준 순서 그대로 그리고 `state`로 나눌 뿐 세지 않는다.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount, tick, untrack } from 'svelte';
	import type { MyAzitWire } from '#lib/api/index.js';
	import PixelDots from '#lib/ui/PixelDots.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import TabHead from '#lib/ui/TabHead.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { loadMyAzit } from './api';
	import { bubbleEnabled } from './bubble-flag';
	import BubbleSheet from './BubbleSheet.svelte';
	import SpeechBubble from './SpeechBubble.svelte';
	import { keepsakeName, spokenKeepsakeName } from './keepsake-names';
	import { readHintHidden, writeHintHidden } from './bubble-hint';
	import { messages } from './messages';
	import Stamp from './Stamp.svelte';
	import ListArea from './ListArea.svelte';
	import Room from './Room.svelte';
	import StartArt from './StartArt.svelte';

	/** 알림 줄이 보이는 시간(flows 11 "기념품 카드 누름", 화면 상수) */
	const NOTICE_MS = 2000;

	const uid = $props.id();
	const newTitleId = `${uid}-new-title`;
	const newLineId = `${uid}-new`;
	const codeTitleId = `${uid}-code-title`;
	const codeLineId = `${uid}-code`;

	/** `topSignal`: 값이 바뀌면 목록 영역을 맨 위로(같은 탭을 다시 눌렀을 때, 방은 그대로) */
	let {
		oncode,
		onunauthorized,
		topSignal = 0,
		blocked
	}: {
		/** "초대 코드로 들어가기" 카드: 코드 입력 화면(같은 주소의 shallow 상태)을 연다 */
		oncode: () => void;
		onunauthorized: () => void;
		topSignal?: number;
		/** 세션 확인이 실패했다(#609): 아지트를 받지 않고 "불러오기 실패" 줄을 그린다. 다시 시도는 세션 확인부터 */
		blocked?: { retry: () => void };
	} = $props();

	type View = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; azit: MyAzitWire };
	let view = $state<View>(untrack(() => (blocked ? { kind: 'failed' } : { kind: 'loading' })));
	/** 불러오는 중 글은 잠깐 걸리는 일에는 띄우지 않는다 */
	let lateLoading = $state(false);
	/** 뒤늦게 온 이전 요청의 결과를 버린다 */
	let token = 0;
	/** 쓰기 안내 숨김(#691): 이 화면이 열릴 때 기기 키를 읽는다. 다른 탭에서 바뀐 것은 다시 그릴 때만 본다 */
	let hintHidden = $state(false);
	let hintLoaded: Promise<void> = Promise.resolve();

	async function load() {
		const mine = (token += 1);
		view = { kind: 'loading' };
		savedList = null;
		pulse = null;
		notice = null;
		const res = await loadMyAzit();
		// 쓰기 안내 숨김은 방을 그리기 전에 안다(숨긴 사람에게 안내가 잠깐 보이지 않게)
		await hintLoaded;
		// 401은 이 화면을 떠난 뒤에 와도 세션 소식이다: 상태만 로그아웃으로 한다(#612). 새 세션 뒤의 옛 401은 `send`가 거른다(계약 15)
		if (res.kind === 'login') onunauthorized();
		if (mine !== token) return;
		if (res.kind === 'login') return;
		if (res.kind === 'failed') view = { kind: 'failed' };
		else view = { kind: 'ready', azit: res.azit };
	}

	onMount(() => {
		hintLoaded = readHintHidden().then((hidden) => {
			hintHidden = hidden;
		});
		if (!blocked) void load();
		return () => (token += 1);
	});

	$effect(() => {
		if (view.kind !== 'loading') {
			lateLoading = false;
			return;
		}
		const t = setTimeout(() => (lateLoading = true), 400);
		return () => clearTimeout(t);
	});

	const items = $derived(view.kind === 'ready' ? view.azit.keepsakes : []);
	/** 방에는 받은 기념품만 놓는다(서버 순서 그대로) */
	const received = $derived(items.filter((k) => k.state === 'received'));
	const empty = $derived(view.kind === 'ready' && items.length === 0);
	const icon = $derived(view.kind === 'ready' ? view.azit.icon : null);

	// --- 말풍선(#552) ---
	/** 판: 보통 판이면 말풍선·안내·시트가 있다. 숨김 판이면 없다 */
	const bubblesOn = bubbleEnabled();
	/** 저장 응답의 목록(서버가 정리한 값). 방을 다시 부르면 지운다 */
	let savedList = $state<string[] | null>(null);
	const named = $derived(view.kind === 'ready' && view.azit.nickname !== null);
	const bubbles = $derived(savedList ?? (view.kind === 'ready' ? view.azit.bubbles : []));
	let sheetOpen = $state(false);
	let toast = $state<string | null>(null);
	let toastKey = $state(0);

	type Spot = { texts: string[]; tone: 'paper' | 'guide'; press: boolean; still?: boolean } | null;
	const spot = $derived.by((): Spot => {
		if (view.kind !== 'ready') return null;
		const keepsakeGuide = { texts: [messages.bubble], tone: 'guide' as const, press: false, still: true };
		if (!bubblesOn || !named) return empty ? keepsakeGuide : null;
		const first = bubbles[0];
		if (first !== undefined) return { texts: bubbles, tone: 'paper', press: true };
		// 쓰기 안내 숨김: 기념품 안내만 서 있거나(기념품 목록 없음) 사람 위를 비운다
		if (hintHidden) return empty ? keepsakeGuide : null;
		const texts = empty ? [messages.bubble, messages.writeGuide] : [messages.writeGuide];
		return { texts, tone: 'guide', press: true };
	});

	// --- 방 아래 단추 줄(#644, #677) ---
	let reduced = $state(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
	$effect(() => {
		const mq = matchMedia('(prefers-reduced-motion: reduce)');
		const on = () => (reduced = mq.matches);
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	/** 멈춤 단추로 건 멈춤(화면이 떠 있는 동안만, 저장하지 않는다). 말풍선 부품이 쥐고 단추가 바꾼다 */
	let userPaused = $state(false);
	/** 말풍선 편집 단추: 판 보통 × 받음 × 닉네임 있음이면 늘 있다 */
	const showEdit = $derived(view.kind === 'ready' && bubblesOn && named);
	/** 멈춤 단추: 내 말풍선이 여럿일 때만(#691). 안내 말풍선·하나·빔에는 없다 */
	const showPause = $derived(showEdit && bubbles.length > 1 && !reduced);
	let editButton: HTMLButtonElement | undefined = $state();
	let pauseButton: HTMLButtonElement | undefined = $state();
	// 초점이 멈춤 단추에 있는데 그 단추가 없어지면(움직임 줄이기가 켜짐) 초점은 편집 단추로 간다(문서 맨 앞으로 튀지 않게)
	let pauseHadFocus = false;
	$effect.pre(() => {
		const shown = showPause;
		untrack(() => {
			pauseHadFocus = !shown && pauseButton !== undefined && document.activeElement === pauseButton;
		});
	});
	$effect(() => {
		if (!showPause && pauseHadFocus) {
			pauseHadFocus = false;
			editButton?.focus();
		}
	});

	/** 쓰기 시트를 닫는다. 어느 길로 열었든 초점은 편집 단추(말풍선은 초점을 받지 않는다) */
	function closeSheet() {
		// 시트가 닫힐 때 저장된 목록이 비어 있으면 쓰기 안내를 숨긴다(#691). 이 화면에서 바로 숨기고 기기 키도 적는다(적지 못해도 이 화면은 숨긴 채다)
		if (bubbles.length === 0) {
			hintHidden = true;
			void writeHintHidden();
		}
		sheetOpen = false;
		void tick().then(() => editButton?.focus());
	}

	// --- 기념품 카드 누름(#691) ---
	/** 반짝할 기념품과 누른 횟수(같은 카드를 다시 눌러도 다시 반짝하게 횟수를 세어 넘긴다) */
	let pulse = $state<{ key: { object_type: string; year: number }; n: number } | null>(null);
	/** 알림 줄이 보이는 카드(한 번에 하나)와 누른 횟수(다시 누르면 2초를 새로 센다) */
	let notice = $state<{ id: string; n: number } | null>(null);
	let presses = 0;
	const cardId = (k: { object_type: string; year: number }) => `${k.object_type}-${k.year}`;

	function pressCard(k: { object_type: string; year: number }) {
		presses += 1;
		// 움직임 줄이기면 빛·별·튀기가 없고 알림 줄만 바뀐다
		if (!reduced) pulse = { key: { object_type: k.object_type, year: k.year }, n: presses };
		notice = { id: cardId(k), n: presses };
	}
	// 알림 줄은 2초 뒤 없어진다. 다시 누르면(`notice`가 새 값) 앞 시간을 버리고 새로 센다. 화면을 떠나면 정리한다
	$effect(() => {
		const shown = notice;
		if (shown === null) return;
		const t = setTimeout(() => {
			if (notice === shown) notice = null;
		}, NOTICE_MS);
		return () => clearTimeout(t);
	});

	function saved(list: string[]) {
		savedList = list;
		closeSheet();
		toast = list.length > 0 ? messages.bubbleSaved : messages.bubbleCleared;
		toastKey += 1;
	}
</script>

{#snippet yearRead(k: { object_type: string; year: number })}
	<!-- 이름에 그 해 네 자리가 없을 때만 해를 숨은 글로 이름 앞에 한 번 붙인다(소인은 aria-hidden이라 해를 두 번 읽지 않는다) -->
	{#if spokenKeepsakeName(k) !== keepsakeName(k)}<span class="sr-only">{k.year}</span>{/if}
{/snippet}

<main class="screen surface-theme">
	<!-- 머리 닉네임(#677)은 `GET /me/azit`가 ready일 때만: 불러오는 중·실패·다시 받는 동안은 없다 -->
	<TabHead
		title={messages.myAzitTitle}
		nickname={view.kind === 'ready' ? view.azit.nickname : null}
	/>
	<Room
		keepsakes={received}
		{icon}
		label={messages.myRoomArt}
		artRole="img"
		fixed
		iconLabel={messages.myIcon}
		{pulse}
	>
		{#if spot}
			<SpeechBubble
				texts={spot.texts}
				tone={spot.tone}
				icon={icon !== null}
				still={spot.still}
				bind:userPaused
				paused={sheetOpen}
				onpress={spot.press ? () => (sheetOpen = true) : undefined}
			/>
		{/if}
	</Room>
	{#if showEdit}
		<!-- 방 아래 단추 줄(#644, #677): 방 밖 형제 줄. 오른쪽 끝에 붙여 멈춤 단추가 생기고 없어져도 편집 단추 자리는 그대로다 -->
		<div class="tools">
			{#if showPause}
				<button
					bind:this={pauseButton}
					type="button"
					class="tool"
					aria-label={userPaused ? messages.bubbleResume : messages.bubblePause}
					onclick={() => (userPaused = !userPaused)}
				>
					<span class="pill">
						<PixelIcon glyph={userPaused ? 'play' : 'pause'} />
						<span>{userPaused ? messages.bubbleResumeText : messages.bubblePauseText}</span>
					</span>
				</button>
			{/if}
			<button bind:this={editButton} type="button" class="tool" onclick={() => (sheetOpen = true)}>
				<span class="pill">
					<PixelIcon glyph="pencil" />
					<span>{messages.bubbleEditButton}</span>
				</span>
			</button>
		</div>
	{/if}

	{#if sheetOpen}
		<BubbleSheet
			initial={bubbles}
			onclose={closeSheet}
			onsaved={saved}
			onnickname={() => {
				sheetOpen = false;
				void load();
			}}
			onunauthorized={() => {
				sheetOpen = false;
				onunauthorized();
			}}
		/>
	{/if}
	<Toast text={toast} key={toastKey} onhide={() => (toast = null)} />

	{#if view.kind === 'ready' && !empty}
		<ListArea {topSignal} title={messages.keepsakesLabel}>
			{#each items as k (cardId(k))}
				{#if k.state === 'received'}
					<!-- 받은 기념품 카드: 단추 하나가 카드 전체(#691). 알림 줄은 단추 밖 형제(`role=status`는 단추 안에서 읽히지 않는다)이고 카드의 빈 줄 자리에 겹쳐 놓는다 -->
					<div class="item surface-paper" role="listitem">
						<button type="button" class="card" aria-label={messages.keepsakeView(spokenKeepsakeName(k))} onclick={() => pressCard(k)}>
							<Stamp keepsake={k} />
							<span class="tx">
								<b class="nm">{keepsakeName(k)}</b>
								<span class="line"></span>
							</span>
						</button>
						<span class="note-line" role="status">
							{#if notice?.id === cardId(k)}{#key notice.n}{messages.keepsakeNotice}{/key}{/if}
						</span>
					</div>
				{:else}
					<div class="item surface-paper" role="listitem">
						<div class="card">
							<Stamp keepsake={k} soon />
							<span class="tx">
								{@render yearRead(k)}
								<b class="nm">{keepsakeName(k)}</b>
								<span class="line">{k.reveal_at ? messages.upcomingLine(dayLabel(k.reveal_at)) : ''}</span>
							</span>
						</div>
					</div>
				{/if}
			{/each}
		</ListArea>
	{:else}
		<div class="under">
			{#if view.kind === 'loading'}
				<p class="note" aria-live="polite">{#if lateLoading}{messages.loading}<PixelDots small />{/if}</p>
			{:else if view.kind === 'failed'}
				<div class="failbox" role="alert">
					<p class="note">{messages.keepsakesFailed}</p>
					<button type="button" class="btn line" onclick={() => (blocked ? blocked.retry() : void load())}>{commonMessages.retry}</button>
				</div>
			{:else if empty}
				<!-- 시작하기 카드 둘(#644 B1): 카드 하나가 링크 하나. 이름 = 제목(aria-labelledby, 설명을 이름에 합치지 않는다), 설명은 aria-describedby, 그림은 장식. 무게 차는 모양뿐이다 -->
				<div class="start">
					<a class="card main" href={resolve('/seasons/new')} aria-labelledby={newTitleId} aria-describedby={newLineId}>
						<span class="art" aria-hidden="true"><StartArt kind="tree" /></span>
						<span class="tx">
							<b id={newTitleId}>{messages.newSeason}</b>
							<span id={newLineId}>{messages.newSeasonLine}</span>
						</span>
						<svg class="chev" viewBox="0 0 3 5" width="9" height="15" shape-rendering="crispEdges" aria-hidden="true" focusable="false"
							><path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM1 3h1v1H1zM0 4h1v1H0z" fill="currentColor" /></svg
						>
					</a>
					<a
						class="card quiet"
						href={resolve('/azit')}
						aria-labelledby={codeTitleId}
						aria-describedby={codeLineId}
						onclick={(e) => {
							e.preventDefault();
							oncode();
						}}
					>
						<span class="art" aria-hidden="true"><StartArt kind="letter" /></span>
						<span class="tx">
							<b id={codeTitleId}>{messages.enterByCode}</b>
							<span id={codeLineId}>{messages.enterByCodeLine}</span>
						</span>
						<svg class="chev" viewBox="0 0 3 5" width="9" height="15" shape-rendering="crispEdges" aria-hidden="true" focusable="false"
							><path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM1 3h1v1H1zM0 4h1v1H0z" fill="currentColor" /></svg
						>
					</a>
				</div>
			{/if}
		</div>
	{/if}
</main>

<style>
	.screen {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
		padding-bottom: calc(var(--tab-h) + env(safe-area-inset-bottom, 0px));
		background: var(--bg);
		color: var(--on-bg);
		--tx: var(--on-bg);
	}
	/* 목록 없음·불러오는 중·실패: 방 아래 남는 자리(목록 영역과 같은 자리) */
	.under {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 20px var(--pad) 12px;
	}
	.note {
		min-height: 24px;
		font: var(--t-body);
		color: var(--on-bg-sub);
		text-align: center;
	}
	.failbox {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.failbox .note {
		color: var(--tx-err);
		font: var(--t-error);
	}
	.start {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	/* 시작하기 카드(#644 B1, 시안 `.ac2`): 주 카드 = 강조 면 + 그림자, 보조 카드 = 바탕 없음 + 흰 테두리(system.md 5-1 버튼 단계를 카드로) */
	.card {
		display: flex;
		align-items: center;
		gap: 12px;
		box-sizing: border-box;
		width: 100%;
		min-height: 72px;
		padding: 12px 14px;
		border-radius: var(--r);
		text-align: left;
		text-decoration: none;
	}
	.card .art {
		flex: none;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		box-sizing: border-box;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
	}
	.card .tx {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.card .tx b {
		font: var(--t-row);
	}
	.card .tx span {
		font: var(--t-meta);
	}
	.card .chev {
		flex: none;
		margin: 0 7px;
	}
	.card.main {
		border: 2px solid var(--ink);
		background: var(--cta);
		color: var(--cta-ink);
		box-shadow: var(--shadow);
	}
	.card.main:active {
		transform: translateY(3px);
		box-shadow: var(--shadow-press);
	}
	.card.quiet {
		border: 2px solid var(--on-bg);
		background: transparent;
		color: var(--on-bg);
	}
	.card.quiet .tx span {
		color: var(--on-bg-sub);
	}
	.card:focus-visible {
		outline: 3px solid var(--on-bg);
		outline-offset: 3px;
	}
	/* 방 아래 단추 줄(#644 시안 B-B, #677 방 밖). 방 그림 오른쪽 끝에 맞춘 한 줄(#677). 오른쪽 끝 기준이라 편집 단추 자리는 멈춤 단추와 상관없이 고정 */
	.tools {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		flex: none;
		padding: 8px 10px 0;
	}
	/* 도구 알약(system.md 5-1, #691): 바깥 단추는 누르는 영역 48(배경·테두리·그림자 없음), 안쪽 `.pill`이 보이는 면 36 */
	.tool {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		min-width: 48px;
		min-height: 48px;
		padding: 6px 3px;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.pill {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		box-sizing: border-box;
		min-height: 36px;
		padding: 0 14px 0 12px;
		border: 2px solid var(--ink);
		border-radius: var(--r-pill);
		background: var(--paper);
		font: var(--t-label);
		white-space: nowrap;
	}
	.tool:active .pill {
		transform: translateY(1px);
	}
	.tool:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 0;
		border-radius: var(--r-pill);
	}
	/* 엽서 카드(#691, system.md 7-1): 종이 바탕 + 2px 먹 테두리(카드가 가진다), 그림자 없음. 우표 칸(왼쪽) + 이름 줄 + 줄 하나.
	   이름 줄·줄 하나의 자리는 변수로 고정한다: 받은 카드의 알림 줄이 그 빈 줄 자리에 겹쳐도 카드 높이가 바뀌지 않는다 */
	.item {
		--card-pad-y: 4px;
		--card-pad-l: 8px;
		--stamp-w: 60px;
		--card-gap: 12px;
		--name-h: 22px;
		--line-h: 18px;
		--tx-top: 13px;
		position: relative;
		color: var(--ink);
	}
	/* 테두리와 바탕은 카드(단추) 자신이 가진다: 누르는 영역이 카드 전체다 */
	.card {
		display: flex;
		align-items: stretch;
		gap: var(--card-gap);
		box-sizing: border-box;
		width: 100%;
		min-height: 72px;
		margin: 0;
		padding: var(--card-pad-y) 14px var(--card-pad-y) var(--card-pad-l);
		border: 2px solid var(--ink);
		border-radius: var(--r);
		/* 가는 줄 바탕(system.md 7-1, 시안 `.vb.card`): 엽서 줄 22px마다 옅은 파랑 한 줄 */
		background: repeating-linear-gradient(180deg, transparent 0 21px, rgb(27 43 102 / 0.12) 21px 22px), var(--paper);
		color: inherit;
		font: inherit;
		text-align: left;
	}
	button.card {
		cursor: pointer;
	}
	/* 눌린 동안만 3px 내려앉고 노란 테두리, 손을 떼면 돌아온다 */
	.item:has(button.card:active) {
		transform: translateY(3px);
	}
	button.card:active {
		border-color: var(--gold);
	}
	button.card:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 2px;
	}
	.tx {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-top: var(--tx-top);
	}
	/* 이름 줄: 한 줄, 넘치면 끝을 말줄임 */
	.nm {
		display: block;
		height: var(--name-h);
		font: var(--t-title);
		line-height: var(--name-h);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.line {
		display: block;
		min-height: var(--line-h);
		font: var(--t-meta);
		color: var(--tx-meta);
	}
	/* 알림 줄: 받은 카드의 빈 줄 자리. 누르는 것을 가로채지 않는다 */
	.note-line {
		position: absolute;
		top: calc(2px + var(--card-pad-y) + var(--tx-top) + var(--name-h) + 2px);
		left: calc(2px + var(--card-pad-l) + var(--stamp-w) + var(--card-gap));
		right: 14px;
		min-height: var(--line-h);
		font: var(--t-meta-strong);
		color: var(--postage-0-art);
		pointer-events: none;
	}
</style>
