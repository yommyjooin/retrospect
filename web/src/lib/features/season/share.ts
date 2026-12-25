// 초대장 보내기(flows 0-15): 마당 머리(참여자)와 초대 시트(주인)가 같은 함수를 부른다(#291).
// 기기 공유 창을 연다. 공유 창이 없으면 주소를 복사한다. 사용자가 닫으면 'cancelled'.
// 공유하는 것은 이미 받은 초대 코드로 만든 주소와 글(시즌 이름 또는 초대 문구)뿐이다. 사람 수·답 수를 싣지 않는다(12-04 Q2-5).
import { getPlatform, type ShareResult } from '#lib/platform/index.js';

/** 초대 주소: 지금 열린 앱 주소 + /i/{코드} */
export function inviteUrl(origin: string, code: string): string {
	return new URL(`/i/${encodeURIComponent(code)}`, origin).toString();
}

/** 글과 주소만 보낸다. 초대장 그림 파일은 보내지 않는다(#766) */
export async function shareInvite(code: string, text: string): Promise<ShareResult> {
	try {
		const platform = await getPlatform();
		const url = inviteUrl(location.origin, code);
		return await platform.share.share({ text, url });
	} catch {
		return 'failed';
	}
}
