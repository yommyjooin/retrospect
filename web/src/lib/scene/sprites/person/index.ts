// 사람 아이콘 그림(web-client-scene.md 3절). 장면 밖(닉네임 짓기·목록)은 PersonPicture.svelte로 그린다.
export {
	ACCESSORY,
	CLOTH,
	DEFAULT_ICON,
	HAIR,
	HAIR_STYLE,
	HEADWEAR,
	PART_KEYS,
	PART_SIZES,
	SKIN,
	iconToDraw,
	isPersonIcon,
	type PersonIcon
} from './parts';
export { artRuns, renderPerson, withOutline, type PersonArt, type PersonSize, type RenderOptions } from './render';
export { describePerson, type DescribeOptions } from './describe';
export { FIG_BACK, randomBackColors, renderBack, type BackColors } from './back';
