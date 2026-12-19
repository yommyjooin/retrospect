<!--
  시즌 만들기(web-client.md 1-2 `/seasons/new`, flows 10). 로그인한 사람만(12-04 Q10-3 보완).
  로그인 전이면(닉네임 짓기 전 포함) 웹 첫 주소로 보내고 만들기용 로그인 시트를 연다(PM 12-07). 끝나면 다시 여기로.
  만들면 이 주소를 마당 /i/{코드}로 바꾸고(replaceState), 링크 시즌이면 초대 시트를 연다(혼자 시즌은 마당만, 12-06 13차).
-->
<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import {
		CreateSeason,
		loadCreateOptions,
		seasonMessages,
		type CreateOptionsResult,
		type SeasonVisibility
	} from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import Offline from '#lib/ui/Offline.svelte';

	let options = $state<CreateOptionsResult | null>(null);

	async function load() {
		options = null;
		const path = page.url.pathname;
		await checkSession();
		// 기다리는 사이 다른 탭 로그아웃으로 이 화면을 떠났다(#598 계약 11): 늦은 확인 결과로 만들기용 로그인 시트를 열지 않는다
		if (page.url.pathname !== path) return;
		if (auth.status !== 'in' || auth.nickname === null) {
			const start = auth.status === 'in' ? 'nickname' : 'intro';
			await goto(resolve('/'), { replaceState: true, state: { login: { start, purpose: 'create' } } });
			return;
		}
		options = await loadCreateOptions();
	}

	$effect(() => {
		void load();
	});

	async function created(code: string, visibility: SeasonVisibility) {
		await goto(resolve('/i/[code]', { code }), { replaceState: true });
		if (visibility === 'link') void pushState('', { sheet: { id: 'invite', size: 'base' } });
	}

	async function unauthorized() {
		markLoggedOut();
		await goto(resolve('/'), { replaceState: true, state: { login: { start: 'intro', purpose: 'create' } } });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.seasonNew)}</title>
</svelte:head>

{#if options?.kind === 'ok'}
	<CreateSeason
		options={options.options}
		initialSet={options.initialSet}
		oncreated={created}
		onquit={() => void goto(resolve('/seasons'))}
		onunauthorized={unauthorized}
	/>
{:else if options?.kind === 'failed'}
	<Offline title={seasonMessages.loadFailedTitle} reason={options.reason} onretry={load} />
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
