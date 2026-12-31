// 플랫폼 어댑터 인터페이스(web-client.md 5절). 웹·앱 두 구현이 같은 인터페이스를 만족한다.
// 화면 코드는 플랫폼을 모른다. 이 폴더 밖에서 localStorage·navigator.share·@capacitor/*를 쓰지 않는다(lint).

/** 세션 전달 방식(web-client-auth.md 4절). lib/api의 SessionTransport와 같은 모양이다. */
export interface SessionAdapter {
	/** 웹 'include'(API 쿠키, D-1), 앱 'omit'(Bearer, D-2). */
	readonly credentials: 'include' | 'omit';
	/** `X-Client` 헤더 값. 웹 'web'(모든 요청, 계약 auth "웹 세션"), 앱 null(붙이지 않는다). */
	readonly client: 'web' | null;
	/** 앱만 `Bearer <token>`. 웹은 늘 null이다. 웹은 토큰을 읽지도 저장하지도 않는다. */
	authorization(): Promise<string | null>;
	/** 로그인·로그아웃을 다른 탭에 알린다(웹 BroadcastChannel, web-client-auth.md 2-4). */
	notify(change: SessionChange): void;
	/** 다른 탭의 알림을 받는다. 돌려준 함수를 부르면 그만 받는다. */
	onChange(listener: (change: SessionChange) => void): () => void;
}
export type SessionChange = 'login' | 'logout';

// --- 기기 저장(web-client.md 3-1). 서버 데이터·토큰·번호는 넣지 않는다 ---

/** 쓰던 글(web-client-parts.md 2-2). 키: draft:{초대 코드}:{questionId}. */
export interface Draft {
	readonly v: 1;
	readonly body: string;
	readonly updatedAt: string;
	readonly ownerUserId: string | null;
	readonly baseAnswerId: string | null;
	/** 불러온 고치기의 고치던 글(#458 03 "바꿔 남기기 확인 시트"): 새로고침 뒤에도 남기기가 확인 시트를 거친다. 탭을 닫으면 그 글과 함께 지운다 */
	readonly loaded?: boolean;
}
/** 사람 아이콘 9개 값(계약 answers "사람 아이콘"). platform은 api를 모르므로 같은 모양을 여기 둔다. */
export interface IconDraftIcon {
	readonly skin: number;
	readonly hair_style: number;
	readonly hair_color: number;
	readonly headwear: number;
	readonly headwear_color: number;
	readonly accessory: number;
	readonly accessory_color: number;
	readonly outfit_color: number;
	readonly scarf_color: number;
}
/**
 * 닉네임 짓기 중 얼굴(web-client-scene.md 3-4, 대표 12-06 12차): 서버가 준 후보 묶음과 지금 커서.
 * 값은 서버 값 그대로다(웹이 만든 값이 아니다). 번호·토큰은 넣지 않는다. ownerUserId가 다르면 쓰지 않는다.
 */
export interface IconDraft {
	readonly v: 1;
	readonly candidates: readonly IconDraftIcon[];
	readonly index: number;
	readonly ownerUserId: string;
}
/** 첫 진입 안내 봄 같은 표시(web-client.md 3-5). */
export interface SeenFlag {
	readonly v: 1;
	readonly seenAt: string;
}

export type DraftKey = `draft:${string}:${string}`;
export type SeenKey = `seen:${string}`;
export type IconDraftKey = 'iconDraft';
/** 이 브라우저에서 로그인한 적이 있다는 표시(#120, flows landing-120.md "로그인 표시"). 값은 참뿐이다. 로그인의 증거로 쓰지 않는다 */
export type LoginMarkKey = 'hasLoggedIn';
export type StorageKey = DraftKey | SeenKey | IconDraftKey | LoginMarkKey;

/** 키 모양이 값 타입을 정한다. 다른 키·값은 타입 검사에서 막힌다. */
export type StorageValue<K extends StorageKey> = K extends DraftKey
	? Draft
	: K extends SeenKey
		? SeenFlag
		: K extends IconDraftKey
			? IconDraft
			: K extends LoginMarkKey
				? true
				: never;

export interface StorageAdapter {
	get<K extends StorageKey>(key: K): Promise<StorageValue<K> | null>;
	set<K extends StorageKey>(key: K, value: StorageValue<K>): Promise<void>;
	remove(key: StorageKey): Promise<void>;
	/** 접두어로 키 목록(예: 'draft:'). 로그아웃 때 draft:*를 지우는 데 쓴다. */
	keys(prefix: 'draft:' | 'seen:'): Promise<StorageKey[]>;
}

// --- 탭 저장(이 탭에서만, 탭을 닫으면 사라짐). 카카오에 다녀오는 동안의 돌아갈 곳만 둔다 ---

/**
 * 카카오에 다녀오는 동안의 돌아갈 곳(flows 4절 카카오 "떠나기 전 저장", 12절 "카카오 계정의 다시 확인").
 * 로그인을 연 동작·대상(초대 코드·질문 id)과 시작한 곳 경로만 둔다.
 * state·인가 코드·카카오 토큰·휴대폰 번호·글 본문은 넣지 않는다(state는 서버가 쿠키로 묶는다, 쓰던 글은 기기 저장에 이미 있다).
 */
export interface KakaoReturn {
	readonly v: 1;
	/** hang: 글쓰기 "남기기", login: 그냥 로그인, create: 시즌 만들기(웹 첫 주소), account_delete: 계정 삭제 다시 확인 */
	readonly action: 'hang' | 'login' | 'create' | 'account_delete';
	/** 시작한 곳 경로(같은 출처, '/'로 시작, 쿼리·조각 없음) */
	readonly from: string;
	/** hang만: 초대 코드(XXXX-XXXX) */
	readonly code?: string;
	/** hang만: 질문 id */
	readonly questionId?: string;
	/** account_delete만: 서버에 보내기 직전 true. 새로고침·다시 열기에 다시 보내지 않는다(flows 12절) */
	readonly sent?: boolean;
	/**
	 * account_delete만(#755): 카카오로 떠나기 전 화면을 연 계정 id. 돌아와 이 값으로 묶어 `X-Account`에 싣는다.
	 * 페이지가 새로 열려 앱이 앞 계정을 잊기 때문이다. 서버에 보내기 직전에 지운다
	 */
	readonly account?: string;
}
export type TabStorageKey = 'kakaoReturn';

export interface TabStorageAdapter {
	get(key: TabStorageKey): Promise<KakaoReturn | null>;
	set(key: TabStorageKey, value: KakaoReturn): Promise<void>;
	remove(key: TabStorageKey): Promise<void>;
}

export interface ShareInput {
	readonly text?: string;
	readonly url: string;
}
/** 'copied': 공유 시트가 없어 주소를 복사했다(토스트는 화면이 띄운다). */
export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

export interface ShareAdapter {
	share(input: ShareInput): Promise<ShareResult>;
	saveImage(image: Blob, name: string): Promise<ShareResult | 'downloaded'>;
}

export interface HapticsAdapter {
	/** 짧은 진동 한 번. 움직임 줄이기면 아무것도 하지 않는다(11-18). */
	tick(): void;
}

export interface DeepLinkAdapter {
	/** 앱만: 열린 주소의 경로(/i/…)를 넘긴다. 웹은 주소가 곧 경로라 아무것도 하지 않는다. */
	onOpen(listener: (path: string) => void): () => void;
}

export interface BackButtonAdapter {
	/** 앱만: 안드로이드 뒤로 버튼. 웹은 브라우저 기록이 맡는다. */
	onPress(listener: () => void): () => void;
}

export interface LifecycleAdapter {
	/** 화면이 숨을 때(탭 닫기, 다른 앱, 백그라운드). 쓰던 글을 바로 저장하는 데 쓴다(web-client-parts.md 2-3). */
	onHide(listener: () => void): () => void;
}

export interface PlatformInfo {
	readonly native: boolean;
	readonly os: 'web' | 'ios' | 'android';
}

export interface Platform {
	readonly info: PlatformInfo;
	readonly session: SessionAdapter;
	readonly storage: StorageAdapter;
	/** 이 탭에서만(웹 sessionStorage). 키는 kakaoReturn 하나 */
	readonly tab: TabStorageAdapter;
	readonly share: ShareAdapter;
	readonly haptics: HapticsAdapter;
	readonly deepLinks: DeepLinkAdapter;
	readonly backButton: BackButtonAdapter;
	readonly lifecycle: LifecycleAdapter;
}
