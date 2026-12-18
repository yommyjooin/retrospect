// CI가 인수 테스트를 조용히 건너뛰지 않는다(#87, #88). npm run test는 Node 환경이라 tests/acceptance의 Node 인수 테스트(scene)만 돌리고
// 브라우저 인수 테스트(tests/acceptance/ui)는 뺀다. 그래서 CI 웹 작업이 npm run test:acceptance를, web-e2e 작업이 tests/acceptance의 *.e2e.ts를 돌리는지 본다.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ci = readFileSync(
  new URL("../../../.github/workflows/ci.yml", import.meta.url),
  "utf8",
);

/** ci.yml에서 작업 하나의 본문(다음 작업 머리 전까지). */
function job(name: string): string {
  const start = ci.indexOf(`\n  ${name}:\n`);
  expect(start, `${name} 작업이 없다`).toBeGreaterThan(-1);
  const rest = ci.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("CI가 인수 테스트를 돌린다", () => {
  it("npm run test(vite.config.ts)는 브라우저 인수 테스트 tests/acceptance/ui를 빼고 따로 돈다", () => {
    const vite = readFileSync(
      new URL("../../vite.config.ts", import.meta.url),
      "utf8",
    );
    const include = /include: \[([^\]]*)\]/.exec(vite)?.[1] ?? "";
    const exclude = /exclude: \[([^\]]*)\]/.exec(vite)?.[1] ?? "";
    expect(include).toContain("tests/rules");
    expect(exclude).toContain("'tests/acceptance/ui/**'");
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["test:acceptance"]).toContain(
      "tests/acceptance/ui/vitest.config.ts",
    );
  });

  it("web 작업이 브라우저를 설치하고 npm run test:acceptance를 돈다", () => {
    const web = job("web");
    expect(web).toMatch(/playwright install --with-deps chromium/);
    expect(web).toMatch(/run: npm run test:acceptance/);
  });

  it("web-e2e 작업의 playwright가 tests/acceptance의 *.e2e.ts를 줍는다", () => {
    const e2e = job("web-e2e");
    expect(e2e).toMatch(
      /npx playwright test --project=chromium-360 --project=chromium-390/,
    );
    // 인수 테스트 e2e가 목록에서 빠지면 실패하는 단계가 있다(장면, 시트, 흐름 01).
    expect(e2e).toContain("acceptance/scene/scene.e2e.ts");
    expect(e2e).toContain("acceptance/ui/sheet.e2e.ts");
    // 흐름 01(#89) 열두 파일(#379 otp-resend-back, #188 login-503·owner-bubble 포함)(#118 profile·profile-keep·nickname-face 포함)
    const flow01 =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-01\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow01?.[1]?.split(" ").sort()).toEqual([
      "entry",
      "login-503",
      "login-errors",
      "login-hang",
      "nickname-face",
      "otp-resend-back",
      "owner-bubble",
      "principles",
      "privacy",
      "profile",
      "profile-keep",
      "write",
    ]);
    // 초대 코드(#192) 두 파일
    const flow01b =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-01b\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow01b?.[1]?.split(" ").sort()).toEqual([
      "code-enter",
      "code-field",
    ]);
    // 웹 첫 주소 화면(#211) 네 파일 + #277 두 파일(guest-back, announce)
    const flow01c =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-01c\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow01c?.[1]?.split(" ").sort()).toEqual([
      "announce",
      "arrivals",
      "guest-back",
      "kakao",
      "landing",
      "login",
    ]);
    // 흐름 02·03(#201) 각 다섯 파일(flow-02는 #357 head-share, #241 solo-note, #420 last-visible·private-only 포함 아홉, flow-03은 #420 last-visible·owner-last-visible 포함 일곱)
    const flow02 =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-02\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow02?.[1]?.split(" ").sort()).toEqual([
      "head-share",
      "last-visible",
      "principles",
      "private",
      "private-only",
      "sheet",
      "solo-note",
      "solo-summary-failed",
      "solo-summary-retry",
      "write",
      "yard",
    ]);
    const flow03 =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-03\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow03?.[1]?.split(" ").sort()).toEqual([
      "last-visible",
      "outsider",
      "owner-last-visible",
      "principles",
      "read-sheet",
      "write",
      "yard",
    ]);
    // 흐름 03 ② 넘겨보기(#201) 다섯 파일
    const flip =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-03-flip\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flip?.[1]?.split(" ").sort()).toEqual([
      "flip-controls",
      "flip-write-and-failure",
      "mixed-flip",
      "person-flip",
      "question-flip",
    ]);
    // 흐름 03 ③④ 공개일 연출·16명 이상(#282) 네 파일
    const reveal =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-03-reveal\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(reveal?.[1]?.split(" ").sort()).toEqual([
      "crowd",
      "reveal-once",
      "reveal-run",
      "seats",
    ]);
    // 흐름 04(#171) 여섯 파일 + manage-fields(#194)와 계정 삭제(#171)
    const flow04 =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-04\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow04?.[1]?.split(" ").sort()).toEqual([
      "after-create",
      "create-errors",
      "create-steps",
      "entry",
      "invite-share",
      "manage",
      "manage-fields",
      "pixel-icons",
      "principles",
    ]);
    // 시즌 탭(#260) 세 파일 + 닫힌 시즌 카드(#360)
    const flow14 =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-14\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(flow14?.[1]?.split(" ").sort()).toEqual([
      "cards",
      "closed",
      "entries",
      "states",
    ]);
    // 다이어리(#281) 다섯 파일 + 질문 상태·닫힌 시즌(#360) + 닫힌 시즌 저장(#385)·글쓰기(#397) + 두 단계·책장·답 동작 메뉴(#480 #483)
    const diary =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/diary\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(diary?.[1]?.split(" ").sort()).toEqual([
      "action-menu",
      "actions",
      "bookshelf",
      "closed-save",
      "closed-writer",
      "entry",
      "list",
      "principles",
      "question-state",
      "refusals",
      "reload-after-writer",
      "two-step",
    ]);
    // 공개 후 읽기 시트의 로그인 링크(#262) 세 파일 + 남기기 → 카카오(#402)
    const readSheetLogin =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/read-sheet-login\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(readSheetLogin?.[1]?.split(" ").sort()).toEqual([
      "after-login",
      "kakao-leave",
      "link",
      "sheet",
    ]);
    // 남의 아지트(#501) 다섯 파일 + '/' 든 닉네임(#512)
    const azitVisit =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-visit\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(azitVisit?.[1]?.split(" ").sort()).toEqual([
      "entry",
      "principles",
      "room",
      "season",
      "slash-nickname",
      "states",
    ]);
    // 남의 아지트 시즌 안 한마디(#511) 여섯 파일 + 요청 결과(#546 #545) 두 파일
    const azitHanmadi =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-hanmadi\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(azitHanmadi?.[1]?.split(" ").sort()).toEqual([
      "access",
      "failure",
      "parity",
      "parity-results",
      "principles",
      "request-results",
      "view",
      "write",
    ]);
    // 아래 탭 넷·내 아지트(#489, #513) 일곱 파일
    const azitTab =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-tab\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(azitTab?.[1]?.split(" ").sort()).toEqual([
      "arrival",
      "keepsake-line",
      "logout",
      "principles",
      "room",
      "shelf",
      "tabs",
    ]);
    // 닫힌 시즌의 질문 시트·읽기 시트(#410, #401) 두 파일
    const closedSeason =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/closed-season\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(closedSeason?.[1]?.split(" ").sort()).toEqual([
      "after-reveal",
      "before-reveal",
      "my-empty-page",
    ]);
    // 종이 글쓰기 Esc(#448)
    expect(e2e).toContain("acceptance/writer-esc/writer-esc.e2e.ts");
    // 내 답 읽기·고치기·미리보기(#479), 이미 답이 있는 질문에 새 답 남기기(#458), 임시 저장된 글·바꿔 남기기 확인(#506 401 포함) 여덟 파일
    const myAnswer =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/my-answer\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(myAnswer?.[1]?.split(" ").sort()).toEqual([
      "already-answered",
      "edit-mode",
      "new-answer",
      "preview",
      "read-mode",
      "replace-confirm",
      "replace-confirm-401",
      "temp-saved",
    ]);
    // 마당 내 답 지우기(#525) 네 파일
    const madangDelete =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/madang-delete\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(madangDelete?.[1]?.split(" ").sort()).toEqual([
      "failures",
      "flow",
      "same-window",
      "window-lines",
    ]);
    // 세 탭 제목 한 자리(#478), 둘러보기 말풍선 안 버튼(#476), 질문 세트 카드 그림(#464)
    expect(e2e).toContain("acceptance/tab-title/tab-title.e2e.ts");
    expect(e2e).toContain("acceptance/tour-buttons/tour-buttons.e2e.ts");
    expect(e2e).toContain("acceptance/set-card-art/set-card-art.e2e.ts");
    expect(e2e).toContain("acceptance/page-titles/titles.e2e.ts");
    expect(e2e).toContain("acceptance/page-titles/root-title.e2e.ts");
    expect(e2e).toContain("acceptance/account-delete/delete.e2e.ts");
    expect(e2e).toContain("acceptance/account-delete/look.e2e.ts");
    expect(e2e).toContain("acceptance/account-delete/otp-zero.e2e.ts");
    expect(e2e).toContain("acceptance/account-delete/give-up.e2e.ts");
    expect(e2e).toContain("acceptance/account-delete/give-up-history.e2e.ts");
    // 더보기 연결된 로그인·로그아웃, 계정 삭제 ← 이름(#338) 세 파일 + 로그아웃 시간 제한·가린 번호(#399)
    const moreLogout =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/more-logout\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(moreLogout?.[1]?.split(" ").sort()).toEqual([
      "delete-back-name",
      "login-row",
      "logout",
      "logout-timeout",
      "masked-phone",
    ]);
    // 브라우저 기록 하나인 화면(#411 #409) 두 파일
    const historyEntries =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/history-entries\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(historyEntries?.[1]?.split(" ").sort()).toEqual([
      "kakao-leave-unfinished",
      "link-login-reveal-back",
      "logout-back",
      "participant-leave-back",
      "reveal-back",
    ]);
    // 더보기 가린 번호 스크린리더 이름(#400) 한 파일
    const linkedLogin =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/more-linked-login\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(linkedLogin?.[1]?.split(" ").sort()).toEqual(["sr-name"]);
    // 더보기 닉네임 줄 내 사람 아이콘(#465) 한 파일
    const moreIcon =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/more-icon\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(moreIcon?.[1]?.split(" ").sort()).toEqual(["icon"]);
    // 더보기 프로필과 프로필 수정(#487) 다섯 파일 + 닉네임 정리 비교(#551)
    const faceChange =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/face-change\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(faceChange?.[1]?.split(" ").sort()).toEqual([
      "branches",
      "everywhere",
      "nickname",
      "nickname-same",
      "profile",
      "screen",
    ]);
    // 아지트 배치 (가) 2차·시즌 안 머리·방 높이 규칙(#543 #567) 다섯 파일
    const azitLayout =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-layout\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(azitLayout?.[1]?.split(" ").sort()).toEqual([
      "mine",
      "room-height",
      "season-band",
      "visit",
      "wide",
    ]);
    // 컴퓨터 공개일 달력·시각 목록(#461) 세 파일
    const dateTime =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/date-time-desktop\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(dateTime?.[1]?.split(" ").sort()).toEqual([
      "create",
      "manage",
      "touch",
    ]);
    // 둘러보기 말풍선(#462) 두 파일
    const yardTour =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/yard-tour\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(yardTour?.[1]?.split(" ").sort()).toEqual(["after", "before"]);
    // 클라이언트 보고(#193) 다섯 파일
    const reports =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/client-reports\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(reports?.[1]?.split(" ").sort()).toEqual([
      "api-errors",
      "errors",
      "page-view",
      "transport",
      "web-vitals",
    ]);
    // 넓은 화면 가운데 한 칸(#457) 다섯 파일
    const centerColumn =
      /for f in ([\w -]+); do\n\s+grep -q "acceptance\/center-column\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(
        e2e,
      );
    expect(centerColumn?.[1]?.split(" ").sort()).toEqual([
      "scene-scale",
      "screens",
      "sheet",
      "toast",
      "widths",
    ]);
    const pw = readFileSync(
      new URL("../../playwright.config.ts", import.meta.url),
      "utf8",
    );
    expect(pw).toContain("'acceptance/**/*.e2e.ts'");
    expect(pw).toMatch(/VITE_DEMO_ROUTES: '1'/);
  });

  it("web-e2e-webkit 작업 명령에 적힌 파일이 모두 있다(#415)", () => {
    const wk = job("web-e2e-webkit");
    const cmd = /npx playwright test[^\n]*\n((?:\s+tests\/[^\n]+\n)+)/.exec(wk);
    const paths = cmd?.[1]?.trim().split(/\s+/) ?? [];
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) {
      expect(
        existsSync(new URL(`../../${p}`, import.meta.url)),
        `${p}가 없다`,
      ).toBe(true);
    }
  });

  it("web-e2e-webkit 작업이 닫힌 시즌·다이어리 폴더 전체를 돌린다(#439)", () => {
    // WebKit에서만 읽기 전용 입력칸 Backspace가 뒤로 가기가 되고, Tab이 버튼을 건너뛴다. chromium 전체 e2e로는 잡히지 않는다
    const wk = job("web-e2e-webkit");
    expect(wk).toMatch(/^\s+tests\/acceptance\/closed-season$/m);
    expect(wk).toMatch(/^\s+tests\/acceptance\/diary$/m);
  });

  it("web-e2e-webkit 작업이 종이 글쓰기 Esc 파일을 돌린다(#448)", () => {
    // 글쓰기 키 처리는 WebKit에서 다르게 움직일 수 있다(#439 Backspace·Tab). Esc도 두 브라우저에서 본다
    const wk = job("web-e2e-webkit");
    expect(wk).toMatch(
      /^\s+tests\/acceptance\/writer-esc\/writer-esc\.e2e\.ts$/m,
    );
  });

  it("web-e2e-webkit 작업이 내 답 읽기 파일을 돌린다(#479)", () => {
    // 열린 시즌의 내 답 읽기도 글을 바꿀 수 없는 글 칸이다. WebKit의 읽기 전용 칸 키 처리(#439)를 두 브라우저에서 본다
    const wk = job("web-e2e-webkit");
    expect(wk).toMatch(
      /^\s+tests\/acceptance\/my-answer\/read-mode\.e2e\.ts$/m,
    );
  });

  it("web-e2e-webkit 작업이 아래 탭 넷 파일을 돌린다(#489)", () => {
    // 아래 탭은 모든 화면에 있다. 탭 넷(한 칸 97px)과 아이콘을 두 브라우저에서 본다
    const wk = job("web-e2e-webkit");
    expect(wk).toMatch(/^\s+tests\/acceptance\/azit-tab\/tabs\.e2e\.ts$/m);
  });

  it("web-e2e-webkit 작업이 마당 내 답 지우기 파일을 돌린다(#525)", () => {
    // 내 답 읽기 머리의 ⋯ 메뉴(Bits UI)·확인 창·지운 뒤 시트 돌아가기를 두 브라우저에서 본다
    const wk = job("web-e2e-webkit");
    expect(wk).toMatch(/^\s+tests\/acceptance\/madang-delete\/flow\.e2e\.ts$/m);
  });
});
