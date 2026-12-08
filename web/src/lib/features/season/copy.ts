// 글 복사(초대 시트의 링크·코드, flows 0-15). 클립보드 API가 없거나 막히면 숨은 칸을 골라 execCommand('copy')로 한 번 더 해 본다.
// 둘 다 안 되면 false(화면이 "복사하지 못했어요"를 띄운다. 명세 빈 곳 11, 추천).
export async function copyText(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// 아래 길로
	}
	try {
		const ta = document.createElement('textarea');
		ta.value = text;
		ta.setAttribute('readonly', '');
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		ta.style.fontSize = '16px';
		document.body.append(ta);
		ta.select();
		const ok = document.execCommand('copy');
		ta.remove();
		return ok;
	} catch {
		return false;
	}
}

/** 초대 링크 웹 주소: 이 웹의 /i/XXXX-XXXX(web-client.md 1-2) */
export function inviteLink(code: string): string {
	return `${location.origin}/i/${code}`;
}
