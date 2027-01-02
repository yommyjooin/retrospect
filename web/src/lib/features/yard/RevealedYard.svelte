<!--
  공개 후 마당 15명 이하(흐름 03 ①, #201, design/current/flow-03-reveal.md 2-1–2-7, flows 7 "마당 구성"·"누르는 곳 → 결과").
  불 켜진 트리(장면 엔진 after_reveal) 위에 얼굴 장식 버튼을 얹는다. 머리·칩은 YardTop("공개 완료").
  - 읽는 사람(함께한 사람·시즌 주인): 함께한 사람(summary.participants, 공개 후에 처음 답한 사람·답 없는 주인 포함)마다 실제 얼굴 장식 하나. 버튼 이름 = 닉네임, 내 것은 "{닉네임}(나)" + 공 둘레 금 칸 고리(`MeRing`, 글자 없음, #714 R1-C).
    자리는 닉네임 씨앗 차례(ornaments.ts seatOrder), 스크린리더·Tab 순서는 가나다순(시안 "토큰과 부품" 접근성).
    누르면 이름표(2-2, "{닉네임}님 답 넘겨 읽기" + "한 번 더 누르면 답을 넘겨 봐요"). 같은 장식을 다시 누르거나 이름표를 누르면 onenter.
  - 함께하지 않은 사람(로그인 전 포함): 자리마다 무작위 얼굴(이름 "얼굴 장식", 들어올 때마다 다름, flows 0-12). 수는 people_count를 15까지.
    누르면 그 장식 위 말풍선 "답을 하나 남기면 누구인지 보여요"(2-4). 이름표 없음. 같은 장식을 다시 누르면 닫힌다.
  - 빈 곳(장식·이름표 밖)을 누르면 이름표·말풍선이 닫힌다. 이름표가 열린 채 트리를 누르면 닫기만 하고 시트를 열지 않는다(시안 drawLit). 함께하지 않은 사람의 말풍선은 트리를 누르면 닫고 시트도 연다.
  - 가운데 말풍선(첫 진입 안내): 2.5초, 어디를 누르거나 키를 누르면 닫힌다. 누름을 통과시킨다.
  - 16명 이상(④, #282, reveal-spec 6절): n = 읽는 사람은 함께한 사람 수, 함께하지 않은 사람은 people_count. 16–30명(mid)은 트리 안 육각 배열에 모두 달고(32px, 누르지 않음, aria-hidden),
    31명 이상(stand)은 트리엔 불빛만, 눈길에 여덟(장면 엔진 standing 사람, 나 먼저 + 들어올 때마다 섞은 일곱) + 팻말 "함께한 {N}명"(N = people_count)(누르면 읽기 시트 [함께한 사람]).
    장면 배율 4(작은 화면)에서 20명 이상은 stand로 그린다. 숫자는 팻말 글만(공개 후라 개수 원칙에 걸리지 않는다, 대표 12-11).
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import {
		crowdMode,
		cssX,
		cssY,
		midSeats,
		ornamentCenter,
		ORNAMENT_SEATS,
		pickScale,
		PERSON_W,
		sceneHitBoxes,
		STAND_PEOPLE,
		standSeatOrder,
		waitingSeatCell,
		waitingSeatCenterX
	} from '#lib/scene/layout/index.js';
	import { PersonIcon, Scene, type PersonIconValue, type SceneGeom, type SceneInput } from '#lib/scene/index.js';
	import type { InviteSeason, SeasonParticipant } from '#lib/features/season/index.js';
	import type { CenterBubble } from './bubbles';
	import InviteBubbleText from './InviteBubbleText.svelte';
	import YardMotion from './YardMotion.svelte';
	import { createYardMotion } from './yard-motion.svelte';
	import type { InviteText } from './invite-text';
	import { messages } from './messages';
	import FootRing from './FootRing.svelte';
	import MeRing from './MeRing.svelte';
	import MeSparkle from './MeSparkle.svelte';
	import Mailbox from './Mailbox.svelte';
	import { MAILBOX_COLS, type MailboxView } from './mailbox';
	import OrnamentBall from './OrnamentBall.svelte';
	import { RING_TOP, ringShape } from './me-ring';
	import Tour from './Tour.svelte';
	import { afterSteps, pickTarget, type Target } from './tour';
	import { anonymousOrnamentCount, randomFace, seatOrder, standPick } from './ornaments';
	import YardTop from './YardTop.svelte';
	import { columnWidth } from '#lib/ui/viewport.js';

	type Props = {
		season: InviteSeason;
		/** 읽는 사람이다(볼 수 있는 계정: 함께한 사람·시즌 주인) */
		canRead: boolean;
		/** 얼굴 장식 사람(summary.participants, 읽는 사람에게만 서버가 준다). 순서는 상관없다 */
		roster: readonly SeasonParticipant[] | null;
		loggedIn: boolean;
		bubble: CenterBubble | null;
		/** 초대 말풍선 글(bubble이 'invite'일 때, #717) */
		invite: InviteText;
		onbubbleclose: (kind: CenterBubble) => void;
		onTree: () => void;
		onback: () => void;
		/** ←의 읽는 이름. 없으면 "시즌 목록으로"(#544) */
		backLabel?: string;
		oninvite: () => void;
		/** 머리의 초대장 입구를 둔다(혼자 시즌은 없다, #737) */
		canInvite?: boolean;
		/** 칩 글자. 지난 시즌은 "{날짜} 공개"(#293), 없으면 "공개 완료" */
		chip?: string;
		/** 그 사람의 답으로 들어간다(이름표 → 한 번 더, 사람별 넘겨보기 자리) */
		onenter: (nickname: string) => void;
		/** 31명 이상 팻말: 읽기 시트 [함께한 사람] 칸으로 */
		onsign?: () => void;
		/** 둘러보기 공개 후 판이 떠 있다(#462, flows 7 "마당 구성"). 시작·표시 적기는 부르는 쪽이 한다 */
		tour?: boolean;
		ontourend?: (focusTree: boolean) => void;
		/** 시트(읽기 시트·넘겨보기·글쓰기·초대 등)가 마당을 덮고 있다. 덮는 동안 움직이는 것은 서고 풀리면 이어진다(#714) */
		covered?: boolean;
		/** 기념품 도착 장면이 마당을 덮었다: 우체통의 튕김만 선다(눈과 마당 사건은 지금처럼 둔다) */
		arriving?: boolean;
		head?: Snippet;
		/** 장면 위의 우체통(#871 10-9). 없으면 우체통도 빈 자리도 없다 */
		mailbox?: MailboxView | null;
		/** 얼굴을 눌렀다(이름표·말풍선) */
		onface?: () => void;
		/** 남긴 뒤 내 장식 반짝(15명 이하). 값이 바뀔 때마다 한 번(#871) */
		meSparkle?: number;
	};

	let {
		season,
		canRead,
		roster,
		loggedIn,
		bubble,
		invite,
		onbubbleclose,
		onTree,
		onback,
		backLabel,
		oninvite,
		canInvite = true,
		chip = messages.revealedChip,
		onenter,
		onsign,
		tour = false,
		ontourend = () => {},
		covered = false,
		arriving = false,
		head,
		mailbox = null,
		onface,
		meSparkle = 0
	}: Props = $props();

	const BTN = 48;
	const HALF = BTN / 2;
	/** 이 마당이 뜬 때의 값: 그 뒤에 바뀐 값만 반짝인다 */
	const sparkleAtStart = untrack(() => meSparkle);
	/** 이름표와 장식 사이(시안 "위 16px") */
	const TAG_GAP = 16;
	const EDGE = 12;
	const BUBBLE_MS = 2500;

	// --- 움직임 멈춤(#714, WCAG 2.2.2): 마당의 모든 움직임(별 반짝·반짝 점·살아 있는 마당)을 멈추는 단추. 다시 누를 때까지 이 방문 동안.
	// 이름이 "정지" ↔ "재생"으로 바뀌는 방식이다(aria-pressed 없음). 움직임 줄이기에서는 움직이는 것이 없어 단추도 없다.
	const motion = createYardMotion(() => covered);
	const held = $derived(motion.held);


	type Item = {
		key: string;
		/** 자리 차례(scene ornamentCell) */
		seat: number;
		label: string;
		icon: PersonIconValue;
		/** 읽는 사람에게 보이는 닉네임. 함께하지 않은 사람에게는 없다 */
		nickname?: string;
		isMe: boolean;
	};

	// 장면 배율 S: 모양(big·mid·stand)을 정한다. 폭은 칸(장면 상자 clientWidth), 높이는 창 높이
	let boxW = $state(typeof window === 'undefined' ? 390 : columnWidth(window.innerWidth));
	let boxH = $state(typeof window === 'undefined' ? 844 : window.innerHeight);
	const S = $derived(pickScale({ width: boxW, height: boxH, dpr: 1 }).S);
	/** n: 읽는 사람은 함께한 사람 수, 함께하지 않은 사람은 people_count(숫자는 팻말 글에만 보인다) */
	const total = $derived(canRead ? (roster?.length ?? 0) : Math.max(0, Math.floor(season.peopleCount)));
	const mode = $derived(crowdMode(total, S));
	/** 눈길 여덟이 서는 자리(#714): 공개 전 마당과 같은 차례에서 팻말 자리를 뺀 것. 연출 끝 장면과 같다 */
	const standSeats = $derived(standSeatOrder(boxW));
	/** 팻말을 그리는가(보인 여덟보다 많을 때) */
	const others = $derived(Math.max(0, total - STAND_PEOPLE));

	// 무작위 얼굴은 들어올 때(이 부품을 띄울 때) 한 번 뽑는다. 눈길에 서는 일곱을 섞는 씨앗도 한 번(Q7-21)
	const FACE_COUNT = 30;
	const faces: PersonIconValue[] = Array.from({ length: FACE_COUNT }, () => randomFace());

	/** 장식·눈길 사람(DOM 순서 = 읽는 순서). 읽는 사람은 가나다순, 함께하지 않은 사람은 자리 순서 */
	const items: Item[] = $derived.by(() => {
		if (canRead) {
			const list = roster ?? [];
			const of = (p: SeasonParticipant, seat: number): Item => ({
				key: `p:${p.nickname}`,
				seat,
				label: p.isMe ? `${p.nickname}${messages.meMark}` : p.nickname,
				icon: p.icon,
				nickname: p.nickname,
				isMe: p.isMe
			});
			if (mode === 'stand') {
				// 나(공개 전 참여) 먼저 + 나머지를 들어올 때마다 섞은 일곱(Q7-21)
				return standPick(list, STAND_PEOPLE).map((p, k) => of(p, standSeats[k]!));
			}
			const seated = seatOrder(list).slice(0, mode === 'mid' ? 30 : ORNAMENT_SEATS);
			return seated.map(of).sort((a, b) => (a.nickname ?? '').localeCompare(b.nickname ?? '', 'ko'));
		}
		const n = mode === 'stand' ? STAND_PEOPLE : mode === 'mid' ? total : anonymousOrnamentCount(total, ORNAMENT_SEATS);
		return Array.from({ length: n }, (_v, k) => ({
			key: `f:${k}`,
			seat: mode === 'stand' ? standSeats[k]! : k,
			label: messages.faceOrnament,
			icon: faces[k]!,
			isMe: false
		}));
	});

	/** 장면 엔진 입력: stand면 눈길 사람(standing)을 그린다. 함께하지 않은 사람의 이름은 "얼굴 장식" */
	const input: SceneInput = $derived({
		colorTheme: 'night',
		phase: 'after_reveal',
		people:
			mode === 'stand'
				? items.map((i) => ({
						seat: i.seat,
						icon: i.icon,
						nickname: i.nickname ?? i.label,
						isMe: i.isMe,
						state: 'standing' as const
					}))
				: []
	});

	/** mid 자리(칸). 같은 시즌은 같은 자리 */
	const midCells = $derived(mode === 'mid' ? (midSeats(total, S) ?? []) : []);

	function readOrder(g: SceneGeom, list: Item[]): Item[] {
		if (canRead || mode !== 'big') return list;
		return [...list].sort((a, b) => {
			const pa = ornamentCenter(a.seat, g);
			const pb = ornamentCenter(b.seat, g);
			return (pa?.y ?? 0) - (pb?.y ?? 0) || (pa?.x ?? 0) - (pb?.x ?? 0);
		});
	}

	// --- 고른 장식(이름표 / 말풍선) ---
	let sel = $state<string | null>(null);
	const picked = $derived(sel === null ? undefined : items.find((i) => i.key === sel));
	/** 이름표가 열린 채 빈 곳을 누른 직후의 트리 누름은 시트를 열지 않는다 */
	let swallowTreeUntil = 0;

	$effect(() => {
		if (sel === null) return;
		const down = (e: PointerEvent) => {
			const t = e.target instanceof Element ? e.target : null;
			if (t?.closest('[data-orn], [data-ntag], .hit:not(.tree)')) return;
			sel = null;
			if (canRead) swallowTreeUntil = performance.now() + 700;
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === 'Escape') sel = null;
		};
		window.addEventListener('pointerdown', down, true);
		window.addEventListener('keydown', key, true);
		return () => {
			window.removeEventListener('pointerdown', down, true);
			window.removeEventListener('keydown', key, true);
		};
	});

	function press(item: Item) {
		onface?.();
		if (sel === item.key) {
			// 같은 장식을 한 번 더: 읽는 사람은 그 사람의 답으로, 함께하지 않은 사람은 말풍선을 닫는다
			sel = null;
			if (canRead && item.nickname !== undefined) onenter(item.nickname);
			return;
		}
		sel = item.key;
	}

	/** 눈길 사람(stand)을 눌렀다: 장식과 같다(이름표 → 한 번 더) */
	function pressSeat(seat: number) {
		const item = items.find((i) => i.seat === seat);
		if (item) press(item);
	}

	function tree() {
		if (performance.now() < swallowTreeUntil) return;
		if (sel !== null) {
			sel = null;
			// 이름표(읽는 사람)는 닫기만 한다. 함께하지 않은 사람의 말풍선은 트리를 누르면 닫고 시트도 연다
			if (canRead) return;
		}
		onTree();
	}

	// --- 가운데 말풍선 ---
	$effect(() => {
		const kind = bubble;
		if (kind === null) return;
		const close = () => onbubbleclose(kind);
		window.addEventListener('pointerdown', close, true);
		window.addEventListener('keydown', close, true);
		// 초대 말풍선은 누를 때까지 떠 있다(01 Q1-2)
		const timer = kind === 'invite' ? undefined : setTimeout(close, BUBBLE_MS);
		return () => {
			window.removeEventListener('pointerdown', close, true);
			window.removeEventListener('keydown', close, true);
			if (timer !== undefined) clearTimeout(timer);
		};
	});

	const centerLines = $derived.by((): readonly string[] => {
		switch (bubble) {
			case 'read':
				return messages.hintRead;
			case 'owner':
				return messages.hintOwner;
			case 'outsider':
				return messages.hintOutsider;
			default:
				return [];
		}
	});

	let bubbleHeight = $state(0);
	let tagWidth = $state(0);
	let tagHeight = $state(0);

	/** 가운데 말풍선 자리(Yard와 같은 식): 가운데 = 장면 46칸, 위 한계 max(Y(22), 96), 아래 한계 Y(68) − 8 − 높이 */
	function bubbleTop(g: SceneGeom, h: number): number {
		const lo = Math.max(cssY(g, 22), 56 + 40);
		const hi = cssY(g, 68) - 8 - h;
		return Math.max(lo, Math.min(cssY(g, 46) - h / 2, hi));
	}

	/** 팻말 자리(stand): 눈길 앞줄 가운데 둘 사이(자리 3·4), 사람 가운데 높이 */
	function signAt(g: SceneGeom): { x: number; y: number } | null {
		const a = waitingSeatCenterX(3, g);
		const b = waitingSeatCenterX(4, g);
		const cell = waitingSeatCell(3, g);
		if (a === null || b === null || cell === null) return null;
		return { x: cssX(g, (a + b) / 2), y: cssY(g, cell[1] + 5.5) };
	}

	/** 이름표 자리(시안 drawLit select): 장식 위 16px, 왼쪽은 가운데 − 30px(화면 끝 12px 안). 머리에 걸리면 장식 아래로 */
	/** 장식·눈길 사람의 가운데와 반높이(CSS px) */
	function centerOf(g: SceneGeom, item: Item): { x: number; y: number; half: number } | null {
		if (mode === 'stand') {
			const b = sceneHitBoxes(input, g).find((x) => x.id === `seat:${item.seat}`);
			return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2, half: b.height / 2 } : null;
		}
		const c = ornamentCenter(item.seat, g);
		return c ? { ...c, half: HALF } : null;
	}

	/** 둘러보기 차례(#462): 트리 → 내가 아닌 얼굴 장식 하나(작은 장식 모양이면 없다) */
	function tourSteps(g: SceneGeom) {
		const treeBox = sceneHitBoxes(input, g).find((b) => b.id === 'tree');
		if (!treeBox) return [];
		const targets: Target[] = [];
		if (mode !== 'mid') {
			for (const item of items) {
				const c = centerOf(g, item);
				if (c) targets.push({ id: item.key, cx: c.x, top: c.y - c.half, bottom: c.y + c.half, isMe: item.isMe });
			}
		}
		const face = pickTarget(targets, g.width / 2);
		return afterSteps({ tree: treeBox, face: face ? { cx: face.cx, top: face.top } : null, reader: canRead });
	}

	/** 우체통 상자의 왼쪽 위(값 표 3절): 오른쪽 끝에서 16칸. 눈길에 사람이 서는 모양(stand)은 여덟 칸 아래. `low`: 낮은 화면에서도 이보다 위로는 올리지 않는다(사람, 선물) */
	function mailboxAt(g: SceneGeom): { x: number; y: number; low: number } {
		const col = Math.floor((g.width - g.left) / g.cell) - (MAILBOX_COLS + 1);
		const stand = mode === 'stand';
		return { x: cssX(g, col), y: cssY(g, stand ? 96 : 88), low: cssY(g, stand ? 95 : 84) };
	}

	function tagPlace(g: SceneGeom, item: Item, w: number, h: number) {
		const c = centerOf(g, item);
		if (!c) return null;
		const left = Math.max(EDGE, Math.min(g.width - EDGE - w, c.x - 30));
		let top = c.y - c.half - TAG_GAP - h;
		let below = false;
		if (top < 56 + 44) {
			top = c.y + c.half + TAG_GAP;
			below = true;
		}
		return { left, top, below, tail: Math.max(12, Math.min(w - 24, c.x - left - 7)) };
	}
</script>

<div class="yard theme-night surface-theme" bind:clientWidth={boxW} bind:clientHeight={boxH}>
	<Scene {input} paused={held} snow={motion.snow} onTree={tree} onPerson={pressSeat} treeLabel={canRead ? messages.treeRead : undefined}>
		{#snippet overlay(g: SceneGeom)}
			{#if mode === 'mid'}
				<div class="mids" aria-hidden="true">
					{#each items as item (item.key)}
						{@const cell = midCells[item.seat]}
						{#if cell}
							<span class="mid" class:mine={item.isMe} style:left="{cssX(g, cell[0])}px" style:top="{cssY(g, cell[1])}px">
								<OrnamentBall icon={item.icon} mid mine={item.isMe} />
								{#if item.isMe}<MeRing ball={32} paused={held} />{/if}
							</span>
						{/if}
					{/each}
				</div>
			{/if}
			{#if mode === 'stand'}
				{@const meItem = items.find((i) => i.isMe)}
				{@const meCell = meItem ? waitingSeatCell(meItem.seat, g) : null}
				{#if meItem && meCell}
					{@const odd = PERSON_W % 2 === 1}
					<FootRing
						cell={g.cell}
						halfCell={odd}
						left={cssX(g, meCell[0] + PERSON_W / 2 - ringShape(odd).w / 2)}
						top={cssY(g, meCell[1] + RING_TOP)}
					/>
				{/if}
				{@const sign = signAt(g)}
				{#if sign && others > 0}
					<button
						type="button"
						class="sign"
						aria-label={canRead ? messages.signLabel(total) : messages.signLabelOutsider}
						style:left="{sign.x}px"
						style:top="{sign.y}px"
						onclick={() => onsign?.()}>{messages.signText(season.peopleCount)}</button
					>
				{/if}
			{/if}
			<div class="orns">
				{#each mode === 'big' ? readOrder(g, items) : [] as item (item.key)}
					{@const at = ornamentCenter(item.seat, g)}
					{#if at}
						<button
							type="button"
							class="orn"
							class:on={sel === item.key}
							class:dim={sel !== null && sel !== item.key}
							data-orn=""
							aria-label={item.label}
							style:left="{at.x}px"
							style:top="{at.y}px"
							onclick={() => press(item)}
						>
							<span class="ball" data-me-ball={item.isMe ? '' : undefined}><PersonIcon icon={item.icon} size="face" cell={3} /></span>
							{#if item.isMe}
								<MeRing ball={48} paused={held} />
								{#if meSparkle !== sparkleAtStart}{#key meSparkle}<MeSparkle />{/key}{/if}
							{/if}
						</button>
					{/if}
				{/each}
			</div>
			{#if mailbox}
				{@const at = mailboxAt(g)}
				<!-- 첫 안내·둘러보기 말풍선이 떠 있으면 말만 숨긴다: 한 번에 말 하나 -->
				<Mailbox {...mailbox} words={bubble !== null || tour ? null : mailbox.words} {...at} sceneHeight={g.height} cell={g.cell} paused={held || arriving} under={tour} />
			{/if}
			{#if picked}
				{@const at = tagPlace(g, picked, tagWidth, tagHeight)}
				{#if at}
					{#if canRead && picked.nickname !== undefined}
						{@const nickname = picked.nickname}
						<button
							type="button"
							class="ntag"
							class:below={at.below}
							data-ntag=""
							aria-label={messages.nameTagLabel(nickname)}
							bind:clientWidth={tagWidth}
							bind:clientHeight={tagHeight}
							style:left="{at.left}px"
							style:top="{at.top}px"
							style:--tail="{at.tail}px"
							onclick={() => {
								// sel을 비우면 picked·nickname이 사라지므로 먼저 값을 잡는다
								const who = nickname;
								sel = null;
								onenter(who);
							}}
							>{nickname}{picked.isMe ? ` ${messages.meMark}` : ''}<small>{messages.nameTagLine}</small></button
						>
					{:else}
						<div
							class="ntag one"
							class:below={at.below}
							role="status"
							bind:clientWidth={tagWidth}
							bind:clientHeight={tagHeight}
							style:left="{at.left}px"
							style:top="{at.top}px"
							style:--tail="{at.tail}px"
						>
							{messages.anonOrnamentBubble}
						</div>
					{/if}
				{/if}
			{/if}
			{#if tour}
				{@const steps = tourSteps(g)}
				{#if steps.length > 0}<Tour {steps} width={g.width} onend={ontourend} />{/if}
			{/if}
			{#if bubble !== null}
				<div
					class="bubble surface-paper"
					role="status"
					bind:clientHeight={bubbleHeight}
					style:top="{bubbleTop(g, bubbleHeight)}px"
				>
					{#if bubble === 'invite'}
						<InviteBubbleText {invite} />
					{:else}
						<p>{#each centerLines as line (line)}<span class="line">{line}</span>{/each}</p>
					{/if}
				</div>
			{/if}
		{/snippet}
	</Scene>
	<YardMotion {motion} />
	<YardTop title={season.title} {loggedIn} {chip} {head} {onback} {backLabel} {oninvite} {canInvite} />
</div>

<style>
	.yard {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		height: 100dvh;
		overflow: hidden;
	}
	/* 얼굴 장식: 그림 42px(칸 3) + 동그라미 48px(12-06). 버튼도 48px(가운데가 자리) */
	.orn {
		position: absolute;
		width: 48px;
		height: 48px;
		margin: -24px 0 0 -24px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	/* 16–30명 mid: 누르지 않는 32px 장식(reveal-spec 6절) */
	.mids {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.mid {
		position: absolute;
		width: 32px;
		height: 32px;
		margin: -16px 0 0 -16px;
	}
	/* 내 공은 맨 위 층: 이웃 공과 가까워도 내 고리가 이웃 위에 놓인다(flows 06 "겹침") */
	.mid.mine {
		z-index: 2;
	}
	/* 31명 이상 팻말: 눈길 앞줄 가운데, 48px 이상 */
	.sign {
		position: absolute;
		z-index: 3;
		min-width: 56px;
		min-height: 48px;
		margin: -24px 0 0 -28px;
		padding: 0 10px;
		border: 2px solid var(--ink);
		border-radius: 8px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-label);
		white-space: nowrap;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.sign:focus-visible {
		outline: 3px dashed var(--cta);
		outline-offset: 2px;
	}
	.orn:focus-visible {
		outline: 3px dashed var(--cta);
		outline-offset: 2px;
	}
	.ball {
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		box-sizing: border-box;
		border: 2px solid #1b1530;
		border-radius: 50%;
		background: var(--paper2);
		box-shadow: 0 2px 0 #1b1530;
		overflow: hidden;
		transition: transform 150ms ease-out;
	}
	.orn.on {
		z-index: 3;
	}
	.orn.on .ball {
		transform: scale(1.1);
		box-shadow:
			0 2px 0 #1b1530,
			0 0 0 5px #fff1a8;
	}
	.orn.dim .ball {
		filter: brightness(0.55) saturate(0.7);
	}
	/* 이름표(2-2)·장식 말풍선(2-4): 종이, 먹 테두리, 꼬리 */
	.ntag {
		position: absolute;
		z-index: 4;
		min-height: 48px;
		margin: 0;
		padding: 6px 12px 7px;
		border: 2px solid var(--ink);
		border-radius: 12px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-row);
		white-space: nowrap;
		text-align: left;
		cursor: pointer;
	}
	.ntag.one {
		font: var(--t-body);
		cursor: default;
		pointer-events: none;
	}
	.ntag small {
		display: block;
		font: var(--t-meta);
		color: var(--meta);
	}
	.ntag::after {
		content: '';
		position: absolute;
		left: var(--tail, 20px);
		bottom: -8px;
		width: 12px;
		height: 12px;
		background: var(--paper);
		border-right: 2px solid var(--ink);
		border-bottom: 2px solid var(--ink);
		transform: rotate(45deg);
	}
	.ntag.below::after {
		top: -8px;
		bottom: auto;
		transform: rotate(-135deg);
	}
	.bubble {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		width: max-content;
		max-width: min(280px, calc(100% - 40px));
		padding: 12px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
		font: var(--t-body);
		box-shadow: var(--shadow);
		pointer-events: none;
		z-index: 5;
	}
	.line {
		display: block;
	}
	@media (prefers-reduced-motion: reduce) {
		.ball {
			transition: none;
		}
	}
</style>
