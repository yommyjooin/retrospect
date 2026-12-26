<!--
  시즌 관리(web-client.md 1-2 `/i/{code}/manage`, flows 10-B·10-C). 시즌 주인만(12-04 Q10-5).
  내 시즌(GET /seasons)에서 이 코드를 찾는다. 로그인 전(세션 확인 401)·관리 중 요청의 401은 웹 첫 주소(replace, 토스트 없음, #623).
  로그인했는데 남의 시즌·없는 시즌이면 마당 주소로 돌려보낸다(관리 화면을 보이지 않는다).
  같은 라우트에서 주소의 코드만 바뀌면 새 코드로 다시 불러온다(#625). 닫으면 마당, 지우면 시즌 탭으로 이동하고 토스트를 보인다.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { stayingHere } from '../../../session-here';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { accountMoved, bindAccount, fillAccount, markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { SessionGate } from '../../../session-gate.svelte';
	import {
		findOwnedSeason,
		loadViewer,
		ManageSeason,
		normalizeInviteCode,
		seasonMessages,
		type OwnedSeason,
		type SeasonParticipant
	} from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import type { LoadFailure } from '#lib/ui/messages.js';
	import Offline from '#lib/ui/Offline.svelte';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';

	let season = $state<OwnedSeason | null>(null);
	let people = $state<readonly SeasonParticipant[]>([]);
	let failed = $state<LoadFailure | null>(null);
	let loadVersion = 0;
	// 이 화면을 연 계정(#755). 불러온 자료와 관리 쓰기는 이 계정의 것이다
	const account = bindAccount();

	const yard = (code: string) => resolve('/i/[code]', { code });

	// 마당이 연 기록(page.state.manageFromYard)이면 관리 ←·닫기 뒤는 기록을 되돌려 그 마당 기록으로 간다(새 기록을 쌓지 않는다, #544:
	// 마당 ←가 연 곳까지 go(-n)으로 돌아가려면 마당 기록이 그대로여야 한다). 표시는 그 기록 칸에 붙어 새로 고침·주소로 연 첫 화면에는 없다. 표시가 없으면 지금처럼 마당 주소로 간다(앞 칸을 모르니 history.back()을 쓰지 않는다)
	function toYard(code: string, replace: boolean) {
		if (page.state.manageFromYard) history.back();
		else void goto(yard(code), { replaceState: replace });
	}

	// 세션 확인의 끝 셋(#609, #623): 로그인함 → 내 시즌 찾기, 401 → 웹 첫 주소, 확인 실패 → 연결 끊김 화면(1-3) + 다시 시도하기.
	// 기다리는 사이 다른 탭 로그아웃으로 이 화면을 떠났으면 늦은 확인 결과로 이동하지 않는다(#598 계약 11, SessionGate가 거른다)
	let rawCode = '';
	let myVersion = 0;
	// 이 화면이 보낸 요청의 401은 상태만 로그아웃이다. 이동은 아직 이 화면(지금 코드의 주소)일 때만(#612). 코드가 바뀔 때마다 새로 잡는다(#625)
	let here = stayingHere();
	const gate = new SessionGate({
		onIn: () => (myVersion === loadVersion ? loadOwned() : false)
	});

	function load(raw: string, retry = false) {
		myVersion = ++loadVersion;
		rawCode = raw;
		season = null;
		people = [];
		failed = null;
		gate.failed = false;
		return gate.run(retry);
	}

	async function loadOwned(): Promise<boolean | void> {
		const version = myVersion;
		fillAccount(account);
		const code = normalizeInviteCode(rawCode);
		if (code === null) {
			await goto(yard(rawCode), { replaceState: true });
			return false;
		}
		const res = await findOwnedSeason(code);
		// 불러오는 사이 다른 계정이 됐다: 받은 것은 앞 계정의 시즌이다. 그리지 않는다(화면은 시즌 탭으로 나간다)
		if (accountMoved(account)) return;
		// 앞 코드의 늦은 401도 로그아웃이다: 지금 주소 기준으로 웹 첫 주소로 간다(#625, 2-2 15)
		if (res.kind === 'unauthorized') {
			unauthorized();
			return false;
		}
		if (version !== loadVersion) return;
		if (res.kind === 'ok') {
			season = res.season;
			const viewer = await loadViewer(res.season.code);
			if (accountMoved(account)) return;
			if (viewer.kind === 'unauthorized') {
				unauthorized();
				return false;
			}
			if (version !== loadVersion) return;
			people = viewer.kind === 'ok' && viewer.value.isOwner ? viewer.value.participants : [];
		} else if (res.kind === 'failed') failed = res.reason;
		else if (here()) await goto(yard(code), { replaceState: true });
	}

	// 코드가 바뀔 때만 다시 불러온다(같은 코드면 효과가 다시 돌지 않는다, #625)
	const paramCode = $derived(page.params.code ?? '');
	$effect(() => {
		const raw = paramCode;
		untrack(() => {
			here = stayingHere();
			void load(raw);
		});
	});

	/** 관리 중 요청의 401(열 때·쓰는 중): 로그아웃 상태로 두고 웹 첫 주소로 replace(토스트 없음, #623) */
	function unauthorized() {
		markLoggedOut();
		if (here()) void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.seasonManage)}</title>
</svelte:head>

<!-- 문이 닫히면(다른 계정이 된 것을 앎) 앞 계정의 화면을 그리지 않는다(#755) -->
{#if season && gate.ready}
	{#key season.id}
		<ManageSeason
			{season}
			{people}
			{account}
			onback={() => toYard(season?.code ?? '', false)}
			onclosed={() => toYard(season?.code ?? '', true)}
			ondeleted={() => void goto(resolve('/seasons'), { replaceState: true })}
			onunauthorized={unauthorized}
		/>
	{/key}
{:else if failed}
	<Offline title={seasonMessages.loadFailedTitle} reason={failed} onretry={() => void load(page.params.code ?? '')} />
{:else if gate.failed}
	<Offline title={seasonMessages.loadFailedTitle} reason="no_response" onretry={() => void load(page.params.code ?? '', true)} />
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
<!-- 저장 토스트(시트가 닫힌 뒤) -->
<NoticeToast />
