// 아래 탭 목록(#260, PM 정리 11). 한 곳에 둔다. 웹에 화면이 있는 탭만 넣는다: 순서는 다이어리·시즌·더보기(12-10 #207 5).
// 글자는 다이어리 문구(diaryMessages.tab*)와 같다. 더보기 탭은 `/more`(#283, 전에는 계정 삭제 화면 `/more/delete`). 새 탭은 화면이 생길 때 여기에 더한다.
import { diaryMessages } from '#lib/features/diary/index.js';

export const APP_TABS = [
	{ href: '/diary', label: diaryMessages.tabDiary },
	{ href: '/seasons', label: diaryMessages.tabSeasons },
	{ href: '/more', label: diaryMessages.tabMore }
];
