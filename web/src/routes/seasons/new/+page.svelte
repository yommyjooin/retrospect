<!--
  시즌 만들기(web-client.md 1-2 `/seasons/new`, flows 10). 로그인한 사람만(12-04 Q10-3 보완).
  로그인 전이면(닉네임 짓기 전 포함) 웹 첫 주소로 보내고 만들기용 로그인 시트를 연다(PM 12-07). 끝나면 다시 여기로.
  만들면 이 주소를 마당 /i/{코드}로 바꾸고(replaceState), 링크 시즌이면 초대 시트를 연다(혼자 시즌은 마당만, 12-06 13차).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { CreateSeason, type SeasonVisibility } from '#lib/features/season/index.js';

	let ready = $state(false);

	$effect(() => {
		void (async () => {
			await checkSession();
			if (auth.status !== 'in' || auth.nickname === null) {
				const start = auth.status === 'in' ? 'nickname' : 'intro';
				await goto(resolve('/'), { replaceState: true, state: { login: { start, purpose: 'create' } } });
				return;
			}
			ready = true;
		})();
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

{#if ready}
	<CreateSeason oncreated={created} onquit={() => void goto(resolve('/seasons'))} onunauthorized={unauthorized} />
{/if}
