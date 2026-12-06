// 겹친 닉네임의 제안(flows 4-B "꾸밈말 + 이름", flow-01-entry.md 5-2). LLM을 쓰지 않는다.
// 꾸밈말 목록은 자리 값이다(flow-01-entry.md "문구" 닉네임 오류 줄). 확정 목록은 content-writer 몫(messages.ts).
import { messages } from './messages';

export const NICKNAME_MAX = 20;

/** 닉네임 칸 값: 코드 포인트 20자까지 */
export function clampNickname(raw: string): string {
	const chars = [...raw];
	return chars.length > NICKNAME_MAX ? chars.slice(0, NICKNAME_MAX).join('') : raw;
}

/**
 * 겹친 이름에 꾸밈말을 붙인 제안 3개. 20자를 넘으면 이름 쪽을 줄인다.
 * @param random 0 이상 1 미만(테스트가 가짜를 넣는다)
 */
export function nicknameSuggestions(taken: string, random: () => number = Math.random): string[] {
	const name = taken.trim().replace(/\s+/g, ' ');
	const pool = [...messages.nicknameModifiers];
	const picks: string[] = [];
	while (picks.length < 3 && pool.length > 0) {
		const i = Math.floor(random() * pool.length);
		const [mod] = pool.splice(i, 1);
		if (mod === undefined) break;
		const room = NICKNAME_MAX - [...mod].length - 1;
		const base = [...name].slice(0, Math.max(0, room)).join('').trim();
		const s = base === '' ? mod : `${mod} ${base}`;
		if (!picks.includes(s) && s !== name) picks.push(s);
	}
	return picks;
}
