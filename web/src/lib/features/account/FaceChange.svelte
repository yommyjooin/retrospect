<!--
  얼굴 바꾸기(web-client.md 1-2 `/more/face`, flows 12 "더보기 프로필과 얼굴 바꾸기" 화면 순서 1–5·분기표, #487). 로그인한 사람만.
  - 열면 `GET /me/profile`을 먼저 받는다. 짓기 전이거나 바꿀 수 없으면(다른 기기에서 바꿈·주소를 바로 엶) 더보기로 바꿔 넣는다(토스트는 바꿀 수 없을 때만).
    못 받으면 더보기로 돌아가 토스트 + 다시 시도. 바꿀 수 있을 때만 `POST /me/icon-candidates`를 부른다(후보 요청 한도를 아낀다).
  - 새 얼굴은 서버 후보의 첫째, "다른 얼굴"은 다음 후보(처음 짓기와 같은 `FacePicker`). 기기에 임시 저장하지 않는다(새로고침하면 새 후보).
    다 보면 새로 받고, 429면 "다른 얼굴"만 쉰다. 처음 후보를 못 받으면 얼굴 자리를 비우고 한 줄(49), "다른 얼굴 뒤" 실패는 토스트 + 다시 시도.
  - 주 버튼 = 확인 시트(기록 하나, 닉네임 바꾸기 시트와 같다). 시트의 "바꾸기"가 `PUT /me/icon`을 보낸다.
    보내는 중에는 시트의 닫기·취소·Esc·가림막, 머리 ←, "다른 얼굴"이 꺼지고 요청은 하나다.
  - 200이면 시트와 화면이 함께 닫히고 더보기가 토스트(되돌리기 없음)를 띄운다(handoff.ts). 그 밖에는 시트만 닫히고 머문다(409 변경권 없음·짓기 전은 더보기로).
  - 바꾸기 실패 토스트의 "다시 시도하기"는 시트를 다시 거친다(주 버튼을 다시 누른 것과 같다).
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { IconWire } from '#lib/api/index.js';
	import {
		auth,
		FacePicker,
		fetchIconCandidates,
		markIcon,
		markIconChangeable,
		refreshProfile,
		SHORT_WAIT_MAX_SEC,
		waitLength,
		type FaceView,
		type IconCandidatesResult
	} from '#lib/features/auth/index.js';
	import { describePerson, PersonIcon } from '#lib/scene/index.js';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import InlineNote from '#lib/ui/InlineNote.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import Countdown from '#lib/ui/time/Countdown.svelte';
	import { startDeadline, type Deadline } from '#lib/ui/time/deadline.js';
	import { changeIcon, loadFaceProfile } from './face';
	import { faceMessages as m } from './face-messages';
	import { setMoreHandoff } from './handoff';

	type Props = {
		/** 확인 시트와 얼굴 바꾸기 화면을 닫고 더보기로 돌아간다 */
		onleave: () => void;
		/** 세션이 끝났다(401) */
		onunauthorized: () => void;
	};

	let { onleave, onunauthorized }: Props = $props();

	const SHEET_ID = 'face-confirm';

	/** 열 때 받은 지금 얼굴(시트의 "지금 얼굴") */
	let current = $state<IconWire | null>(null);
	/** 프로필을 받는 중. 끝나기 전에는 후보를 부르지 않고 버튼이 꺼져 있다 */
	let loadingProfile = $state(true);
	let face = $state<FaceView>({ kind: 'loading' });
	let faces: FacePicker | null = null;
	/** "다른 얼굴" 뒤 스크린리더가 읽을 글(aria-live) */
	let faceSaid = $state('');
	let sending = $state(false);
	let openedConfirmation = $state(false);
	let active = true;

	const faceShown = $derived(face.kind === 'shown' ? face : null);
	const faceRest = $derived(face.kind === 'loading' ? null : face.rest);
	const faceRestLong = $derived(faceRest !== null && faceRest.seconds > SHORT_WAIT_MAX_SEC);
	/** 49: 보일 얼굴이 없고 쉬는 중도, 받는 중도 아니다 */
	const faceMiss = $derived(face.kind === 'missing' && face.rest === null && !face.busy);
	const faceBusy = $derived(loadingProfile || face.kind === 'loading' || face.busy);
	const sheetOpen = $derived(openedConfirmation && page.state.sheet?.id === SHEET_ID && faceShown !== null && current !== null);

	let faceRestDeadline = $state<Deadline | null>(null);
	$effect(() => {
		const r = faceRest;
		if (r === null || r.seconds > SHORT_WAIT_MAX_SEC) return;
		const d = startDeadline(r.seconds);
		faceRestDeadline = d;
		return () => {
			d.stop();
			if (faceRestDeadline === d) faceRestDeadline = null;
		};
	});
	const uid = $props.id();
	const faceSlotId = `${uid}-faceslot`;

	type ToastView = { text: string; key: number; action?: { label: string; onclick: () => void } };
	let toast = $state<ToastView | null>(null);
	let toastKey = 0;
	function show(text: string, action?: ToastView['action']) {
		toastKey += 1;
		toast = { text, key: toastKey, action };
	}

	/** 마지막 후보 요청의 결과와 보낸 수("다른 얼굴" 뒤 실패를 토스트로 알리려고 FacePicker 밖에서 적는다) */
	let candidateRequests = 0;
	let lastCandidates: IconCandidatesResult | null = null;
	async function fetchCandidates(): Promise<IconCandidatesResult> {
		candidateRequests += 1;
		const res = await fetchIconCandidates();
		lastCandidates = res;
		return res;
	}

	async function startFaces() {
		const picker = new FacePicker({
			fetchCandidates,
			userId: auth.userId ?? '',
			// 기기 임시 저장은 하지 않는다(flows 화면 순서 2): iconDraft 키를 읽거나 쓰지 않는다
			store: {
				get: () => Promise.resolve(null),
				set: () => Promise.resolve(),
				remove: () => Promise.resolve()
			},
			keepOnReturn: false,
			onchange: (v) => (face = v),
			onunauthorized: () => onunauthorized()
		});
		faces = picker;
		await picker.start();
	}

	async function load() {
		const res = await loadFaceProfile();
		if (!active) return;
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'failed') {
			markIconChangeable(null);
			setMoreHandoff({ kind: 'face-load-failed' });
			return close();
		}
		if (!res.named) {
			// 짓기 전인 계정이 주소로 바로 열었다: 더보기로 바꿔 넣는다. 문장 없음
			return close();
		}
		if (!res.changeable) {
			setMoreHandoff({ kind: 'face-already' });
			return close();
		}
		current = res.icon;
		loadingProfile = false;
		await startFaces();
	}

	onMount(() => {
		const pathname = page.url.pathname;
		function onHistoryChange() {
			if (location.pathname !== pathname) active = false;
		}
		window.addEventListener('popstate', onHistoryChange);
		void load();
		return () => {
			active = false;
			faces?.dispose();
			window.removeEventListener('popstate', onHistoryChange);
		};
	});

	function close() {
		active = false;
		onleave();
	}

	function closeSheet() {
		if (page.state.sheet?.id === SHEET_ID) history.back();
	}

	function onSheetClose() {
		if (sending) return;
		closeSheet();
	}

	async function otherFace() {
		if (!faces || sending || faceBusy) return;
		const before = faces.icon;
		const requestsBefore = candidateRequests;
		await faces.next();
		if (!active) return;
		const now = faces.icon;
		if (now !== null && now !== before) {
			faceSaid = m.faceNews(describePerson(now));
			return;
		}
		// 요청을 보냈는데 얼굴을 못 받았다: 보이던 얼굴이 있으면 토스트(처음 실패는 얼굴 자리 아래 한 줄이 맡는다)
		const failed = lastCandidates === null || lastCandidates.kind === 'offline' || lastCandidates.kind === 'failed' || lastCandidates.kind === 'ok';
		if (candidateRequests > requestsBefore && before !== null && failed) {
			show(m.toast.otherFailed, { label: commonMessages.retry, onclick: () => void otherFace() });
		}
	}

	function pressMain() {
		if (sending || faceShown === null || current === null) return;
		const state = { sheet: { id: SHEET_ID, size: 'base' } } satisfies App.PageState;
		const suffix = `${page.url.search}${page.url.hash}` as '' | `?${string}` | `#${string}`;
		openedConfirmation = true;
		void goto(resolve(`/more/face${suffix}`), {
			state,
			reset: false,
			replace: page.state.sheet?.id === SHEET_ID
		});
	}

	async function confirm() {
		if (!sheetOpen || sending || faces === null) return;
		const icon = faces.icon;
		if (icon === null) return;
		sending = true;
		const res = await changeIcon(icon);
		if (!active) return;
		sending = false;
		if (res.kind === 'ok') {
			markIcon(res.icon, res.changeable);
			setMoreHandoff({ kind: 'face-changed' });
			return close();
		}
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'unavailable') {
			markIconChangeable(false);
			setMoreHandoff({ kind: 'face-already' });
			return close();
		}
		if (res.kind === 'profile_required') {
			await refreshProfile();
			if (!active) return;
			return close();
		}
		openedConfirmation = false;
		closeSheet();
		if (res.kind === 'taken' || res.kind === 'invalid') {
			// 새 후보의 첫째를 보인다. 저절로 다시 보내지 않는다(사람이 주 버튼 → 시트를 다시 거친다)
			if (res.kind === 'taken') show(m.toast.taken);
			else show(commonMessages.serverLine);
			await tick();
			const before = faces.icon;
			await faces.replace();
			if (!active) return;
			const now = faces.icon;
			if (now !== null && now !== before) faceSaid = m.faceNews(describePerson(now));
			return;
		}
		show(m.toast.changeFailed, { label: commonMessages.retry, onclick: pressMain });
	}
</script>

<main class="screen surface-paper paper-screen">
	<BackHead label={m.backAria} onclick={close} disabled={sending} />
	<ScreenHead title={m.title} line={m.line} focusOnMount />
	<div class="face">
		<div class="face-box">
			{#if faceShown}
				<PersonIcon icon={faceShown.icon} size="large" cell={5} label={m.faceNews(describePerson(faceShown.icon))} />
			{/if}
			<!-- 얼굴이 없으면 빈 자리(이름 없음). 지금 얼굴을 대신 보이지 않는다(바꿀 얼굴로 오해한다). 알리는 것은 아래 한 줄 -->
		</div>
		<button
			type="button"
			class="btn line sm"
			disabled={faceBusy || faceRest !== null || sending}
			aria-describedby={faceSlotId}
			onclick={() => void otherFace()}
		>
			{m.otherFace}
			{#if faceRest && !faceRestLong && faceRestDeadline}<Countdown deadline={faceRestDeadline} />{/if}
		</button>
		<div class="faceslot" id={faceSlotId}>
			{#if faceRest && faceRestLong}
				<InlineNote kind="wait" text={m.faceWait(waitLength(faceRest.seconds, false))} />
			{:else if faceMiss}
				<InlineNote text={m.firstMiss} />
			{/if}
		</div>
		<p class="sr-only" aria-live="polite">{faceSaid}</p>
	</div>
	<button type="button" class="btn primary" disabled={faceBusy || faceShown === null || sending} onclick={pressMain}
		>{m.submit}</button
	>
</main>

{#if sheetOpen && current !== null && faceShown !== null}
	<Sheet title={m.sheet.title} onclose={onSheetClose} closeDisabled={sending}>
		<div class="confirm">
			<div class="pair">
				<PersonIcon icon={current} size="large" cell={4} label={m.sheet.nowAria(describePerson(current))} />
				<span class="arrow" aria-hidden="true">→</span>
				<PersonIcon icon={faceShown.icon} size="large" cell={4} label={m.sheet.nextAria(describePerson(faceShown.icon))} />
			</div>
			<p class="line">{m.sheet.line}</p>
			<div class="actions">
				<button
					type="button"
					class="btn primary"
					class:pressed={sending}
					aria-busy={sending}
					onclick={() => void confirm()}>{m.sheet.confirm}</button
				>
				<button type="button" class="btn line" disabled={sending} onclick={onSheetClose}>{m.sheet.cancel}</button>
			</div>
		</div>
	</Sheet>
{/if}

<ActionToast text={toast?.text ?? null} key={toast?.key} action={toast?.action} onhide={() => (toast = null)} />

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 0 var(--pad) 48px;
		background: var(--paper);
		color: var(--tx);
	}
	.face {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	/* 큰 그림 20×22칸 × 5px. 자리를 먼저 잡아 얼굴이 들어와도 아래가 밀리지 않는다 */
	.face-box {
		min-width: 100px;
		height: 110px;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.faceslot {
		align-self: stretch;
	}
	.faceslot:empty {
		display: none;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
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
	.btn:disabled {
		background: transparent;
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.pair {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
	}
	.arrow {
		font: var(--t-title);
		color: var(--tx-sub);
	}
	.line {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
</style>
