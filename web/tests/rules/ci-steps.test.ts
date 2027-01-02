// CI가 인수 테스트를 조용히 건너뛰지 않는다(#87, #88). npm run test는 Node 환경이라 tests/acceptance의 Node 인수 테스트(scene)만 돌리고
// 브라우저 인수 테스트(tests/acceptance/ui)는 뺀다. 그래서 CI 웹 작업이 npm run test:acceptance를, web-e2e 작업이 tests/acceptance의 *.e2e.ts를 돌리는지 본다.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ci = readFileSync(new URL('../../../.github/workflows/ci.yml', import.meta.url), 'utf8');

/** ci.yml에서 작업 하나의 본문(다음 작업 머리 전까지). */
function job(name: string): string {
	const start = ci.indexOf(`\n  ${name}:\n`);
	expect(start, `${name} 작업이 없다`).toBeGreaterThan(-1);
	const rest = ci.slice(start + 1);
	const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
	return next === -1 ? rest : rest.slice(0, next + 1);
}

describe('CI가 인수 테스트를 돌린다', () => {
	it('npm run test(vite.config.ts)는 브라우저 인수 테스트 tests/acceptance/ui를 빼고 따로 돈다', () => {
		const vite = readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8');
		const include = /include: \[([^\]]*)\]/.exec(vite)?.[1] ?? '';
		const exclude = /exclude: \[([^\]]*)\]/.exec(vite)?.[1] ?? '';
		expect(include).toContain('tests/rules');
		expect(exclude).toContain("'tests/acceptance/ui/**'");
		const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
			scripts: Record<string, string>;
		};
		expect(pkg.scripts['test:acceptance']).toContain('tests/acceptance/ui/vitest.config.ts');
	});

	it('web 작업이 브라우저를 설치하고 npm run test:acceptance를 돈다', () => {
		const web = job('web');
		expect(web).toMatch(/playwright install --with-deps chromium/);
		expect(web).toMatch(/run: npm run test:acceptance/);
	});

	it('web-e2e 작업의 playwright가 tests/acceptance의 *.e2e.ts를 줍는다', () => {
		const e2e = job('web-e2e');
		expect(e2e).toMatch(/npx playwright test --project=chromium-360 --project=chromium-390/);
		// 인수 테스트 e2e가 목록에서 빠지면 실패하는 단계가 있다(장면, 시트, 흐름 01).
		expect(e2e).toContain('acceptance/scene/scene.e2e.ts');
		expect(e2e).toContain('acceptance/ui/sheet.e2e.ts');
		// 흐름 01(#89) 열두 파일(#379 otp-resend-back, #188 login-503·owner-bubble 포함)(#118 profile·profile-keep·nickname-face 포함)
		const flow01 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-01\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow01?.[1]?.split(' ').sort()).toEqual(
			['entry', 'login-503', 'login-errors', 'login-hang', 'nickname-face', 'otp-resend-back', 'owner-bubble', 'principles', 'privacy', 'profile', 'profile-keep', 'write']
		);
		// 초대 코드(#192) 두 파일
		const flow01b = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-01b\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow01b?.[1]?.split(' ').sort()).toEqual(['code-enter', 'code-field']);
		// 웹 첫 주소 화면(#211) 네 파일 + #277 두 파일(guest-back, announce)
		const flow01c = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-01c\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow01c?.[1]?.split(' ').sort()).toEqual(['announce', 'arrivals', 'guest-back', 'kakao', 'landing', 'login']);
		// 흐름 02·03(#201) 각 다섯 파일(flow-02는 #357 head-share, #241 solo-note, #420 last-visible·private-only 포함 아홉, flow-03은 #420 last-visible·owner-last-visible 포함 일곱)
		const flow02 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-02\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow02?.[1]?.split(' ').sort()).toEqual(['head-share', 'last-visible', 'principles', 'private', 'private-only', 'sheet', 'solo-note', 'solo-summary-failed', 'solo-summary-retry', 'write', 'yard']);
		const flow03 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-03\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow03?.[1]?.split(' ').sort()).toEqual(['last-visible', 'outsider', 'owner-last-visible', 'principles', 'read-sheet', 'write', 'yard']);
		// 흐름 03 ② 넘겨보기(#201) 다섯 파일
		const flip = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-03-flip\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flip?.[1]?.split(' ').sort()).toEqual(['flip-controls', 'flip-write-and-failure', 'mixed-flip', 'person-flip', 'question-flip']);
		// 흐름 03 ③④ 공개일 연출·16명 이상(#282) 네 파일
		const reveal = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-03-reveal\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(reveal?.[1]?.split(' ').sort()).toEqual(['crowd', 'reveal-once', 'reveal-run', 'seats']);
		// 공개 후 마당 얼굴·연출 사람 = summary.participants(#679) 세 파일
		const revealParticipants = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/reveal-participants\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(revealParticipants?.[1]?.split(' ').sort()).toEqual(['before-reveal', 'reveal-walk', 'yard-faces']);
		// 흐름 04(#171) 여섯 파일 + manage-fields(#194)와 계정 삭제(#171)
		const flow04 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-04\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow04?.[1]?.split(' ').sort()).toEqual(
			['after-create', 'create-errors', 'create-steps', 'entry', 'invite-share', 'manage', 'manage-fields', 'pixel-icons', 'principles', 'question-drag']
		);
		// 시즌 탭(#260) 세 파일 + 닫힌 시즌 카드(#360)
		const flow14 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/flow-14\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(flow14?.[1]?.split(' ').sort()).toEqual(['cards', 'closed', 'entries', 'states']);
		// 마당의 공개일 질문 우체통(#871) 여덟 파일
		const yardLetter = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/yard-letter\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(yardLetter?.[1]?.split(' ').sort()).toEqual(['account', 'bounce', 'open-close', 'place', 'presence', 'results', 'sparkle', 'waiting']);
		// 시즌 탭 지난 시즌 구역(#293) 두 파일
		const pastSeasonTab = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/past-season-tab-293\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(pastSeasonTab?.[1]?.split(' ').sort()).toEqual(['card', 'sections']);
		// 지난 시즌의 마당·끝난 시즌 카드·다이어리·관리(#293) 아홉 파일
		const pastSeasonYard = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/past-season-yard-293\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(pastSeasonYard?.[1]?.split(' ').sort()).toEqual(['account-switch', 'became-past-while-open', 'card-only', 'ended-card', 'my-answer', 'other-screens', 'summary-missing', 'turned-past', 'yard']);
		// 다이어리(#281) 다섯 파일 + 질문 상태·닫힌 시즌(#360) + 닫힌 시즌 저장(#385)·글쓰기(#397) + 두 단계·책장·답 동작 메뉴(#480 #483) + 마당 길(#544)
		const diary = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/diary\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(diary?.[1]?.split(' ').sort()).toEqual([
			'action-menu',
			'actions',
			'bookshelf',
			'closed-save',
			'closed-writer',
			'entry',
			'list',
			'principles',
			'question-state',
			'refusals',
			'reload-after-writer',
			'two-step',
			'yard-back',
			'yard-link'
		]);
		// 공개 후 읽기 시트의 로그인 링크(#262) 세 파일 + 남기기 → 카카오(#402)
		const readSheetLogin = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/read-sheet-login\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(readSheetLogin?.[1]?.split(' ').sort()).toEqual(['after-login', 'kakao-leave', 'link', 'sheet']);
		// 남의 아지트(#501) 다섯 파일 + '/' 든 닉네임(#512)
		const azitVisit = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-visit\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(azitVisit?.[1]?.split(' ').sort()).toEqual(['entry', 'principles', 'room', 'season', 'slash-nickname', 'states', 'yard-link']);
		// 남의 아지트 시즌 안 한마디(#511) 여섯 파일 + 요청 결과(#546 #545) 두 파일
		const azitHanmadi = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-hanmadi\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(azitHanmadi?.[1]?.split(' ').sort()).toEqual(['access', 'parity', 'parity-results', 'request-results']);
		// 시즌 안 화면 공통: 목록 카드·한 장 화면(#568), 한 장 한마디·높이·한마디 있음(#590, #587) 열 파일
		const seasonView = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/season-view\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(seasonView?.[1]?.split(' ').sort()).toEqual(['diary', 'draft', 'failure', 'has-comments', 'height', 'list-card', 'loading', 'one-page', 'one-page-hanmadi', 'wide']);
		// 아래 탭 넷·내 아지트(#489, #513) 일곱 파일 + 시작하기 두 카드(#644)
		const azitTab = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-tab\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(azitTab?.[1]?.split(' ').sort()).toEqual(['arrival', 'keepsake-line', 'logout', 'principles', 'room', 'shelf', 'start-cards', 'tabs']);
		// 아지트 주인 말풍선(#552), 말풍선 멈춤(#593) 여덟 파일 + 단추 자리·그림자 1px(#644) 두 파일
		const azitBubble = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-bubble\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(azitBubble?.[1]?.split(' ').sort()).toEqual(['buttons', 'delete-line', 'hidden', 'mine', 'pause', 'principles', 'save', 'shadow', 'sheet', 'visit']);
		// 아지트 12-22(#691): 한 번 재생, 쓰기 안내 숨김, 기념품 카드 누름, 엽서
		const azit691 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-691\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(azit691?.[1]?.split(' ').sort()).toEqual(['card', 'hint', 'play', 'postcard']);
		// 닫힌 시즌의 질문 시트·읽기 시트(#410, #401) 두 파일
		const closedSeason = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/closed-season\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(closedSeason?.[1]?.split(' ').sort()).toEqual(['after-reveal', 'before-reveal', 'my-empty-page']);
		// 종이 글쓰기 Esc(#448)
		expect(e2e).toContain('acceptance/writer-esc/writer-esc.e2e.ts');
		// 내 답 읽기·고치기·미리보기(#479), 이미 답이 있는 질문에 새 답 남기기(#458), 임시 저장된 글·바꿔 남기기 확인(#506 401 포함) 여덟 파일
		// + 글 칸을 눌러 고치기·저장 중·⋯ 메뉴 상자·초점 색·시트 높이(#691) 다섯 파일
		const myAnswer = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/my-answer\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(myAnswer?.[1]?.split(' ').sort()).toEqual(['already-answered', 'card-opens-read', 'card-return', 'edit-mode', 'focus-color', 'more-menu-box', 'new-answer', 'preview', 'read-mode', 'replace-confirm', 'replace-confirm-401', 'save-states', 'sheet-height', 'tap-to-edit', 'temp-saved']);
		// 버튼 그림자·떠 있는 것·단추 크기와 시트 높이 규칙(#691 조각 A) 네 파일
		const buttonRules = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/button-rules\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(buttonRules?.[1]?.split(' ').sort()).toEqual(['floating', 'input-height', 'shadow', 'size-and-sheet']);
		// 마당 내 답 지우기(#525) 네 파일
		const madangDelete = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/madang-delete\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(madangDelete?.[1]?.split(' ').sort()).toEqual(['failures', 'flow', 'same-window', 'window-lines']);
		// 답 동작 메뉴 짧은 탭·포인터로 엶 포커스(#700) 일곱 파일(짧은 탭, 터치 단계, 마우스, 키, Tab, 누름 없는 click, 메뉴 밖 누름)
		const answerMenu = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/answer-menu\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(answerMenu?.[1]?.split(' ').sort()).toEqual(['bare-click', 'keys', 'outside-press', 'press', 'tab', 'tap', 'touch-phases']);
		// 세 탭 제목 한 자리(#478), 둘러보기 말풍선 안 버튼(#476), 질문 세트 카드 그림(#464)
		expect(e2e).toContain('acceptance/tab-title/tab-title.e2e.ts');
		expect(e2e).toContain('acceptance/tour-buttons/tour-buttons.e2e.ts');
		expect(e2e).toContain('acceptance/set-card-art/set-card-art.e2e.ts');
		expect(e2e).toContain('acceptance/page-titles/titles.e2e.ts');
		expect(e2e).toContain('acceptance/page-titles/root-title.e2e.ts');
		expect(e2e).toContain('acceptance/analytics/invite-leak.e2e.ts');
		expect(e2e).toContain('acceptance/analytics/allowlist.e2e.ts');
		expect(e2e).toContain('acceptance/account-delete/delete.e2e.ts');
		expect(e2e).toContain('acceptance/account-delete/look.e2e.ts');
		expect(e2e).toContain('acceptance/account-delete/otp-zero.e2e.ts');
		expect(e2e).toContain('acceptance/account-delete/give-up.e2e.ts');
		expect(e2e).toContain('acceptance/account-delete/give-up-history.e2e.ts');
		// 더보기 연결된 로그인·로그아웃, 계정 삭제 ← 이름(#338) 세 파일 + 로그아웃 시간 제한·가린 번호(#399)
		const moreLogout = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/more-logout\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(moreLogout?.[1]?.split(' ').sort()).toEqual(['delete-back-name', 'login-row', 'logout', 'logout-timeout', 'masked-phone']);
		// 브라우저 기록 하나인 화면(#411 #409) 두 파일
		const historyEntries = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/history-entries\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(historyEntries?.[1]?.split(' ').sort()).toEqual([
			'kakao-leave-unfinished', 'link-login-reveal-back', 'logout-back', 'participant-leave-back', 'reveal-back'
		]);
		// 더보기 가린 번호 스크린리더 이름(#400) 한 파일
		const linkedLogin = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/more-linked-login\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(linkedLogin?.[1]?.split(' ').sort()).toEqual(['sr-name']);
		// 더보기 닉네임 줄 내 사람 아이콘(#465) 한 파일
		const moreIcon = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/more-icon\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(moreIcon?.[1]?.split(' ').sort()).toEqual(['icon']);
		// 더보기 프로필과 프로필 수정(#487) 다섯 파일 + 닉네임 정리 비교(#551)
		const faceChange = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/face-change\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(faceChange?.[1]?.split(' ').sort()).toEqual(['branches', 'everywhere', 'nickname', 'nickname-same', 'profile', 'screen']);
		// 아지트 배치 (가) 2차·시즌 안 머리·방 높이 규칙(#543 #567) 다섯 파일 + 머리(#644) + 내 아지트 머리 닉네임(#677)
		const azitLayout = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/azit-layout\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(azitLayout?.[1]?.split(' ').sort()).toEqual(['head-644', 'head-677', 'mine', 'room-height', 'season-band', 'visit', 'wide']);
		// 컴퓨터 공개일 달력·시각 목록(#461) 세 파일
		const dateTime = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/date-time-desktop\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(dateTime?.[1]?.split(' ').sort()).toEqual(['create', 'manage', 'touch']);
		// 남기기 401 뒤 다른 계정(#757)
		expect(e2e).toContain('grep -q "acceptance/leave-other-account/leave-other-account.e2e.ts"');
		// 열어 둔 마당에서 로그인이 바뀜(#754·#755) 일곱 파일
		const loginChange = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/login-change\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(loginChange?.[1]?.split(' ').sort()).toEqual(['invite-404', 'late-replies', 'leave-login', 'other-tab', 'overlapping-401', 'owner-of-text', 'solo']);
		// 세션 확인 중 남기기·읽기 시트 로그인(#626) 네 파일
		const pendingActions = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/check-pending-actions\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(pendingActions?.[1]?.split(' ').sort()).toEqual(['close-while-waiting', 'leave-while-checking', 'read-sheet-login-while-checking', 'typing-while-waiting']);
		// 시즌 관리의 로그인 갈래(#623), 같은 라우트에서 주소 인자만 바뀜(#625)
		expect(e2e).toContain('grep -q "acceptance/manage-login/manage-401.e2e.ts"');
		expect(e2e).toContain('grep -q "acceptance/same-route-params/param-change.e2e.ts"');
		// 초대장 보내기(#737) 다섯 파일
		const inviteCard = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/invite-card\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(inviteCard?.[1]?.split(' ').sort()).toEqual(['card', 'entries', 'og', 'session', 'share']);
		// 터치 기기 날짜·시각 줄(#746) 두 파일
		const dateTouch = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/date-time-touch\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(dateTouch?.[1]?.split(' ').sort()).toEqual(['computer', 'rows']);
		// 공개 전 마당의 움직임(#765) 네 파일
		const beforeMotion = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/before-reveal-motion\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(beforeMotion?.[1]?.split(' ').sort()).toEqual(['sheets-and-bubbles', 'small-screen', 'stars', 'who-and-stop']);
		// 시즌 만들기 다듬기(#675) 일곱 파일
		const createPolish = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/create-polish\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(createPolish?.[1]?.split(' ').sort()).toEqual(['chosen-card', 'edit-create', 'edit-manage', 'list-double-press', 'season-name', 'step3-look', 'summary']);
		// 둘러보기 말풍선(#462) 두 파일
		const yardTour = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/yard-tour\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(yardTour?.[1]?.split(' ').sort()).toEqual(['after', 'before']);
		// 초대 말풍선 본문 시즌 상태별(#717) 한 파일
		const inviteAfterReveal = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/invite-after-reveal\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(inviteAfterReveal?.[1]?.split(' ').sort()).toEqual(['bubble-body']);
		// 클라이언트 보고(#193) 다섯 파일
		const reports = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/client-reports\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(reports?.[1]?.split(' ').sort()).toEqual(['api-errors', 'errors', 'page-view', 'transport', 'web-vitals']);
		// 넓은 화면 가운데 한 칸(#457) 다섯 파일
		const centerColumn = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/center-column\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(centerColumn?.[1]?.split(' ').sort()).toEqual(['scene-scale', 'screens', 'sheet', 'toast', 'widths']);
		// 마당 불러오기 점·트리 반짝 쉼(#691) 네 파일
		const yardLoading = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/yard-loading\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(yardLoading?.[1]?.split(' ').sort()).toEqual(['loading-dots', 'small-dots', 'tree-focus', 'tree-pulse']);
		// #714 1차 묶음 여섯 파일
		const feedback714 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/feedback-714\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(feedback714?.[1]?.split(' ').sort()).toEqual([
			'keepsake-name',
			'loading-center',
			'read-sheet-chip',
			'reveal-ask-line',
			'reveal-me-ring',
			'reveal-seats'
		]);
		// #714 2차 묶음 여섯 파일
		const feedback714w2 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/feedback-714-w2\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(feedback714w2?.[1]?.split(' ').sort()).toEqual([
			'azit-links',
			'azit-locked',
			'before-reveal-bubble',
			'no-link',
			'people-preview',
			'read-sheet-rows'
		]);
		// #714 2차 묶음 장면 다섯 파일
		const scene714 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/feedback-714-scene\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(scene714?.[1]?.split(' ').sort()).toEqual(['azit-window', 'keepsake-room', 'living-yard', 'tree-ring', 'yard-pause']);
		// #730 A·B 묶음 열두 파일
		const feedback730 = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/feedback-730\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(feedback730?.[1]?.split(' ').sort()).toEqual([
			'bubble-sheet-height',
			'create-double-press',
			'create-name-error',
			'create-theme',
			'manage-table-rows',
			'note-text-size',
			'pencil-beside-text',
			'question-row-gap',
			'read-sheet-me-ring',
			'read-sheet-me-ring-3b1',
			'start-cards-shape',
			'write-pill-2a'
		]);
		// #714 1b 묶음 일곱 파일
		const feedback714b = /for f in ([\w -]+); do\n\s+grep -q "acceptance\/feedback-714b\/\$f\.e2e\.ts" "\$RUNNER_TEMP\/pw-list\.txt"\n\s+done/.exec(e2e);
		expect(feedback714b?.[1]?.split(' ').sort()).toEqual([
			'arrival-postcard',
			'azit-loading',
			'list-cache',
			'list-cache-accounts',
			'list-cache-changes',
			'list-cache-edits',
			'list-cache-more',
			'reveal-bubble'
		]);
		const pw = readFileSync(new URL('../../playwright.config.ts', import.meta.url), 'utf8');
		expect(pw).toContain("'acceptance/**/*.e2e.ts'");
		expect(pw).toMatch(/VITE_DEMO_ROUTES: '1'/);
	});

	it('web-e2e-webkit 작업 명령에 적힌 파일이 모두 있다(#415)', () => {
		const wk = job('web-e2e-webkit');
		const cmd = /npx playwright test[^\n]*\n((?:\s+tests\/[^\n]+\n)+)/.exec(wk);
		const paths = cmd?.[1]?.trim().split(/\s+/) ?? [];
		expect(paths.length).toBeGreaterThan(0);
		for (const p of paths) {
			expect(existsSync(new URL(`../../${p}`, import.meta.url)), `${p}가 없다`).toBe(true);
		}
	});

	it('web-e2e-webkit 작업이 macOS 러너 샤드 5개에서 워커 3개로 돌고 테스트별 시간 JSON을 올린다(#566, #595)', () => {
		// Playwright 기본 워커는 코어의 절반이다. macOS 러너(vCPU 3개)에서는 1개라 786개 테스트가 18분 걸렸다(#566).
		// 939개가 느린 러너에서 19.3분 걸려 20분 제한에 닿았다(main run 50338887552). 그래서 샤드로 나눈다(#595). 지금은 5개다(PR #904, run 53261159500).
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^ {4}runs-on: macos-latest$/m);
		expect(wk).toMatch(/^ {4}name: web e2e \(WebKit 390 \$\{\{ matrix\.shard \}\}\/5\)$/m);
		expect(wk).toMatch(/^ {6}fail-fast: false$/m);
		expect(wk).toMatch(/^ {8}shard: \[1, 2, 3, 4, 5\]$/m);
		expect(wk).toMatch(
			/^ {10}npx playwright test --project=webkit-390 --workers=3 --fully-parallel --shard=\$\{\{ matrix\.shard \}\}\/5 --reporter=github,json$/m
		);
		expect(wk).toMatch(/^ {10}PLAYWRIGHT_JSON_OUTPUT_FILE: \$\{\{ runner\.temp \}\}\/pw-results\.json$/m);
		const upload = /- uses: actions\/upload-artifact@v\d+\n((?: {8}[^\n]*\n| {10}[^\n]*\n?)+)/.exec(wk)?.[1] ?? '';
		expect(upload, 'JSON 산출물 업로드 단계가 없다').not.toBe('');
		expect(upload).toMatch(/^ {10}name: pw-webkit-results-\$\{\{ matrix\.shard \}\}$/m);
		expect(upload).toMatch(/^ {10}path: \$\{\{ runner\.temp \}\}\/pw-results\.json$/m);
		// 실패한 샤드의 시간 JSON도 남긴다(#588 진단 자료)
		expect(upload).toMatch(/^ {8}if: \$\{\{ !cancelled\(\) \}\}$/m);
		expect(wk).not.toMatch(/continue-on-error/);
		expect(wk).not.toMatch(/--retries/);
	});

	it('web-e2e-webkit 작업이 닫힌 시즌·다이어리 폴더 전체를 돌린다(#439)', () => {
		// WebKit에서만 읽기 전용 입력칸 Backspace가 뒤로 가기가 되고, Tab이 버튼을 건너뛴다. chromium 전체 e2e로는 잡히지 않는다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/closed-season$/m);
		expect(wk).toMatch(/^\s+tests\/acceptance\/diary$/m);
	});

	it('web-e2e-webkit 작업이 종이 글쓰기 Esc 파일을 돌린다(#448)', () => {
		// 글쓰기 키 처리는 WebKit에서 다르게 움직일 수 있다(#439 Backspace·Tab). Esc도 두 브라우저에서 본다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/writer-esc\/writer-esc\.e2e\.ts$/m);
	});

	it('web-e2e-webkit 작업이 내 답 읽기 파일을 돌린다(#479)', () => {
		// 열린 시즌의 내 답 읽기도 글을 바꿀 수 없는 글 칸이다. WebKit의 읽기 전용 칸 키 처리(#439)를 두 브라우저에서 본다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/my-answer\/read-mode\.e2e\.ts$/m);
	});

	it('web-e2e-webkit 작업이 글 칸을 눌러 고치기 파일을 돌린다(#691)', () => {
		// 글 칸 누름·고르기·길게 누름은 iOS Safari에서 다르게 움직일 수 있다. 두 브라우저에서 본다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/my-answer\/tap-to-edit\.e2e\.ts$/m);
	});

	it('web-e2e-webkit 작업이 아래 탭 넷 파일을 돌린다(#489)', () => {
		// 아래 탭은 모든 화면에 있다. 탭 넷(한 칸 97px)과 아이콘을 두 브라우저에서 본다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/azit-tab\/tabs\.e2e\.ts$/m);
	});

	it('web-e2e-webkit 작업이 답 동작 메뉴 폴더를 돌린다(#700)', () => {
		// 짧은 탭이 메뉴를 열자마자 닫는 고장은 iOS 실기기에서 나왔다(따라온 click이 메뉴를 닫음). WebKit에서도 본다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/answer-menu$/m);
	});

	it('web-e2e-webkit 작업이 마당 내 답 지우기 파일을 돌린다(#525)', () => {
		// 내 답 읽기 머리의 ⋯ 메뉴·확인 창·지운 뒤 시트 돌아가기를 두 브라우저에서 본다
		const wk = job('web-e2e-webkit');
		expect(wk).toMatch(/^\s+tests\/acceptance\/madang-delete\/flow\.e2e\.ts$/m);
	});
});

/** 작업 본문의 `name:` 줄(작업 머리 바로 다음 줄) 전체. */
function jobNameLine(name: string): string | undefined {
	return job(name).split('\n')[1];
}

/** 작업 본문의 `if:` 줄(4칸 들여쓰기) 값. */
function jobIf(name: string): string | undefined {
	return /^ {4}if: (.*)$/m.exec(job(name))?.[1];
}

/**
 * 집계 job의 if는 샤드 job의 if에서 `!cancelled()`만 `always()`로 바꾼 것이다(#595 QA).
 * 그래서 초안·경로 조건이 샤드 job과 같다. 조건이 어긋나면 샤드가 돌 때 집계 job이 건너뛰고(건너뜀=통과),
 * 샤드가 실패해도 필수 검사가 통과한다.
 */
function expectAggregateIf(status: string, shards: string, filter: 'e2e' | 'server' = 'e2e'): void {
	const shardIf = jobIf(shards);
	// 샤드 job의 if도 통째로 고정한다. 둘을 함께 바꾸면(예: e2e == 'false') 바뀐 PR에서 샤드가 돌지 않고 필수 검사가 건너뜀=통과가 된다.
	expect(shardIf).toBe(
		`\${{ !cancelled() && github.event.pull_request.draft != true && (github.event_name == 'push' || needs.changes.outputs.${filter} != 'false') }}`
	);
	expect(jobIf(status)).toBe(shardIf?.replace('!cancelled()', 'always()'));
}

describe('CI의 필수 검사 이름과 집계(#572, #577, #595, #581)', () => {
	// job `name:`은 main 브랜치 보호의 필수 검사 이름이다(workflow.md "CI 사용 규칙"). 부분 일치가 아니라 줄 전체를 본다.
	it.each([
		['web-e2e-webkit-status', 'web e2e (WebKit 390)'],
		['web-e2e-status', 'web e2e (Playwright Chromium)'],
		['server', 'server (lint, type, test)']
	])('%s 작업의 name 줄이 정확히 필수 검사 이름 "%s"이다', (key, name) => {
		expect(jobNameLine(key)).toBe(`    name: ${name}`);
	});

	it('Chromium 집계 job이 샤드 결과를 모아 샤드 하나라도 실패하면 실패한다', () => {
		const status = job('web-e2e-status');
		const needs = /^ {4}needs: \[([^\]]*)\]$/m.exec(status)?.[1]?.split(',').map((s) => s.trim()) ?? [];
		expect(needs).toEqual(['changes', 'web-e2e']);
		// 실행이 취소돼도 돌아서 실패로 보고한다. !cancelled()면 건너뜀=통과가 될 수 있다.
		expectAggregateIf('web-e2e-status', 'web-e2e');
		expect(status).toMatch(/^ {10}SHARDS: \$\{\{ needs\.web-e2e\.result \}\}$/m);
		expect(status).toMatch(/^ {10}test "\$SHARDS" = "success"$/m);
		expect(status).not.toMatch(/continue-on-error/);
	});

	it('server 집계 job이 테스트 샤드 결과를 모아 샤드 하나라도 실패하면 실패한다(#581)', () => {
		const status = job('server');
		const needs = /^ {4}needs: \[([^\]]*)\]$/m.exec(status)?.[1]?.split(',').map((s) => s.trim()) ?? [];
		expect(needs).toEqual(['changes', 'server-test']);
		// 실행이 취소돼도 돌아서 실패로 보고한다. !cancelled()면 건너뜀=통과가 될 수 있다.
		expectAggregateIf('server', 'server-test', 'server');
		expect(status).toMatch(/^ {10}TESTS: \$\{\{ needs\.server-test\.result \}\}$/m);
		expect(status).toMatch(/^ {10}test "\$TESTS" = "success"$/m);
		expect(status).not.toMatch(/continue-on-error/);
		expect(job('server-test')).not.toMatch(/continue-on-error|--reruns|pytest-rerunfailures/);
	});

	it('server-test 작업이 샤드 5개와 직렬 하나로 돌고, 샤드 수와 --splits가 같다(#589)', () => {
		const st = job('server-test');
		const groups = [...st.matchAll(/^ {10}- \{ group: "(\w+)", label: "([^"]+)" \}$/gm)].map((m) => [m[1], m[2]]);
		expect(groups).toEqual([
			['1', '1/5'],
			['2', '2/5'],
			['3', '3/5'],
			['4', '4/5'],
			['5', '5/5'],
			['serial', '직렬']
		]);
		expect(st).toMatch(
			/^ {12}uv run pytest -n 2 -m "not serial" --splits 5 --group "\$GROUP" --splitting-algorithm least_duration --cov=app --cov-report= --durations=30$/m
		);
		expect(st).toMatch(/^ {12}uv run pytest -m serial --cov=app --cov-report=$/m);
		expect(st).toMatch(/^ {6}fail-fast: false$/m);
		// timeout-minutes만 올려 느린 샤드를 감추지 않는다(#589 금지)
		expect(st).toMatch(/^ {4}timeout-minutes: 20$/m);
	});

	it('WebKit 집계 job이 샤드 결과를 모아 샤드 하나라도 실패하면 실패한다(#595)', () => {
		const status = job('web-e2e-webkit-status');
		const needs = /^ {4}needs: \[([^\]]*)\]$/m.exec(status)?.[1]?.split(',').map((s) => s.trim()) ?? [];
		expect(needs).toEqual(['changes', 'web-e2e-webkit']);
		// 실행이 취소돼도 돌아서 실패로 보고한다. !cancelled()면 건너뜀=통과가 될 수 있다.
		expectAggregateIf('web-e2e-webkit-status', 'web-e2e-webkit');
		expect(status).toMatch(/^ {10}SHARDS: \$\{\{ needs\.web-e2e-webkit\.result \}\}$/m);
		expect(status).toMatch(/^ {10}test "\$SHARDS" = "success"$/m);
		expect(status).not.toMatch(/continue-on-error/);
	});

	it('web-e2e 샤드 job은 실패를 감추지 않는다(continue-on-error·retries 없음)', () => {
		const e2e = job('web-e2e');
		expect(e2e).not.toMatch(/continue-on-error/);
		expect(e2e).not.toMatch(/--retries/);
	});

	it('web-e2e 작업이 샤드 10개·워커 4개로 돌고 테스트별 시간 JSON을 올린다(#577)', () => {
		const e2e = job('web-e2e');
		expect(e2e).toMatch(/^ {4}name: web e2e \(\$\{\{ matrix\.shard \}\}\/10\)$/m);
		expect(e2e).toMatch(/^ {8}shard: \[1, 2, 3, 4, 5, 6, 7, 8, 9, 10\]$/m);
		expect(e2e).toMatch(
			/^ {10}npx playwright test --project=chromium-360 --project=chromium-390 --workers=4 --fully-parallel --shard=\$\{\{ matrix\.shard \}\}\/10 --reporter=github,json$/m
		);
		expect(e2e).toMatch(/^ {10}PLAYWRIGHT_JSON_OUTPUT_FILE: \$\{\{ runner\.temp \}\}\/pw-results\.json$/m);
		const upload = /- uses: actions\/upload-artifact@v\d+\n((?: {8}[^\n]*\n| {10}[^\n]*\n)+)/.exec(e2e)?.[1] ?? '';
		expect(upload, 'JSON 산출물 업로드 단계가 없다').not.toBe('');
		expect(upload).toMatch(/^ {10}name: pw-results-\$\{\{ matrix\.shard \}\}$/m);
		expect(upload).toMatch(/^ {10}path: \$\{\{ runner\.temp \}\}\/pw-results\.json$/m);
	});

	it('실패한 e2e의 화면을 남기고(trace는 끔), web-e2e·web-e2e-webkit이 실패할 때만 test-results를 올린다(#582)', () => {
		const config = readFileSync(new URL('../../playwright.config.ts', import.meta.url), 'utf8');
		expect(config).toMatch(/screenshot: 'only-on-failure'/);
		// 모든 테스트를 기록하는 trace는 CI 샤드를 느리게 해 시간에 민감한 시험을 깼다(PR #603 run 50500801903)
		expect(config).not.toMatch(/trace: '(on|retain-on-failure)'/);
		for (const [name, artifact, cond] of [
			['web-e2e', 'pw-failures', "failure\\(\\) && steps\\.detect\\.outputs\\.present == 'true'"],
			['web-e2e-webkit', 'pw-webkit-failures', 'failure\\(\\)']
		] as const) {
			const steps = [...job(name).matchAll(/- uses: actions\/upload-artifact@v\d+\n((?: {8}[^\n]*\n| {10}[^\n]*\n?)+)/g)].map((m) => m[1] ?? '');
			const traces = steps.find((s) => s.includes(`name: ${artifact}-`));
			expect(traces, `${name}에 trace 업로드 단계가 없다`).toBeDefined();
			expect(traces).toMatch(new RegExp(`^ {8}if: \\$\\{\\{ ${cond} \\}\\}$`, 'm'));
			expect(traces).toMatch(new RegExp(`^ {10}name: ${artifact}-\\$\\{\\{ matrix\\.shard \\}\\}$`, 'm'));
			expect(traces).toMatch(/^ {10}path: web\/test-results\/$/m);
		}
	});

	it('web-e2e-webkit 작업이 돌리는 경로 목록이 기대 목록과 정확히 같다(#572)', () => {
		// 목록에 경로를 더하거나 빼면 ci.yml과 함께 여기도 고친다. 병렬 PR 충돌을 줄이려고 한 줄에 경로 하나를 쓴다.
		const expected = [
			'tests/acceptance/ui/sheet.e2e.ts',
			'tests/acceptance/ui/sheet-in-dialog-focus.e2e.ts',
			'tests/acceptance/visible.e2e.ts',
			'tests/acceptance/flow-14/states.e2e.ts',
			'tests/acceptance/flow-03-reveal/crowd.e2e.ts',
			'tests/acceptance/closed-season',
			'tests/acceptance/diary',
			'tests/acceptance/date-time-desktop',
			'tests/acceptance/date-time-touch',
			'tests/acceptance/leave-other-account',
			'tests/acceptance/past-season-yard-293/became-past-while-open.e2e.ts',
			'tests/acceptance/past-season-yard-293/card-only.e2e.ts',
			'tests/acceptance/past-season-yard-293/ended-card.e2e.ts',
			'tests/acceptance/past-season-yard-293/summary-missing.e2e.ts',
			'tests/acceptance/past-season-yard-293/turned-past.e2e.ts',
			'tests/acceptance/analytics',
			'tests/acceptance/login-change/leave-login.e2e.ts',
			'tests/acceptance/login-change/other-tab.e2e.ts',
			'tests/acceptance/login-change/overlapping-401.e2e.ts',
			'tests/acceptance/login-change/owner-of-text.e2e.ts',
			'tests/acceptance/unnoticed-account-switch',
			'tests/acceptance/yard-tour',
			'tests/acceptance/writer-inert/writer-inert.e2e.ts',
			'tests/acceptance/read-sheet-login/link.e2e.ts',
			'tests/acceptance/read-sheet-people',
			'tests/acceptance/hanmadi',
			'tests/acceptance/azit-hanmadi',
			'tests/acceptance/writer-esc/writer-esc.e2e.ts',
			'tests/acceptance/sending-454',
			'tests/acceptance/my-answer/read-mode.e2e.ts',
			'tests/acceptance/my-answer/tap-to-edit.e2e.ts',
			'tests/acceptance/azit-tab/tabs.e2e.ts',
			'tests/acceptance/madang-delete/flow.e2e.ts',
			'tests/acceptance/azit-layout',
			'tests/acceptance/face-change/nickname-same.e2e.ts',
			'tests/acceptance/azit-bubble/sheet.e2e.ts',
			'tests/acceptance/azit-bubble/save.e2e.ts',
			'tests/acceptance/azit-bubble/pause.e2e.ts',
			'tests/acceptance/azit-691/play.e2e.ts',
			'tests/acceptance/azit-691/card.e2e.ts',
			'tests/acceptance/season-view/one-page.e2e.ts',
			'tests/acceptance/season-view/height.e2e.ts',
			'tests/acceptance/auth-check-failure',
			'tests/acceptance/answer-menu',
			'tests/acceptance/create-polish/edit-create.e2e.ts',
			'tests/acceptance/create-polish/list-double-press.e2e.ts',
			'tests/acceptance/create-polish/season-name.e2e.ts',
			'tests/acceptance/yard-loading/tree-focus.e2e.ts',
			'tests/acceptance/feedback-737',
			'tests/acceptance/contribute-737',
			'tests/acceptance/invite-card/card.e2e.ts',
			'tests/acceptance/invite-card/share.e2e.ts',
			'tests/acceptance/yard-letter/bounce.e2e.ts',
			'tests/acceptance/yard-letter/open-close.e2e.ts',
			'tests/acceptance/yard-letter/results.e2e.ts',
			'tests/acceptance/yard-letter/waiting.e2e.ts'
		];
		const wk = job('web-e2e-webkit');
		const cmd = /npx playwright test[^\n]*\n((?:\s+tests\/[^\n]+\n?)+)/.exec(wk);
		const paths = cmd?.[1]?.trim().split(/\s+/) ?? [];
		expect([...paths].sort()).toEqual([...expected].sort());
	});
});
