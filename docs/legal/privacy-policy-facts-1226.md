# 처리방침 빈칸 사실 조사 (#120)

확인한 날은 모든 줄이 2026-12-26이다. 확실함: 확인(1차 자료 원문을 읽음) / 추정(원문에서 이끌어 냄) / 찾지 못함. "법 확인 필요"는 법 해석이라 전문가나 기관의 확인이 필요하다는 뜻이다. 페이지는 로그인 없이 받은 HTML로 읽었다. 실제 기기 화면은 보지 않았다.

## 1. 구제 기관 (초안 15절, 대표 확인 13)

| 기관 | 누리집 | 전화 | 확실함 |
|---|---|---|---|
| 개인정보침해신고센터 | privacy.kisa.or.kr | 국번없이 118 | 확인 |
| 개인정보분쟁조정위원회 | www.kopico.go.kr | 1833-6972 | 확인 |
| 경찰청 사이버범죄 신고시스템(ECRM) | ecrm.police.go.kr | 국번없이 182 | 확인 |
| 대검찰청 | www.spo.go.kr | 국번없이 1301 | 대표전화는 확인. "사이버수사" 전용 창구는 찾지 못함 |

- 출처 https://pipc.go.kr/np/default/page.do?mCode=H010000000 : "1. 개인정보분쟁조정위원회 : (국번없이) 1833-6972 (www.kopico.go.kr) 2. 개인정보침해신고센터 : (국번없이) 118 (privacy.kisa.or.kr) 3. 경찰청 사이버범죄신고시스템 : (국번없이) 182 (ecrm.police.go.kr)"
- 기관 페이지 대조: https://privacy.kisa.or.kr/main.do "TEL. 118" / https://www.kopico.go.kr/main/main.do "전화번호 1833-6972" / https://ecrm.police.go.kr "민원대표전화 182(유료)" / https://www.spo.go.kr/site/spo/main.do "대표전화 : 국번없이 1301 (유료)"
- 초안과 다름: 개인정보위의 처리방침과 대검찰청의 처리방침(https://www.spo.go.kr/site/spo/07/10704010000002018100812.jsp )은 둘 다 위 세 곳만 적는다. 두 목록에 대검찰청은 없다.
- 초안과 다름: "경찰청 사이버수사"의 지금 표기는 "경찰청 사이버범죄 신고시스템(ECRM)"이다.

## 2. 쿠키를 막는 경로 (초안 10절, 대표 확인 20)

자사 쿠키 `__Host-session`까지 막는 메뉴를 찾았다. "서드 파티 쿠키 차단"은 다른 사이트의 쿠키만 막는다.

| 브라우저 | 경로 | 출처와 근거 문장 | 확실함 |
|---|---|---|---|
| Chrome (컴퓨터) | 더보기 > 설정 > 개인 정보 보호 및 보안 > 사이트 설정 > 추가 콘텐츠 설정 > 기기 내 사이트 데이터 > "사이트에서 기기에 데이터를 저장하도록 허용하지 않음" | https://support.google.com/chrome/answer/14114868?hl=ko "추가 콘텐츠 설정 기기 내 사이트 데이터를 클릭합니다." 자사 쿠키라는 근거: https://support.google.com/chrome/answer/95647?hl=ko "퍼스트 파티 쿠키를 관리하려면 Chrome의 기기 내 사이트 데이터에 관해 자세히 알아보세요." | 확인 |
| Chrome (Android) | 더보기 > 설정 > 사이트 설정 > 기기 내 사이트 데이터 | https://support.google.com/chrome/answer/14114868?hl=ko&co=GENIE.Platform%3DAndroid "'고급'에서 사이트 설정 기기 내 사이트 데이터를 탭합니다." | 확인 |
| Edge (컴퓨터) | 설정 및 기타 > 설정 > 개인 정보, 검색 및 서비스 > 쿠키 > "사이트에서 쿠키 데이터를 저장하고 읽을 수 있도록 허용(권장)" 끄기 | https://support.microsoft.com/ko-kr/edge/manage-cookies-in-microsoft-edge-view-allow-block-delete-and-use "모든 쿠키를 차단하려면 … 허용(권장)을 비활성화합니다." | 확인 |
| Safari (Mac) | Safari > 설정 > 고급 > 모든 쿠키 차단 | https://support.apple.com/ko-kr/guide/safari/ibrw850f6c51/mac "'모든 쿠키 차단'을 선택하여 쿠키를 비활성화합니다." | 확인 |
| Safari (iPhone) | 설정 > 앱 > Safari > 고급 > 모든 쿠키 차단 | https://support.apple.com/ko-kr/105082 (게시일 2026-09-21) "'설정'으로 이동하여 '앱'을 탭하고 Safari를 선택한 다음 '고급'을 탭합니다." | 확인 |
| Firefox (컴퓨터) | 설정 > 개인 정보 및 보안 > 향상된 추적 방지 기능 > 사용자 지정 > 쿠키 > "모든 쿠키 (웹 사이트가 깨질 수 있음)" | 순서: https://support.mozilla.org/en-US/kb/block-websites-storing-cookies-site-data-firefox (자동 접속을 막아 본문을 못 읽음. 검색 요약으로만 봄). 이름: Mozilla 한국어 번역 파일 https://raw.githubusercontent.com/mozilla-l10n/firefox-l10n/main/ko/browser/browser/preferences/preferences.ftl ".label = 모든 쿠키 (웹 사이트가 깨질 수 있음)" | 메뉴 이름은 확인, 순서는 추정 |
| 삼성 인터넷 | (휴대폰) 설정 > 앱 > 삼성 인터넷 > 삼성 인터넷 설정 > Sites and downloads > Site permissions > Cookies > Block all cookies | https://www.samsung.com/uk/support/mobile-devices/what-are-cookies-and-how-do-i-enable-or-disable-them-on-my-samsung-galaxy-device/ "Tap Site permissions … Tap Cookies … Block all cookies" | 영국 영문 페이지로 확인. 한국어 메뉴 이름은 찾지 못함 |

- 초안과 다름: 초안의 Safari 경로 "설정 > Safari > 고급"에는 "앱" 단계가 없다.

## 3. Cloudflare (대표 확인 9, 10, 21)

### 3-1. Web Analytics 보관 기간

- 원본(표본을 뽑지 않은) 데이터 7일. 그 뒤 약 10%로 줄여 오래 보관. 조회는 지난 6개월까지. 확인.
- 출처 https://developers.cloudflare.com/web-analytics/faq/ (2026-07-14 갱신): "We store the unsampled data for 7 days." / "We also aggregate it down so it's around 10% of the original volume for long-term storage." / "Currently, you can access data for the previous six months."
- 줄인 데이터를 지우는 날: 찾지 못함. "6개월 뒤 삭제"라는 문장은 없다.
- 쿠키와 기기 저장소를 쓰지 않음: 확인. https://www.cloudflare.com/web-analytics/ "does not use any client-side state, such as cookies or localStorage"

### 3-2. 요청에서 다루는 정보와 처리 나라

- 다루는 정보: IP 주소, 트래픽 경로 정보, 시스템 구성 정보, 그 밖의 트래픽 정보. 확인. https://www.cloudflare.com/ko-kr/privacypolicy/southkorea-addendum/ "처리되는 정보에는 IP 주소, 트래픽 라우팅 데이터, 시스템 구성 정보 및 … 트래픽과 관련된 기타 정보가 포함될 수 있으며, 이에 한정되지 않습니다."
- 주된 저장 위치: 미국과 유럽 경제 지역. 확인. https://www.cloudflare.com/privacypolicy/ "We primarily store your information in the United States and the European Economic Area."
- 이전 국가(Cloudflare 한국 부속서 3절): "미국, 영국, 싱가포르, 호주, 독일, 포르투갈, 프랑스, 일본, 캐나다, 네덜란드, UAE, 인도, 멕시코, 말레이시아, 스웨덴". 시기와 방법: "네트워크를 통해, 개인정보 수집 시점에". 근거 표기: "제28조의8 … 1항3호(계약의 이행)". 확인. 다만 이 표는 Cloudflare가 자기 처리를 적은 것이다. 우리 표에 그대로 옮겨도 되는지는 법 확인 필요.
- 연락처: privacyquestions@cloudflare.com, dpo@cloudflare.com, 101 Townsend St., San Francisco. 확인. 출처는 위 privacypolicy.
- 보관 기간: 고정된 날 수가 없다. 확인. 같은 페이지 "for a period of time that is consistent with the business purposes". 이 문장은 Cloudflare 자신의 정책이다.
- 보안 이벤트(대시보드): 모든 요금제에서 최대 지난 31일. 확인. https://developers.cloudflare.com/waf/analytics/security-events/ "Up to the last 31 days"
- 트래픽 분석: 모든 요금제에서 적어도 지난 30일 조회. 요금제별 최대 기간은 읽지 않음. 확인. https://developers.cloudflare.com/analytics/account-and-zone-analytics/zone-analytics/ "Every plan can view at least the last 30 days."
- 위 두 줄은 대시보드의 조회 기간이다. Cloudflare 안의 보관 기간과 같다는 문장은 찾지 못함.
- Pages 정적 파일 요청 기록의 보관 기간: 찾지 못함. Pages Functions 로그는 실시간 보기만 제공한다. https://developers.cloudflare.com/pages/functions/debugging-and-logging/ "Pages Functions provide real-time log tailing. For persistent log storage … use Workers Observability"

### 3-3. 쿠키

출처 https://developers.cloudflare.com/fundamentals/reference/policies-compliances/cloudflare-cookies/ (2026-11-10 갱신). 쿠키마다 켜야 하는 기능이 있다.

| 쿠키 | 붙는 조건 |
|---|---|
| `__cf_bm` | Bot Management 또는 Bot Fight Mode. 30분 동안 쓰지 않으면 끝남 |
| `cf_clearance` | JavaScript Detections, 챌린지 |
| `_cfuvid` | Rate Limiting Rule에서 해당 옵션을 쓸 때만 |
| `__cflb` / `__cfwaitingroom` / `__cfseq` / `cf_ob_info`, `cf_use_ob` | Load Balancer 세션 고정 / Waiting Room / Sequence rules / Always Online |

- 근거: "places the __cf_bm cookie on end-user devices that access customer sites protected by Bot Management or Bot Fight Mode"
- Bot Fight Mode는 대시보드에서 켜는 절차가 있다. 켜면 JavaScript Detections도 켜지고 끌 수 없다. 확인. https://developers.cloudflare.com/bots/get-started/bot-fight-mode/ "Turn Bot fight mode on." / "JavaScript Detections is automatically enabled and cannot be disabled."
- Pages와 Workers 기본 설정에서 붙는 쿠키는 없는 것으로 보임: 추정. "기본으로 붙지 않는다"는 공식 문장은 찾지 못함. 운영 주소의 응답 쿠키와 Bot Fight Mode 상태를 봐야 끝난다.
- 쿠키가 붙으면 그 데이터는 기본으로 미국에서 처리될 수 있음. 확인. 같은 페이지 "By default, cookie data may be processed in Cloudflare's data center in the United States"

### 3-4. 데이터 처리 약관(DPA)

- 셀프서비스 약관 6.1절이 DPA를 약관에 넣는다. 확인. https://www.cloudflare.com/terms/ "Data Processing Addendum … is hereby incorporated by reference into this Agreement."
- DPA도 셀프서비스 약관의 일부라고 적는다. 확인. https://www.cloudflare.com/cloudflare-customer-dpa/ "Self-Serve Subscription Agreement … (the "DPA") , forms part of the Main Agreement."
- 주의: 약관 6.1절의 "Personal Data"는 유럽·영국 정보주체의 정보와 캘리포니아법의 정보로 적혀 있다. DPA 본문의 "Applicable Data Protection Laws"는 "all laws and regulations that are applicable"로 더 넓다. 한국 이용자 정보에 그대로 적용되는지, 제26조 제1항의 위탁 문서로 충분한지는 법 확인 필요.

## 4. Google Cloud (대표 확인 6, 7, 10)

- CDPA(Cloud Data Processing Addendum)는 계약에 들어간다. 확인. https://cloud.google.com/terms/data-processing-addendum "This Cloud Data Processing Addendum … is incorporated into the Agreement(s)". 서비스 약관 5.2절도 이 문서를 따른다고 적는다. https://cloud.google.com/terms "in accordance with the Cloud Data Processing Addendum"
- 계약 상대: 청구지가 한국이면 Google Cloud Korea LLC. 확인. https://cloud.google.com/terms/google-entity "South Korea / Google Cloud Korea LLC*" (표의 별표 각주는 읽지 않음). 실제 청구지는 콘솔에서 본다.
- 처리 나라: 위치 약속이 없는 데이터는 Google이나 하위 처리자의 시설이 있는 어느 나라에서나 처리할 수 있다. 확인. CDPA 10.1 "Customer Data may be processed in any country where Google or its Subprocessors maintain facilities." 단서로 "Subject to Google's data location commitments"가 붙는다.
- Cloud SQL 백업 위치: 정하지 않으면 인스턴스에서 가장 가까운 멀티 리전. 확인. https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/backup-options?hl=en "stored in the multi-region that is geographically closest to the location of your Cloud SQL instance". 서울이면 `asia`라는 것은 추정이다. 문서 예시는 us-central1 → us뿐이다.
- 백업 위치는 서울로 정할 수 있다. 확인. 같은 페이지 "You can select any available Cloud SQL location". 이미 만든 백업은 옮겨지지 않는다: "existing backups remain in their original location."
- 자동 백업 보관: Enterprise 기본 7일, Enterprise Plus 15일, 1~365 사이로 바꿀 수 있음. 확인. 같은 페이지 "the default is 7 days for Cloud SQL Enterprise edition instances and 15 days for … Enterprise Plus". 직접 만든(on-demand) 백업은 기간 없이 남는다: "retained indefinitely".
- 삭제 뒤 Google 시스템에서 지우는 데 걸리는 시간: 최대 180일. 확인. CDPA 6.1 "within a maximum period of 180 days". 초안에는 이 값이 없다.
- `_Default` 로그 버킷의 `global`: 로그가 세계 어느 데이터 센터에나 저장될 수 있고 옮겨질 수 있다는 뜻. 확인. https://docs.cloud.google.com/logging/docs/store-log-entries?hl=en "Logs stored in any data centers in the world. Logs might be moved to different data centers." 기본 30일: "retains the log entries in the _Default bucket for 30 days, unless you configure custom retention".
- 이미 있는 버킷의 위치는 바꿀 수 없다. 새 리전 버킷을 만들고 싱크를 바꾼다. 확인. https://docs.cloud.google.com/logging/docs/regionalized-logs?hl=ko "기존 버킷의 위치는 변경할 수 없습니다."

## 5. 한국 법 (대표 확인 7, 10, 21)

원문: 개인정보 보호법 [시행 2026. 9. 11.] [법률 제21445호] https://www.law.go.kr/법령/개인정보보호법 , 시행령 [시행 2026. 11. 10.] [대통령령 제36804호] https://www.law.go.kr/법령/개인정보보호법시행령 . 아래 인용은 확인. 우리 서비스에 적용하는 판단은 모두 법 확인 필요.

- 국외 이전의 뜻: 제28조의8 제1항 "국외로 제공(조회되는 경우를 포함한다)ㆍ처리위탁ㆍ보관".
- 처리위탁·보관의 근거: 제1항 제3호 "정보주체와의 계약의 체결 및 이행을 위하여 개인정보의 처리위탁ㆍ보관이 필요한 경우로서" 가목 "제2항 각 호의 사항을 제30조에 따른 개인정보 처리방침에 공개한 경우". 나목은 전자우편 등으로 알리는 방법이다.
- 적을 항목(제28조의8 제2항): ① 이전되는 개인정보 항목 ② 이전되는 국가, 시기 및 방법 ③ 이전받는 자의 성명(법인은 명칭과 연락처) ④ 이전받는 자의 이용목적 및 보유ㆍ이용 기간 ⑤ 이전을 거부하는 방법, 절차 및 거부의 효과.
- 이전의 근거도 적는다: 시행령 제31조 제1항 제2호 "국외 이전의 근거와 같은 조 제2항 각 호의 사항". 개인정보위 안내도 같다. https://www.privacy.go.kr/front/contents/cntntsView.do?contsNo=367 "국외이전 시 이전 근거 규정을 … 처리 방침에 공개해야 함"
- 공개와 별도로 할 일: 제28조의8 제4항과 시행령 제29조의10(안전성 확보, 고충처리·분쟁해결 조치를 이전받는 자와 미리 협의하고 계약에 반영).
- 파기: 처리방침에 넣을 사항이다. 제30조 제1항 제3호의2 "개인정보의 파기절차 및 파기방법". 다른 호와 달리 "해당되는 경우에만"이라는 말이 없다. 방법은 시행령 제16조 제1항 제1호 "전자적 파일 형태인 경우: 복원이 불가능한 방법으로 영구 삭제".
- 개인 운영자: 제2조 제5호는 "업무를 목적으로 개인정보파일을 운용하기 위하여 … 개인정보를 처리하는 공공기관, 법인, 단체 및 개인 등"을 개인정보처리자로 적는다. 제30조 제1항·제2항은 개인정보처리자에게 처리방침 수립과 공개를 요구한다. 사업자 등록이 없는 개인을 빼는 문구는 읽은 조문(제2조 제5호, 제30조, 시행령 제31조)에 없다.
- 공개 방법: 시행령 제31조 제2항 "인터넷 홈페이지에 지속적으로 게재하여야 한다."
- 보호책임자 연락처: 제30조 제1항 제6호 "성명 또는 … 부서의 명칭과 전화번호 등 연락처". 이메일만으로 되는지는 법 확인 필요.
- 위탁 문서: 제26조 제1항 "다음 각 호의 내용이 포함된 문서로 하여야 한다."

## 찾지 못한 것

- Web Analytics의 줄인 데이터를 지우는 날, Pages 정적 요청 기록의 보관 기간.
- Pages·Workers 기본 설정에서 쿠키가 붙지 않는다는 공식 문장.
- 서울 인스턴스의 기본 백업 멀티 리전 이름.
- 삼성 인터넷의 한국어 메뉴 이름, Firefox 도움말 본문.
- 「2026 개인정보 처리방침 작성지침」 원문 파일. 개인정보위 안내는 웹 페이지로만 읽었다.
- 서울 리전만 쓰는 Google Cloud를 국외 이전으로 적어야 하는지에 대한 공식 안내.
