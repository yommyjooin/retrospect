<!--
  프로필 수정(web-client.md 1-2 `/more/profile`, flows 12 "더보기 프로필과 프로필 수정" 화면 순서 1–6·분기표, #487 12-17 대표 결정). 로그인한 사람만.
  얼굴 바꾸기(`/more/face`)와 닉네임 바꾸기(`/more/nickname`)를 한 화면으로 합쳤다. 얼굴·닉네임 모두 변경권 1장(평생 1회), 되돌리기·30일 제한 없음.
  - 열면 `GET /me/profile`을 먼저 받는다(받기 전에는 두 영역이 비고 버튼이 없다). 짓기 전이거나 고칠 것이 없으면 문장 없이 더보기로 바꿔 넣는다.
    못 받으면 더보기로 돌아가 토스트 + 다시 시도. 후보(`POST /me/icon-candidates`)는 "얼굴 바꾸기"를 눌러야 부른다(후보 요청 한도를 아낀다).
  - 위에서부터 얼굴 영역, 닉네임 영역. 영역마다 고칠 수 있음(한 줄 "한 번만 바꿀 수 있어요." + 버튼)과 잠김(한 줄 "이미 바꿨어요.", 버튼·칸 없음)이 있다.
  - 얼굴 영역(#644 C1): 첫 화면은 큰 얼굴 + "바꾸기" 아이콘 배지가 단추 하나(이름 "얼굴 바꾸기", #542) + 한 줄. 누르면 얼굴 시트 하나가 열린다(주소 그대로, 첫 화면은 시트 뒤에 남는다).
    시트는 단계가 둘이다: 고르기(제목 "얼굴 고르기", 새 얼굴·"다른 얼굴"·"이 얼굴로 바꾸기") → 확인(제목 "얼굴을 바꿀까요?", 지금 얼굴 → 바꿀 얼굴·"바꾸기"·"다시 고르기").
    단계가 바뀌면 초점이 새 제목으로 간다. 새 얼굴은 서버 후보의 첫째, "다른 얼굴"은 다음 후보(처음 짓기와 같은 `FacePicker`). 시트를 닫으면 어느 단계든 시트 전체가 닫히고 아무것도 보내지 않는다
    (닫기·Esc·가림막·브라우저 뒤로). 다시 열면 이미 받은 후보를 첫째부터 보인다(다시 부르지 않는다). 기기에 임시 저장하지 않는다(새로고침하면 시트가 닫힌 첫 화면).
  - 닉네임 영역: 칸(지금 닉네임, 20자) + "닉네임 바꾸기"(칸이 지금 닉네임과 같으면 버튼이 없고, 고치면 나타난다. #542) → 빈 칸이면 칸 아래 오류, 아니면 확인 시트 → `PUT /me/nickname`.
    겹침이면 칸 아래 오류 + 제안 칩(칩은 칸에 채우기만 한다), 막는 이름이면 칸 아래 오류.
  - 시트는 한 번에 하나(기록 하나, 닫기·Esc·가림막도 history.back()). 닉네임은 확인 시트("닉네임을 바꿀까요?"), 얼굴은 위 얼굴 시트의 확인 단계. 보내는 중에는 시트의 닫기·"다시 고르기"·취소·Esc·가림막, 머리 ←, 다른 버튼이 꺼지고 요청은 하나다.
    한 번 누름으로 변경권 두 장이 나가지 않는다.
  - 200이면 시트가 닫히고 그 영역이 잠긴다(값은 응답). 토스트(되돌리기 없음). 다른 영역이 아직 고칠 수 있으면 머물고(적던 칸 그대로, 초점은 화면 제목), 아니면 더보기가 토스트를 띄운다(handoff.ts).
    성공 뒤 `GET /me/profile`을 다시 받아 맞춘다(화면은 기다리지 않는다). 변경권은 한 방향(고칠 수 있음 → 잠김)으로만 맞춘다.
  - 409 변경권 없음(다른 기기에서 먼저)이면 그 영역이 잠기고 토스트 "이미 …을 바꿨어요". 얼굴 `icon_taken`·`invalid_icon`이면 시트가 고르기 단계로 돌아가 새 후보 첫째를 보인다(저절로 다시 보내지 않는다).
    얼굴 바꾸기 `503`·끊김·20초는 시트가 확인 단계에 남고(같은 새 얼굴) 토스트만 띄운다. 다시 보내려면 "바꾸기"를 다시 누른다.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { IconWire } from '#lib/api/index.js';
	import {
		auth,
		clampNickname,
		FacePicker,
		fetchIconCandidates,
		markIcon,
		markNickname,
		NICKNAME_MAX,
		refreshProfile,
		SHORT_WAIT_MAX_SEC,
		waitLength,
		type FaceView,
		type IconCandidatesResult,
		bindAccount
	} from '#lib/features/auth/index.js';
	import { describePerson, PersonIcon } from '#lib/scene/index.js';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import Field from '#lib/ui/Field.svelte';
	import InlineNote from '#lib/ui/InlineNote.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import ScreenDots from '#lib/ui/ScreenDots.svelte';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import Countdown from '#lib/ui/time/Countdown.svelte';
	import { startDeadline, type Deadline } from '#lib/ui/time/deadline.js';
	import { changeIcon } from './face';
	import SwapGlyph from './SwapGlyph.svelte';
	import { setMoreHandoff } from './handoff';
	import { changeNickname, suggestNicknames } from './nickname';
	import { cleanNickname } from './nickname-clean';
	import { loadEditProfile } from './profile';
	import { profileMessages as m } from './profile-messages';

	type Props = {
		/** 확인 시트와 프로필 수정 화면을 닫고 더보기로 돌아간다 */
		onleave: () => void;
		/** 세션이 끝났다(401) */
		onunauthorized: () => void;
	};

	let { onleave, onunauthorized }: Props = $props();
	// 이 화면·시트를 연 계정(#755). 쓰기는 이 계정으로만 보낸다
	const account = bindAccount();

	const FACE_SHEET = 'face-sheet';
	const NICKNAME_SHEET = 'nickname-confirm';
	type Area = 'face' | 'nickname';
	const SHEET_IDS: Record<Area, string> = { face: FACE_SHEET, nickname: NICKNAME_SHEET };

	let loading = $state(true);
	/** 지금(저장된) 얼굴과 닉네임. 고칠 수 있는 동안만 값이 바뀌지 않는다 */
	let icon = $state<IconWire | null>(null);
	let nickname = $state('');
	/** 고칠 수 있나. 한 방향(true → false)으로만 바뀐다 */
	let faceEditable = $state(false);
	let nicknameEditable = $state(false);

	// --- 얼굴 영역 ---
	/** 얼굴 시트에 쓸 후보 받기가 시작됐다(시트가 열려 있거나, 닫았다가 다시 열 수 있다) */
	let choosing = $state(false);
	/** 얼굴 시트의 단계(#644). 시트를 열 때마다 고르기부터 */
	let faceStep = $state<'pick' | 'confirm'>('pick');
	let face = $state<FaceView>({ kind: 'loading' });
	let faces: FacePicker | null = null;
	/** "다른 얼굴" 뒤 스크린리더가 읽을 글(aria-live) */
	let faceSaid = $state('');

	const faceShown = $derived(face.kind === 'shown' ? face : null);
	const faceRest = $derived(face.kind === 'loading' ? null : face.rest);
	const faceRestLong = $derived(faceRest !== null && faceRest.seconds > SHORT_WAIT_MAX_SEC);
	/** 49: 보일 얼굴이 없고 쉬는 중도, 받는 중도 아니다 */
	const faceMiss = $derived(face.kind === 'missing' && face.rest === null && !face.busy);
	const faceBusy = $derived(face.kind === 'loading' || face.busy);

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

	// --- 닉네임 영역 ---
	let text = $state('');
	let error = $state('');
	let suggestions = $state<string[]>([]);
	/** 겹침 뒤 제안을 받는 중 */
	let suggesting = $state(false);
	/** 닉네임 칸이 지금 닉네임과 같다(서버 clean_nickname과 같은 정리로 비교한다. trim() 쓰지 않음, #551) */
	const sameAsCurrent = $derived(cleanNickname(text) === nickname);

	// --- 확인 시트·보내기 ---
	let sending = $state(false);
	let sheetArea = $state<Area | null>(null);
	/** 보내는 중에 뒤로 가기로 시트가 닫혔다 */
	let leftConfirmation = false;
	let active = true;

	const sheetOpen = $derived(
		sheetArea !== null &&
			page.state.sheet?.id === SHEET_IDS[sheetArea] &&
			(sheetArea === 'face' ? choosing && icon !== null : !sameAsCurrent)
	);

	const uid = $props.id();
	const faceLineId = `${uid}-faceline`;
	const nicknameLineId = `${uid}-nickline`;
	const faceSlotId = `${uid}-faceslot`;
	const faceLabelId = `${uid}-facelabel`;

	let faceButton: HTMLButtonElement | undefined = $state();
	let head: HTMLHeadingElement | undefined = $state();

	type ToastView = { text: string; key: number; action?: { label: string; onclick: () => void } };
	let toast = $state<ToastView | null>(null);
	let toastKey = 0;
	function show(text: string, action?: ToastView['action']) {
		toastKey += 1;
		toast = { text, key: toastKey, action };
	}

	// --- 열기 ---
	async function load() {
		const res = await loadEditProfile();
		if (!active) return;
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'failed') {
			setMoreHandoff({ kind: 'load-failed' });
			return close();
		}
		if (!res.named || (!res.iconChangeable && !res.nicknameChangeable)) {
			// 짓기 전이거나 고칠 것이 없다(주소를 바로 엶·다른 기기에서 둘 다 바꿈): 문장 없이 더보기로 바꿔 넣는다
			return close();
		}
		icon = res.icon;
		nickname = res.nickname;
		text = res.nickname;
		faceEditable = res.iconChangeable;
		nicknameEditable = res.nicknameChangeable;
		loading = false;
	}

	/** 바꾼 뒤 서버 값으로 맞춘다. 화면은 기다리지 않는다. 고칠 수 있음은 잠김으로만 바뀐다 */
	async function sync() {
		const res = await loadEditProfile();
		if (!active) return;
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind !== 'ok' || !res.named) return;
		icon = res.icon;
		nickname = res.nickname;
		if (!res.iconChangeable) faceEditable = false;
		if (!res.nicknameChangeable) {
			nicknameEditable = false;
			text = res.nickname;
		}
	}

	onMount(() => {
		const pathname = page.url.pathname;
		function onHistoryChange() {
			if (location.pathname !== pathname) active = false;
			if (sending) leftConfirmation = true;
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

	/** 시트가 있을 때만 닫는다(브라우저 뒤로로 이미 닫혔으면 기록을 더보기 쪽으로 더 되돌리지 않는다) */
	function closeSheet() {
		if (sheetArea !== null && page.state.sheet?.id === SHEET_IDS[sheetArea]) history.back();
	}

	function onSheetClose() {
		if (sending) return;
		closeSheet();
	}

	function openSheet(area: Area) {
		const state = { sheet: { id: SHEET_IDS[area], size: 'base' } } satisfies App.PageState;
		const suffix = `${page.url.search}${page.url.hash}` as '' | `?${string}` | `#${string}`;
		sheetArea = area;
		void goto(resolve(`/more/profile${suffix}`), {
			state,
			reset: false,
			replace: page.state.sheet?.id === SHEET_IDS[area]
		});
	}

	// --- 얼굴 영역 동작 ---
	/** 마지막 후보 요청의 결과와 보낸 수("다른 얼굴" 뒤 실패를 토스트로 알리려고 FacePicker 밖에서 적는다) */
	let candidateRequests = 0;
	let lastCandidates: IconCandidatesResult | null = null;
	async function fetchCandidates(): Promise<IconCandidatesResult> {
		candidateRequests += 1;
		const res = await fetchIconCandidates(account);
		lastCandidates = res;
		return res;
	}

	function endChoosing() {
		faces?.dispose();
		faces = null;
		choosing = false;
		face = { kind: 'loading' };
		faceSaid = '';
	}

	/** 얼굴 단추: 얼굴 시트를 연다. 받은 후보가 있으면 첫째부터 다시 보이고(다시 부르지 않는다), 없으면 후보를 받는다 */
	async function startChoosing() {
		if (loading || sending || !faceEditable || sheetOpen) return;
		faceStep = 'pick';
		faceSaid = '';
		choosing = true;
		openSheet('face');
		if (faces) {
			const view = faces.view;
			if (view.kind === 'shown') return faces.rewind();
			if (view.kind === 'loading' || view.busy) {
				face = view;
				return;
			}
			// 처음 받기에 실패한 채 닫았다: 새로 받는다
			faces.dispose();
			faces = null;
		}
		face = { kind: 'loading' };
		const picker = new FacePicker({
			fetchCandidates,
			userId: auth.userId ?? '',
			// 기기 임시 저장은 하지 않는다(flows 화면 순서 3): iconDraft 키를 읽거나 쓰지 않는다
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
		const failed =
			lastCandidates === null ||
			lastCandidates.kind === 'offline' ||
			lastCandidates.kind === 'failed' ||
			lastCandidates.kind === 'ok';
		if (candidateRequests > requestsBefore && before !== null && failed) {
			show(m.toast.otherFailed, { label: commonMessages.retry, onclick: () => void otherFace() });
		}
	}

	/** "이 얼굴로 바꾸기": 같은 시트가 확인 단계로 바뀐다(새 시트를 띄우지 않는다) */
	function pressFace() {
		if (sending || faceShown === null || icon === null || !sheetOpen) return;
		faceStep = 'confirm';
	}

	/** "다시 고르기": 보던 새 얼굴 그대로 고르기 단계로 */
	function backToPick() {
		if (sending) return;
		faceStep = 'pick';
	}

	// --- 닉네임 영역 동작 ---
	function pressNickname() {
		if (loading || sending || suggesting || !nicknameEditable || sameAsCurrent) return;
		const value = clampNickname(text);
		error = '';
		suggestions = [];
		if (value.trim() === '') {
			error = m.errors.empty;
			return;
		}
		openSheet('nickname');
	}

	function onsubmit(e: SubmitEvent) {
		e.preventDefault();
		pressNickname();
	}

	/** 칩은 칸에 채우기만 한다(바로 보내지 않는다). 겹침 문장과 칩은 다음에 주 버튼을 누를 때까지 그대로 둔다 */
	function pick(s: string) {
		text = s;
	}

	// --- 보내기 ---
	/** 이 영역을 바꿨다(또는 다른 기기에서 이미 바꿨다): 다른 영역이 남았으면 머물고, 아니면 더보기가 토스트를 띄운다 */
	function finished(area: Area, kind: 'changed' | 'already', toastText: string): void {
		const otherEditable = area === 'face' ? nicknameEditable : faceEditable;
		if (!otherEditable) {
			setMoreHandoff({ kind, what: area });
			return close();
		}
		closeSheet();
		show(toastText);
		void sync();
		// 얼굴 단추·닉네임 단추가 없어져 돌아갈 곳이 없다: 초점은 화면 제목(칸이 아니다. 휴대폰 자판이 저절로 뜨지 않게)
		void tick().then(() => head?.focus({ preventScroll: true }));
	}

	async function confirmFace() {
		if (!sheetOpen || sending || faces === null || faceStep !== 'confirm') return;
		const next = faces.icon;
		if (next === null) return;
		leftConfirmation = false;
		sending = true;
		const res = await changeIcon(next, account);
		if (!active) return;
		sending = false;
		if (res.kind === 'ok') {
			markIcon(res.icon, res.changeable, res.sentAt);
			icon = res.icon;
			faceEditable = res.changeable;
			endChoosing();
			if (leftConfirmation) {
				sheetArea = null;
				show(m.toast.faceChanged);
				void sync();
				return;
			}
			return finished('face', 'changed', m.toast.faceChanged);
		}
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'profile_required') {
			await refreshProfile();
			if (!active) return;
			return close();
		}
		if (res.kind === 'unavailable') {
			faceEditable = false;
			endChoosing();
			if (leftConfirmation) {
				sheetArea = null;
				show(m.toast.faceAlready);
				void sync();
				return;
			}
			return finished('face', 'already', m.toast.faceAlready);
		}
		if (leftConfirmation) {
			sheetArea = null;
			return;
		}
		if (res.kind === 'taken' || res.kind === 'invalid') {
			// 시트가 고르기 단계로 돌아가 새 후보의 첫째를 보인다. 저절로 다시 보내지 않는다(사람이 "이 얼굴로 바꾸기" → 확인 단계를 다시 거친다)
			show(res.kind === 'taken' ? m.toast.faceTaken : commonMessages.serverLine);
			faceStep = 'pick';
			await tick();
			const before = faces.icon;
			await faces.replace();
			if (!active) return;
			const now = faces.icon;
			if (now !== null && now !== before) faceSaid = m.faceNews(describePerson(now));
			return;
		}
		// 끊김·503·20초: 시트가 확인 단계에 남는다(같은 새 얼굴). 자동 재시도 없음. 다시 보내려면 시트의 "바꾸기"
		show(m.toast.faceFailed);
	}

	async function confirmNickname() {
		if (!sheetOpen || sending) return;
		const value = clampNickname(text);
		const before = nickname;
		leftConfirmation = false;
		sending = true;
		const res = await changeNickname(value, account);
		if (!active) return;
		sending = false;
		if (res.kind === 'ok') {
			markNickname(res.nickname, res.changeable, res.sentAt);
			nickname = res.nickname;
			if (!res.changeable) {
				nicknameEditable = false;
				text = res.nickname;
			}
			if (leftConfirmation) {
				sheetArea = null;
				show(m.toast.nicknameChanged);
				void sync();
				return;
			}
			if (res.changeable && res.nickname === before) {
				// 바뀐 것 없음(같은 글자, 변경권 그대로): 토스트 없이 시트만 닫고 머문다
				closeSheet();
				return;
			}
			return finished('nickname', 'changed', m.toast.nicknameChanged);
		}
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'profile_required') {
			await refreshProfile();
			if (!active) return;
			setMoreHandoff({ kind: 'naming' });
			return onleave();
		}
		if (res.kind === 'unavailable') {
			nicknameEditable = false;
			if (leftConfirmation) {
				sheetArea = null;
				show(m.toast.nicknameAlready);
				void sync();
				return;
			}
			return finished('nickname', 'already', m.toast.nicknameAlready);
		}
		if (leftConfirmation) {
			sheetArea = null;
			return;
		}
		closeSheet();
		if (res.kind === 'invalid') {
			error = m.errors.invalid;
		} else if (res.kind === 'taken') {
			suggesting = true;
			const list = await suggestNicknames(value, account);
			if (!active) return;
			suggesting = false;
			suggestions = list;
			error = list.length > 0 ? m.errors.taken : m.errors.takenNoSuggestion;
		} else {
			show(m.toast.nicknameFailed, { label: commonMessages.retry, onclick: pressNickname });
		}
	}

	const busy = $derived(loading || sending);
</script>

<main class="screen surface-paper paper-screen">
	<BackHead label={m.backAria} onclick={close} disabled={sending} />
	<ScreenHead bind:heading={head} title={m.title} focusOnMount />
	{#if !loading}
		<div class="areas">
			<section class="area" role="group" aria-labelledby={faceLabelId}>
				<p class="lab" id={faceLabelId}>{m.faceLabel}</p>
				{#if faceEditable}
					<!-- 그림 전체가 단추 하나(이름 aria-label, 그림·배지 aria-hidden). 따로 큰 버튼을 두지 않는다 -->
					<button
						bind:this={faceButton}
						type="button"
						class="facebtn"
						disabled={busy}
						aria-label={m.changeFace}
						aria-describedby={faceLineId}
						onclick={() => void startChoosing()}
					>
						<span class="avwrap" aria-hidden="true">
							<span class="bigav">
								{#if icon}<PersonIcon icon={icon} size="face" cell={8} />{/if}
							</span>
							<span class="badge"><SwapGlyph /></span>
						</span>
					</button>
					<p class="once cap" id={faceLineId}>{m.onceLine}</p>
				{:else}
					<div class="facebtn static" role="img" aria-label={icon ? m.nowFaceAria(describePerson(icon)) : undefined}>
						<span class="avwrap" aria-hidden="true">
							<span class="bigav">
								{#if icon}<PersonIcon icon={icon} size="face" cell={8} />{/if}
							</span>
						</span>
					</div>
					<p class="once cap">{m.lockedLine}</p>
				{/if}
			</section>

			<section class="area" role="group" aria-label={m.nicknameLabel}>
				{#if nicknameEditable}
					<form class="form" {onsubmit} novalidate>
						<Field
							label={m.nicknameLabel}
							maxlength={NICKNAME_MAX}
							autocomplete="nickname"
							enterkeyhint="done"
							disabled={busy}
							bind:value={text}
							{error}
							reserveError={false}
							describedby={nicknameLineId}
						/>
						<p class="once" id={nicknameLineId}>{m.onceLine}</p>
						{#if suggestions.length > 0}
							<div class="chips" role="group" aria-label={m.suggestionsLabel}>
								{#each suggestions as s (s)}
									<button type="button" class="chip" disabled={sending} onclick={() => pick(s)}>{s}</button>
								{/each}
							</div>
						{/if}
						{#if !sameAsCurrent}
								<button type="submit" class="btn line" disabled={busy || suggesting}>{m.changeNickname}</button>
							{/if}
					</form>
				{:else}
					<p class="lab" aria-hidden="true">{m.nicknameLabel}</p>
					<p class="nm">{nickname}</p>
					<p class="once">{m.lockedLine}</p>
				{/if}
			</section>
		</div>
	{:else}
		<ScreenDots delay={400} />
	{/if}
</main>

{#if sheetOpen && sheetArea === 'face' && icon !== null}
	<!-- 얼굴 시트 한 장, 단계 둘(#644 C1). 이름 = 지금 단계의 제목. 단계가 바뀌면 초점이 새 제목으로 간다 -->
	<Sheet
		title={faceStep === 'pick' || faceShown === null ? m.faceSheet.pickTitle : m.faceSheet.title}
		step={faceStep === 'pick' || faceShown === null ? 'pick' : 'confirm'}
		onclose={onSheetClose}
		closeDisabled={sending}
		focusTitle
	>
		{#if faceStep === 'pick' || faceShown === null}
			<div class="confirm">
				<div class="face-box">
					{#if faceShown}
						<PersonIcon icon={faceShown.icon} size="large" cell={5} label={m.faceNews(describePerson(faceShown.icon))} />
					{/if}
					<!-- 얼굴이 없으면 빈 자리(이름 없음). 지금 얼굴을 대신 보이지 않는다(바꿀 얼굴로 오해한다). 알리는 것은 아래 한 줄 -->
				</div>
				<div class="actions">
					<button
						type="button"
						class="btn line"
						disabled={faceBusy || faceRest !== null || sending}
						aria-describedby={faceSlotId}
						onclick={() => void otherFace()}
					>
						{m.otherFace}
						{#if faceRest && !faceRestLong && faceRestDeadline}<Countdown deadline={faceRestDeadline} />{/if}
					</button>
					<div class="slot" id={faceSlotId}>
						{#if faceRest && faceRestLong}
							<InlineNote kind="wait" text={m.faceWait(waitLength(faceRest.seconds, false))} />
						{:else if faceMiss}
							<InlineNote text={m.firstMiss} />
						{/if}
					</div>
					<p class="sr-only" aria-live="polite">{faceSaid}</p>
					<button type="button" class="btn primary" disabled={faceBusy || faceShown === null || sending} onclick={pressFace}
						>{m.submitFace}</button
					>
				</div>
			</div>
		{:else}
			<div class="confirm">
				<div class="pair">
					<PersonIcon icon={icon} size="large" cell={4} label={m.faceSheet.nowAria(describePerson(icon))} />
					<span class="arrow" aria-hidden="true">→</span>
					<PersonIcon icon={faceShown.icon} size="large" cell={4} label={m.faceSheet.nextAria(describePerson(faceShown.icon))} />
				</div>
				<p class="sline">{m.sheet.line}</p>
				<div class="actions">
					<button
						type="button"
						class="btn primary"
						class:pressed={sending}
						aria-busy={sending}
						onclick={() => void confirmFace()}>{m.sheet.confirm}</button
					>
					<button type="button" class="btn line" disabled={sending} onclick={backToPick}>{m.backToPick}</button>
				</div>
			</div>
		{/if}
	</Sheet>
{:else if sheetOpen && sheetArea === 'nickname'}
	<Sheet title={m.nicknameSheet.title} onclose={onSheetClose} closeDisabled={sending} focusTitle>
		<div class="confirm">
			<p class="names" aria-hidden="true">
				<span>{nickname}</span>
				<span class="arrow">→</span>
				<span>{text}</span>
			</p>
			<p class="sr-only">{m.nicknameSheet.nextAria(text)}</p>
			<p class="sline">{m.sheet.line}</p>
			<div class="actions">
				<button
					type="button"
					class="btn primary"
					class:pressed={sending}
					aria-busy={sending}
					onclick={() => void confirmNickname()}>{m.sheet.confirm}</button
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
	.areas {
		display: flex;
		flex-direction: column;
		gap: 32px;
	}
	.area {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	/* 칸 머리(system.md 9-8): --t-label --tx */
	.lab {
		font: var(--t-label);
		color: var(--tx);
	}
	.cap {
		text-align: center;
	}
	/* 얼굴 그림 120 + 오른쪽 아래 배지 36(더보기 프로필과 같은 틀). 단추의 누르는 영역은 그림 + 안쪽 6 = 132 */
	.facebtn {
		align-self: center;
		display: block;
		padding: 6px;
		margin: -6px 0;
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.facebtn.static {
		cursor: default;
	}
	.facebtn:focus-visible {
		outline: 3px dotted var(--ink);
		outline-offset: 2px;
	}
	.facebtn:active:not(:disabled) .bigav {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.avwrap {
		position: relative;
		display: block;
		width: 120px;
		height: 120px;
	}
	.bigav {
		width: 120px;
		height: 120px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.badge {
		position: absolute;
		right: -6px;
		bottom: -2px;
		width: 36px;
		height: 36px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		color: var(--ink);
		box-sizing: border-box;
	}
	.once {
		font: var(--t-note);
		color: var(--tx-sub);
	}
	.nm {
		font: var(--t-title);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	/* 큰 그림 20×22칸 × 5px. 자리를 먼저 잡아 얼굴이 들어와도 아래가 밀리지 않는다 */
	.face-box {
		align-self: center;
		min-width: 100px;
		height: 110px;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.slot:empty {
		display: none;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chip {
		min-height: 48px;
		padding: 0 12px;
		border: 2px solid var(--line);
		border-radius: 24px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-button-s);
		cursor: pointer;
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
	.names {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		font: var(--t-title);
		color: var(--tx);
		overflow-wrap: anywhere;
	}
	.arrow {
		font: var(--t-title);
		color: var(--tx-sub);
	}
	.sline {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
</style>
