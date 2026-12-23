// 읽기 시트 [질문] 접힌 줄의 얼굴 묶음(#714, flows 07 "접힌 줄"): 그 질문에 답이 있는 사람(한 사람은 한 번)을 센다.
// 6명 이하면 모두, 7명 이상이면 5명 + "+n"(n = 사람 수 − 5). 내 얼굴이 있으면 맨 앞. 답이 없으면 묶음이 없다(null).
import type { ReadAnswer } from './read';

/** 묶음에 보이는 얼굴 수(7명 이상일 때) */
export const STACK_SHOWN = 5;

export type StackFace = { readonly key: string; readonly icon: ReadAnswer['authorIcon']; readonly mine: boolean };
export type FaceStack = { readonly faces: readonly StackFace[]; readonly more: number };

/** answers는 읽는 순서(내 답 맨 앞 → 닉네임 가나다순)로 온 한 질문의 답이다 */
export function faceStack(answers: readonly ReadAnswer[]): FaceStack | null {
	const people: StackFace[] = [];
	const seen = new Set<string>();
	for (const a of answers) {
		if (seen.has(a.authorNickname)) continue;
		seen.add(a.authorNickname);
		people.push({ key: a.authorNickname, icon: a.authorIcon, mine: a.isMine });
	}
	if (people.length === 0) return null;
	// 내 얼굴은 맨 앞(받은 순서가 이미 그렇지만 이 함수가 약속한다)
	const ordered = [...people.filter((p) => p.mine), ...people.filter((p) => !p.mine)];
	if (ordered.length <= STACK_SHOWN + 1) return { faces: ordered, more: 0 };
	return { faces: ordered.slice(0, STACK_SHOWN), more: ordered.length - STACK_SHOWN };
}
