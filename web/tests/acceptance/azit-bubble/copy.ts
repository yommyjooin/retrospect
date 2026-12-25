// 아지트 말풍선(#552) 인수 테스트의 정한 문구와 글 규칙. 문구는 docs/content/azit-bubble-copy.md(16ccb8c) 그대로이고 이 파일에만 둔다.
// 글 규칙(정리·코드 포인트 셈)은 contracts/azits.md "말풍선 글 규칙"(clean_nickname)을 테스트 쪽에서 다시 쓴 것이다. 구현 코드를 보지 않았다.
// 9·10절(#593 멈춤 배지·남의 방 말풍선 단추)은 2026-12-20 문서 그대로.
// 12-21 #644(flows 11 "말풍선 단추 자리"): 말풍선은 글자만, 방 오른쪽 아래 멈춤 단추("멈추기"/"이어 보기") + 말풍선 편집 단추("말풍선 편집"). 12-23 #714 R6: 멈춤 단추 이름은 "정지"/"재생".
// 문구가 바뀌면 PM이 이 파일을 같은 작업에서 고친다.

export const COPY = {
	/** 1절 시트 제목. 안내 말풍선 단추 이름도 같다(5절·7절) */
	sheetTitle: '말풍선 쓰기',
	/** 1절 보조 문장 */
	sheetSub: '아지트에 방문한 사람에게 보여요.',
	/** 2절 더하기 단추. "＋"는 그림으로 둘 수 있어 이름은 "말풍선 추가"만 있어도 받는다 */
	add: /^(＋|\+)?\s*말풍선 추가$/,
	/** 2절 순서 안내 */
	orderHint: '≡를 누르거나 끌어서 순서를 바꿔요. 위에 있는 말풍선이 먼저 보여요.',
	/** 2절 칸 자리표시자 */
	placeholder: '하고 싶은 말',
	/** 4절 */
	save: '저장',
	close: '닫기',
	savedToast: '말풍선을 저장했어요',
	clearedToast: '말풍선을 비웠어요',
	saveFailed: '저장하지 못했어요. 잠시 뒤에 다시 해 주세요.',
	filtered: '쓸 수 없는 말이 있어요. 다른 말로 바꿔 주세요.',
	/** 5절·7절 쓰기 안내. 빈 아지트에서는 ② (대표 12-19: 기념품 안내 먼저) */
	writeGuide: '눌러서 말풍선을 쓸 수 있어요',
	/** 7절 기념품 안내(azit-tab-copy.md 2절 그대로). 빈 아지트에서는 ① (대표 12-19) */
	keepsakeGuide: '시즌에 답을 남기면 기념품이 도착해요',
	/** 옛 5절 안내 말풍선 단추 이름. 12-21 #644로 말풍선은 단추가 아니다: 이 이름의 단추는 어디에도 없다 */
	oldGuideButton: '말풍선 쓰기',
	/** 옛 5절 연필 배지 말풍선 단추 이름 머리. 12-21 #644로 없어졌다 */
	oldEditButtonPrefix: '말풍선 고치기',
	/** 12-21 #644 말풍선 편집 단추: 접근 이름 = 보이는 글자(대표 지정 "말풍선 편집") */
	editBubble: '말풍선 편집',
	/**
	 * 멈춤 단추의 보이는 글자(⏸ 돌 때 / ▶ 배지 멈춤). 12-23 #714 R6: 대표가 마당 멈춤 단추를 "정지"/"재생"으로 정했고
	 * "내 아지트 멈춤 단추도 같게"에 "응"(docs/content/wave2-copy-714.md "정함 (12-23)"). 앞 판 "멈추기"/"이어 보기"(#644)를 덮는다
	 */
	pauseText: '정지',
	resumeText: '재생',
	/** 8절 계정 삭제 "지워지는 것" 줄 */
	deleteRow: '아지트 말풍선',
	/** 멈춤 단추 접근 이름(⏸, 돌 때). 12-23 #714 R6 "정지"(앞 판 #593 "말풍선 멈추기"). 이름이 바뀌는 방식·aria-pressed 없음은 그대로 */
	pauseBadge: '정지',
	/** 멈춤 단추 접근 이름(▶, 배지 멈춤일 때). 12-23 #714 R6 "재생"(앞 판 #593 "말풍선 이어 보기") */
	resumeBadge: '재생',
	/** 10절 남의 방 말풍선 단추 설명(aria-description) #593 */
	visitDescription: '누르면 다음 말풍선이 보여요'
} as const;

/** 10절 남의 방 말풍선 단추 이름(목록 여럿) #593 */
export const visitBubbleName = (nickname: string, shown: string) => `${nickname}의 말풍선. 지금 ${shown}`;

/** 칸 순서 말(2절·3절: 첫째·둘째·셋째) */
export const ORD = ['첫째', '둘째', '셋째'] as const;

/** 2절 칸 이름 */
export const fieldName = (i: number) => `${ORD[i]} 말풍선. 스무 글자까지`;
/** 3절 × 이름 */
export const removeName = (i: number) => `${ORD[i]} 말풍선 지우기`;
/** 3절 ≡ 이름(평소) */
export const moveName = (i: number) => `${ORD[i]} 말풍선 옮기기`;

/** 상한 N(contracts/azits.md "상한 N", 12-18 대표 "3개") */
export const MAX_BUBBLES = 3;
/** 글 하나의 최대 길이(코드 포인트) */
export const MAX_LEN = 20;
/** 도는 간격(flows 11 "도는 규칙" 간격 4초) */
export const STEP_MS = 4_000;

/** contracts/azits.md 정리: NFKC → Zs를 U+0020으로 → 앞뒤 U+0020 지움 → 연속 U+0020 하나로 */
export function cleanBubble(raw: string): string {
	return raw
		.normalize('NFKC')
		.replace(/\p{Zs}/gu, ' ')
		.replace(/^ +| +$/g, '')
		.replace(/ {2,}/g, ' ');
}

/** 유니코드 코드 포인트 수 */
export const codePoints = (s: string) => [...s].length;

/** 화면의 글자 셈(flows 11 "화면의 글자 셈"): 정리한 값의 코드 포인트 수 */
export const screenCount = (raw: string) => codePoints(cleanBubble(raw));

/** 금지 글자 근사(닉네임 규칙): 제어·서식·대리·사용자 정의·미할당·줄 나눔 범주, 기본 무시 글자 일부, 점자 빈칸. ZWJ·VS15·VS16은 허용 */
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u00AD\u115F\u1160\u2800\u3164\uFFA0]/u;
/** 금지 범주(Cf)지만 허용하는 글자: ZWJ, VS15, VS16 */
const ALLOWED_FORMAT = new Set([0x200d, 0xfe0e, 0xfe0f]);
const hasForbidden = (s: string) => [...s].some((ch) => !ALLOWED_FORMAT.has(ch.codePointAt(0) ?? 0) && FORBIDDEN.test(ch));
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** 가짜 서버의 욕설 근사(모의 API·계약 예와 같은 둘): "시발"·"rape"는 거절, "시발점"·"grape"는 통과 */
function profane(cleaned: string): boolean {
	const key = cleaned.replace(/ /g, '').toLowerCase();
	const hit = (bad: string, allow: string) => key.replaceAll(allow, '').includes(bad);
	return hit('시발', '시발점') || hit('rape', 'grape');
}

/** 계약 "말풍선 글 규칙" 2·3번에 걸리면 true(테스트 가짜 서버용 근사) */
export function bubbleProblem(raw: string): boolean {
	const c = cleanBubble(raw);
	const n = codePoints(c);
	if (n < 1 || n > MAX_LEN) return true;
	if (hasForbidden(c)) return true;
	if (!VISIBLE.test(c)) return true;
	return profane(c);
}
