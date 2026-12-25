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
| 시즌 만든 사람 닉네임·제목·공개 전 질문은 초대 링크를 연 누구에게나 | 사실표 2절 "시즌 만든 사람의 닉네임", `docs/architecture/contracts/seasons.md:107,115` |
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
| 이용 기록 항목 | 사실표 4절 요청 로그·행동 이벤트·클라이언트 보고 |
| 이용 기록에 닉네임·계정 고유 번호 없음, 일반 기록에 인증 정보 없음 | 사실표 4절·"없음을 확인한 것" 로그의 계정 id, `server/app/logs.py:56-67`, `server/app/main.py:625-632` |
| IP 60초·메모리만, User-Agent 원문 없음 | 사실표 4절 IP·User-Agent, `server/app/features/client_reports/api.py:79-81,158-191,321-353` |
| Cloud Run 기본 요청 로그는 제외 필터로 저장 안 함, 쌓인 것은 30일 | PM 12-26(제외 필터 적용됨, `_Default` 30일) |
| 처리 근거 제15조 제1항 제4호 하나, 동의 항목 없음 | 결정(12-21) |

## 3절 보유 기간

| 본문 사실 | 근거 |
|---|---|
| 계정 정보는 계정이 있는 동안, 삭제 때 지움 | `server/app/features/accounts/service.py:1280-1282`, 사실표 7절 |
| 세션 30일, 정리 작업이 만료 1일 뒤 지움, 로그아웃·삭제 때 바로 | `server/app/jobs/cleanup.py:39,106`, 사실표 1절 세션 토큰 |
| 정리 작업은 하루 한 번 | PM 12-26(12-22 확인), `docs/ops/deploy.md:361-362,639` |
| 답: 지우면 지움, 한 답 규칙, 닫힌·지운 시즌·질문의 답 | 사실표 3절 답 행, `server/app/features/answers/service.py:1082-1093` |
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
| 백업에 사본이 남을 수 있고 정해 둔 기간 뒤 사라짐 | PM 12-26(백업 설정 만듦, 실제 값은 확인 대기). 숫자는 쓰지 않음 |
| 기기 저장소 지우기 | 사실표 6절 |

## 7절 보이는 범위

| 본문 사실 | 근거 |
|---|---|
| 함께한 사람에게 닉네임·얼굴만 | `AGENTS.md` "지켜야 할 원칙" |
| 참여자가 보탠 공개 전 질문의 글은 초대 링크를 연 누구에게나 | `docs/architecture/contracts/seasons.md:587`(`InviteSeason`은 바뀌지 않음), `docs/product/requirements/participant-questions.md` Q-737-4 이유 |
| 보탠 사람 닉네임은 함께한 사람·시즌 주인에게만 | `docs/architecture/contracts/seasons.md:585-587`, `docs/architecture/contracts/answers.md:519,531` |
| 공개 전 답 서버 비공개, 공개 뒤 참여자·주인만, 나만 보기는 작성자만 | `docs/architecture/contracts/answers.md:25-33` |
| 한마디·말풍선·기념품·트리 장식 | 사실표 3절, `docs/architecture/contracts/comments.md:79-80`, `docs/architecture/contracts/azits.md:92,125-132,194,231` |

## 8절 위탁·보관 위치

| 본문 사실 | 근거 |
|---|---|
| Google Cloud: 서버·DB·키·로그, 서울 `asia-northeast3` | PM 12-26, `docs/decisions/0004-hosting.md:19-21` |
| Cloudflare: 웹 화면·API 요청 전달, IP 등 통신 정보를 다룸 | 사실표 5절 API 앞단·웹 호스팅, 조사 3-2(한국 부속서) |
| Cloudflare 보관은 정해진 날 수 없음 | 조사 3-2 보관 기간(Cloudflare 정책 문장) |
| Worker 요청 기록·추적 끔, 실패 때만 `{event, reason}` 한 줄 | PM 12-26(Worker 요청 기록 끔), `infra/worker/wrangler.toml`, 결정(12-21), `docs/ops/logging.md` "Worker 로그 (#647)" |
| Web Analytics: 항목, `/i/` 제외, 원본 7일·줄여 보관·조회 6개월 | `docs/ops/analytics.md` "처리방침에 쓸 사실", 조사 3-1, PM 12-26(운영에서 켜짐) |
| 카카오는 위탁 아님 | 결정(12-21) |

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
| 기기 저장소 항목 | 사실표 6절 |
| 측정용 쿠키·기기 id 없음 | 사실표 "없음을 확인한 것" |
| Web Analytics는 쿠키·기기 저장소 없음 | 조사 3-1(`cloudflare.com/web-analytics/`) |
| 브라우저 경로 5개 | 조사 2절(확인 표시가 있는 것만. Firefox·삼성 인터넷 제외) |
| 지금은 웹뿐 | 결정(12-21) |

## 11–16절

| 본문 사실 | 근거 |
|---|---|
| 행태정보 기록 항목, 끄는 설정 없음 | 사실표 4절 클라이언트 보고, 결정(12-21), `docs/product/requirements/measurement-and-errors.md:255-260` |
| 시각·시즌 번호·요청 번호로 이어질 수 있음, 웹 오류 메시지 거르기 | `server/app/features/client_reports/api.py:126-138,409-416,477-505` |
| 앱에서 할 수 있는 일(바꾸기·고치기·지우기·보탠 질문 고치기) | 사실표 2·3절, `docs/architecture/contracts/seasons.md` "질문 보태기 (#737)" |
| 안전성 조치 | 사실표 1절(해시·쿠키 속성), `docs/architecture/contracts/answers.md:25-33` |
| 보호책임자 장예진, 운영자, ask.retrospect@gmail.com | 결정(12-21) |
| 구제 기관 3곳의 누리집·전화 | 조사 1절(개인정보위 안내와 각 기관 누리집 대조) |
| 개정 7일 전 알림, 중대한 변경은 개정 전 | 결정(12-21) |
