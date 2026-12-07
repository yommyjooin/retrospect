// 인수 테스트가 기대하는 장면 엔진의 공개 모양(web-client-scene.md 1-3, 2절).
// 명세가 이름을 정하지 않은 것은 여기서 정하고 README.md "구현이 맞춰야 할 공개 이름"에 적었다.
// 구현 모듈은 load.ts가 불러와 이 타입으로 본다. 실제 export가 이 타입과 맞는지는 public-api.test.ts가 타입으로 확인한다.

/** 색 테마. 용어집의 "테마"(`Season.theme`, 주제 글)와 다르므로 `colorTheme`이라 부른다(web-client-ui.md 1-3). */
export type SceneColorTheme = 'night' | 'fir';

/** 단계. 값은 용어집 `answer_phase`와 같은 말을 쓴다. */
export type ScenePhase = 'before_reveal' | 'after_reveal';

/**
 * 테스트가 만드는 사람 하나. 실제 `ScenePerson`(web-client-scene.md 1-3: `{ seat, icon?, nickname?, isMe, state }`)에
 * 들어가야 한다. `icon`은 사람 아이콘(3절) 몫이라 테스트가 넣지 않는다. `state` 값 목록은 구현이 정하되 'waiting'
 * (공개 전 눈길에서 기다리는 사람)을 포함한다.
 */
export type ScenePerson = {
	/** 사람 자리 0–9 (10자리 고정) */
	seat: number;
	nickname?: string;
	isMe: boolean;
	state: 'waiting';
};

export type SceneInput = {
	people: ScenePerson[];
	colorTheme: SceneColorTheme;
	phase: ScenePhase;
};

/** 장면 상자 크기(CSS px)와 devicePixelRatio. 높이는 2-1 배율 식의 "높이"다. */
export type ScreenSize = { width: number; height: number; dpr: number };

/** 2-1: S(CSS px/칸), D = round(S × dpr)(기기 px/칸), cell = D / dpr(CSS 칸 크기). */
export type Scale = { S: number; D: number; cell: number };

/** 장면 구도(sceneGeom). 좌표는 장면 상자 왼쪽 위가 (0, 0)인 CSS px. */
export type SceneGeom = ScreenSize &
	Scale & {
		/** 캔버스 0행의 y(2-2 세로 자리 T) */
		top: number;
		/** 캔버스 0열의 x. 칸 x=65가 장면 가운데에 온다(2-2 가로) */
		left: number;
		/** 장면 왼쪽 끝에 보이는 칸(소수 가능) = −left / cell */
		visibleLeft: number;
		/** 캔버스 기기 픽셀 크기 = 장면 상자 CSS 크기 × dpr (2-5 3) */
		pixelWidth: number;
		pixelHeight: number;
	};

/** layout이 돌려주는 누르는 곳(칸 단위, 2-4) */
export type CellRect = { id: string; x: number; y: number; w: number; h: number; label: string };

/** CSS px로 바꾼 누르는 곳(장면 상자 기준) */
export type CssBox = {
	id: string;
	label: string;
	left: number;
	top: number;
	width: number;
	height: number;
};

export type LayoutApi = {
	pickScale: (size: ScreenSize) => Scale;
	sceneGeom: (size: ScreenSize) => SceneGeom;
	toCssBox: (rect: CellRect, geom: SceneGeom) => CssBox;
	sceneHitBoxes: (input: SceneInput, geom: SceneGeom) => CssBox[];
	/**
	 * 공개 전 자리 0–9의 그림 왼쪽 위 칸 `[x, y]`(x는 칸으로 반올림, 그림 7×11칸). 0–9가 아니면 null.
	 * 사람이 있는지와 상관없이 W(geom)로만 정한다(proto-yard.md "좁은 화면 자리 배치" 2, 8 "그림 칸", 이슈 #95).
	 */
	waitingSeatCell: (seat: number, geom: SceneGeom) => readonly [number, number] | null;
};

export type DrawOptions = {
	/** 움직임 줄이기(1-4). true면 마지막 장면만, 반짝임 없음 */
	reducedMotion: boolean;
	/** 장면을 띄운 뒤 지난 ms */
	time: number;
};

export type DrawApi = {
	/** ctx.canvas는 geom.pixelWidth × geom.pixelHeight다. 장면 상자 전체(하늘 띠·캔버스 그림·아래 눈 바닥)를 그린다. */
	drawScene: (
		ctx: CanvasRenderingContext2D,
		input: SceneInput,
		geom: SceneGeom,
		opts: DrawOptions
	) => void;
};

export type MediaQueryLike = {
	readonly matches: boolean;
	readonly media: string;
	addEventListener(type: 'change', listener: () => void): void;
	removeEventListener(type: 'change', listener: () => void): void;
};

export type MatchMedia = (query: string) => MediaQueryLike;

export type MotionApi = {
	prefersReducedMotion: (matchMedia: MatchMedia) => boolean;
};

export type PaletteApi = {
	/** 하늘 띠 #0C1230 (2-2) */
	SKY: string;
	/** 캔버스 아래 눈밭 #ECEEFB (proto-yard.md 공개일 연출 구도) */
	SNOW: string;
	/** 트리 그림에 쓰는 색 모두(공개 전·공개 후). 덮개 맞춤 검사(2-5 3)가 쓴다 */
	TREE_COLORS: readonly string[];
	/** 색 테마 → tokens.css 클래스 이름 */
	THEME_CLASS: Readonly<Record<SceneColorTheme, string>>;
};

export type ResizeEntryLike = {
	target: unknown;
	contentRect: { width: number; height: number };
	contentBoxSize: readonly { inlineSize: number; blockSize: number }[];
	borderBoxSize: readonly { inlineSize: number; blockSize: number }[];
};

export type ResizeObserverLike = {
	observe(target: unknown): void;
	unobserve(target: unknown): void;
	disconnect(): void;
};

export type WatchEnv = {
	ResizeObserver: new (cb: (entries: ResizeEntryLike[]) => void) => ResizeObserverLike;
	requestAnimationFrame(cb: (time: number) => void): number;
	cancelAnimationFrame(id: number): void;
	matchMedia: MatchMedia;
	devicePixelRatio(): number;
};

/** 장면 상자. 크기는 clientWidth/clientHeight와 getBoundingClientRect가 같은 값을 준다. */
export type SceneBoxLike = {
	readonly clientWidth: number;
	readonly clientHeight: number;
	getBoundingClientRect(): { width: number; height: number; left: number; top: number };
};

export type WatchApi = {
	/** 2-3: 크기·dpr이 바뀌면 다음 프레임에 새 구도를 onGeom으로 준다. 돌려준 함수는 멈춘다. */
	watchSceneSize: (
		box: SceneBoxLike,
		onGeom: (geom: SceneGeom) => void,
		env: WatchEnv
	) => () => void;
};
