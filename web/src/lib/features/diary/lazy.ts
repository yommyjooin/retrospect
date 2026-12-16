// 시즌 안 화면(`SeasonPage`, Bits UI ⋯ 메뉴 포함) 덩어리를 늦게 받는다. 이유는 SeasonPageLazy.svelte 머리.
/** 덩어리를 받는다(같은 덩어리를 두 곳이 쓴다) */
export const loadSeasonPage = () => import('./SeasonPage.svelte');

/** 시즌 목록 화면이 열릴 때 미리 받아 둔다(시즌 줄을 누른 뒤 기다리지 않게) */
export function warmSeasonPage(): void {
	void loadSeasonPage().catch(() => undefined);
}
