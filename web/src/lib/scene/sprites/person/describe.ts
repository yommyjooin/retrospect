// 스크린리더 이름(web-client-scene.md 3-2, person-icon-parts.md 4절 lookWords).
// "머리색 머리 모양 머리, 모자 색 모자, 장신구 색 장신구, 옷 색 옷, 목도리 색 목도리". 없음인 부위·두르지 않은 목도리는 말하지 않는다.
// 피부는 말하지 않는다(구분 수단이 아니다).
import { ACCESSORY, CLOTH, HAIR, HAIR_STYLE, HEADWEAR, iconToDraw, type PersonIcon } from './parts';

export type DescribeOptions = {
	/** 목도리를 두르는가(시즌 테마). 기본 true */
	readonly scarf?: boolean;
};

export function describePerson(icon: PersonIcon, options: DescribeOptions = {}): string {
	const L = iconToDraw(icon);
	const cloth = (i: number) => CLOTH[i]?.[1] ?? '';
	const parts = [`${HAIR[L.hair_color]?.[1] ?? ''} ${HAIR_STYLE[L.hair_style] ?? ''} 머리`];
	if (L.headwear !== 0) parts.push(`${cloth(L.headwear_color)} ${HEADWEAR[L.headwear] ?? ''}`);
	if (L.accessory !== 0) parts.push(`${cloth(L.accessory_color)} ${ACCESSORY[L.accessory] ?? ''}`);
	parts.push(`${cloth(L.outfit_color)} 옷`);
	if (options.scarf ?? true) parts.push(`${cloth(L.scarf_color)} 목도리`);
	return parts.join(', ');
}
