// 시즌 안 화면(`SeasonPage`, Bits UI ⋯ 메뉴 포함) 덩어리를 늦게 받는다. 이유는 SeasonPageLazy.svelte 머리.
type SeasonPageModule = typeof import('./SeasonPage.svelte');
/** 받아 둔 덩어리. 있으면 화면이 기다리지 않고 바로 그려진다(마당에서 돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544) */
let received: SeasonPageModule | null = null;

/** 덩어리를 받는다(같은 덩어리를 두 곳이 쓴다) */
export const loadSeasonPage = () =>
	import('./SeasonPage.svelte').then((m) => {
		received = m;
		return m;
	});

/** 이미 받은 덩어리. 아직이면 null */
export const receivedSeasonPage = (): SeasonPageModule | null => received;

/** 시즌 목록 화면이 열릴 때 미리 받아 둔다(시즌 줄을 누른 뒤 기다리지 않게) */
export function warmSeasonPage(): void {
	void loadSeasonPage().catch(() => undefined);
}
