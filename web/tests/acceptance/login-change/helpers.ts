// 열어 둔 초대 마당에서 로그인이 바뀔 때(#754)의 손잡이. 명세: docs/design/flows/login-change-754.md
// 계정이 여럿인 가짜 서버: ../auth-late-check의 두 탭이 나눠 쓰는 가짜 API 위에 시즌 하나(주인, 답, 연출 본 기록)를 얹는다.
// 응답은 요청이 도착한 때의 계정과 상태로 정한다. 순서는 시간이 아니라 붙잡기(hold)와 풀기로 만든다.
import {
  expect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { installClock } from "../clock";
import {
  NOW,
  OWNER_ICON,
  testIcon,
  type FakeApi,
  type Icon,
  type Reply,
  type SeedSeason,
} from "../flow-04/fake-api";
import {
  endSession,
  installSharedApi,
  loginByPhone,
  logoutFromMore,
  otpField,
  phoneField,
  phoneLogin,
  requestCode,
  settle,
  tab,
  trackApi,
} from "../auth-late-check/helpers";
import { keepsakeKey } from "../azit-tab/helpers";
import { WRITE_LINE } from "../flow-03/helpers";
import { skipButton } from "../flow-03-reveal/helpers";
import { statusExactly } from "../history-entries/helpers";

export const TITLE = "우리들의 크리스마스";
export const CODE = "7K3M-Q9TD";
export const YARD = `/i/${CODE}`;
export const SEND = "초대장 보내기";
export const LEFT = "남겼어요";
export const LOGGED_IN = "로그인했어요";
/** NOW(서울 2026-12-08 10:00)보다 앞: 공개 후 */
export const REVEALED_AT = "2026-12-01T19:00:00+09:00";

export interface Account {
  id: string;
  nickname: string;
  icon: Icon;
}
const person = (n: number, nickname: string): Account => ({
  id: `00000000-0000-4000-8000-0000000000a${n}`,
  nickname,
  icon: testIcon(20 + n),
});
/** 앞 계정 */
export const A: Account = { ...person(1, "솔방울"), icon: OWNER_ICON };
/** 다른 계정. 이 시즌과 관계없다 */
export const B = person(2, "새벽별");
/** 이 시즌에 답이 있는 다른 사람 */
export const FRIEND = person(3, "눈오리");
/** A가 주인이 아닌 시즌의 주인 */
export const HOST = person(4, "귤껍질");

export const Q = [
  "올해 나를 신나게 한 작은 물건이나 장소는?",
  "요즘 하루 중 기다려지는 작은 낙은?",
  "내년 크리스마스, 어디서 무엇을 먹고 있을까?",
] as const;

export const SUMMARY = "GET /invites/{code}/summary";
export const INVITE = "GET /invites/{code}";
export const ANSWERS = "GET /invites/{code}/answers";
export const LEAVE = "POST /invites/{code}/answers";
// 가짜 API의 routeKey는 아래 두 경로를 틀로 바꾸지 않는다. 실제 경로로 적는다
export const SEEN = `POST /invites/${CODE}/reveal-seen`;
/** answers의 둘째 답을 고치거나 나만 보기로 바꾸는 요청 */
export const CHANGE_SECOND =
  "PATCH /answers/00000000-0000-4000-8000-000000000002";
export const SEASONS = "GET /seasons";
/** answers의 둘째 답(World가 차례대로 id를 준다)을 지우는 요청 */
export const REMOVE_SECOND =
  "DELETE /answers/00000000-0000-4000-8000-000000000002";

interface Row {
  id: string;
  questionId: string;
  by: Account;
  body: string;
  isPrivate: boolean;
}

export interface WorldOptions {
  /** 이 브라우저에 로그인한 계정. 없으면 로그인 전 */
  loggedIn?: Account | null;
  owner?: Account;
  visibility?: "link" | "private";
  revealed?: boolean;
  /** 질문 차례와 글 */
  answers?: { q: number; by: Account; body: string }[];
  /** 연출을 이미 본 계정 */
  seen?: Account[];
}

export interface Hold {
  /** 붙잡은 요청 수 */
  count: () => number;
  release: () => void;
}

export class World {
  account: Account | null;
  /** 다음에 번호로 로그인하면 이 계정이다 */
  next: Account = A;
  readonly owner: Account;
  readonly rows: Row[] = [];
  readonly seen = new Set<string>();
  /** 닉네임을 아직 짓지 않은 계정의 id. POST /me/profile이 성공하면 빠진다 */
  readonly unnamed = new Set<string>();
  /** 요청이 처리된 뒤 응답을 바꾸거나 붙잡는다 */
  private readonly gates: {
    key: string;
    when: () => boolean;
    gate: Promise<void>;
    early: boolean;
    hit: () => void;
  }[] = [];

  constructor(
    readonly api: FakeApi,
    o: WorldOptions,
  ) {
    this.owner = o.owner ?? A;
    this.account = null;
    for (const x of o.answers ?? [])
      this.add(x.by, this.questionId(x.q), x.body);
    for (const x of o.seen ?? []) this.seen.add(x.id);
    this.become(o.loggedIn ?? null);
    this.serve();
  }

  get season() {
    const s = this.api.owned[0] ?? this.api.foreign[0];
    if (!s) throw new Error("시즌이 없다");
    return s;
  }

  questionId(q: number): string {
    const x = this.season.questions[q];
    if (!x) throw new Error(`질문 ${q}이 없다`);
    return x.id;
  }

  /** 남기기·고치기 등 key 요청 수 */
  sent(key: string): number {
    return this.api.callsTo(key).length;
  }

  /** 이 브라우저의 세션이 이 계정이 된다 */
  become(account: Account | null): void {
    this.account = account;
    const { api } = this;
    api.loggedIn = account !== null;
    api.isNewUser = false;
    if (account === null) return;
    const unnamed = this.unnamed.has(account.id);
    api.nickname = unnamed ? null : account.nickname;
    api.icon = unnamed ? null : account.icon;
    (api as { userId: string }).userId = account.id;
    const s = this.season;
    api.owned.splice(0);
    api.foreign.splice(0);
    (account.id === this.owner.id ? api.owned : api.foreign).push(s);
  }

  /**
   * when이 참일 때 도착한 key 요청의 응답을 모두 붙잡는다.
   * early가 참이면 서버도 풀 때까지 그 일을 하지 않는다(요청이 늦게 도착한 것과 같다). 보낸 계정은 요청을 보낸 때의 계정이다.
   */
  hold(key: string, when: () => boolean = () => true, early = false): Hold {
    let release!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    let n = 0;
    this.gates.push({ key, when, gate, early, hit: () => (n += 1) });
    return { count: () => n, release };
  }

  /** key의 응답을 갈아 끼운다. undefined를 돌려주면 평소 응답 */
  reply(key: string, fn: (account: Account | null) => Reply | undefined): void {
    const usual = this.api.overrides.get(key);
    this.api.on(key, (call, api) => fn(this.account) ?? usual?.(call, api));
  }

  private add(by: Account, questionId: string, body: string): Row {
    const n = String(this.rows.length + 1).padStart(2, "0");
    const row: Row = {
      id: `00000000-0000-4000-8000-0000000000${n}`,
      questionId,
      by,
      body,
      isPrivate: false,
    };
    this.rows.push(row);
    return row;
  }

  private get revealed(): boolean {
    return this.api.now() >= Date.parse(this.season.reveal_at);
  }

  private item(row: Row, viewer: Account) {
    return {
      id: row.id,
      question_id: row.questionId,
      author_nickname: row.by.nickname,
      author_icon: row.by.icon,
      created_at: "2026-11-30T10:00:00+09:00",
      body: row.body,
      is_mine: row.by.id === viewer.id,
      is_private: row.isPrivate,
    };
  }

  private serve(): void {
    const notFound: Reply = { status: 404, body: { error: "not_found" } };
    const unauthorized: Reply = {
      status: 401,
      body: { error: "unauthorized" },
    };
    const inviteSeason = () => ({
      ...this.api.inviteSeason(this.season),
      people_count: this.people().length,
      owner_nickname: this.owner.nickname,
    });
    const forViewer =
      (fn: (viewer: Account) => Reply) => (viewer: Account | null) => {
        if (viewer === null) return unauthorized;
        if (this.season.visibility !== "link" && viewer.id !== this.owner.id)
          return notFound;
        return fn(viewer);
      };
    const canView = (v: Account) =>
      v.id === this.owner.id || this.rows.some((r) => r.by.id === v.id);

    this.route(INVITE, () =>
      this.season.visibility === "link"
        ? { status: 200, body: { season: inviteSeason() } }
        : notFound,
    );
    this.route(
      SUMMARY,
      forViewer((v) => ({
        status: 200,
        body: {
          season: inviteSeason(),
          viewer: {
            is_owner: v.id === this.owner.id,
            is_participant: this.rows.some((r) => r.by.id === v.id),
            reveal_seen: this.seen.has(v.id),
            can_contribute: false,
            contribute_closes_at: null,
          },
          summary: canView(v)
            ? {
                questions: this.season.questions.map((x) => ({
                  question_id: x.id,
                  has_mine: this.rows.some(
                    (r) => r.by.id === v.id && r.questionId === x.id,
                  ),
                  added_by_nickname: null,
                  added_by_me: false,
                  locked: null,
                })),
                participants: this.people().map((p) => ({
                  nickname: p.nickname,
                  icon: p.icon,
                  is_me: p.id === v.id,
                })),
              }
            : null,
        },
      })),
    );
    this.route(ANSWERS, (v, call) =>
      forViewer((viewer) => {
        const qid = new URL(call.url).searchParams.get("question_id");
        const nickname = new URL(call.url).searchParams.get("author_nickname");
        const all = this.revealed && canView(viewer);
        const rows = this.rows.filter(
          (r) =>
            (all || r.by.id === viewer.id) &&
            (qid === null || r.questionId === qid) &&
            (nickname === null || r.by.nickname === nickname),
        );
        return {
          status: 200,
          body: {
            answers: rows.map((r) => this.item(r, viewer)),
            next_cursor: null,
          },
        };
      })(v),
    );
    this.route(LEAVE, (v, call) =>
      forViewer((viewer) => {
        const b = call.body as { question_id: string; body: string };
        if (
          this.rows.some(
            (r) => r.by.id === viewer.id && r.questionId === b.question_id,
          )
        )
          return { status: 409, body: { error: "already_answered" } };
        return {
          status: 201,
          body: {
            answer: this.item(this.add(viewer, b.question_id, b.body), viewer),
          },
        };
      })(v),
    );
    this.route(REMOVE_SECOND, (v, call) => {
      if (v === null) return unauthorized;
      const i = this.rows.findIndex(
        (r) => r.by.id === v.id && call.path.endsWith(r.id),
      );
      if (i < 0) return notFound;
      this.rows.splice(i, 1);
      return { status: 204 };
    });
    this.route(CHANGE_SECOND, (v, call) => {
      if (v === null) return unauthorized;
      const row = this.rows.find(
        (x) => x.by.id === v.id && call.path.endsWith(x.id),
      );
      if (!row) return notFound;
      const b = call.body as { body?: string; is_private?: boolean };
      if (b.body !== undefined) row.body = b.body.trim();
      if (b.is_private !== undefined) row.isPrivate = b.is_private;
      return { status: 200, body: { answer: this.item(row, v) } };
    });
    this.route(
      SEEN,
      forViewer((v) => {
        if (!this.revealed)
          return { status: 409, body: { error: "not_revealed" } };
        if (!canView(v))
          return { status: 403, body: { error: "not_participant" } };
        this.seen.add(v.id);
        return {
          status: 201,
          body: { reveal_seen_at: "2026-12-08T10:00:00+09:00" },
        };
      }),
    );
    this.route(SEASONS, (v) => {
      if (v === null) return unauthorized;
      return {
        status: 200,
        body: { seasons: this.listed(v), next_cursor: null },
      };
    });
    const verify = this.api.overrides.get("POST /auth/otp/verify");
    this.api.on("POST /auth/otp/verify", (call, api) => {
      this.become(this.next);
      return verify?.(call, api) ?? api.defaultReply(call);
    });
    this.api.on("POST /me/profile", (call, api) => {
      const reply = api.defaultReply(call);
      if (reply.status === 201 && this.account !== null) {
        this.account.nickname = api.nickname ?? "";
        this.unnamed.delete(this.account.id);
      }
      return reply;
    });
    const logout = this.api.overrides.get("POST /auth/logout");
    this.api.on("POST /auth/logout", (call, api) => {
      const reply = logout?.(call, api) ?? api.defaultReply(call);
      this.become(null);
      return reply;
    });
  }

  /** 시즌 주인과 답이 있는 사람 */
  private people(): Account[] {
    const all = [this.owner, ...this.rows.map((r) => r.by)];
    return all
      .filter((p, i) => all.findIndex((x) => x.id === p.id) === i)
      .sort((a, b) => (a.nickname < b.nickname ? -1 : 1));
  }

  /** 내 시즌 목록의 이 시즌(주인이면 OwnedSeasonItem, 답이 있으면 JoinedSeasonItem). 관계없으면 없다 */
  listed(v: Account): unknown[] {
    const s = this.season;
    const owned = this.api.ownedSeasonItem(s);
    if (v.id === this.owner.id) return [owned];
    if (s.visibility !== "link" || !this.rows.some((r) => r.by.id === v.id))
      return [];
    return [this.joinedItem()];
  }

  joinedItem() {
    const { invite_code, title, object_type, reveal_at, closed } = this.season;
    const stage = this.api.ownedSeasonItem(this.season).stage;
    return {
      invite_code,
      title,
      object_type,
      reveal_at,
      stage,
      closed,
      is_owner: false,
    };
  }

  private route(
    key: string,
    fn: (viewer: Account | null, call: FakeApi["calls"][number]) => Reply,
  ): void {
    this.api.on(key, async (call, api) => {
      const viewer = this.account;
      const held = this.gates.filter((g) => g.key === key && g.when());
      for (const g of held) g.hit();
      for (const g of held) if (g.early) await g.gate;
      const special = this.special.get(key)?.(viewer);
      const reply = special ?? fn(viewer, call) ?? api.defaultReply(call);
      for (const g of held) await g.gate;
      return reply;
    });
  }

  /** 정해진 응답(503·404 등). undefined면 평소 응답. 붙잡기보다 안쪽이라 함께 쓸 수 있다 */
  readonly special = new Map<
    string,
    (viewer: Account | null) => Reply | undefined
  >();
}

export interface Tabs {
  world: World;
  /** 초대 마당을 여는 탭 */
  a: Page;
  /** 다른 탭 */
  b: Page;
  tracker: ReturnType<typeof trackApi>;
}

/** 탭 둘과 가짜 서버. 시계는 둘 다 NOW */
export async function openTabs(
  context: BrowserContext,
  o: WorldOptions = {},
): Promise<Tabs> {
  const seed: SeedSeason = {
    visibility: o.visibility ?? "link",
    ...(o.revealed ? { revealAt: REVEALED_AT } : {}),
  };
  const api = await installSharedApi(context, {
    loggedIn: false,
    seasons: [seed],
  });
  // 기념품 도착 장면은 여기서 보지 않는다(../azit-tab/arrival.e2e.ts). 로그아웃이 "봄" 키를 지우므로 문서마다 적고,
  // 같은 문서에서는 skipKeepsake로 다시 적는다
  const world = new World(api, o);
  const a = await context.newPage();
  await installClock(a, { time: NOW });
  const b = await context.newPage();
  await installClock(b, { time: NOW });
  return { world, a, b, tracker: trackApi(a) };
}

export const skipKeepsake = (p: Page) =>
  p.evaluate((key) => localStorage.setItem(key, "1"), keepsakeKey(2026));

// --- 다른 탭의 일 ---

/** 다른 탭에서 로그인한다. 이 탭이 그것을 알고 세션을 다시 확인할 때까지(web-client-auth.md 2-4) */
export async function loginElsewhere(
  { world, a, b }: Tabs,
  who: Account,
): Promise<void> {
  world.next = who;
  if (new URL(b.url(), "http://x").pathname !== "/") await b.goto("/");
  await expect(phoneLogin(b)).toBeVisible();
  const followed = a.waitForResponse(
    (r) => new URL(r.url()).pathname === "/auth/me" && r.ok(),
  );
  await loginByPhone(b);
  await a.bringToFront();
  await (await followed).finished();
}

/** 로그인한 다른 탭을 더보기에 둔다 */
export async function openMore({ b }: Tabs): Promise<void> {
  await b.goto("/more");
  await expect(tab(b, "시즌")).toBeVisible();
}

export async function logoutElsewhere(t: Tabs): Promise<void> {
  if (new URL(t.b.url(), "http://x").pathname !== "/more") await openMore(t);
  await logoutFromMore(t.b);
  await t.a.bringToFront();
}

/** 닉네임을 아직 짓지 않은 새 계정 */
export function newcomer({ world }: Tabs): Account {
  const who = person(5, "");
  world.unnamed.add(who.id);
  return who;
}

/** 열린 로그인 시트에서 번호로 로그인한다 */
export async function loginHere(
  { world, a }: Tabs,
  who: Account,
): Promise<void> {
  world.next = who;
  await skipKeepsake(a);
  await phoneLogin(a).click();
  await phoneField(a).fill("01012345678");
  await requestCode(a).click();
  await otpField(a).fill("123456");
  await expect(otpField(a)).toHaveCount(0);
}

// --- 마당 ---

export const tree = (p: Page) => p.getByRole("button", { name: /^트리: / });
/** 질문 시트(공개 전)·읽기 시트(공개 후) */
export const yardSheet = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ has: p.getByRole("tab", { name: "함께한 사람", exact: true }) });
export const paper = (p: Page) => p.locator("textarea");
export const leaveButton = (p: Page) =>
  p.getByRole("button", { name: "남기기", exact: true });
export const closeWriter = (p: Page) =>
  p.getByRole("button", { name: "쓰지 않고 닫기", exact: true });
/** 글쓰기·시트가 덮은 동안에도 센다 */
export const manage = (p: Page) =>
  p.getByRole("button", { name: "관리", exact: true, includeHidden: true });
export const backArrow = (p: Page) =>
  p.getByRole("button", {
    name: "시즌 목록으로",
    exact: true,
    includeHidden: true,
  });
export const entries = (p: Page) =>
  p.getByRole("button", { name: SEND, exact: true, includeHidden: true });
export const toast = (p: Page, text: string) => statusExactly(p, text);
/** 링크 오류 화면(1-4)의 주 버튼 */
export const linkError = (p: Page) =>
  p
    .getByRole("button", { name: "코드로 들어가기", exact: true })
    .or(p.getByRole("link", { name: "코드로 들어가기", exact: true }));

export async function openYard(t: Tabs): Promise<void> {
  await t.a.goto(YARD);
  await expect(tree(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
}

/** 서버에서 이 브라우저의 세션이 끝난다. 두 탭 모두 아직 모른다 */
export function endSessionOnServer({ world }: Tabs): void {
  world.account = null;
  endSession(world.api);
}

export async function openSheet(p: Page): Promise<Locator> {
  await tree(p).click({ force: true });
  await expect(yardSheet(p)).toBeVisible();
  return yardSheet(p);
}

export async function people(sheet: Locator): Promise<Locator> {
  await sheet.getByRole("tab", { name: "함께한 사람", exact: true }).click();
  const panel = sheet.getByRole("tabpanel", { name: "함께한 사람" });
  await expect(panel).toBeVisible();
  return panel;
}

/** 시트에서 질문을 골라 글쓰기를 연다. 공개 후 함께한 사람은 줄을 펼친 뒤 "이 질문에 답 쓰기"를 누른다(flows 07 "펼침" 표) */
export async function openWriter(p: Page, q: number): Promise<void> {
  if ((await yardSheet(p).count()) === 0) await openSheet(p);
  const row = (name: string) =>
    yardSheet(p).getByRole("button", { name, exact: true });
  const question = Q[q] ?? "";
  await row(`${question}, 쓰기`).or(row(question)).click();
  const line = yardSheet(p).getByRole("button", { name: WRITE_LINE });
  await expect(paper(p).or(line)).toBeVisible();
  if ((await paper(p).count()) === 0) await line.click();
  await expect(paper(p)).toBeEditable();
}

export async function write(p: Page, q: number, body: string): Promise<void> {
  await openWriter(p, q);
  await paper(p).fill(body);
}

/** 로그인 전 마당에서 쓰고 "남기기" → 로그인 시트 */
export async function writeAndAskLogin(
  p: Page,
  q: number,
  body: string,
): Promise<void> {
  await write(p, q, body);
  await leaveButton(p).click();
  await expect(phoneLogin(p)).toBeVisible();
}

/** 열린 글쓰기·시트를 보이는 단추로 닫는다 */
export async function closeAll(p: Page): Promise<void> {
  const close = closeWriter(p).or(
    p.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }),
  );
  await expect(async () => {
    if ((await close.count()) > 0) await close.last().click({ timeout: 1000 });
    await expect(paper(p)).toHaveCount(0, { timeout: 500 });
    await expect(p.getByRole("dialog")).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

/** 마당 머리, [질문] 줄, [함께한 사람] 칸 */
export async function look(
  p: Page,
): Promise<{ head: string[]; questions: string[]; people: string }> {
  await expect(tree(p)).toBeVisible();
  const names = (l: Locator) =>
    l
      .getByRole("button")
      .evaluateAll((all) =>
        all.map((el) =>
          (el.getAttribute("aria-label") ?? el.textContent.trim()).replace(
            /\s+/g,
            " ",
          ),
        ),
      );
  const head = await names(p.getByRole("banner"));
  const sheet = await openSheet(p);
  // 시트는 마지막에 본 칸으로 열린다. 비어 있는 목록끼리 같다고 하지 않게 줄이 보일 때까지 기다린다
  await sheet.getByRole("tab", { name: "질문", exact: true }).click();
  const rows = sheet.getByRole("tabpanel", { name: "질문" });
  await expect(rows.getByRole("button").first()).toBeVisible();
  const questions = await names(rows);
  const panel = await people(sheet);
  return { head, questions, people: await panel.innerText() };
}

/**
 * 지금 모습이 새로고침해서 연 모습과 같다(규칙 1). 시트는 닫혀 있어야 한다. 새로 연 모습을 돌려준다.
 * look이 연 시트는 새로고침하면 다시 열린다(03 "글쓰기·로그인 중 새로고침"). 그래서 닫고 새로고침한다
 */
export async function expectSameAsFreshOpen({ a, tracker }: Tabs) {
  const now = await look(a);
  await closeAll(a);
  await a.reload();
  await expect(tree(a)).toBeVisible();
  await settle(a, tracker);
  const fresh = await look(a);
  expect(now).toEqual(fresh);
  return fresh;
}

/** 링크 오류 화면이고 주소는 그대로이며 시즌 이름·질문·초대 입구가 없다 */
export async function expectLinkError({ a, tracker }: Tabs): Promise<void> {
  await expect(linkError(a)).toBeVisible();
  await settle(a, tracker);
  await expect(linkError(a)).toBeVisible();
  expect(new URL(a.url()).pathname).toBe(YARD);
  const text = await a.evaluate(() => document.body.innerText);
  for (const s of [TITLE, ...Q]) expect(text).not.toContain(s);
  await expect(entries(a)).toHaveCount(0);
  await expect(paper(a)).toHaveCount(0);
  await expect(a.getByRole("dialog")).toHaveCount(0);
}

export async function expectNoReveal(p: Page): Promise<void> {
  await expect(skipButton(p)).toHaveCount(0);
}

/**
 * 지금부터 화면(글과 이름표)에 pattern이 한 번이라도 나타났는지 적는다. 잠깐 떴다 사라진 것도 센다.
 * fromStart면 문서가 시작될 때부터 본다(goto 앞에서 부른다). 새로고침 뒤에도 이어진다.
 */
export async function watch(
  p: Page,
  patterns: Record<string, string>,
  o: { fromStart?: boolean } = {},
): Promise<() => string[]> {
  const hits = new Set<string>();
  const name = `__seen754_${String(Math.floor(performance.now()))}_${Object.keys(patterns).length}`;
  await p.exposeBinding(name, (_s, hit: string) => {
    hits.add(hit);
  });
  const install = ([fn, list]: [string, [string, string][]]) => {
    const left = new Map(list.map(([k, v]) => [k, new RegExp(v)]));
    const check = () => {
      if (left.size === 0 || !document.body) return;
      const labels = Array.from(
        document.body.querySelectorAll("[aria-label]"),
        (el) => el.getAttribute("aria-label"),
      );
      const buttons = Array.from(
        document.body.querySelectorAll("button"),
        (el) => el.textContent.trim(),
      );
      const notices = Array.from(
        document.body.querySelectorAll('[role="status"], [role="alert"]'),
        (el) => el.textContent.trim(),
      );
      const text = [
        document.body.textContent,
        ...labels,
        ...buttons,
        ...notices,
      ].join("\n");
      for (const [k, re] of left) {
        if (!re.test(text)) continue;
        left.delete(k);
        (window as unknown as Record<string, (hit: string) => void>)[fn]?.(k);
      }
    };
    new MutationObserver(check).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-label"],
    });
    check();
  };
  const arg: [string, [string, string][]] = [name, Object.entries(patterns)];
  if (o.fromStart) await p.addInitScript(install, arg);
  else await p.evaluate(install, arg);
  return () => [...hits];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A의 것: 관리, "(나)", 답, 함께한 사람 */
export const TRACES_OF_A = (body: string): Record<string, string> => ({
  "앞 계정의 [관리]": "(^|\\n)관리(\\n|$)",
  '앞 계정이 "(나)"로': `${esc(A.nickname)}\\s*\\(나\\)`,
  "앞 계정의 답": esc(body),
  "앞 계정의 내 답 줄": "내 답 (보기|있음)",
  "앞 계정이 받은 함께한 사람": esc(FRIEND.nickname),
});
export const TITLE_OR_QUESTION = [TITLE, ...Q].map(esc).join("|");

/** 버튼·알림 하나의 글 전체가 text다(watch의 무늬) */
export const only = (text: string) => `(^|\\n)${esc(text)}(\\n|$)`;
