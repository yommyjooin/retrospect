// 얼굴 바꾸기(#487) 인수 테스트의 가짜 API. 서버를 띄우지 않고 page.route로 계약 모양의 응답을 준다.
// 계약: docs/architecture/contracts/answers.md(커밋 4fa01cf) GET /me/profile의 icon_changeable, POST /me/icon-candidates(8개),
// PUT /me/icon(검사 순서 1–6, 응답 {icon, icon_changeable}, 오류 profile_required·invalid_body·invalid_icon·icon_change_unavailable·icon_taken).
// 더보기·닉네임 바꾸기·로그인은 ../nickname-change/fake-api.ts를 고치지 않고 그대로 쓴다. 그 위에 위 세 요청만 덮는다.
// MSW에 기대지 않는다: 운영과 같은 빌드(데모 경로만 켠 build-demo/)에서 브라우저의 실제 fetch를 가로챈다.
import type { Page } from "@playwright/test";
import { iconKey, parseIcon } from "../flow-01/fake-api";
import {
  installApi as installNicknameApi,
  type Call,
  type FakeApi as NicknameApi,
  type FakeApiOptions as NicknameOptions,
  type Icon,
  type Reply,
} from "../nickname-change/fake-api";

export { API_ORIGIN, ME, NOW } from "../nickname-change/fake-api";
export type { Call, Icon, Reply };

/**
 * 시험 아이콘. 모자·장신구는 없다(머리가 가려지지 않는다).
 * 화면 낭독 이름 앞부분("머리색 머리 모양 머리, 옷 색 옷")이 hair_color·hair_style·outfit_color로 정해진다.
 */
export function face(
  hairColor: number,
  hairStyle: number,
  outfit: number,
  skin = 0,
): Icon {
  return {
    skin,
    hair_style: hairStyle,
    hair_color: hairColor,
    headwear: 0,
    headwear_color: 0,
    accessory: 0,
    accessory_color: 0,
    outfit_color: outfit,
    scarf_color: 2,
  };
}

/** 지금 얼굴(바꾸기 전). 밤빛(1) 긴 머리, 초록(2) 옷. 머리색 1은 후보에 쓰지 않는다 */
export const OLD_ICON: Icon = face(1, 1, 2, 1);

/**
 * 후보 묶음 b(0부터)의 j번(0–7). 머리색은 1이 아니고(OLD_ICON과 낭독 이름이 겹치지 않는다),
 * 한 묶음 안과 앞뒤 묶음 사이에서 낭독 이름 앞부분이 서로 다르다.
 */
export function candidate(b: number, j: number): Icon {
  const colors = [6, 3, 7, 2, 4, 0, 5, 6];
  return face(colors[j] ?? 6, (b + (j === 7 ? 1 : 0)) % 4, (b * 3 + j) % 8, 2);
}
export const batch = (b: number): Icon[] =>
  Array.from({ length: 8 }, (_v, j) => candidate(b, j));

export interface FaceApiOptions extends NicknameOptions {
  /** 변경권 장수. 기본 1(계약: 새 계정 1장) */
  tickets?: number;
  /** 지금 얼굴. 기본 OLD_ICON(닉네임이 null이면 무시하고 null) */
  icon?: Icon;
  /** 후보 응답 묶음(차례로 쓴다, 다 쓰면 batch(n)). 기본 batch(0), batch(1), … */
  batches?: Icon[][];
}

/** 얼굴 바꾸기 쪽 상태와 덮어쓰기. 닉네임 쪽 가짜(nick)와 같은 요청 기록(nick.calls)을 쓴다 */
export class FaceApi {
  readonly nick: NicknameApi;
  tickets: number;
  /** 다른 계정이 쓰거나 잡아 둔 비교 키 */
  readonly takenKeys = new Set<string>();
  /** 실제로 준 후보 묶음(준 차례) */
  readonly served: Icon[][] = [];
  private readonly batches: Icon[][] | null;
  private readonly overrides = new Map<
    string,
    (call: Call) => Reply | undefined | Promise<Reply | undefined>
  >();

  constructor(nick: NicknameApi, o: FaceApiOptions) {
    this.nick = nick;
    this.tickets = o.tickets ?? 1;
    this.batches = o.batches ?? null;
    if (nick.nickname !== null) nick.icon = o.icon ?? OLD_ICON;
  }

  get icon(): Icon | null {
    return this.nick.icon;
  }

  get calls(): Call[] {
    return this.nick.calls;
  }

  callsTo(key: string): Call[] {
    return this.nick.callsTo(key);
  }

  /** 이 요청 뒤에 온 key 요청 수 */
  callsAfter(key: string, after: Call | undefined): number {
    if (!after) return 0;
    return this.callsTo(key).filter((c) => c.seq > after.seq).length;
  }

  /** PUT /me/icon 요청 본문의 icon들(보낸 차례) */
  sentIcons(): unknown[] {
    return this.callsTo("PUT /me/icon").map(
      (c) => (c.body as Record<string, unknown> | null)?.["icon"],
    );
  }

  /** "METHOD /path"를 덮는다. undefined를 돌려주면 기본(계약) 동작 */
  on(
    key: string,
    fn: (call: Call) => Reply | undefined | Promise<Reply | undefined>,
  ): this {
    this.overrides.set(key, fn);
    return this;
  }

  off(key: string): this {
    this.overrides.delete(key);
    return this;
  }

  /** 다른 계정이 이 얼굴을 막 가져갔다(그 뒤 이 얼굴로 저장하면 409 icon_taken) */
  takeByAnotherAccount(icon: Icon): void {
    this.takenKeys.add(iconKey(icon));
  }

  /** 다른 기기에서 이미 이 얼굴로 바꿨다(변경권 0, 이 기기의 화면은 모른다) */
  changeFromAnotherDevice(icon: Icon): void {
    this.nick.icon = icon;
    this.tickets = 0;
  }

  changeable(): boolean {
    return this.nick.nickname !== null && this.tickets >= 1;
  }

  profileBody(): Record<string, unknown> {
    return {
      nickname: this.nick.nickname,
      icon: this.nick.icon,
      nickname_changeable_at: this.nick.changeableAt(),
      icon_changeable: this.changeable(),
    };
  }

  private nextBatch(): Icon[] {
    const n = this.served.length;
    const list = this.batches ? (this.batches[n] ?? batch(n)) : batch(n);
    this.served.push(list);
    return list;
  }

  /** PUT /me/icon: 계약 answers 검사 순서 1–6 */
  putIcon(raw: unknown): Reply {
    if (this.nick.nickname === null || this.nick.icon === null)
      return { status: 409, body: { error: "profile_required" } }; // 1
    if (raw === null || typeof raw !== "object" || Array.isArray(raw))
      return { status: 400, body: { error: "invalid_body" } }; // 2
    const icon = parseIcon((raw as Record<string, unknown>)["icon"]);
    if (icon === null) return { status: 400, body: { error: "invalid_icon" } }; // 3
    if (iconKey(icon) === iconKey(this.nick.icon)) {
      return {
        status: 200,
        body: { icon: this.nick.icon, icon_changeable: this.changeable() },
      }; // 4 같은 얼굴: 바뀌는 것 없음
    }
    if (this.tickets < 1)
      return { status: 409, body: { error: "icon_change_unavailable" } }; // 5
    if (this.takenKeys.has(iconKey(icon)))
      return { status: 409, body: { error: "icon_taken" } }; // 6
    this.takenKeys.add(iconKey(this.nick.icon)); // 떠난 얼굴은 잡아 둔다(이 계정 것이지만 후보에 나오지 않는다)
    this.nick.icon = icon;
    this.tickets -= 1;
    return {
      status: 200,
      body: { icon, icon_changeable: this.changeable() },
    };
  }

  /** 기본 동작(덮어쓰기가 없을 때) */
  defaultReply(call: Call): Reply | undefined {
    if (!this.nick.loggedIn) return undefined; // 닉네임 쪽이 401을 준다
    const key = `${call.method} ${call.path}`;
    if (
      key === "PUT /me/icon" &&
      call.headers["authorization"] === undefined &&
      (call.headers["x-client"] !== "web" ||
        !call.headers["origin"] ||
        call.headers["origin"] === "null")
    ) {
      return { status: 403, body: { error: "forbidden" } }; // CSRF(auth 계약 "웹 세션")
    }
    switch (key) {
      case "GET /me/profile":
        return { status: 200, body: this.profileBody() };
      case "POST /me/icon-candidates":
        return { status: 200, body: { candidates: this.nextBatch() } };
      case "PUT /me/icon":
        return this.putIcon(call.body);
      default:
        return undefined;
    }
  }

  async reply(call: Call): Promise<Reply | undefined> {
    const key = `${call.method} ${call.path}`;
    const o = this.overrides.get(key);
    const r = o ? await o(call) : undefined;
    return r ?? this.defaultReply(call);
  }
}

const FACE_KEYS = [
  "GET /me/profile",
  "POST /me/icon-candidates",
  "PUT /me/icon",
] as const;

/**
 * 브라우저 시계를 NOW에 두고 이 페이지의 API 요청을 모두 가짜 API로 보낸다. 페이지를 열기 전에 부른다.
 * 얼굴 쪽 세 요청은 FaceApi가, 나머지(GET /auth/me, PUT /me/nickname 등)는 닉네임 쪽 가짜가 답한다.
 * 다른 요청을 덮을 때는 face.nick.on(...)을 쓴다.
 */
export async function installFaceApi(
  page: Page,
  o: FaceApiOptions = {},
): Promise<FaceApi> {
  const nick = await installNicknameApi(page, o);
  const api = new FaceApi(nick, o);
  for (const key of FACE_KEYS) nick.on(key, (call) => api.reply(call));
  return api;
}
