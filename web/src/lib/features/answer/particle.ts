// 닉네임 뒤 조사 "로/으로"(글쓰기 아래 줄 "털실로 걸어요"). 받침이 있으면(ㄹ 받침 빼고) "으로".
export function withRo(name: string): string {
	const last = name.charCodeAt(name.length - 1);
	if (last >= 0xac00 && last <= 0xd7a3) {
		const jong = (last - 0xac00) % 28;
		if (jong !== 0 && jong !== 8) return `${name}으로`;
	}
	return `${name}로`;
}
