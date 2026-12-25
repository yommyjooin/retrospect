// 초대장 카드의 시즌 테마 값(#738). 테마마다 한 묶음이다: 카드 그리기 코드(invite-card.ts)는 이 묶음을 받아 그리고,
// 크리스마스 값을 코드에 박지 않는다. 새 테마는 CardTheme 하나를 더 만들어 넘기면 된다.
import { cardTree, type CardArt } from '#lib/scene/index.js';

export interface CardTheme {
	/** 카드 바탕색 */
	readonly paper: string;
	/** 안쪽 점선·우표 둘레 점선 색 */
	readonly rule: string;
	/** 우표 속 바탕색 */
	readonly stampPaper: string;
	/** 소인 색 */
	readonly postmarkInk: string;
	/** 우표에 넣는 그림 */
	readonly stampArt: () => CardArt;
	/** 왼쪽 아래 큰 그림 */
	readonly bigArt: () => CardArt;
	/** 소인 두 줄(공개 월, 공개 해) */
	readonly postmark: (month: number, year: number) => readonly [string, string];
	/** 사람 얼굴에 목도리를 두르나(옷차림 층) */
	readonly scarf: boolean;
	/** 링크 미리보기 그림 경로(static, 판 표시 포함) */
	readonly ogImage: string;
}

export const christmasCard: CardTheme = {
	paper: '#FFF8E6',
	rule: '#C9B98F',
	stampPaper: '#FFFFFF',
	postmarkInk: '#7A3B3B',
	stampArt: cardTree,
	bigArt: cardTree,
	postmark: (month, year) => [`${month}월`, `${year}`],
	scarf: true,
	ogImage: '/og-invite-v1.png'
};
