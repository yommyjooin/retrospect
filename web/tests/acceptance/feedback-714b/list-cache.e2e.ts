// #714 1b R4: 목록 캐시(stale-while-revalidate). 시즌 탭·다이어리·내 아지트.
// 대표 원문(12-22 밤): "[시즌 탭 목록] 이거 불러올 때도 계속 api 호출해서 로딩 보이는 것 같은데, 캐시가 없어서 그런건가? 이건 보통 이렇게 개발하나?"
// PM 규칙 R4(12-22, 명세는 planner가 flows에 옮긴다):
//   한 세션 안에서 세 목록을 한 번 받은 뒤 다른 탭에 갔다가 돌아오면, 불러오기 점 없이 이전 목록이 바로 보이고(첫 그림에 점이 없음),
//   뒤에서 같은 API를 한 번 다시 부른다. 다시 받은 값이 다르면 화면이 새 값으로 바뀐다.
//   새로 고침(전체 페이지 다시 읽기)에서는 캐시가 없다(기기 저장소에 목록을 남기지 않음 — 개인정보).
// 계정 바뀜(로그아웃 → 다른 계정)은 list-cache-accounts.e2e.ts, 만들기·지우기·이름 바꾸기는 list-cache-edits.e2e.ts.
// 기다림은 조건으로만 한다: 요청이 붙잡힘, 항목이 보임, 프레임이 그려짐.
import { expect, test } from "@playwright/test";
import {
  B1,
  B2,
  T_SOLO,
  T_YEAR_END,
  cover,
  solo,
  yearEnd,
} from "../diary/helpers";
import { received } from "../azit-tab/fake-api";
import { itemOf } from "../azit-tab/helpers";
import { loadingDotGroups } from "../feedback-714/helpers";
import {
  KEEPSAKE_A_NEW,
  SCREENS,
  SEASON_A,
  SEASON_A_RENAMED,
  expectHeld,
  fmtFrames,
  goMore,
  goTab,
  installWorld,
  openFirst,
  readFrames,
  seasonCard,
  startFrames,
  visitAll,
  type Screen,
  type World,
} from "./world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 더보기 화면에만 있는 글(앞 화면이 아직 그려져 있는 프레임을 가른다) */
const MORE_MARK = "로그아웃";

/** 서버 값을 바꾼다: 그 화면의 새 항목(또는 바뀐 이름)과 사라질 옛 항목 */
function changeServer(
  w: World,
  s: Screen,
): { fresh: string; gone: string | null } {
  switch (s.id) {
    case "season_tab": {
      const a = w.seasons.A[0];
      if (a) a.title = SEASON_A_RENAMED;
      return { fresh: SEASON_A_RENAMED, gone: SEASON_A.title };
    }
    case "diary":
      w.api.setSeasons([yearEnd(), solo()]);
      return { fresh: T_SOLO, gone: null };
    case "my_azit":
      w.keepsakes.A.unshift(received(KEEPSAKE_A_NEW));
      return { fresh: "2026 회고 트리", gone: null };
  }
}

const freshItem = (
  page: import("@playwright/test").Page,
  s: Screen,
  fresh: string,
) =>
  s.id === "season_tab"
    ? seasonCard(page, fresh)
    : s.id === "diary"
      ? cover(page, fresh)
      : itemOf(page, KEEPSAKE_A_NEW);

test.describe("coming back to a list tab in the same session (R4)", () => {
  for (const s of SCREENS) {
    test(`${s.id}_comes_back_at_once_without_dots_and_asks_the_server_once_in_the_background`, async ({
      page,
    }) => {
      const w = await installWorld(page);
      await openFirst(page, s);
      await goMore(page);
      const before = w.api.callsTo(s.key).length;
      const h = w.hold(s.key);
      await startFrames(page, [s.markA, MORE_MARK]);
      await goTab(page, s.tab, s.path);
      // 뒤에서 같은 API를 다시 부른다(그 응답은 아직 오지 않는다)
      await expectHeld(h, s.key);
      // 응답이 오기 전에 이전 목록이 보인다
      await expect(s.itemA(page), "이전 목록이 바로 보인다").toBeVisible();
      expect(await loadingDotGroups(page), "불러오기 점 없음").toEqual([]);
      const frames = (await readFrames(page)).filter((f) => f.path === s.path);
      expect(frames.length, "돌아온 뒤 그린 프레임").toBeGreaterThan(0);
      expect(
        frames.filter((f) => f.dots > 0 || f.spoken),
        `돌아온 뒤 어느 프레임에도 불러오기 점·"불러오는 중"이 없다: ${fmtFrames(frames)}`,
      ).toEqual([]);
      // 앞 화면(더보기)이 사라진 첫 프레임부터 목록이 있다(빈 화면 프레임이 없다)
      expect(
        frames.filter(
          (f) => !f.has.includes(MORE_MARK) && !f.has.includes(s.markA),
        ),
        `빈 프레임 없음: ${fmtFrames(frames)}`,
      ).toEqual([]);
      h.open();
      await expect(s.itemA(page)).toBeVisible();
      expect(w.api.callsTo(s.key).length - before, "다시 부른 수: 한 번").toBe(
        1,
      );
      expect(h.held(), "붙잡는 동안 온 요청도 한 번").toBe(1);
    });

    test(`${s.id}_shows_the_new_list_when_the_background_answer_differs`, async ({
      page,
    }) => {
      const w = await installWorld(page);
      await openFirst(page, s);
      await goMore(page);
      const { fresh, gone } = changeServer(w, s);
      const h = w.hold(s.key);
      await goTab(page, s.tab, s.path);
      await expectHeld(h, s.key);
      // 다시 받기 전에는 이전 목록
      await expect(s.itemA(page)).toBeVisible();
      await expect(freshItem(page, s, fresh)).toHaveCount(0);
      h.open();
      // 다시 받은 값으로 바뀐다(점 없이)
      await expect(freshItem(page, s, fresh), "새 값").toBeVisible();
      if (gone)
        await expect(seasonCard(page, gone), "옛 값이 사라진다").toHaveCount(0);
      expect(await loadingDotGroups(page)).toEqual([]);
    });
  }

  test("the_three_tabs_each_keep_their_own_list_while_going_round_them_twice", async ({
    page,
  }) => {
    // 세 목록을 한 번씩 받은 뒤 한 바퀴 더 돈다: 어느 탭에서도 점 없이 그 목록이 바로 보인다(다른 목록과 섞이지 않는다)
    const w = await installWorld(page);
    await visitAll(page, SCREENS[0] as Screen);
    for (const s of SCREENS) {
      const h = w.hold(s.key);
      await goMore(page);
      await startFrames(page, [s.markA]);
      await goTab(page, s.tab, s.path);
      await expectHeld(h, s.key);
      await expect(s.itemA(page)).toBeVisible();
      const frames = (await readFrames(page)).filter((f) => f.path === s.path);
      expect(
        frames.filter((f) => f.dots > 0 || f.spoken),
        `${s.id}: ${fmtFrames(frames)}`,
      ).toEqual([]);
      for (const o of SCREENS.filter((x) => x.id !== s.id))
        await expect(
          o.itemA(page),
          `${s.id} 화면에 ${o.id} 목록이 없다`,
        ).toHaveCount(0);
      h.open();
    }
  });
});

test.describe("a full reload has no list cache (R4, 개인정보)", () => {
  for (const s of SCREENS) {
    test(`after_a_reload_${s.id}_waits_with_dots_and_does_not_show_the_list_from_before`, async ({
      page,
    }) => {
      const w = await installWorld(page);
      await visitAll(page, s);
      await goTab(page, s.tab, s.path);
      await expect(s.itemA(page)).toBeVisible();
      const h = w.hold(s.key);
      await page.reload();
      await expectHeld(h, s.key);
      // 캐시가 없으니 목록 대신 불러오기 점
      await expect
        .poll(async () => (await loadingDotGroups(page)).length, {
          message: "불러오기 점",
        })
        .toBe(1);
      await expect(
        s.itemA(page),
        "새로 고친 문서에 앞 목록이 없다",
      ).toHaveCount(0);
      h.open();
      await expect(s.itemA(page)).toBeVisible();
    });
  }

  test("lists_are_not_written_to_device_storage", async ({ page }) => {
    const w = await installWorld(page);
    await visitAll(page, SCREENS[0] as Screen);
    for (const s of SCREENS) {
      await goTab(page, s.tab, s.path);
      await expect(s.itemA(page)).toBeVisible();
    }
    expect(w.api.callsTo("GET /me/diary").length).toBeGreaterThan(0);
    // 목록에만 있는 글: 시즌 탭 시즌 이름, 다이어리 시즌 이름·답 본문. (기념품은 서버가 이름을 보내지 않아 해로 본다)
    const marks = [SEASON_A.title, T_YEAR_END, B1, B2];
    const found = await page.evaluate(async (ms) => {
      const hits: string[] = [];
      const look = (where: string, v: string | null) => {
        if (v === null) return;
        for (const m of ms) if (v.includes(m)) hits.push(`${where}: ${m}`);
      };
      for (const st of [localStorage, sessionStorage] as const)
        for (let i = 0; i < st.length; i += 1) {
          const k = st.key(i) ?? "";
          look(
            `${st === localStorage ? "localStorage" : "sessionStorage"}[${k}]`,
            st.getItem(k),
          );
        }
      // IndexedDB: 모든 데이터베이스의 모든 저장소 값
      const dbs = (await indexedDB.databases?.()) ?? [];
      for (const d of dbs) {
        if (!d.name) continue;
        const db = await new Promise<IDBDatabase>((res, rej) => {
          const r = indexedDB.open(d.name as string);
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(new Error(String(r.error)));
        });
        for (const store of Array.from(db.objectStoreNames)) {
          const all = await new Promise<unknown[]>((res) => {
            const r = db
              .transaction(store, "readonly")
              .objectStore(store)
              .getAll();
            r.onsuccess = () => res(r.result as unknown[]);
            r.onerror = () => res([]);
          });
          look(`indexedDB ${d.name}/${store}`, JSON.stringify(all));
        }
        db.close();
      }
      // Cache Storage
      if ("caches" in window) {
        for (const name of await caches.keys()) {
          const c = await caches.open(name);
          for (const req of await c.keys()) {
            const res = await c.match(req);
            look(`caches ${name} ${req.url}`, res ? await res.text() : null);
          }
        }
      }
      // 쿠키(문서가 읽을 수 있는 것)
      look("document.cookie", document.cookie);
      return hits;
    }, marks);
    expect(found, "기기 저장소에 목록 글이 없다").toEqual([]);
  });
});
