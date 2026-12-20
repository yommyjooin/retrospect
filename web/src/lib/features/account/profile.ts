// 프로필 수정 화면이 여는 요청(계약 answers.md `GET /me/profile`: nickname, icon, nickname_changeable, icon_changeable).
// 받으면 메모리 상태(auth)도 맞춘다. 화면 열기와 바꾼 뒤 상태 맞추기가 함께 쓴다.
import { send, type IconWire, type MyProfileWire } from '#lib/api/index.js';
import { authGeneration, markIcon, markNickname, markNicknameChangeable, startSession } from '#lib/features/auth/index.js';

export type EditProfileResult =
	| {
			kind: 'ok';
			/** 닉네임·아이콘이 있다(짓기 전이 아니다) */
			named: boolean;
			nickname: string;
			icon: IconWire | null;
			nicknameChangeable: boolean;
			iconChangeable: boolean;
	  }
	| { kind: 'unauthorized' }
	| { kind: 'failed' };

/** GET /me/profile */
export async function loadEditProfile(): Promise<EditProfileResult> {
	const api = await startSession();
	const sentAt = authGeneration();
	const res = await send<MyProfileWire>(api, 'GET', '/me/profile');
	if (res.ok) {
		const { icon, nickname } = res.data;
		const named = nickname !== null && icon !== null;
		const iconChangeable = named && res.data.icon_changeable === true;
		const nicknameChangeable = named && res.data.nickname_changeable === true;
		if (named) {
			markIcon(icon, iconChangeable, sentAt);
			markNickname(nickname, nicknameChangeable, sentAt);
		} else markNicknameChangeable(null, sentAt);
		return {
			kind: 'ok',
			named,
			nickname: nickname ?? '',
			icon: named ? icon : null,
			nicknameChangeable,
			iconChangeable
		};
	}
	if (res.status === 401) return { kind: 'unauthorized' };
	return { kind: 'failed' };
}
