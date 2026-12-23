// 장면 자리 계산(web-client-scene.md 1-3 layout/). 순수 함수만. DOM·canvas를 모른다.
export { pickScale, sceneGeom, cssX, cssY, CENTER_Y, visibleCells, moonCell, HEAD, FOOT } from './scale';
export { ornamentCell, ornamentCenter, ORNAMENT_SEATS } from './ornaments';
export { crowdMode, midSeats, MID_BALL, MID_ART, STAND_PEOPLE, standSeatOrder, type CrowdMode } from './crowd';
export { toCssBox, sceneHitBoxes, pickPersonAt, personLabel, MIN_TARGET, ME_TAG, TREE_LABEL, WAITING_LABEL } from './hit';
export {
	waitingSeatCell,
	waitingSeatCenterX,
	waitingSeatSlot,
	waitingSeatOrder,
	frontCount,
	BACK_X,
	SEAT_COUNT,
	PERSON_W,
	PERSON_H,
	type SeatSlot
} from './seats';
