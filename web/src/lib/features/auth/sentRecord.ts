// 받은 기록(flows 4 Q4-12 C, #290): 이 기기가 같은 번호로 인증번호를 받은 뒤 3분 안인가.
// 머리 ←로 번호 단계에 갔다가 같은 번호로 "인증번호 받기"를 누르면 요청 없이 인증번호 단계로 돌아가는 데 쓴다.
// 페이지 메모리에만 둔다(탭을 닫거나 새로고침하면 사라짐). 브라우저 저장소에 두지 않는다(대표 12-10 #207 20).
// 번호 원문은 두지 않는다: 이 페이지가 뜰 때 뽑은 무작위 소금으로 섞은 기기 안 표시(mark)만 비교한다.

type Record = {
	mark: string;
	/** 받은 때(performance.now, 단조 시계)와 서버 expires_in */
	at: number;
	expiresIn: number;
	/** 받기·다시 받기가 503이었다(문자가 갔는지 모른다) */
	failed: boolean;
};

const salt = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
let record: Record | null = null;

/** 번호 → 기기 안 표시. 번호를 되돌릴 수 있는 값은 아니다(이 페이지 안에서만 같다) */
function markOf(digits: string): string {
	const text = `${salt}:${digits}`;
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i += 1) {
		const ch = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return `${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}

/** 인증번호를 받았다(202, 또는 문자를 못 보냈을 수 있는 503). 앞 기록은 덮는다 */
export function rememberSent(digits: string, expiresIn: number, failed: boolean): void {
	record = { mark: markOf(digits), at: performance.now(), expiresIn, failed };
}

/** 같은 번호로 받은 지 3분(expires_in)이 안 됐으면 남은 초와 503 여부. 아니면 null */
export function recallSent(digits: string): { remainingSec: number; failed: boolean } | null {
	if (!record || record.mark !== markOf(digits)) return null;
	const remaining = record.expiresIn - (performance.now() - record.at) / 1000;
	if (remaining <= 0) return null;
	return { remainingSec: remaining, failed: record.failed };
}

/** 로그인이 끝났다. 쓴 인증번호의 기록은 더 쓸 데가 없다 */
export function forgetSent(): void {
	record = null;
}
