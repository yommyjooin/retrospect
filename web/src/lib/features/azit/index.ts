// features/azit: 다른 기능과 routes가 쓰는 이름만 여기서 내보낸다(web-client.md 2-1). 계약 azits.md ↔ 이 폴더.
// 방 그림 `Room`은 남의 아지트(#501)와 내 아지트 탭(#489)이 같이 쓴다.
import { onLogin, onLogout } from '#lib/features/auth/index.js';
import { resetYardEntry } from '#lib/features/yard/index.js';
import { dropSnapshot } from './return-snapshot';
import { clearSceneKeys } from './scene-keys';

export { default as AzitRoom } from './AzitRoom.svelte';
export { default as SeasonView } from './SeasonView.svelte';
export { default as SeasonHead } from './SeasonHead.svelte';
export { default as Room } from './Room.svelte';
export { default as MyAzit } from './MyAzit.svelte';
export { default as ArrivalScene } from './ArrivalScene.svelte';
export { azitRoomPath, azitSeasonPath, azitPathOf } from './path';
export { keepsakeLostByDeleting, keepsakeName } from './keepsake';
export type { KeepsakeKey, MyKeepsakeInput } from './keepsake';
// 기념품이 빠지는 지우기 확인 줄(#513). 마당 내 답 지우기(#525)도 같은 판정·문구를 쓴다
export { keepsakeLine } from './keepsake-line';
export type { KeepsakeLineKind } from './keepsake-line';
// 아지트 탭 되돌리기 설정과 장면 "봄" 표시(#489)
export { AZIT_TAB_ON } from './tab-switch';
export { cachedMyAzit } from './api';
export { claimKeepsakeScene, claimShelfScene, seoulYear } from './scene-keys';
export { bubbleEnabled } from './bubble-flag';
export { messages as azitMessages } from './messages';

/**
 * 로그아웃·계정 삭제 때 장면 봄 표시(`seen:keepsake-*`·`seen:furniture-bookshelf`)를 지우게 한다. 앱 시작 때 한 번(돌려준 함수를 부르면 그만 듣는다).
 * 같은 때(로그아웃, 로그인)에 마당 길의 남긴 화면과 마당의 들어온 곳(#544)도 비운다(앞 계정의 것이 남지 않게)
 */
export const clearSceneKeysOnLogout = (): (() => void) => {
	const clear = () => {
		dropSnapshot();
		resetYardEntry();
	};
	const offOut = onLogout(() => {
		clear();
		void clearSceneKeys();
	});
	const offIn = onLogin(clear);
	return () => {
		offOut();
		offIn();
	};
};
