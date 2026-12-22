// 기념품 이름 표와 우표 색(12-22 #691, flows 11 "기념품 이름 줄과 우표"). 이름과 색 번호의 원본은 이 파일 하나다.
// 서버로 옮기는 일은 #697(서버가 이름·색을 내림), 대표가 직접 고치는 화면은 #698이다. 옮긴 뒤 이 표는 서버 값이 없을 때의 대비로만 남긴다.
// 화면 코드는 이 파일의 함수만 부른다(이름·색 번호를 다른 곳에 적지 않는다).

/** 기념품 하나를 가리키는 값(오브제 × 해) */
type Key = { readonly object_type: string; readonly year: number };

/** 이름 표 한 줄: 대표가 (오브제, 해)마다 짓는다. 색 번호는 비워 둘 수 있다(비면 공식 색) */
type NameRow = { readonly objectType: string; readonly year: number; readonly name: string; readonly postage: number | null };

/** 대표가 지은 이름. 새 이름은 한 줄을 더한다. 짓는 원칙은 `docs/content/keepsake-names-1222.md` 2절 */
const NAME_TABLE: readonly NameRow[] = [{ objectType: 'tree', year: 2026, name: '2026 회고 트리', postage: 0 }];

/** 오브제마다 하나: 기본 이름(이름 표에 없을 때 "{해} {기본 이름}")과 우표 색 시작 번호 */
type ObjectInfo = { readonly name: string; readonly postageStart: number };
const OBJECTS: Readonly<Record<string, ObjectInfo>> = {
	tree: { name: '크리스마스 트리', postageStart: 0 },
	cake: { name: '기념품', postageStart: 8 }
};
/** 앱이 모르는 오브제 */
const UNKNOWN_OBJECT: ObjectInfo = { name: '기념품', postageStart: 0 };

/** 우표 색은 열두 가지다(번호 0–11, `tokens.css` `--postage-N-face`·`-art`) */
export const POSTAGE_COUNT = 12;

/** 색 칸 값이 0–11 정수인가(아니면 공식 색을 쓴다: 잘못 적은 값으로 우표가 빈 색이 되지 않게) */
export const isPostage = (n: number | null | undefined): n is number =>
	n !== null && n !== undefined && Number.isInteger(n) && n >= 0 && n < POSTAGE_COUNT;

const objectOf = (objectType: string): ObjectInfo => OBJECTS[objectType] ?? UNKNOWN_OBJECT;
const rowOf = (k: Key): NameRow | undefined => NAME_TABLE.find((r) => r.objectType === k.object_type && r.year === k.year);

/** 기념품 이름: 이름 표에 있으면 그 이름, 없으면 "{해} {오브제 기본 이름}"(대표가 짓지 않은 이름을 지어내지 않는다) */
export function keepsakeName(k: Key): string {
	return rowOf(k)?.name ?? `${k.year} ${objectOf(k.object_type).name}`;
}

/** 이름에 그 해 네 자리 숫자가 없으면 해를 앞에 한 번 붙인다(같은 오브제 여러 해가 귀로 구분되게). 순수 함수 */
export function withYear(name: string, year: number): string {
	return new RegExp(`(?<!\\d)${year}(?!\\d)`).test(name) ? name : `${year} ${name}`;
}

/** 화면 읽기가 읽는 이름 */
export function spokenKeepsakeName(k: Key): string {
	return withYear(keepsakeName(k), k.year);
}

/**
 * 우표 색 번호(0–11). ① 이름 표의 색 칸이 0–11 정수면 그 번호. ② 아니면 공식 (오브제 시작 번호 + (해 − 2026)) mod 12(음수면 12를 더한다).
 * 13번째 해부터는 12해 전과 같은 색으로 돌아온다.
 */
export function postageIndex(k: Key): number {
	const chosen = rowOf(k)?.postage;
	if (isPostage(chosen)) return chosen;
	const n = (objectOf(k.object_type).postageStart + (k.year - 2026)) % POSTAGE_COUNT;
	return (n + POSTAGE_COUNT) % POSTAGE_COUNT;
}
