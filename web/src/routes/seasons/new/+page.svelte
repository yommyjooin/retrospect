<!--
  시즌 만들기(web-client.md 1-2 `/seasons/new`, flows 10). 로그인한 사람만(12-04 Q10-3 보완).
  로그인 전이면(닉네임 짓기 전 포함) 웹 첫 주소로 보내고 만들기용 로그인 시트를 연다(PM 12-07). 끝나면 다시 여기로.
  만들면 이 주소를 마당 /i/{코드}로 바꾸고(replaceState), 링크 시즌이면 초대 시트를 연다(혼자 시즌은 마당만, 12-06 13차).
-->
<script lang="ts">
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { stayingHere } from '../../session-here';
	import { SessionGate } from '../../session-gate.svelte';
	import { untrack } from 'svelte';
	import { auth, markLoggedOut } from '#lib/features/auth/index.js';
	import { diaryMessages } from '#lib/features/diary/index.js';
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

	// 세션 확인의 끝 셋(#609): 로그인함 → 질문 세트 불러오기, 401 → 만들기용 로그인 시트가 열린 웹 첫 주소,
	// 확인 실패 → 다이어리 "처음 불러오기 실패"와 같은 한 줄 + 다시 시도하기(웹 첫 주소로 가지 않고 만들기용 로그인 시트도 열지 않는다).
	// 기다리는 사이 다른 탭 로그아웃으로 이 화면을 떠났으면 늦은 확인 결과로 시트를 열지 않는다(#598 계약 11, SessionGate가 거른다)
	const gate = new SessionGate({
		onIn: async () => {
			if (auth.nickname === null) {
				await goto(resolve('/'), { replaceState: true, state: { login: { start: 'nickname', purpose: 'create' } } });
				return false;
			}
			options = await loadCreateOptions();
		},
		// "다시 시도하기"의 401은 웹 첫 주소만(flows 1-C "다시 시도" 줄). 처음 열 때의 401은 만들기용 로그인 시트
		onOut: (retry) =>
			goto(resolve('/'), {
				replaceState: true,
				state: retry ? {} : { login: { start: 'intro', purpose: 'create' } }
			})
	});

	/** 처음 열 때와 "다시 시도하기": 세션 확인부터 다시 한다 */
	function load(retry = false) {
		options = null;
		return gate.run(retry);
	}

	$effect(() => {
		void untrack(() => load());
	});

	async function created(code: string, visibility: SeasonVisibility) {
		await goto(resolve('/i/[code]', { code }), { replaceState: true });
		if (visibility === 'link') void pushState('', { sheet: { id: 'invite', size: 'base' } });
	}

	// 이 화면이 보낸 요청의 401: 만들기용 로그인 시트. 이미 이 화면을 떠났으면 상태만 로그아웃(#612)
	const here = stayingHere();
	async function unauthorized() {
		markLoggedOut();
		if (!here()) return;
		await goto(resolve('/'), { replaceState: true, state: { login: { start: 'intro', purpose: 'create' } } });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.seasonNew)}</title>
</svelte:head>

<!-- 문이 닫히면(다른 계정이 된 것을 앎) 앞 계정이 적던 화면을 그리지 않는다(#755) -->
{#if options?.kind === 'ok' && gate.ready}
	<CreateSeason
		options={options.options}
		initialSet={options.initialSet}
		oncreated={created}
		onquit={() => void goto(resolve('/seasons'))}
		onunauthorized={unauthorized}
	/>
{:else if options?.kind === 'failed'}
	<Offline title={seasonMessages.loadFailedTitle} reason={options.reason} onretry={() => void load(true)} />
{:else if gate.failed}
	<Offline
		title={diaryMessages.loadFailedTitle}
		reason="no_response"
		line={diaryMessages.loadFailedLine}
		onretry={() => void load(true)}
	/>
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
<NoticeToast />
