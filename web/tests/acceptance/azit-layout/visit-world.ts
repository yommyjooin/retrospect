// 남의 아지트 배치(#543)용 준비 데이터. 가짜 API는 ../azit-visit/fake-api.ts(#501, 계약 azits·answers 모양)를 그대로 쓴다.
// 나 = 털실(ME), 아지트 주인 O = 가람, 지금 = 서울 2026-12-26 낮.
import type { FakeApiOptions, SeedOwner, SeedSeason } from '../azit-visit/fake-api';
import { CODE_XMAS, O, QA, QB, QC, QR, REVEAL_XMAS, SEASON_OWNER, T_XMAS, xmas } from '../azit-visit/helpers';

export { CODE_XMAS, O, QA, QB, QC, QR, REVEAL_XMAS, SEASON_OWNER, T_XMAS };

/** 이름에 숫자가 없는 시즌 이름 열 개 */
const NAMES = ['가을 산책', '겨울 뜨개', '봄 소풍', '여름 바다', '새벽 독서', '저녁 요리', '주말 텃밭', '동네 사진', '아침 달리기', '밤 편지'];
const MONTHS = ['11', '10', '09', '08', '07', '06', '05', '04', '03', '02'];

/** n번째 시즌(0부터). 초대 코드 "K7QD-2M{두 자리}", 공개일은 2026년 안에서 늦은 것부터 */
export function nthSeason(n: number): SeedSeason {
	return {
		code: `K7QD-2M${String(n).padStart(2, '0')}`,
		title: NAMES[n] ?? `모임 ${'가나다라마바사아자차카타파하'[n % 14]}`,
		revealAt: `2026-${MONTHS[n] ?? '01'}-10T19:00:00+09:00`,
		answers: [{ by: O, q: 0, body: `가람의 답 ${'가나다라마바사아자차'[n % 10]}` }]
	};
}

export const titleOf = (n: number) => nthSeason(n).title;

/** O와 함께한 시즌이 count개인 세계 */
export function manyWorld(count: number, extra: Partial<FakeApiOptions> = {}): FakeApiOptions {
	const seasons = Array.from({ length: count }, (_, i) => nthSeason(i));
	const owner: SeedOwner = {
		nickname: O,
		keepsakes: [{ object_type: 'tree', year: 2026 }],
		joint: seasons.map((s) => s.code)
	};
	return { seasons, owners: [owner], ...extra };
}

/** 가람이 쓴 답(본문) — 크리스마스 시즌 */
export const O_BODY_A = '눈 오는 날 골목에서 썰매 타기';
export const O_BODY_C = '바느질로 앞치마 만들기';
export const O_BODY_R = '조금 쑥스럽고 따뜻해요';

/**
 * O와 함께한 시즌이 크리스마스 하나뿐인 세계(시즌 하나, next_cursor null).
 * 가람의 답은 공개일 질문(QR) → 다가올 날(QC) → 나만 보는 답(QB) → 지난날(QA) 순으로 썼다. 질문 순서로 첫 답은 QA, 쓴 순서로 첫 답은 QC.
 */
export function oneWorld(answers?: SeedSeason['answers']): FakeApiOptions {
	return {
		seasons: [xmas(answers)],
		owners: [{ nickname: O, keepsakes: [{ object_type: 'tree', year: 2026 }], joint: [CODE_XMAS] }]
	};
}

/** 시즌 주인(솔방울)이 답 없이 함께한 시즌 하나 */
export function ownerWithoutAnswersWorld(): FakeApiOptions {
	return {
		seasons: [xmas()],
		owners: [{ nickname: SEASON_OWNER, keepsakes: [], joint: [CODE_XMAS] }]
	};
}

/** 모든 기본 질문 글 */
export const ALL_QUESTIONS = [QA, QB, QC, QR] as const;
