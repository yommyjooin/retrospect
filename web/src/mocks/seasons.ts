// 모의 API: 초대 코드로 시즌 열기·시즌 요약(계약 seasons, answers).
//
// 모의 상태(docs/engineering/frontend.md 5절 "모의 API 상태" 시즌). 항목 하나에 한 줄로 쓴다:
// - 초대 코드 7K3M-Q9TD: 공개 전 시즌. (#89)
// - 초대 코드 0FF1-1NE0: 연결 끊김. (#89)
// - 초대 코드 S10W-S10W: 2.5초 늦게 열림. (#89)
// - 그 밖의 초대 코드: 404. (#89)
// - 시즌 주인 닉네임(owner_nickname): 솔방울. (#99)
// - 시즌에 people_count가 있다(답 개수 없음). 함께한 사람·참여자·people_count는 보이는 답(나만 보는 답이 아닌 답)이 하나 이상인 계정이고 공개 전후 같다. (#76, #420)
// - 함께한 사람(participants)에 아이콘이 있다. (#76)
// - 참여자의 첫 시즌 요약은 has_new_answers: false(처음 들어옴), 그 뒤 요약은 앞 요약에서 60초가 지났을 때만 true(그 사이 남이 남긴 것처럼, 숫자 없음). 로그인하면 처음으로. (#190)
// - 시즌 요약 viewer에 reveal_seen이 있다(연출 본 기록이 있으면 true). (#190)
// - POST /invites/{code}/reveal-seen: 7K3M-Q9TD는 공개 전이라 409 not_revealed, 내 링크 시즌 M1NE-CCCC(공개 후)는 처음 201·다음 200(같은 값), 그 밖의 내 공개 전 시즌은 409. 로그인하면 기록이 지워진다. (#190)
// - 공개 전이라 공개일 질문(after_reveal)의 text는 null이다(계약 seasons InviteSeason). (#137)
// - 내 링크 시즌(M1NE-*, 새로 만든 시즌)의 GET /invites·summary도 공개(reveal_at) 전에는 공개일 질문 text가 null, 공개부터 문장이다. SeasonDetail은 늘 문장. (#191)
// - 요약은 서버 모양(questions·participants)이다. 공개 후 마당 얼굴·연출의 사람은 participants다(ornament_roster는 서버에 없는 임시 이름이라 뺐다). (#679)
// - 시즌 만들기·관리: 계약 seasons #172(SeasonDetail visibility·question_set·contribute_closes_at·past_season_at, 공개일 PUT /seasons/{id}/reveal-at, 누가 PUT /seasons/{id}/visibility), #280(PATCH·DELETE /seasons/{id}, 질문 POST·PATCH·DELETE, close·reopen), #295(질문 zone, 구역 바꾸기 {zone}, 순서 바꾸기 {zone_index}), #330(PUT /seasons/{id}/past-season-at) 그대로다. 계약 밖 이름은 없다. 함께한 사람은 SeasonDetail에 없고 시즌 요약 participants에 있다. 로그인한 누구나 아래 시즌의 주인이다. (#171, #194, #294)
// - GET /season-options: 계약 표 그대로(세트 질문은 {text, zone} 객체, #295). (#294)
// - 지운 질문은 응답에 나오지 않지만 position 자리를 지킨다(계약 #295 position 불변식). (#294)
// - 질문 보태기(#737): 예시 시즌 7K3M-Q9TD의 참여자(보이는 답이 있는 계정)는 can_contribute true, contribute_closes_at은 공개 시각(마감을 정하지 않음). 질문 줄에 added_by_nickname·added_by_me·locked가 있다(다가올 날 끝 질문 하나는 몽글이 보탠 것). POST·PATCH·DELETE /invites/{code}/questions는 계약 검사 순서를 따른다(mocks/contribute.ts). (#737)
// - 질문 추가 마감(#737): SeasonDetail.contribute_closes_at은 정한 마감과 reveal_at 중 이른 것(정하지 않으면 reveal_at, 72시간 계산 없음). PUT /seasons/{id}/contribute-closes-at와 POST /seasons의 contribute_closes_at는 계약 검사를 따른다. (#737)
// - 내 시즌 M1NE-AAAA: 공개 전, 남의 답 없음(맨 아래 시즌 지우기). (#171)
// - 내 시즌 M1NE-BBBB: 공개 전, 남의 답 있음(시즌 닫기, "누가" 값만). (#171)
// - 내 시즌 M1NE-CCCC "공개한 크리스마스": 공개 후(공개일·공개일 질문·"누가" 값만, 질문은 보관·지우기만). (#171)
// - 내 시즌 M1NE-DDDD: 닫힌 시즌, 공개 전(다시 열기). (#171)
// - 내 시즌 M1NE-EEEE: 혼자 시즌(GET /invites는 404, 마당은 GET /seasons로 찾음). (#171)
// - 내 시즌 M1NE-FFFF: 지우는 사이 남김(시즌 지우기·링크 → 혼자가 한 번 409 others_answered). (#171)
// - 내가 답한 시즌(GET /seasons의 is_owner false 항목, 키 7개(#360 closed), #260): J01N-AAAA 귤껍질네 크리스마스 트리(공개 전 6일 뒤), J01N-BBBB 털실네 크리스마스 트리(공개 후 3일, 닫힌 시즌), J01N-CCCC 솜사탕네 크리스마스 트리(공개 전, 닫힌 시즌, 나만 보는 답만 있는 사람: summary null, 답 목록은 둘째 질문의 나만 보는 답 하나, #428). GET /invites·요약·답 목록·reveal-seen이 열리고 내 답이 공개 전 질문마다 있다(공개 후는 남의 답 본문도). (#260)
// - 남의 아지트 배치용 시즌(#543, `azitOnly`): 시즌 탭(GET /seasons)에는 나오지 않고 `/azit/{닉네임}`에서만 보인다. 모두 공개 뒤(지난 날), 코드 S8A0-NNNN. 눈오리: J01N-BBBB 포함 8개(긴 시즌 이름 하나, 답 많은 시즌 하나). 솔방울: J01N-BBBB 포함 52개(`limit` 50이면 next_cursor가 나온다). 몽글: J01N-BBBB 하나(큰 카드).
// - 시즌 만들기: 시즌 이름 "하루끝"이면 429(Retry-After 7200초), "실패"면 한 번 503. 새 시즌 코드는 차례로 N3W0-0001부터. (#171)
import { delay, http, HttpResponse } from 'msw';
import { body, err, OTHERS, QUESTIONS, state, unauthorized, type Answer, type Icon } from './state';
import { apiUrl } from './apiUrl';
import { isKnownAccount } from './auth';

const SEASON_CODE = '7K3MQ9TD';
const OFFLINE_CODE = '0FF11NE0';
const SLOW_CODE = 'S10WS10W';

function revealAt(): string {
	const now = new Date();
	for (let y = now.getUTCFullYear(); ; y += 1) {
		const at = new Date(`${y}-12-25T00:00:00+09:00`);
		if (at.getTime() > now.getTime()) return at.toISOString();
	}
}

function season() {
	return {
		invite_code: '7K3M-Q9TD',
		title: '우리들의 크리스마스',
		theme: null,
		object_type: 'tree' as const,
		reveal_at: revealAt(),
		// 모의 시즌은 늘 공개 전이다: 공개일 질문 문장은 내려주지 않는다(계약 seasons InviteSeason, #137)
		questions: QUESTIONS.map((q) => (q.answer_phase === 'after_reveal' ? { ...q, text: null } : q)),
		people_count: people().length,
		// 시즌 주인의 지금 닉네임, 없으면 null(계약 seasons InviteSeason, #99). 모의 주인은 솔방울이다.
		owner_nickname: '솔방울',
		closed: false
	};
}

/** 함께한 사람: 보이는 답이 있는 계정(#420). 닉네임 코드 포인트 오름차순(계약 answers SeasonSummary.participants) */
function people(): { nickname: string; is_me: boolean; icon: Icon }[] {
	const byName = new Map<string, { is_me: boolean; icon: Icon }>();
	for (const a of [...OTHERS, ...state.mine].filter((x) => !x.is_private))
		byName.set(a.author_nickname, { is_me: a.is_mine || (byName.get(a.author_nickname)?.is_me ?? false), icon: a.author_icon });
	return [...byName]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([nickname, p]) => ({ nickname, ...p }));
}

function normalize(raw: string): string | null {
	let s: string;
	try {
		s = decodeURIComponent(raw);
	} catch {
		return null;
	}
	s = s.replace(/[- \t]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
	return /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(s) ? s : null;
}

/** 초대 코드 경로 공통: 끊김·늦음·404 */
export async function seasonGate(code: string): Promise<Response | null> {
	const c = normalize(code);
	if (c === OFFLINE_CODE) return HttpResponse.error();
	if (c === SLOW_CODE) {
		await delay(2500);
		return null;
	}
	// 내 시즌(M1NE-*)도 답 목록·남기기 경로가 열린다. 혼자 시즌도 마당을 본다. (#463)
	return c === SEASON_CODE || byCode(code) ? null : err(404, 'not_found');
}

/**
 * 보태기 열림(계약 answers `viewer.can_contribute`, #737): 참여자(주인 아님) × 공개 전 × 마감 전. 모의 예시 시즌은 늘 공개 전이다.
 * 모의 서버의 시각은 이 기기의 시계다(서버 역할). 마감은 state.contributeDeadline(null이면 공개 때까지)
 */
export function contributeOpen(): boolean {
	if (!participant()) return false;
	const d = state.contributeDeadline;
	return d === null || Date.now() < Date.parse(d);
}

/** 요약 viewer의 보태기 값: can_contribute, contribute_closes_at(열림이면 마감 시각, 정하지 않았으면 공개 시각) */
export function contributeViewer(): { can_contribute: boolean; contribute_closes_at: string | null } {
	const open = contributeOpen();
	return { can_contribute: open, contribute_closes_at: open ? (state.contributeDeadline ?? revealAt()) : null };
}

/** 요약 질문 한 줄의 보태기 키 셋(계약 answers): added_by_nickname, added_by_me, locked(내 보탠 질문이면 답 있음, 남이면 null) */
export function contributeFields(questionId: string): { added_by_nickname: string | null; added_by_me: boolean; locked: boolean | null } {
	const c = state.contributed[questionId];
	if (!c) return { added_by_nickname: null, added_by_me: false, locked: null };
	const answered = [...OTHERS, ...state.mine].some((a) => a.question_id === questionId);
	return { added_by_nickname: c.nickname, added_by_me: c.mine, locked: c.mine ? answered : null };
}

/** 함께한 사람: 보이는 답(나만 보는 답이 아닌 답)이 하나 이상. 공개 전후 같다(#420) */
export const participant = () => state.mine.some((a) => !a.is_private);

// --- 시즌 만들기·관리(계약 seasons #172·#280·#295·#330, #171·#194·#294) ---

type Zone = 'past' | 'present' | 'future';
/** SeasonDetail 질문: 정확히 여덟 키(계약 #280 archived·has_answers, #295 zone, #737 added_by_nickname) */
type OwnedQuestion = {
	id: string;
	position: number;
	text: string;
	answer_phase: 'before_reveal' | 'after_reveal';
	zone: Zone | null;
	archived: boolean;
	has_answers: boolean;
	/** 보탠 질문이면 보탠 사람의 지금 닉네임(#737) */
	added_by_nickname: string | null;
};
/** 모의 내부 시즌. 응답은 view()가 SeasonDetail 키만 골라 만든다 */
type Owned = {
	id: string;
	title: string;
	theme: string | null;
	object_type: 'tree';
	visibility: 'private' | 'link';
	reveal_at: string;
	created_at: string;
	invite_code: string;
	/** 보이는 질문·보관한 질문(position 순) */
	questions: OwnedQuestion[];
	/** 지운 질문 행(응답에 없음, position 자리를 지킴) */
	deleted: OwnedQuestion[];
	question_set: 'year_end' | 'relationship' | 'custom';
	closed: boolean;
	past_season_at: string;
	others_answered: boolean;
	/** 시즌 주인이 정한 질문 추가 마감(ISO). null이면 공개 때까지(계약 seasons "보태기 마감 정하기", #737) */
	contribute_deadline: string | null;
};

const DAY = 86_400_000;
let seq = 0;
const uuid = () => `0a0b0c0d-0000-4000-8000-${String((seq += 1)).padStart(12, '0')}`;
const mineIcon = (): Icon => state.icon ?? OTHERS[2]!.author_icon;
const meName = () => state.nickname ?? '나';

function q(text: string, zone: Zone | null, o: Partial<OwnedQuestion> = {}): OwnedQuestion {
	return {
		id: uuid(),
		position: 0,
		text,
		answer_phase: zone === null ? 'after_reveal' : 'before_reveal',
		zone,
		archived: false,
		has_answers: false,
		added_by_nickname: null,
		...o
	};
}

function owned(
	code: string,
	o: {
		title: string;
		revealIn: number;
		/** 절대 공개일(ms). 있으면 revealIn보다 앞선다. 요청 시각을 Date.now()로 뺐다 더하며 1ms 어긋나지 않게 한다(#373) */
		revealAt?: number;
		others?: boolean;
		closed?: boolean;
		visibility?: 'private' | 'link';
	}
): Owned {
	const reveal = o.revealAt ?? Date.now() + o.revealIn;
	const questions = [
		q('올해 나를 신나게 한 작은 물건이나 장소는?', 'past', {
			has_answers: o.others ?? false
		}),
		q('올해의 나에게 이름을 붙인다면?', 'past'),
		q('요즘 하루 중 기다려지는 작은 낙은?', 'present'),
		...(o.others ? [q('요즘 함께 하고 싶은 일은?', 'present', { added_by_nickname: OTHERS[0]!.author_nickname })] : []),
		q('내년 크리스마스, 어디서 무엇을 먹고 있을까?', 'future'),
		q('지금 이 답들을 읽는 기분은?', null)
	].map((x, i) => ({ ...x, position: i + 1 }));
	return {
		id: uuid(),
		title: o.title,
		theme: '연말 회고',
		object_type: 'tree',
		visibility: o.visibility ?? 'link',
		reveal_at: new Date(reveal).toISOString(),
		created_at: new Date(Date.now() - DAY).toISOString(),
		invite_code: code,
		questions,
		question_set: 'year_end',
		closed: o.closed ?? false,
		past_season_at: new Date(reveal + 14 * DAY).toISOString(),
		others_answered: o.others ?? false,
		contribute_deadline: null,
		deleted: []
	};
}

let ownedSeasons: Owned[] | null = null;
let deleteRaceOnce = true;
let createFailedOnce = false;
let created = 0;

/** 모의 시즌을 처음 쓸 때 만든다(시각은 그때 기준) */
function seasonsOfMine(): Owned[] {
	ownedSeasons ??= [
		owned('M1NE-AAAA', { title: '우리 연말', revealIn: 20 * DAY }),
		owned('M1NE-BBBB', {
			title: '함께 돌아보는 크리스마스',
			revealIn: 20 * DAY,
			others: true
		}),
		owned('M1NE-CCCC', {
			title: '공개한 크리스마스', // 모의: 공개 뒤 14일 전이라 단계는 revealed, 이름이 지난 시즌처럼 읽히지 않게 한다. (#463)
			revealIn: -2 * DAY,
			others: true
		}),
		owned('M1NE-DDDD', {
			title: '닫아 둔 시즌',
			revealIn: 20 * DAY,
			others: true,
			closed: true
		}),
		owned('M1NE-EEEE', {
			title: '나만의 연말',
			revealIn: 20 * DAY,
			visibility: 'private'
		}),
		owned('M1NE-FFFF', { title: '지우는 사이 남긴 시즌', revealIn: 20 * DAY })
	];
	return ownedSeasons;
}

/** SeasonDetail(계약 seasons): 키는 정확히 이것뿐이다(#172, #280 closed·others_answered). 함께한 사람은 없다 */
function view(s: Owned) {
	return {
		id: s.id,
		title: s.title,
		theme: s.theme,
		object_type: s.object_type,
		visibility: s.visibility,
		question_set: s.question_set,
		reveal_at: s.reveal_at,
		// 정한 마감과 reveal_at 중 이른 것. 정하지 않았으면 reveal_at(#737, 12-24 대표). 공개일을 바꿔도 정한 값은 그대로다
		contribute_closes_at: (s.contribute_deadline !== null && Date.parse(s.contribute_deadline) < Date.parse(s.reveal_at)
			? s.contribute_deadline
			: s.reveal_at),
		past_season_at: s.past_season_at,
		created_at: s.created_at,
		invite_code: s.invite_code,
		questions: s.questions.map((x) => ({ ...x })),
		closed: s.closed,
		others_answered: s.others_answered
	};
}

/** 함께한 사람(계약 answers SeasonSummary.participants): 시즌 주인(나) + 남의 답이 있으면 OTHERS, 닉네임 코드 포인트 순 */
function ownedPeople(s: Owned): { nickname: string; icon: Icon; is_me: boolean }[] {
	const others = s.others_answered
		? OTHERS.filter((a) => a.author_nickname !== meName()).map((a) => ({
				nickname: a.author_nickname,
				icon: a.author_icon,
				is_me: false
			}))
		: [];
	return [{ nickname: meName(), icon: mineIcon(), is_me: true }, ...others].sort((a, b) =>
		a.nickname < b.nickname ? -1 : a.nickname > b.nickname ? 1 : 0
	);
}

/** 계약 stage: 공개 전, 공개 뒤 past_season_at 전, 그 뒤(지난 시즌). past_season_at이 없으면 공개 + 14일(#330 기본 간격) */
export function stageOf(revealAt: string, pastAt?: string): 'before_reveal' | 'revealed' | 'past' {
	const t = Date.parse(revealAt);
	if (Date.now() < t) return 'before_reveal';
	return Date.now() < (pastAt === undefined ? t + 14 * DAY : Date.parse(pastAt)) ? 'revealed' : 'past';
}

/** 초대 코드로 찾은 시즌의 stage(내 시즌·답한 시즌. 그 밖의 모의 시즌은 늘 공개 전). 계약 answers "지난 시즌 (#293)": 새 답·본문 고치기 거절에 쓴다 */
export function stageOfCode(raw: string): 'before_reveal' | 'revealed' | 'past' {
	const own = byCode(raw);
	if (own) return stageOf(own.reveal_at, own.past_season_at);
	const j = joinedByCode(raw);
	return j ? stageOf(j.reveal_at) : 'before_reveal';
}

/** 내가 답한 시즌(계약 JoinedSeasonItem: 일곱 키(#322 closed), id·질문 없음, #260). 공개일은 처음 부를 때 한 번 정한다 */
type Joined = {
	invite_code: string;
	title: string;
	reveal_at: string;
	closed: boolean;
	privateOnly?: true;
	/** 남의 아지트 배치용(#543): 시즌 탭에 나오지 않는다. `by` 사람의 함께한 시즌이고 그 사람의 답이 `answers`개 더 있다 */
	azitOnly?: { by: string; answers: number };
};

/** 남의 아지트 배치용 시즌(#543). 눈오리 7개 + 솔방울 51개. 공개일은 J01N-BBBB(3일 전)보다 앞, 늦은 것부터 */
function azitOnlySeasons(at: (d: number) => string): Joined[] {
	const code = (n: number) => `S8A0-${String(n).padStart(4, '0')}`;
	const duck = ['겨울 뜨개 모임', '여름 바다 일기', '봄 소풍 기록', '가을 독서 모임', '새벽 달리기 클럽', '눈사람과 털장갑과 군고구마를 좋아하는 우리 동네 겨울 모임 2025', '동네 사진 산책'];
	const out: Joined[] = duck.map((title, i) => ({
		invite_code: code(i + 1),
		title,
		reveal_at: at(-10 - i * 20),
		closed: true,
		// 답 많은 시즌: 겨울 뜨개 모임에 눈오리의 답이 열두 개 더
		azitOnly: { by: '눈오리', answers: i === 0 ? 12 : 0 }
	}));
	for (let n = 0; n < 51; n += 1) {
		out.push({
			invite_code: code(100 + n),
			title: `솔방울네 모임 ${'가나다라마바사아자차카타파하'[n % 14]}${n + 1}`,
			reveal_at: at(-10 - n * 7),
			closed: true,
			azitOnly: { by: '솔방울', answers: 0 }
		});
	}
	return out;
}
let joined: Joined[] | undefined;
function joinedList(): Joined[] {
	const at = (d: number) => new Date(Date.now() + d * DAY).toISOString();
	joined ??= [
		{ invite_code: 'J01N-AAAA', title: '귤껍질네 크리스마스 트리', reveal_at: at(6), closed: false },
		{ invite_code: 'J01N-BBBB', title: '털실네 크리스마스 트리', reveal_at: at(-3), closed: true },
		// 닫힌 시즌 × 나만 보는 답만 있는 사람(#428, 계약 answers #420): 참여자가 아니다. summary null, 답 목록은 내 답 하나
		{ invite_code: 'J01N-CCCC', title: '솜사탕네 크리스마스 트리', reveal_at: at(6), closed: true, privateOnly: true },
		...azitOnlySeasons(at)
	];
	return joined;
}
/** 모든 모의 함께한 시즌(남의 아지트 배치용 포함). 한마디 모의가 쓴다 */
export const joinedAll = (): Joined[] => joinedList();
/** 그 사람(조회 키 `key`)의 아지트에 나오는 함께한 시즌: 공개일 늦은 순(계약 azits). J01N-BBBB는 모의 사람 모두와 함께한 시즌이다 */
export function azitSeasonsOf(match: (nickname: string) => boolean): Joined[] {
	return joinedList()
		.filter((j) => (j.azitOnly ? match(j.azitOnly.by) : j.invite_code === 'J01N-BBBB'))
		.sort((a, b) => (a.reveal_at < b.reveal_at ? 1 : a.reveal_at > b.reveal_at ? -1 : 0));
}
/** 내가 답한 시즌(J01N-*): 쓰던 번호 계정의 것이다. 처음 오는 번호는 답한 적이 없어 시즌 탭·요약·답 목록·기념품 어디에도 없다(#730) */
export const myJoined = (): Joined[] => (isKnownAccount() ? joinedList().filter((j) => !j.azitOnly) : []);
function joinedSeasons() {
	return myJoined()
		.map((j) => ({
			closed: j.closed,
			invite_code: j.invite_code,
			is_owner: false as const,
			object_type: 'tree' as const,
			reveal_at: j.reveal_at,
			stage: stageOf(j.reveal_at),
			title: j.title
		}));
}
/** 코드로 찾는다(J01N-*). 아니면 undefined */
export function joinedByCode(raw: string): Joined | undefined {
	return joinedList().find((j) => normalize(j.invite_code) === normalize(raw));
}
/** 지금 계정이 답한 시즌(J01N-*)을 코드로 찾는다. 처음 오는 번호는 없다(시즌 탭 `joinedSeasons()`와 같은 기준) */
export function myJoinedByCode(raw: string): Joined | undefined {
	return isKnownAccount() ? joinedByCode(raw) : undefined;
}
const joinedRevealed = (j: Joined) => Date.now() >= Date.parse(j.reveal_at);
function joinedInvite(j: Joined) {
	return {
		invite_code: j.invite_code,
		title: j.title,
		theme: null,
		object_type: 'tree' as const,
		reveal_at: j.reveal_at,
		stage: stageOf(j.reveal_at),
		questions: QUESTIONS.map((x) => ({ ...x, text: x.answer_phase === 'after_reveal' && !joinedRevealed(j) ? null : x.text })),
		people_count: OTHERS.length + (j.privateOnly ? 0 : 1),
		owner_nickname: '솔방울',
		closed: j.closed
	};
}
/** 이 시즌에서 내가 남긴 답: 공개 전 질문마다 하나(모의 사용자에게 답이 있다) */
export function joinedAnswers(j: Joined): Answer[] {
	if (j.privateOnly) {
		const q = QUESTIONS[1]!;
		return [
			{
				id: `j-${normalize(j.invite_code)}-0`,
				question_id: q.id,
				author_nickname: state.nickname ?? '나',
				author_icon: mineIcon(),
				created_at: new Date(Date.parse(j.reveal_at) - 5 * DAY).toISOString(),
				body: '나만 보려고 적어 둔 답이에요.',
				is_mine: true,
				is_private: true
			}
		];
	}
	const mine: Answer[] = QUESTIONS.filter((x) => x.answer_phase === 'before_reveal').map((x, i) => ({
		id: `j-${normalize(j.invite_code)}-${i}`,
		question_id: x.id,
		author_nickname: state.nickname ?? '나',
		author_icon: mineIcon(),
		created_at: new Date(Date.parse(j.reveal_at) - 5 * DAY).toISOString(),
		body: '그때 마음에 남은 한 장면을 적었어요.',
		is_mine: true,
		is_private: false
	}));
	if (!joinedRevealed(j)) return mine;
	if (j.azitOnly) {
		// 남의 아지트 배치용(#543): 답 id가 시즌마다 달라야 한다. 그 사람의 답이 `answers`개 더 있다(질문마다 돌려 가며)
		const key = normalize(j.invite_code)!;
		const others = OTHERS.map((a) => ({ ...a, id: `j-${key}-${a.id}`, body: '함께한 사람이 남긴 답이에요.' }));
		const by = OTHERS.find((a) => a.author_nickname === j.azitOnly!.by);
		const extra: Answer[] = by
			? Array.from({ length: j.azitOnly.answers }, (_, n) => ({
					...by,
					id: `j-${key}-x${n}`,
					question_id: QUESTIONS[n % QUESTIONS.length]!.id,
					created_at: new Date(Date.parse(j.reveal_at) - (n + 1) * 3_600_000).toISOString(),
					body: `${by.author_nickname}의 ${n + 1}번째 답이에요. 그날 있었던 일을 조금 길게 적어 보았어요.`
				}))
			: [];
		return [...mine, ...others, ...extra];
	}
	return [...mine, ...OTHERS.map((a) => ({ ...a, body: '함께한 사람이 남긴 답이에요.' }))];
}

const codeKey = (raw: string) => normalize(raw);
/** 내 링크 시즌(POST /seasons로 만든 시즌, M1NE-*)의 보이는 질문 id. 그 시즌이 아니면 null(#501) */
export function ownedQuestionIds(raw: string): Set<string> | null {
	const s = byCode(raw);
	return s ? new Set(s.questions.filter((x) => !x.archived).map((x) => x.id)) : null;
}
/** 내 링크 시즌의 보이는 질문 하나(없으면 undefined) */
export function ownedQuestion(raw: string, id: unknown): { id: string; answer_phase: 'before_reveal' | 'after_reveal' } | undefined {
	return byCode(raw)?.questions.find((x) => x.id === id && !x.archived);
}
/** 모의 초대 시즌(7K3M-Q9TD)의 공개일(늘 공개 전) */
export const mockSeasonRevealAt = revealAt;
const byCode = (raw: string) => seasonsOfMine().find((s) => normalize(s.invite_code) === codeKey(raw));
const byId = (id: unknown) => seasonsOfMine().find((s) => s.id === id);
const revealed = (s: Owned) => Date.now() >= Date.parse(s.reveal_at);
const visibleBefore = (s: Owned) => s.questions.filter((x) => x.answer_phase === 'before_reveal' && !x.archived);
const rank = (z: Zone | null) => (z === 'past' ? 0 : z === 'present' ? 1 : z === 'future' ? 2 : 3);
const isZone = (v: unknown): v is Zone => v === 'past' || v === 'present' || v === 'future';
const isPast = (s: Owned) => Date.now() >= Date.parse(s.past_season_at);
const ok = (s: Owned, status = 200) => HttpResponse.json({ season: view(s) }, { status });
const textOf = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
/** 질문 글 규칙 (C-31, #296): 앞뒤 공백을 지운 값 1–200자, U+0000과 짝 없는 서로게이트는 금지. */
function questionTextOk(value: unknown): value is string {
	const text = textOf(value);
	return text !== '' && !text.includes('\0') && !/\p{Surrogate}/u.test(text) && [...text].length <= 200;
}
/** 오프셋 있는 ISO 8601(계약 reveal_at 형식). 아니면 NaN */
const offsetTime = (v: unknown) =>
	typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 질문 행 모두(지운 질문 포함), position 순 */
const rowsOf = (s: Owned) => [...s.questions, ...s.deleted].sort((a, b) => a.position - b.position);
/** 행 순서대로 position 1..N을 다시 매기고, 응답 목록(지운 질문 뺌)을 바꾼다(계약 #295 position 불변식) */
function commitRows(s: Owned, rows: OwnedQuestion[]): void {
	rows.forEach((x, i) => (x.position = i + 1));
	s.questions = rows.filter((x) => !s.deleted.includes(x));
}
/** 계약 #295 "구역 끝 자리": 대상을 뺀 공개 전 행(어느 상태든) 중 구역 순위 ≤ z인 마지막 행 뒤, 없으면 첫 공개 전 행 앞 */
function placeAtZoneEnd(s: Owned, target: OwnedQuestion, z: Zone): void {
	const others = rowsOf(s).filter((x) => x !== target);
	const before = others.filter((x) => x.answer_phase === 'before_reveal');
	const last = before.filter((x) => rank(x.zone) <= rank(z)).at(-1);
	const first = before[0];
	others.splice(last ? others.indexOf(last) + 1 : first ? others.indexOf(first) : 0, 0, target);
	commitRows(s, others);
}
/** 계약 #295 순서 바꾸기: 같은 구역의 보이는 공개 전 질문 목록에서 대상이 zoneIndex번째가 된다 */
function moveInZone(s: Owned, target: OwnedQuestion, zoneIndex: number): void {
	const list = visibleBefore(s).filter((x) => x.zone === target.zone);
	if (list.indexOf(target) === zoneIndex - 1) return;
	const rest = list.filter((x) => x !== target);
	const others = rowsOf(s).filter((x) => x !== target);
	const anchor = zoneIndex <= rest.length ? rest[zoneIndex - 1] : rest.at(-1);
	if (!anchor) return;
	others.splice(others.indexOf(anchor) + (zoneIndex <= rest.length ? 0 : 1), 0, target);
	commitRows(s, others);
}

function inviteOf(s: Owned) {
	return {
		invite_code: s.invite_code,
		title: s.title,
		theme: s.theme,
		object_type: 'tree' as const,
		reveal_at: s.reveal_at,
		stage: stageOf(s.reveal_at, s.past_season_at),
		questions: s.questions
			.filter((x) => !x.archived)
			.map(({ id, position, text, answer_phase, zone }) => ({
				id,
				position,
				// 공개(reveal_at) 전 공개일 질문 문장은 내려주지 않는다(계약 seasons InviteSeason, #137, #191)
				text: answer_phase === 'after_reveal' && !revealed(s) ? null : text,
				answer_phase,
				zone
			})),
		// 함께한 사람 수 = len(participants)(계약 answers)
		people_count: ownedPeople(s).length,
		owner_nickname: state.nickname,
		closed: s.closed
	};
}

/** 질문 비교 키(계약 Q5-17): 공백·문장부호(P·Z 분류)를 지운 글 */
const textKey = (v: string) => [...v].filter((c) => !/\s|[\p{P}\p{Z}]/u.test(c)).join('');
/** 보이는 질문 중 같은 글이 있나(보관한 질문과는 비교하지 않는다) */
const duplicated = (s: Owned, text: string, except?: OwnedQuestion) =>
	s.questions.some((y) => y !== except && !y.archived && textKey(y.text) === textKey(text));
/** 보관·지우기 막힘(계약 #280): 공개일 질문 → reveal_question, 마지막 공개 전 질문 → last_question */
function removalRefused(s: Owned, x: OwnedQuestion): Response | null {
	if (x.answer_phase === 'after_reveal') return err(409, 'reveal_question');
	if (!x.archived && visibleBefore(s).length <= 1) return err(409, 'last_question');
	return null;
}

/** GET /season-options(계약 seasons 표, #295 세트 질문 {text, zone}) */
const SEASON_OPTIONS = {
	question_sets: [
		{
			key: 'year_end',
			available: true,
			questions: [
				{ text: '올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?', zone: 'past' },
				{ text: '작년의 나라면 안 했을 일, 올해 해 본 것은?', zone: 'past' },
				{ text: '올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?', zone: 'past' },
				{ text: '함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?', zone: 'past' },
				{ text: '우리가 함께했던 시간 중 가장 좋았던 것은?', zone: 'past' },
				{ text: '요즘 하루 중 기다려지는 일이 있나요?', zone: 'present' },
				{ text: '1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?', zone: 'present' },
				{ text: '올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?', zone: 'present' },
				{ text: '내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?', zone: 'future' },
				{ text: '내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?', zone: 'future' },
				{ text: '내년에 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!', zone: 'future' },
				{ text: '내년 목표는?', zone: 'future' }
			],
			reveal_question: '지금 이 답들을 읽는 기분은?'
		},
		{ key: 'n_day_challenge', available: false, questions: [], reveal_question: null },
		{
			key: 'relationship',
			available: true,
			questions: [
				{ text: '누군가와 함께라서 더 맛있던 음식은?', zone: 'past' },
				{ text: '최근 누군가의 이야기에서 배운 것은?', zone: 'past' },
				{ text: '누군가에게 고마웠던 작은 일은?', zone: 'past' },
				{ text: '요즘 누군가와 자주 나누는 이야기는?', zone: 'present' },
				{ text: '사람들이 나를 떠올릴 때 같이 떠오를 물건은?', zone: 'present' },
				{ text: '곁에 있는 사람과 같이 가 보고 싶은 곳은?', zone: 'future' }
			],
			reveal_question: '이 답들을 읽고 새로 알게 된 것은?'
		},
		{ key: 'custom', available: true, questions: [], reveal_question: '지금 이 답들을 읽는 기분은?' }
	],
	default_reveal_time: '19:00',
	time_zone: 'Asia/Seoul'
};

const ownerHandlers = [
	http.get(apiUrl('/season-options'), () => HttpResponse.json(SEASON_OPTIONS)),
	// 내가 답한 시즌(J01N-*, #260): 코드로 열리고 요약에 내 답이 있다
	http.get(apiUrl('/invites/:code'), ({ params }) => {
		const j = myJoinedByCode(String(params.code));
		return j ? HttpResponse.json({ season: joinedInvite(j) }) : undefined;
	}),
	http.get(apiUrl('/invites/:code/summary'), ({ params }) => {
		const j = myJoinedByCode(String(params.code));
		if (!j) return undefined;
		if (!state.loggedIn) return unauthorized();
		if (j.privateOnly) {
			return HttpResponse.json({ season: joinedInvite(j), viewer: { is_owner: false, is_participant: false, reveal_seen: false }, summary: null });
		}
		const mine = joinedAnswers(j).filter((a) => a.is_mine);
		const key = normalize(j.invite_code)!;
		const people = [{ nickname: state.nickname ?? '나', icon: mineIcon(), is_me: true }, ...OTHERS.map((a) => ({ nickname: a.author_nickname, icon: a.author_icon, is_me: false }))];
		return HttpResponse.json({
			season: joinedInvite(j),
			viewer: { is_owner: false, is_participant: true, reveal_seen: key in state.revealSeen },
			summary: {
				questions: QUESTIONS.map((x) => ({ question_id: x.id, has_mine: mine.some((a) => a.question_id === x.id) })),
				participants: people,
				has_new_answers: false
			}
		});
	}),
	http.post(apiUrl('/invites/:code/reveal-seen'), ({ params }) => {
		const j = myJoinedByCode(String(params.code));
		if (!j) return undefined;
		if (!state.loggedIn) return unauthorized();
		if (j.privateOnly) return err(403, 'not_participant');
		return revealSeen(normalize(j.invite_code)!, joinedRevealed(j));
	}),
	// 내 링크 시즌은 초대 코드로도 열린다. 혼자 시즌은 404. 모르는 코드는 아래 초대 핸들러로 넘긴다
	http.get(apiUrl('/invites/:code'), ({ params }) => {
		const s = byCode(String(params.code));
		if (!s) return undefined;
		return s.visibility === 'link' ? HttpResponse.json({ season: inviteOf(s) }) : err(404, 'not_found');
	}),
	http.get(apiUrl('/invites/:code/summary'), ({ params }) => {
		const s = byCode(String(params.code));
		if (!s) return undefined;
		if (!state.loggedIn) return unauthorized();
		// 혼자 시즌도 주인에게는 열린다(계약 seasons "혼자 시즌의 초대 코드 경로"). 로그인한 누구나 모의 시즌의 주인이다
		return HttpResponse.json({
			season: inviteOf(s),
			viewer: { is_owner: true, is_participant: false, reveal_seen: codeKey(s.invite_code)! in state.revealSeen },
			summary: {
				// 보이는 질문만(계약 answers #280)
				questions: s.questions
					.filter((x) => !x.archived)
					.map((x) => ({
						question_id: x.id,
						has_mine: false
					})),
				participants: ownedPeople(s)
			}
		});
	}),
	http.get(apiUrl('/seasons'), () => {
		if (!state.loggedIn) return unauthorized();
		return HttpResponse.json({
			seasons: [
				...seasonsOfMine().map((s) => ({
					...view(s),
					is_owner: true,
					stage: stageOf(s.reveal_at, s.past_season_at)
				})),
				...joinedSeasons()
			],
			next_cursor: null
		});
	}),
	http.post(apiUrl('/seasons'), async ({ request }) => {
		if (!state.loggedIn) return unauthorized();
		const b = await body(request);
		const title = textOf(b.title);
		if (title.length < 1 || [...title].length > 40) return err(400, 'invalid_title');
		if (title === '하루끝') return err(429, 'too_many_requests', { 'Retry-After': '7200' });
		if (title === '실패' && !createFailedOnce) {
			createFailedOnce = true;
			return err(503, 'unavailable');
		}
		// 문자열 항목은 공개 전·구역 오늘. 객체는 answer_phase 없으면 공개 전, zone이 없거나 null이면 오늘(계약 #295)
		const items = (Array.isArray(b.questions) ? (b.questions as unknown[]) : []).map((x) =>
			typeof x === 'string'
				? { text: x, answer_phase: 'before_reveal', zone: 'present' }
				: isObject(x)
					? { text: x.text, answer_phase: 'answer_phase' in x ? x.answer_phase : 'before_reveal', zone: x.zone ?? 'present' }
					: null
		);
		const before = items.filter((x) => x?.answer_phase === 'before_reveal');
		let lastRank = -1;
		for (const x of items) {
			if (!x || (x.answer_phase !== 'before_reveal' && x.answer_phase !== 'after_reveal')) return err(400, 'invalid_questions');
			if (!questionTextOk(x.text)) return err(400, 'invalid_questions');
			if (x.answer_phase === 'before_reveal') {
				// 구역 값이 아니거나 구역 순위가 줄면 invalid_questions(서버는 다시 늘어놓지 않는다)
				if (!isZone(x.zone) || rank(x.zone) < lastRank) return err(400, 'invalid_questions');
				lastRank = rank(x.zone);
			}
		}
		const revealCount = items.length - before.length;
		if (before.length < 1 || before.length > 30 || revealCount > 3) return err(400, 'invalid_questions');
		if (b.visibility != null && b.visibility !== 'private' && b.visibility !== 'link') {
			return err(400, 'invalid_visibility');
		}
		if (b.question_set != null && !(typeof b.question_set === 'string' && ['year_end', 'relationship', 'custom'].includes(b.question_set))) {
			return err(400, 'invalid_question_set');
		}
		const reveal = Date.parse(textOf(b.reveal_at));
		if (!(reveal > Date.now() && reveal <= Date.now() + 365 * DAY)) return err(400, 'invalid_reveal_at');
		// 질문 추가 마감(#737): 키가 없거나 null이면 정하지 않음. 문자열이면 지금 < 값 <= 공개 시각
		let deadline: string | null = null;
		if (b.contribute_closes_at != null) {
			const d = offsetTime(b.contribute_closes_at);
			if (!(d > Date.now() && d <= reveal)) return err(400, 'invalid_contribute_closes_at');
			deadline = d === reveal ? null : new Date(d).toISOString();
		}
		created += 1;
		const s = owned(`N3W0-${String(created).padStart(4, '0')}`, {
			title,
			revealIn: reveal - Date.now(),
			revealAt: reveal
		});
		s.visibility = b.visibility === 'private' ? 'private' : 'link';
		s.contribute_deadline = deadline;
		s.theme = textOf(b.theme) || null;
		s.question_set = b.question_set === 'year_end' || b.question_set === 'relationship' ? b.question_set : 'custom';
		s.questions = items
			.map((x) => q(textOf(x?.text), x?.answer_phase === 'after_reveal' ? null : (x?.zone as Zone)))
			.map((x, i) => ({ ...x, position: i + 1 }));
		seasonsOfMine().unshift(s);
		return ok(s, 201);
	}),
	http.get(apiUrl('/seasons/:id'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		return s ? ok(s) : err(404, 'not_found');
	}),
	// 공개일 바꾸기(계약 #172, #280 3a). 순서: 401 → 404 → 409 season_revealed → 409 season_closed → 400 invalid_body → 400 invalid_reveal_at
	http.put(apiUrl('/seasons/:id/reveal-at'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (revealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		const b = await body(request);
		const at = offsetTime(b.reveal_at);
		if (!(at >= Date.now() + 3_600_000 && at <= Date.now() + 365 * DAY)) return err(400, 'invalid_reveal_at');
		// 전환일은 주인이 정한 간격을 유지한다(flows Q6-10)
		const gap = Date.parse(s.past_season_at) - Date.parse(s.reveal_at);
		s.reveal_at = new Date(at).toISOString();
		s.past_season_at = new Date(at + gap).toISOString();
		return ok(s);
	}),
	// 질문 추가 마감 바꾸기(계약 #737). 순서: 401 → 404 → 409 season_revealed → 409 season_closed → 400 invalid_body
	// → 400 invalid_contribute_closes_at(키 없음·형식·지금 < 값 <= 공개 시각). null은 공개될 때까지. 공개 시각과 같은 값은 null로 저장한다
	http.put(apiUrl('/seasons/:id/contribute-closes-at'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (revealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		let raw: unknown;
		try {
			raw = await request.json();
		} catch {
			return err(400, 'invalid_body');
		}
		if (!isObject(raw)) return err(400, 'invalid_body');
		const v = raw.contribute_closes_at;
		if (v === null) {
			s.contribute_deadline = null;
			return ok(s);
		}
		const at = offsetTime(v);
		if (!(at > Date.now() && at <= Date.parse(s.reveal_at))) return err(400, 'invalid_contribute_closes_at');
		s.contribute_deadline = at === Date.parse(s.reveal_at) ? null : new Date(at).toISOString();
		return ok(s);
	}),
	// "누가" 바꾸기(계약 #172). 순서: 401 → 404 → 409 season_revealed → 400 invalid_body → 400 invalid_visibility → 409 others_answered
	http.put(apiUrl('/seasons/:id/visibility'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (revealed(s)) return err(409, 'season_revealed');
		const b = await body(request);
		if (!('visibility' in b)) return err(400, 'invalid_body');
		if (b.visibility !== 'private' && b.visibility !== 'link') return err(400, 'invalid_visibility');
		if (b.visibility === 'private' && s.invite_code === 'M1NE-FFFF' && deleteRaceOnce) {
			deleteRaceOnce = false;
			return err(409, 'others_answered');
		}
		if (b.visibility === 'private' && s.others_answered) return err(409, 'others_answered');
		s.visibility = b.visibility;
		return ok(s);
	}),
	// 시즌 이름 고치기(계약 #280). 순서: 401 → 404 → 409 season_past → 400 invalid_body → 400 invalid_title. 다른 키는 무시한다
	http.patch(apiUrl('/seasons/:id'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (isPast(s)) return err(409, 'season_past');
		const b = await body(request);
		const t = typeof b.title === 'string' ? b.title.trim() : '';
		if (t.length < 1 || [...t].length > 40) return err(400, 'invalid_title');
		s.title = t;
		return ok(s);
	}),
	// 지난 시즌 전환 시각 바꾸기(계약 #330). 순서: 401 → 404 → 409 season_past → 400 invalid_body
	// → 400 invalid_past_season_at(형식, 공개일 + 1일 ~ + 90일, 지금 + 1시간 이후). 공개 전·후·닫힌 시즌 모두 받는다
	http.put(apiUrl('/seasons/:id/past-season-at'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (isPast(s)) return err(409, 'season_past');
		const b = await body(request);
		const at = offsetTime(b.past_season_at);
		const reveal = Date.parse(s.reveal_at);
		if (Number.isNaN(at) || at < reveal + DAY || at > reveal + 90 * DAY || at < Date.now() + 3_600_000) {
			return err(400, 'invalid_past_season_at');
		}
		s.past_season_at = new Date(at).toISOString();
		return ok(s);
	}),
	// 질문 더하기(계약 #280·#295). 순서: 401 → 404 → 409 season_revealed → 409 season_closed → 400 invalid_question_text
	// → 400 invalid_zone → 409 duplicate_question → 409 too_many_questions(보이는 공개 전 30개, 행 200개). 그 구역의 끝 자리
	http.post(apiUrl('/seasons/:id/questions'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (revealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		const b = await body(request);
		if (!questionTextOk(b.text)) return err(400, 'invalid_question_text');
		const zone = b.zone ?? 'present';
		if (!isZone(zone)) return err(400, 'invalid_zone');
		const text = b.text.trim();
		if (duplicated(s, text)) return err(409, 'duplicate_question');
		if (visibleBefore(s).length >= 30 || rowsOf(s).length >= 200) return err(409, 'too_many_questions');
		placeAtZoneEnd(s, q(text, zone), zone);
		return ok(s, 201);
	}),
	// 질문 고치기·보관·다시 보이기·구역 바꾸기·순서 바꾸기(계약 #280·#295).
	// 키 묶음은 {text}, {archived}, {zone}, {text, zone}, {zone_index} 중 하나(아니면 400 invalid_body)
	http.patch(apiUrl('/seasons/:id/questions/:qid'), async ({ params, request }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		const x = s?.questions.find((y) => y.id === params.qid);
		if (!s || !x) return err(404, 'not_found');
		const b = await body(request);
		const keys = ['archived', 'text', 'zone', 'zone_index'].filter((k) => k in b).join(',');
		if (!['text', 'archived', 'zone', 'text,zone', 'zone_index'].includes(keys)) return err(400, 'invalid_body');
		if (keys === 'archived') {
			if (typeof b.archived !== 'boolean') return err(400, 'invalid_body');
			if (b.archived) {
				if (x.archived) return ok(s);
				const refused = removalRefused(s, x);
				if (refused) return refused;
				x.archived = true;
				return ok(s);
			}
			if (!x.archived) return ok(s);
			if (isPast(s)) return err(409, 'season_past');
			if (s.closed) return err(409, 'season_closed');
			if (x.answer_phase === 'before_reveal' && visibleBefore(s).length >= 30) return err(409, 'too_many_questions');
			x.archived = false;
			return ok(s);
		}
		if (revealed(s)) return err(409, 'season_revealed');
		if (s.closed) return err(409, 'season_closed');
		const hasText = 'text' in b;
		if (keys === 'text') {
			if (x.archived || x.has_answers) return err(409, 'question_locked');
			if (!questionTextOk(b.text)) return err(400, 'invalid_question_text');
			if (duplicated(s, b.text.trim(), x)) return err(409, 'duplicate_question');
			x.text = b.text.trim();
			return ok(s);
		}
		if (x.answer_phase === 'after_reveal') return err(409, 'reveal_question');
		if (x.archived) return err(409, 'question_locked');
		if (keys === 'zone_index') {
			const n = visibleBefore(s).filter((y) => y.zone === x.zone).length;
			const zi = b.zone_index;
			if (typeof zi !== 'number' || !Number.isInteger(zi) || zi < 1 || zi > n) return err(400, 'invalid_zone_index');
			moveInZone(s, x, zi);
			return ok(s);
		}
		// {zone}: 답이 달린 질문도 된다(Q-295c B). {text, zone}: 글이 잠긴 질문이면 question_locked(Q5-4)
		if (hasText && x.has_answers) return err(409, 'question_locked');
		if (hasText && !questionTextOk(b.text)) return err(400, 'invalid_question_text');
		if (!isZone(b.zone)) return err(400, 'invalid_zone');
		if (hasText && duplicated(s, String(b.text).trim(), x)) return err(409, 'duplicate_question');
		if (hasText) x.text = String(b.text).trim();
		if (b.zone !== x.zone) {
			x.zone = b.zone;
			placeAtZoneEnd(s, x, b.zone);
		}
		return ok(s);
	}),
	// 질문 지우기(계약 #280): 200 {season}. 순서: 409 reveal_question → 409 last_question(보관한 질문은 제외)
	http.delete(apiUrl('/seasons/:id/questions/:qid'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		const x = s?.questions.find((y) => y.id === params.qid);
		if (!s || !x) return err(404, 'not_found');
		const refused = removalRefused(s, x);
		if (refused) return refused;
		// 지운 질문은 응답에서 빠지지만 행과 position은 남는다(계약 #280, #295 position 불변식)
		s.deleted.push(x);
		s.questions.splice(s.questions.indexOf(x), 1);
		return ok(s);
	}),
	http.post(apiUrl('/seasons/:id/close'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (isPast(s)) return err(409, 'season_past');
		s.closed = true;
		return ok(s);
	}),
	http.post(apiUrl('/seasons/:id/reopen'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (!s.closed) return ok(s);
		if (revealed(s)) return err(409, 'season_revealed');
		s.closed = false;
		return ok(s);
	}),
	http.delete(apiUrl('/seasons/:id'), ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const s = byId(params.id);
		if (!s) return err(404, 'not_found');
		if (s.invite_code === 'M1NE-FFFF' && deleteRaceOnce) {
			deleteRaceOnce = false;
			s.others_answered = true;
			return err(409, 'others_answered');
		}
		if (s.others_answered) return err(409, 'others_answered');
		seasonsOfMine().splice(seasonsOfMine().indexOf(s), 1);
		return new HttpResponse(null, { status: 204 });
	})
];

/** 계정 삭제 미리 보기(mocks/account.ts): 남의 답이 없는 내 시즌은 함께 지워지고, 있으면 주인 없이 남는다 */
export function ownedForDelete(): {
	toDelete: { id: string; title: string }[];
	toKeep: { id: string; title: string }[];
} {
	const all = seasonsOfMine();
	return {
		toDelete: all.filter((s) => !s.others_answered).map(({ id, title }) => ({ id, title })),
		toKeep: all.filter((s) => s.others_answered).map(({ id, title }) => ({ id, title }))
	};
}

/** 계정을 지웠다: 남의 답이 없는 내 시즌을 지우고, 남은 시즌은 주인 없이(모의에서는 목록에서 뺀다) */
export function forgetOwnedSeasons(): void {
	ownedSeasons = [];
}

const inviteHandlers = [
	http.get(apiUrl('/invites/:code'), async ({ params }) => {
		const gate = await seasonGate(String(params.code));
		return gate ?? HttpResponse.json({ season: season() });
	}),
	http.get(apiUrl('/invites/:code/summary'), async ({ params }) => {
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(String(params.code));
		if (gate) return gate;
		const summary = participant()
			? {
					questions: QUESTIONS.map((q) => ({
						question_id: q.id,
						has_mine: state.mine.some((a) => a.question_id === q.id),
						...contributeFields(q.id)
					})),
					participants: people(),
					// #168 임시 이름(features/answer pending-wire.ts). 처음 들어오면 false(#179 QA 권고 1).
					// 새로고침하면 메모리 상태가 처음으로 돌아간다
					has_new_answers: newAnswersSince(state.lastSummaryAt)
				}
			: null;
		if (summary) state.lastSummaryAt = Date.now();
		return HttpResponse.json({
			season: season(),
			viewer: { is_owner: false, is_participant: participant(), reveal_seen: SEASON_CODE in state.revealSeen, ...contributeViewer() },
			summary
		});
	}),
	// 연출 본 기록(계약 answers): 401 → 404 → 공개 전 409 not_revealed → 볼 수 없음 403 not_participant → 201 / 200(같은 값)
	http.post(apiUrl('/invites/:code/reveal-seen'), async ({ params }) => {
		const raw = String(params.code);
		const s = byCode(raw);
		if (s) {
			if (!state.loggedIn) return unauthorized();
			if (s.visibility !== 'link') return err(404, 'not_found');
			return revealSeen(codeKey(raw)!, revealed(s));
		}
		if (!state.loggedIn) return unauthorized();
		const gate = await seasonGate(raw);
		if (gate) return gate;
		// 모의 초대 시즌은 늘 공개 전이다(공개 판단이 볼 수 있는지보다 먼저)
		return revealSeen(SEASON_CODE, false, participant());
	})
];

/** 다녀간 뒤 새 답이 있음(모의): 처음은 false, 앞 요약에서 60초가 지났으면 true */
const NEW_ANSWERS_AFTER_MS = 60_000;
function newAnswersSince(last: number | null): boolean {
	return last !== null && Date.now() - last >= NEW_ANSWERS_AFTER_MS;
}

function revealSeen(key: string, isRevealed: boolean, canView = true): Response {
	if (!isRevealed) return err(409, 'not_revealed');
	if (!canView) return err(403, 'not_participant');
	const at = state.revealSeen[key];
	if (at !== undefined) return HttpResponse.json({ reveal_seen_at: at });
	const now = new Date().toISOString();
	state.revealSeen[key] = now;
	return HttpResponse.json({ reveal_seen_at: now }, { status: 201 });
}

export const seasonHandlers = [...ownerHandlers, ...inviteHandlers];
