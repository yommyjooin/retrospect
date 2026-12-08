// 초대 링크 보내기(flows 0-15 초대 입구: 마당 머리 공유 버튼, [함께한 사람] 맨 아래).
// 초대 시트(흐름 04)가 생기기 전에는 기기 공유 창을 바로 연다(시안 2-4B와 같음). 공유 창이 없으면 주소를 복사한다.
// 공유하는 것은 이미 받은 초대 코드로 만든 주소와 시즌 이름뿐이다. 사람 수·답 수를 싣지 않는다(12-04 Q2-5).
import { getPlatform, type ShareResult } from '#lib/platform/index.js';

/** 초대 주소: 지금 열린 앱 주소 + /i/{코드} */
export function inviteUrl(origin: string, code: string): string {
	return new URL(`/i/${encodeURIComponent(code)}`, origin).toString();
}

export async function shareInvite(code: string, title: string): Promise<ShareResult> {
	try {
		const platform = await getPlatform();
		return await platform.share.share({ text: title, url: inviteUrl(location.origin, code) });
	} catch {
		return 'failed';
	}
}
