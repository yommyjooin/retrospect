// 사람 아이콘의 스크린리더 이름(person-icon-parts.md 4절 lookWords, 12-06).
// "머리색 머리 모양 머리, 모자 색 모자, 장신구 색 장신구, 옷 색 옷, 목도리 색 목도리".
// 없음인 부위와 두르지 않은 목도리는 말하지 않는다. 피부는 말하지 않는다(구분 수단이 아니다).
import { ACCESSORY, CLOTH, HAIR, HAIR_STYLE, HEADWEAR, toPersonIcon, type PersonIcon } from './parts';
import type { PersonOptions } from './render';

const clothWord = (i: number) => CLOTH[i]?.[1] ?? '';

export function describePerson(raw: PersonIcon, options: PersonOptions = {}): string {
	const L = toPersonIcon(raw);
	const words = [`${HAIR[L.hair_color]?.[1] ?? ''} ${HAIR_STYLE[L.hair_style] ?? ''} 머리`];
	if (L.headwear !== 0) words.push(`${clothWord(L.headwear_color)} ${HEADWEAR[L.headwear] ?? ''}`);
	if (L.accessory !== 0) words.push(`${clothWord(L.accessory_color)} ${ACCESSORY[L.accessory] ?? ''}`);
	words.push(`${clothWord(L.outfit_color)} 옷`);
	if (options.scarf ?? true) words.push(`${clothWord(L.scarf_color)} 목도리`);
	return words.join(', ');
}
