// 글 복사(링크 "복사"와 공유 어댑터가 같이 쓴다, flows 0-15 공유 결과 표).
// 클립보드 API가 없거나 막히면 숨은 칸을 골라 execCommand('copy')로 한 번 더 해 본다. 둘 다 안 되면 false.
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
