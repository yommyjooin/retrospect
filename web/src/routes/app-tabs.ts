// 아래 탭 목록(#260, PM 정리 11). 한 곳에 둔다. 웹에 화면이 있는 탭만 넣는다.
// 순서는 아지트·다이어리·시즌·더보기(12-16 대표, #489). 아지트 탭 설정(`AZIT_TAB_ON`)이 꺼지면(대비책) 아지트를 빼고 다이어리·시즌·더보기 셋(flows 11 "대비책").
// 글자는 다이어리 문구(diaryMessages.tab*)와 같다. 더보기 탭은 `/more`(#283, 전에는 계정 삭제 화면 `/more/delete`). 새 탭은 화면이 생길 때 여기에 더한다.
// 아이콘은 시안 azit-room-1216.html의 단색 도트(줄마다 한 줄, "K"가 점). 장식이다(TabBar가 aria-hidden으로 그린다).
import { AZIT_TAB_ON } from '#lib/features/azit/index.js';
import { diaryMessages } from '#lib/features/diary/index.js';

const ICON = {
	azit: ['...KK...', '..KKKK..', '.KKKKKK.', 'KKKKKKKK', '.K....K.', '.K.KK.K.', '.K.KK.K.', '.KKKKKK.'],
	diary: ['KKK.KKK', 'K.KKK.K', 'K..K..K', 'K..K..K', 'K..K..K', 'K..K..K', 'KKKKKKK'],
	seasons: ['...K...', '..KKK..', '...K...', '..KKK..', '.KKKKK.', '..KKK..', '.KKKKK.', 'KKKKKKK', '...K...'],
	more: ['........', '........', 'KK.KK.KK', 'KK.KK.KK', '........']
} as const;

const AZIT = { href: '/azit', label: diaryMessages.tabAzit, icon: ICON.azit };
const REST = [
	{ href: '/diary', label: diaryMessages.tabDiary, icon: ICON.diary },
	{ href: '/seasons', label: diaryMessages.tabSeasons, icon: ICON.seasons },
	{ href: '/more', label: diaryMessages.tabMore, icon: ICON.more }
];

export const APP_TABS = AZIT_TAB_ON ? [AZIT, ...REST] : REST;
