<!--
  시즌 관리(web-client.md 1-2 `/i/{code}/manage`, flows 10-B·10-C). 시즌 주인만(12-04 Q10-5).
  내 시즌(GET /seasons)에서 이 코드를 찾는다. 로그인 전·남의 시즌·없는 시즌이면 마당 주소로 돌려보낸다(관리 화면을 보이지 않는다).
  닫으면 마당, 지우면 시즌 탭으로 이동하고 토스트를 보인다.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { stayingHere } from '../../../session-here';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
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

	const yard = (code: string) => resolve('/i/[code]', { code });

	async function load(raw: string) {
		const version = ++loadVersion;
		season = null;
		people = [];
		failed = null;
		const code = normalizeInviteCode(raw);
		// 기다리는 사이 다른 탭 로그아웃으로 이 화면을 떠났으면 늦은 확인 결과로 이동하지 않는다(#598 계약 11)
		const here = stayingHere();
		await checkSession();
		if (version !== loadVersion || !here()) return;
		if (code === null || auth.status !== 'in') {
			await goto(yard(code ?? raw), { replaceState: true });
			return;
		}
		const res = await findOwnedSeason(code);
		if (version !== loadVersion) return;
		if (res.kind === 'ok') {
			season = res.season;
			const viewer = await loadViewer(res.season.code);
			if (version !== loadVersion) return;
			if (viewer.kind === 'unauthorized') {
				markLoggedOut();
				await goto(yard(code), { replaceState: true });
				return;
			}
			people = viewer.kind === 'ok' && viewer.value.isOwner ? viewer.value.participants : [];
		} else if (res.kind === 'failed') failed = res.reason;
		else {
			if (res.kind === 'unauthorized') markLoggedOut();
			await goto(yard(code), { replaceState: true });
		}
	}

	$effect(() => {
		void load(page.params.code ?? '');
	});

	function unauthorized() {
		markLoggedOut();
		void goto(yard(season?.code ?? page.params.code ?? ''), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.seasonManage)}</title>
</svelte:head>

{#if season}
	{#key season.id}
		<ManageSeason
			{season}
			{people}
			onback={() => void goto(yard(season?.code ?? ''))}
			onclosed={() => void goto(yard(season?.code ?? ''), { replaceState: true })}
			ondeleted={() => void goto(resolve('/seasons'), { replaceState: true })}
			onunauthorized={unauthorized}
		/>
	{/key}
{:else if failed}
	<Offline title={seasonMessages.loadFailedTitle} reason={failed} onretry={() => void load(page.params.code ?? '')} />
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
<!-- 저장 토스트(시트가 닫힌 뒤) -->
<NoticeToast />
