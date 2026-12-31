# 처리방침 본문의 근거 (#120)

> 독자: 대표, PM, qa-reviewer, test-designer. 상태: 초안 (2026-12-26, content-writer). 본문은 `docs/legal/privacy-policy.md`다. 이 파일은 본문 사실마다 근거를 절 순서로 적는다. 화면에 나오지 않는다.
>
> 근거 약칭: 사실표 = `privacy-policy-facts.md`(12-20, 절 이름으로 적음), 조사 = `privacy-policy-facts-1226.md`(12-26 웹 조사), PM = 12-26 PM이 알려 준 운영 사실(대표나 PM 확인), 결정 = 12-21 대표 결정(#120 댓글, PM 보드 #207). 코드 줄은 12-26 작업 폴더 기준이다. 법 해석은 하지 않았다.

## 한눈에 보기·머리

| 본문 사실 | 근거 |
|---|---|
| 질문 → 답 → 정해진 날 함께 공개 | `AGENTS.md` "우리가 만드는 것" |
| 운영자 장예진, 개인 운영, 사업자 등록 없음, ask.retrospect@gmail.com | 결정(12-21) |
| 시행일 2026년 12월 00일 | PM 12-26(게시 PR에서 채움) |
| 로그인은 카카오만 | PM 12-26 |

## 1절 목적

| 본문 사실 | 근거 |
|---|---|
| 카카오 로그인, 계정 삭제 때 카카오로 다시 확인 | 사실표 5절 카카오 로그인, `server/app/features/accounts/service.py:1207-1222` |
| 시즌·질문·답·한마디·아지트를 보여 줌 | 사실표 3절 |
| 초대 링크를 연 사람에게 보이는 것은 7절에 적음 | 7절 행 참고 |
| 광고·광고 업체 도구 없음 | 사실표 "없음을 확인한 것" 광고·외부 분석 스크립트 |

## 2절 항목

| 본문 사실 | 근거 |
|---|---|
| 카카오 회원번호만 읽고 해시만 보관. 따로 동의받는 항목 없음 | `server/app/kakao.py:190-201,242-250`, `server/app/security/keys.py:197-211`, 서버 인가 주소에 `scope` 없음(`server/app/kakao.py:159-168`), PM 12-26(동의 항목 없음) |
| 닉네임·얼굴 보관, 모든 답에 닉네임 사본, 바꾸면 사본도 바뀜 | 사실표 2절 닉네임·얼굴, `server/app/db/models.py:154-169,353` |
| 답·한마디·아지트 말풍선·시즌 이름·질문·공개일 | 사실표 3절 |
| 보탠 질문의 글과 보탠 사람 보관 | `server/app/db/models.py:329-333`(`added_by_user_id`), `docs/architecture/contracts/seasons.md:527-537`(#737) |
| 세션은 해시만, 원문은 쿠키 | 사실표 1절 세션 토큰, `server/app/security/tokens.py:35-42` |
| 계정 만든 시각 | 사실표 1절(용도 확인 못 함) |
| 닉네임·얼굴 변경권 각 1장 | `server/app/db/models.py:175-185` |
| 잡아 둔 닉네임·얼굴 30일, 닉네임 비교 값 포함 | 사실표 2절 잡아 둔 이름·아이콘, `server/app/db/models.py:541`, `server/app/features/accounts/service.py:389` |
| 얼굴 후보·닉네임 제안 요청 기록(시각) | 사실표 2절, `server/app/db/models.py:531-546,587-602` |
| 공개일 연출을 본 기록, 얼굴 장식 명단 | 사실표 3절 연출 본 기록·얼굴 장식 명단, `server/app/db/models.py:366-422` |
| 이용 기록 항목 | 사실표 4절 요청 로그·행동 이벤트 |
| 화면 보기·성능·오류 보고 항목: 플랫폼, 웹 버전(`build`), 브라우저·큰 버전·OS, 로그인 여부, 성능 값, 오류의 `source`·메시지·스택, API 주소 형식·결과 코드·요청 번호 | `server/app/features/client_reports/api.py:480-488,507-560,569` (QA 12-26 지적 반영) |
| 닉네임·계정 고유 번호는 일부러 적지 않음. 웹 오류 메시지는 거른 뒤에도 글자가 남을 수 있어 11절을 가리킴 | `server/app/logs.py:56-67`, `server/app/main.py:625-632`, `server/app/features/client_reports/api.py:520-521` |
| IP 60초·메모리만, 대상은 화면 보기·성능·오류 보고. 오래된 기록은 다음 보고 때(또는 서버가 꺼질 때) 버림. User-Agent 원문 없음 | `server/app/features/client_reports/api.py:79-81,158-191,321-353` (`_Window.admit`은 보고가 올 때만 지움) |
| Cloud Run 기본 요청 로그는 제외 필터로 저장 안 함, 쌓인 것은 30일 | PM 12-26(제외 필터 적용됨, `_Default` 30일) |
| 처리 근거 제15조 제1항 제4호 하나, 동의 항목 없음 | 결정(12-21) |

## 3절 보유 기간

| 본문 사실 | 근거 |
|---|---|
| 계정 정보는 계정이 있는 동안, 삭제 때 지움 | `server/app/features/accounts/service.py:1280-1282`, 사실표 7절 |
| 세션 30일, 정리 작업이 만료 1일 뒤 지움, 로그아웃·삭제 때 바로 | `server/app/jobs/cleanup.py:39,106`, 사실표 1절 세션 토큰 |
| 정리 작업은 하루 한 번 | PM 12-26(12-22 확인), 대표 12-31 확인(매일 04:30 서울, 켜짐), `docs/ops/deploy.md:361-362,639` |
| 답: 지우면 지움. 다른 사람에게 보이는 내 답이 그 시즌에 하나뿐이면 못 지움, 다른 답을 하나 더 남기면 지울 수 있음, 혼자 시즌·지운 시즌은 규칙 없음. 닫힌 시즌은 답을 더 남길 수 없어(`season_closed`) 시즌을 다시 열거나 계정을 삭제해야 지울 수 있음. 닫힌·지운 시즌·질문의 답은 고칠 수 없고 지울 수 있음 | `server/app/features/answers/rules.py:96-115`(`hide_problem`), `server/app/features/answers/service.py:929-931,1082-1093` |
| 보탠 사람이 지우면 지움 | `server/app/features/seasons/service.py:1740-1764` |
| 잡아 둔 기록은 30일 뒤 남이 그 이름·얼굴을 쓰면 지워질 수 있음 | `server/app/features/accounts/service.py:411-422`(`_HOLD_SQL`) |
| 한마디: 지우면 지움, 답·계정이 지워지면 함께 | 사실표 3절 한마디, `server/app/db/models.py:427-432` |
| 지운 시즌의 제목·질문·주인의 답은 주인이 계정을 삭제할 때까지 | `server/app/features/seasons/service.py:1396-1397`, `docs/product/requirements/retention.md` 4번(계정 삭제 때 남의 답 없는 시즌은 지움) |
| 지운 질문의 글은 시즌이 있는 동안 | `docs/product/requirements/retention.md` 5번, `docs/architecture/contracts/seasons.md:308` |
| 보탠 질문은 답이 없을 때 보탠 사람이 지움 | `docs/architecture/contracts/seasons.md:308`, `docs/product/requirements/participant-questions.md` Q-737-2 |
| 이용 기록 90/30/14일, 서울 저장소 | PM 12-26(로그 버킷 events 90일·errors 30일·requests 14일, 서울), `docs/ops/logging.md:12-14` |
| Error Reporting 30일 | 사실표 4절 서버 오류 로그(Google 문서) |
| 예약 작업 기록 30일, 위치 global | PM 12-26(`_Default` 30일 global), 조사 4절 `_Default` |
| 예약 작업 기록 내용: 개수와 실패 이유 | `server/app/jobs/cleanup.py:122-141`, 사실표 4절 예약 작업 로그 |
| 잡아 둔 이름·얼굴, 요청 기록, 연출 기록, 장식 명단은 계정 삭제까지 | `docs/product/requirements/retention.md` "기록 표" 2·3번과 "이미 기간이 있는 것", `docs/architecture/contracts/cleanup-job.md:15`, PM 12-26(지금 코드 그대로 적음) |
| 요청 기록은 다음 요청 때 1시간 지난 것을 지움 | `server/app/features/accounts/service.py:885-894`(retention.md 인용) |
| 기기 저장소는 10절 | 사실표 6절 |

## 4절 만 14세 미만

| 본문 사실 | 근거 |
|---|---|
| "만 14세 미만 아동의 개인정보는 원칙적으로 받지 않습니다." | 결정(12-21). 나이를 묻거나 막는 코드는 없다(사실표 "레포에 없는 사실" 9) |

## 5절 파기

| 본문 사실 | 근거 |
|---|---|
| 정리 작업이 세션을 지움 | `server/app/jobs/cleanup.py:106` |
| 계정 삭제는 카카오로 다시 확인 | `server/app/features/accounts/service.py:1207-1222` |
| 기록을 DB에서 지움, 익명으로 안 바꿈 | `server/app/features/accounts/service.py:1236-1282`(`delete` 문장) |
| 내 답·한마디·남의 한마디 삭제, 세션 삭제 | 사실표 7절 |
| 남의 답 없는 시즌 삭제, 있는 시즌은 주인만 비움 | `server/app/features/accounts/service.py:1240-1257` |
| 보탠 질문: 답 없으면 지움, 있으면 글 남기고 보탠 사람 비움, 마지막 하나는 남김 | `server/app/features/accounts/service.py:1140-1166`(`_contributed_to_delete`), `docs/architecture/contracts/accounts-delete.md` "보탠 질문 (#737)" |
| 얼굴 장식 명단·잡아 둔 기록·요청 기록·연출 기록 삭제 | 사실표 7절(FK CASCADE) |
| 카카오 연결 끊기, 실패해도 삭제 유지, 재시도 없음 | `server/app/features/accounts/api.py:668-675`, `docs/architecture/contracts/accounts-delete.md:128-132,173` |
| 이용 기록은 안 지우고 기간이 지나면 사라짐 | `docs/decisions/0010-ops-logs-seoul-buckets.md:12,29-30` |
| 삭제 이벤트 한 줄, 계정 번호 없음 | `server/app/features/accounts/api.py:580,675` |
| 백업에 사본이 남을 수 있음. 자동 백업 하루 한 번, 최근 7개 보관(날짜가 아니라 개수), 넘으면 오래된 것부터 지움. 시점 복구용 거래 기록 7일 | 대표 12-31 gcloud 확인(자동 백업 켜짐, `retainedBackups` 7·`COUNT`, 시점 복구 켜짐, 거래 기록 7일). 백업 위치는 확인 전(`backupConfiguration.location` 없음). 수동 백업 유무는 확인하지 않음 |
| 기기 저장소 지우기 | 사실표 6절 |
| 계정을 삭제한 기기에서 로그인한 적이 있다는 표시를 지움 | 결정(12-30, 대표 승인 "네"), 규칙 `docs/design/flows/landing-120.md` "처리방침에 넣을 글" |

## 7절 보이는 범위

| 본문 사실 | 근거 |
|---|---|
| 참여자 = 다른 사람에게 보이는 답을 남긴 사람. 공개일 뒤에 남긴 사람도 포함 | `server/app/features/answers/rules.py:31-40,64-72` |
| 초대 링크를 연 누구에게나: 주인 닉네임, 제목, 공개일, 함께한 사람 수, 닫힘 여부, 공개일 전 질문 글(보탠 질문 포함). 공개 뒤 공개일 질문 글 | `server/app/features/seasons/api.py:549-567`, `server/app/features/seasons/service.py:475,791`(QA 인용), `docs/architecture/contracts/seasons.md:587` |
| 사람 정보는 닉네임·얼굴, 카카오 회원번호는 안 보임 | `AGENTS.md` "지켜야 할 원칙", 사실표 1절 카카오 회원번호(해시만 저장) |
| 트리 장식 얼굴은 참여자·시즌 주인에게 | QA 12-26 지적(`server/app/features/answers/service.py` 시즌 요약). content-writer는 이 줄을 다시 읽지 않았다 |
| 아지트는 공개된 함께한 시즌만, 지운 시즌·혼자 시즌 제외 | `server/app/features/azits/service.py:247-261`(`_joint_where`) |
| 기념품은 그 사람의 나만 보기가 아닌 답이 있는 공개된 시즌의 해·종류. 함께하지 않은 시즌·혼자 시즌·지운 시즌도 든다(시즌 종류를 거르는 조건이 없음) | `server/app/features/azits/service.py:151-181`(`list_keepsakes`) |
| 보탠 사람 닉네임은 함께한 사람·시즌 주인에게만 | `docs/architecture/contracts/seasons.md:585-587`, `docs/architecture/contracts/answers.md:519,531` |
| 공개 전 답 서버 비공개, 공개 뒤 참여자·주인만, 나만 보기는 작성자만 | `docs/architecture/contracts/answers.md:25-33` |
| 한마디·말풍선·기념품·트리 장식 | 사실표 3절, `docs/architecture/contracts/comments.md:79-80`, `docs/architecture/contracts/azits.md:92,125-132,194,231` |

## 8절 위탁·보관 위치

| 본문 사실 | 근거 |
|---|---|
| Google Cloud: 서버·DB·키·로그, 서울 `asia-northeast3` | PM 12-26, 대표 12-31 확인(DB `asia-northeast3`), `docs/decisions/0004-hosting.md:19-21` |
| Cloudflare: 웹 화면·API 요청 전달, IP 등 통신 정보를 다룸 | 사실표 5절 API 앞단·웹 호스팅, 조사 3-2(한국 부속서) |
| Cloudflare 보관은 정해진 날 수 없음 | 조사 3-2 보관 기간(Cloudflare 정책 문장) |
| Worker 요청 기록·추적 끔, 실패 때만 `{event, reason}` 한 줄 | PM 12-26(Worker 요청 기록 끔), `infra/worker/wrangler.toml`, 결정(12-21), `docs/ops/logging.md` "Worker 로그 (#647)" |
| Web Analytics: 항목, 원본 7일·줄여 보관·조회 6개월 | `docs/ops/analytics.md` "처리방침에 쓸 사실", 조사 3-1, PM 12-26(운영에서 켜짐) |
| Web Analytics는 로그인하기 전 첫 화면과 이 처리방침 화면에서만 보냄(처리방침 화면은 로그인한 사람이 열어도 보낼 수 있음). 그 밖의 화면·초대 링크 화면에서는 안 보냄. 보내는 값은 "처음 불러온 주소"가 아니라 "화면 주소" | PM 12-26(#787 범위를 좁힌 뒤의 사실. 앞서 말한 "주소에 이용자 정보가 들어가지 않는 화면" 문장을 대체). 지금 코드는 `/i/`만 막는다(`web/src/lib/platform/analytics.ts:2-3,22,33-38`, QA 12-26). #787 배포 뒤에 게시 |
| Web Analytics가 보내는 값에 성능을 잴 때 쓴 화면 요소의 이름(태그·id·클래스, 이용자가 쓴 글·닉네임은 없음)과 가장 크게 보인 그림의 주소(있을 때, 앱의 그림 파일)가 든다 | `beacon.min.js` 2026.10.1을 읽음, 12-26 PM·QA. content-writer는 비콘 파일을 직접 읽지 않았다 |
| Worker 요청 기록·추적 끔, 실패 땐 이유 한 줄 | 위 행과 같음. 본문은 서버 내부 말을 쉬운 말로 바꿈 |
| 카카오는 위탁 아님 | 결정(12-21) |
| 응답에 NEL·`Report-To: cf-nel`이 붙고 브라우저가 실패 보고를 nel.cloudflare.com으로 보낼 수 있음 | PM 12-26(운영 두 주소 응답 헤더, success_fraction 0.0, max_age 604800). 보고 내용은 미확인 |
| 로그인하지 않은 요청 셋에 Set-Cookie 없음(10절은 서비스가 직접 쓰는 것만 적음) | PM 12-26(웹 첫 화면, `/health`, `/auth/methods` 응답) |

## 9절 국외 이전

| 본문 사실 | 근거 |
|---|---|
| 예약 작업 기록은 `global` 버킷, 한국 밖 데이터센터에 저장·이동 가능 | 조사 4절(`_Default` global 설명), PM 12-26 |
| Cloudflare 이전 국가 15곳, 항목, 방법 | 조사 3-2 한국 부속서 3절(`cloudflare.com/ko-kr/privacypolicy/southkorea-addendum/`). Cloudflare가 자기 처리를 적은 표다 |
| Cloudflare 연락처 | 조사 3-2(`privacyquestions@cloudflare.com`, 101 Townsend St., San Francisco) |
| Web Analytics는 미국, 가까운 데이터센터에서 처리 | `docs/ops/analytics.md` "처리방침에 쓸 사실" |
| 근거 "제28조의8 제1항 제3호" | 조사 5절(조문 인용), 조사 3-2(Cloudflare의 같은 표기). 우리 표에 써도 되는지는 확인 필요 |
| 거부 방법: 끄는 설정 없음, 계정 삭제 | 결정(12-21 "행태정보 끄는 설정 없음")과 같은 방향이다. 국외 이전을 끄는 화면이 없다는 점은 content-writer가 화면 코드를 검색하지 않았다. 가정이다(PM 확인 필요) |

## 10절 쿠키·기기 저장소

| 본문 사실 | 근거 |
|---|---|
| 쿠키 두 개와 속성·기간 | `server/app/features/auth/web_session.py:29-30,79-89`, `server/app/features/auth/kakao_state.py:7-13,37-58` |
| 기기 저장소 항목과 들어 있는 것(`draft:`: 본문·계정 고유 번호·고친 시각·이름에 초대 코드, `seen:` 일부에 초대 코드, `kakaoReturn`: 돌아갈 주소·초대 코드·질문 번호) | 사실표 6절, `web/src/lib/platform/types.ts:21-30`, `web/src/lib/features/answer/draft.ts:60`, `web/src/lib/features/yard/bubbles.ts:12-13`, `web/src/lib/platform/web/tab.ts:23-30` |
| `iconDraft`: 후보 얼굴 목록, 커서, 계정 고유 번호(`ownerUserId`) | `web/src/lib/platform/types.ts:47-52` |
| `draft:` 지우기: 30일 지난 글은 그 브라우저에서 서비스를 열면(시작 때) 지움, 다른 계정으로 로그인하면 앞 계정의 글을 지움 | `web/src/lib/features/answer/drafts.ts:25-31` |
| `analytics:carried-notice`(이 탭의 임시 저장소): 로그인 뒤 한 번 보여 줄 안내 글. 첫 화면에서 로그인해 새 문서로 넘어갈 때 쓰고, 보여 주면 바로 지우고, 아니면 탭을 닫을 때 사라짐. #787 배포 뒤 참이 되는 줄 | PM 12-26(`retro-cwa` 24f1f94a), `web/src/lib/platform/analytics.ts` `CARRY_KEY`·`carryNoticeToNewDocument`·`takeCarriedNotice`(읽음) |
| `sveltekit:…` 임시 저장소: 화면 상태, 입력하던 초대 코드 | QA 12-26(운영 번들 키 이름), `web/src/lib/features/season/CodeEntry.svelte:28-33`. 저장된 값은 열어 보지 않음 |
| 기기 저장소 `hasLoggedIn`: 표시 하나(계정·이름·시각 없음), 로그아웃·계정 삭제·로그인 끝 확인 때 지움. 지금 로그인했는지는 탭 메모리에만 두고 기기에는 이 표시만 남김 | 결정(12-30, 대표 승인 "네"), 규칙 `docs/design/flows/landing-120.md`. 구현 코드는 확인하지 않음. 표시가 배포되기 전에 본문에 넣음 |
| 측정용 쿠키·기기 id 없음 | 사실표 "없음을 확인한 것" |
| Web Analytics는 쿠키·기기 저장소 없음 | 조사 3-1(`cloudflare.com/web-analytics/`) |
| 브라우저 경로 5개 | 조사 2절(확인 표시가 있는 것만. Firefox·삼성 인터넷 제외) |
| 지금은 웹뿐 | 결정(12-21) |

## 11–16절

| 본문 사실 | 근거 |
|---|---|
| 행태정보 기록 항목, 끄는 설정 없음 | 사실표 4절 클라이언트 보고, 결정(12-21), `docs/product/requirements/measurement-and-errors.md:255-260` |
| 시각·시즌 번호·요청 번호로 이어질 수 있음, 웹 오류 메시지 거르기 | `server/app/features/client_reports/api.py:126-138,409-416,477-505` |
| 앱에서 할 수 있는 일(바꾸기·고치기·지우기) | 사실표 2·3절 |
| 보탠 질문 고치기·지우기 조건: 공개일 전, 시즌 열림, 보태기 마감 전, 답 없음, 마지막 남은 질문은 못 지움 | `server/app/features/seasons/service.py:1577-1586,1740-1763` |
| 안전성 조치 | 사실표 1절(해시·쿠키 속성), `docs/architecture/contracts/answers.md:25-33` |
| 보호책임자 장예진, 운영자, ask.retrospect@gmail.com | 결정(12-21) |
| 구제 기관 3곳의 누리집·전화 | 조사 1절(개인정보위 안내와 각 기관 누리집 대조) |
| 알리는 방법: "이 화면에 시행 7일 전에 올려 알립니다". 중대한 변경은 개정 전에 알림 | 결정(12-21 "서비스 안 공지")의 지금 되는 모양. 앱에 공지 자리가 없음(`docs/design/flows/privacy-120.md` Q-120b). PM 12-26 지시 |
| Web Analytics 전송 시점: 화면을 열거나 떠날 때 | `docs/ops/analytics.md` "방식" 4(불러오기가 끝날 때와 탭을 숨길 때 보고) |
