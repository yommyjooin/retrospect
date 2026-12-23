// 아지트 주소 만들기(#512): 닉네임은 `/`도 쓸 수 있어서 `%2F`까지 인코딩해 넣는다(`resolve`는 값을 인코딩하지 않는다).
// 주소를 만드는 곳은 모두 이 함수를 쓴다. SvelteKit은 라우트 매개변수를 구간마다 URL 디코딩하므로 `page.params.nickname`이 원래 닉네임이다.
import { resolve } from '$app/paths';

/** 방 화면 `/azit/{닉네임}` */
export const azitRoomPath = (nickname: string): string =>
	resolve('/azit/[nickname]', { nickname: encodeURIComponent(nickname) });

/** 시즌 안 화면 `/azit/{닉네임}/{초대 코드}` */
export const azitSeasonPath = (nickname: string, code: string): string =>
	resolve('/azit/[nickname]/[code]', { nickname: encodeURIComponent(nickname), code: encodeURIComponent(code) });

/** 사람 하나의 아지트 주소(#714 11 "얼굴 누르기 → 아지트"): 남은 `/azit/{닉네임}`, 나는 내 아지트 탭 `/azit` */
export const azitPathOf = (nickname: string, isMe: boolean): string => (isMe ? resolve('/azit') : azitRoomPath(nickname));
