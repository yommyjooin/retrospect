# Changelog

## [0.6.0](https://github.com/yommyjooin/retrospect/compare/v0.5.0...v0.6.0) (2026-12-13)


### Features

* **diary:** GET /me/diary — my answers by season ([#281](https://github.com/yommyjooin/retrospect/issues/281)) ([#306](https://github.com/yommyjooin/retrospect/issues/306)) ([467a2c3](https://github.com/yommyjooin/retrospect/commit/467a2c352a9fc653f44172284db7dd3d6619bfb7))
* **seasons:** [#280](https://github.com/yommyjooin/retrospect/issues/280) season manage server — rename, questions, close/reopen, delete ([#311](https://github.com/yommyjooin/retrospect/issues/311)) ([4e67707](https://github.com/yommyjooin/retrospect/commit/4e677077403228e950a5ba10c12d9ba544e6d314))
* **seasons:** 질문 제한과 공개일 질문 목록 ([#296](https://github.com/yommyjooin/retrospect/issues/296)) ([#347](https://github.com/yommyjooin/retrospect/issues/347)) ([0144959](https://github.com/yommyjooin/retrospect/commit/014495975f9363d3cd76f36cfbce0bc075e02f6c))
* **server:** [#257](https://github.com/yommyjooin/retrospect/issues/257) GET /seasons lists answered seasons ([#299](https://github.com/yommyjooin/retrospect/issues/299)) ([6a18aa3](https://github.com/yommyjooin/retrospect/commit/6a18aa38a9be3e8f80f725f7c80350c059d35779))
* **server:** [#284](https://github.com/yommyjooin/retrospect/issues/284) cleanup job for expired sessions and old OTPs ([#344](https://github.com/yommyjooin/retrospect/issues/344)) ([fc1e340](https://github.com/yommyjooin/retrospect/commit/fc1e3408550b39652563768852e6e54d09e6d0dc))
* **server:** [#295](https://github.com/yommyjooin/retrospect/issues/295) [#330](https://github.com/yommyjooin/retrospect/issues/330) question zones, reorder, past-season interval ([#343](https://github.com/yommyjooin/retrospect/issues/343)) ([f4ffc09](https://github.com/yommyjooin/retrospect/commit/f4ffc094f17edca3ea114454d244c633d7aa5a15))
* **web:** [#260](https://github.com/yommyjooin/retrospect/issues/260) season tab at /seasons ([#308](https://github.com/yommyjooin/retrospect/issues/308)) ([57d5fc8](https://github.com/yommyjooin/retrospect/commit/57d5fc82c690926844783b8f19a32f0e7a1f53b4))
* **web:** [#261](https://github.com/yommyjooin/retrospect/issues/261) signed-in root and login end go to the season tab ([#310](https://github.com/yommyjooin/retrospect/issues/310)) ([1e1b764](https://github.com/yommyjooin/retrospect/commit/1e1b7648f282a58d8309c30248514cee2ae94ee0))
* **web:** [#282](https://github.com/yommyjooin/retrospect/issues/282) 공개일 연출·다시 보기·16명 이상 마당 ([#300](https://github.com/yommyjooin/retrospect/issues/300)) ([42ad386](https://github.com/yommyjooin/retrospect/commit/42ad3867f47c15282950a5e74dbb274692493862))
* **web:** diary screen /diary ([#281](https://github.com/yommyjooin/retrospect/issues/281)) ([#307](https://github.com/yommyjooin/retrospect/issues/307)) ([f7cc47d](https://github.com/yommyjooin/retrospect/commit/f7cc47d0580abd49c0e642d084a0ede20e14040d))
* **web:** 더보기에서 닉네임 바꾸기 ([#346](https://github.com/yommyjooin/retrospect/issues/346)) ([5a19778](https://github.com/yommyjooin/retrospect/commit/5a197780fa1d14efaa48da4868fbb54b00b7aa28))
* **web:** 시즌 관리 화면을 [#280](https://github.com/yommyjooin/retrospect/issues/280) 계약의 생성 타입으로 바꾸기 ([#294](https://github.com/yommyjooin/retrospect/issues/294)) ([#328](https://github.com/yommyjooin/retrospect/issues/328)) ([a72db25](https://github.com/yommyjooin/retrospect/commit/a72db25fbc1ae519e6e70b2923f0f2cfdff8b289))


### Bug Fixes

* **web:** [#312](https://github.com/yommyjooin/retrospect/issues/312) 픽셀 글꼴 하위 집합에 빠진 글자 추가, 규칙 테스트 ([#316](https://github.com/yommyjooin/retrospect/issues/316)) ([81cd789](https://github.com/yommyjooin/retrospect/commit/81cd789909fc90af78791547f5ad9a853374ed17))
* **web:** [#314](https://github.com/yommyjooin/retrospect/issues/314) 버튼 그림자 규칙 (면이 정함) ([#323](https://github.com/yommyjooin/retrospect/issues/323)) ([ed6f993](https://github.com/yommyjooin/retrospect/commit/ed6f993be8704d447d502643e6abab2ef7aa6469))

## [0.5.0](https://github.com/yommyjooin/retrospect/compare/v0.4.0...v0.5.0) (2026-12-11)


### Features

* **answers:** [#176](https://github.com/yommyjooin/retrospect/issues/176) 다이어리 답 — 공개 후 보이는 답, 마지막 보이는 답(결정 9), 지운 시즌 ([#223](https://github.com/yommyjooin/retrospect/issues/223)) ([2f2ef7b](https://github.com/yommyjooin/retrospect/commit/2f2ef7b0a5b3738291b6025bf9f41dea41b159a5))
* **auth:** [#30](https://github.com/yommyjooin/retrospect/issues/30) 카카오 로그인 — 회원번호 키 해시, 카카오 계정 삭제 다시 확인 ([#189](https://github.com/yommyjooin/retrospect/issues/189)) ([9435177](https://github.com/yommyjooin/retrospect/commit/94351774e00eb88aab6950df831d932a0660a1c7))
* **server:** narrow client-report build and /_app/ path shapes ([#209](https://github.com/yommyjooin/retrospect/issues/209)) ([#228](https://github.com/yommyjooin/retrospect/issues/228)) ([b2e0edc](https://github.com/yommyjooin/retrospect/commit/b2e0edc9f77bb3eb11e8a308fcde3b84b3ce125e))
* **server:** 공개일 예약 작업 — 얼굴 장식 명단 고정 ([#173](https://github.com/yommyjooin/retrospect/issues/173)) ([#183](https://github.com/yommyjooin/retrospect/issues/183)) ([2f79133](https://github.com/yommyjooin/retrospect/commit/2f79133454830e8dcb57f7ee48d03092de57e956))
* **web:** [#201](https://github.com/yommyjooin/retrospect/issues/201) flow 03 step 2 — flip views ([#227](https://github.com/yommyjooin/retrospect/issues/227)) ([d9abfee](https://github.com/yommyjooin/retrospect/commit/d9abfee8d1ff122738f68845599834b2eb45d7f1))
* **web:** [#201](https://github.com/yommyjooin/retrospect/issues/201) 흐름 03 ① 공개 후 마당·읽기 시트·공개 후 쓰기·함께하지 않은 사람 ([#221](https://github.com/yommyjooin/retrospect/issues/221)) ([adb5482](https://github.com/yommyjooin/retrospect/commit/adb54827ea040bb9dac6b42f430554c6190c4f07))
* **web:** [#211](https://github.com/yommyjooin/retrospect/issues/211) login-only landing on the web first address ([#229](https://github.com/yommyjooin/retrospect/issues/229)) ([7642b8a](https://github.com/yommyjooin/retrospect/commit/7642b8a8a1cc032891c48a90b566b0d81a08822c))
* **web:** [#219](https://github.com/yommyjooin/retrospect/issues/219) [#188](https://github.com/yommyjooin/retrospect/issues/188) page titles and login 503 screens ([#226](https://github.com/yommyjooin/retrospect/issues/226)) ([baafe61](https://github.com/yommyjooin/retrospect/commit/baafe61903d176cd428842c19097e23fe1fdb0d3))
* **web:** [#233](https://github.com/yommyjooin/retrospect/issues/233) pixel icons, account delete code step and grouped card ([#252](https://github.com/yommyjooin/retrospect/issues/252)) ([3bee707](https://github.com/yommyjooin/retrospect/commit/3bee707d0dff22feebae6a67167144db5f7ee594))
* **web:** [#242](https://github.com/yommyjooin/retrospect/issues/242) share one style for line, small and link buttons ([#253](https://github.com/yommyjooin/retrospect/issues/253)) ([4c4c0d0](https://github.com/yommyjooin/retrospect/commit/4c4c0d0dd57868175e1df00a465a0e7d7434a64a))
* **web:** [#243](https://github.com/yommyjooin/retrospect/issues/243) login error label without a box, new yard loading line ([#256](https://github.com/yommyjooin/retrospect/issues/256)) ([cab33a8](https://github.com/yommyjooin/retrospect/commit/cab33a88cd3f86e95239d53a247f81393d0c5d8e))
* **web:** [#277](https://github.com/yommyjooin/retrospect/issues/277) guest back path, kept code and screen change announce ([#278](https://github.com/yommyjooin/retrospect/issues/278)) ([f3233d5](https://github.com/yommyjooin/retrospect/commit/f3233d5a0c8280967f22a361f0c78da76aa1ee4a))
* **web:** 시즌 관리 이름을 [#172](https://github.com/yommyjooin/retrospect/issues/172) 계약에 맞추기와 관리 칸 인수 테스트 ([#194](https://github.com/yommyjooin/retrospect/issues/194)) ([#222](https://github.com/yommyjooin/retrospect/issues/222)) ([0a157b7](https://github.com/yommyjooin/retrospect/commit/0a157b712bfe3c162d3ed3b807ca6f0a4890cb7a))
* **web:** 초대 코드로 들어오기 — flows 1-B 코드 칸(4+4)과 분기 ([#192](https://github.com/yommyjooin/retrospect/issues/192)) ([#218](https://github.com/yommyjooin/retrospect/issues/218)) ([38c9480](https://github.com/yommyjooin/retrospect/commit/38c948041a33cf4a6080a9efb7ebfdeb92ce05da))
* **web:** 클라이언트 보고 전송 — 화면 보기·Web Vitals·오류 ([#193](https://github.com/yommyjooin/retrospect/issues/193)) ([#216](https://github.com/yommyjooin/retrospect/issues/216)) ([eaeea5d](https://github.com/yommyjooin/retrospect/commit/eaeea5dddc6254416296d95fba9fff2d065c9ba2))


### Bug Fixes

* **web:** 주인 모의 공개 전 공개일 질문 null, invalid_title 거절 문구 ([#191](https://github.com/yommyjooin/retrospect/issues/191)) ([#217](https://github.com/yommyjooin/retrospect/issues/217)) ([acb4d36](https://github.com/yommyjooin/retrospect/commit/acb4d3699325240345cdc4a6b9f09fe90d0960dd))

## [0.4.0](https://github.com/yommyjooin/retrospect/compare/v0.3.0...v0.4.0) (2026-12-09)


### Features

* **answers:** [#76](https://github.com/yommyjooin/retrospect/issues/76) 셋째 덩어리 — 공개 후 쓰기, 나만 보기, 연출 본 기록, 판정 규칙 ([#181](https://github.com/yommyjooin/retrospect/issues/181)) ([607aa41](https://github.com/yommyjooin/retrospect/commit/607aa41964f33ae583ef15ee5c9e875aadd588af))
* **seasons:** 공개 전에는 공개일 질문 문장을 내려주지 않기 ([#137](https://github.com/yommyjooin/retrospect/issues/137)) ([#178](https://github.com/yommyjooin/retrospect/issues/178)) ([980eeee](https://github.com/yommyjooin/retrospect/commit/980eeeea55b1e49c50759338beae4564d30b9f9c))
* **server:** [#80](https://github.com/yommyjooin/retrospect/issues/80) 클라이언트 보고 POST /client-reports ([#180](https://github.com/yommyjooin/retrospect/issues/180)) ([36b45f3](https://github.com/yommyjooin/retrospect/commit/36b45f30bbb3936a37c1a78be733776a09571418))
* **web:** [#168](https://github.com/yommyjooin/retrospect/issues/168) 흐름 02 공개 전 마당과 답 쓰기 화면 ([#179](https://github.com/yommyjooin/retrospect/issues/179)) ([7d786f3](https://github.com/yommyjooin/retrospect/commit/7d786f3e91be2430faaced8f9573522ce8a2a472))
* **web:** 흐름 04 시즌 만들기·관리와 계정 삭제 화면 ([#171](https://github.com/yommyjooin/retrospect/issues/171)) ([#177](https://github.com/yommyjooin/retrospect/issues/177)) ([2389716](https://github.com/yommyjooin/retrospect/commit/2389716826ac348cacc5df31e4999b05585fed41))

## [0.3.0](https://github.com/yommyjooin/retrospect/compare/v0.2.0...v0.3.0) (2026-12-07)


### Features

* **answers:** [#76](https://github.com/yommyjooin/retrospect/issues/76) 문자 요청 제한 상향 + 공개 전 숨기기(첫 덩어리) ([#93](https://github.com/yommyjooin/retrospect/issues/93)) ([8cd5d3e](https://github.com/yommyjooin/retrospect/commit/8cd5d3ed69096ac2c1b66c48bb8fd07f8f4fb39d))
* **answers:** [#76](https://github.com/yommyjooin/retrospect/issues/76) 사람 아이콘·처음 짓기(2a) ([#119](https://github.com/yommyjooin/retrospect/issues/119)) ([8888de1](https://github.com/yommyjooin/retrospect/commit/8888de1027e0943e44fcffd5b3e37dfde953cd8a))
* **answer:** 닉네임 규칙을 RFC 8266 방식으로 (흉내 문자 막기) ([#37](https://github.com/yommyjooin/retrospect/issues/37)) ([274988f](https://github.com/yommyjooin/retrospect/commit/274988fb5d11cf83c84abb02fef6fe96f4e2a5b6))
* **answer:** 로그인 답 작성, 계정 닉네임, 트리 조회, 공개 뒤 질문 ([#33](https://github.com/yommyjooin/retrospect/issues/33)) ([1dee2d6](https://github.com/yommyjooin/retrospect/commit/1dee2d6caf093db40fa3f460e8705bc2a8593cd1))
* **api:** paginate season and answer lists, summarize the tree, cap query counts ([#44](https://github.com/yommyjooin/retrospect/issues/44)) ([#66](https://github.com/yommyjooin/retrospect/issues/66)) ([7f61832](https://github.com/yommyjooin/retrospect/commit/7f61832f9b70cf160d4211081b7f60e213f889e8))
* **auth:** [#80](https://github.com/yommyjooin/retrospect/issues/80) 웹 세션 쿠키·CSRF·CORS·캐시 금지 ([#112](https://github.com/yommyjooin/retrospect/issues/112)) ([9564acd](https://github.com/yommyjooin/retrospect/commit/9564acdb88bdf0d5373e8865f402e43a34f5188b))
* **infra:** [#80](https://github.com/yommyjooin/retrospect/issues/80) Cloudflare Worker와 기본 주소 직접 접근 막기 ([#115](https://github.com/yommyjooin/retrospect/issues/115)) ([e98d188](https://github.com/yommyjooin/retrospect/commit/e98d1880607575d843745a7717adcbb5c62ed1ab))
* **nickname:** [#76](https://github.com/yommyjooin/retrospect/issues/76) 2b 닉네임 보강 — 띄어쓰기 무시, 막는 이름, 이름 제안, 바꾸기 30일·되돌리기 ([#142](https://github.com/yommyjooin/retrospect/issues/142)) ([c50198b](https://github.com/yommyjooin/retrospect/commit/c50198b48da6ae3df4734144dab6c16303a3008f))
* **season:** add season create, list and invite code API ([#26](https://github.com/yommyjooin/retrospect/issues/26)) ([d595b83](https://github.com/yommyjooin/retrospect/commit/d595b83cb5dfaf416a8ecf212149676c05aed192))
* **seasons:** [#99](https://github.com/yommyjooin/retrospect/issues/99) 초대 시즌에 시즌 주인 닉네임 owner_nickname ([#138](https://github.com/yommyjooin/retrospect/issues/138)) ([81190c9](https://github.com/yommyjooin/retrospect/commit/81190c97cab9675c4cf1cb85b2db2dc36db9efe6))
* **server:** [#80](https://github.com/yommyjooin/retrospect/issues/80) 행동 이벤트·JSON 로그·X-Request-Id ([#141](https://github.com/yommyjooin/retrospect/issues/141)) ([d003354](https://github.com/yommyjooin/retrospect/commit/d0033548fdade773a86d8c41bb6e3372c7d63cc8))
* **sms:** [#64](https://github.com/yommyjooin/retrospect/issues/64) 솔라피 문자 발송기 (SMS_SENDER=solapi) ([#113](https://github.com/yommyjooin/retrospect/issues/113)) ([d680cec](https://github.com/yommyjooin/retrospect/commit/d680cece5a06967f0de1f3ee54eb60fe45e02abd))
* **web:** [#118](https://github.com/yommyjooin/retrospect/issues/118) 흐름 01 처음 짓기를 /me/profile·아이콘 후보로 ([#136](https://github.com/yommyjooin/retrospect/issues/136)) ([d6f535e](https://github.com/yommyjooin/retrospect/commit/d6f535e7b219c5b5a9ace8bb6c42d14e59af2f8c))
* **web:** 닉네임 짓기 얼굴 안내 46–49와 칸 아래 오류 27·28 (12-07 2차, [#118](https://github.com/yommyjooin/retrospect/issues/118)) ([#146](https://github.com/yommyjooin/retrospect/issues/146)) ([0236063](https://github.com/yommyjooin/retrospect/commit/0236063ef273041dbf0290b0ab24e441959785bc))
* **web:** 장면 엔진 첫 단계 — 장면 입력, 정수 배율, 팔레트, 그리기 ([#92](https://github.com/yommyjooin/retrospect/issues/92)) ([9f5705b](https://github.com/yommyjooin/retrospect/commit/9f5705b09d3a3d87fe60ce4fcc2861050aa1c311))
* **web:** 좁은 화면 사람 버튼 겹침 없애기 — 앞줄 자리 수를 폭으로 ([#111](https://github.com/yommyjooin/retrospect/issues/111)) ([37b8406](https://github.com/yommyjooin/retrospect/commit/37b8406fecedb99da643e06e71e64027135ee8f2))
* **web:** 화면 부품 — 시트, 입력 칸, 마스크, 남은 시간, 쓰던 글 ([#90](https://github.com/yommyjooin/retrospect/issues/90)) ([29fbc70](https://github.com/yommyjooin/retrospect/commit/29fbc7008fad210fcc0b4359402a88b6cabdccd2))
* **web:** 흐름 01 — 초대 링크로 들어와 답 쓰고 로그인해서 걸기 ([#94](https://github.com/yommyjooin/retrospect/issues/94)) ([8575902](https://github.com/yommyjooin/retrospect/commit/8575902ea5c7962cf63441aeafd9de031c6367ae))
* **web:** 흐름 01 웹을 [#119](https://github.com/yommyjooin/retrospect/issues/119) 계약·12-06 결정으로 ([#116](https://github.com/yommyjooin/retrospect/issues/116) [#118](https://github.com/yommyjooin/retrospect/issues/118) [#123](https://github.com/yommyjooin/retrospect/issues/123)) ([#140](https://github.com/yommyjooin/retrospect/issues/140)) ([c7bb37f](https://github.com/yommyjooin/retrospect/commit/c7bb37f601f8435c93391deb9fe5a10e8c03d355))


### Bug Fixes

* **app:** require explicit SMS sender and turn uncaught exceptions into 503 ([#47](https://github.com/yommyjooin/retrospect/issues/47)) ([#49](https://github.com/yommyjooin/retrospect/issues/49)) ([2aa149c](https://github.com/yommyjooin/retrospect/commit/2aa149c91e38804e844b4af224d37b321b6421bb))
* **auth:** lock account row before phone lock in login verify ([#39](https://github.com/yommyjooin/retrospect/issues/39)) ([#58](https://github.com/yommyjooin/retrospect/issues/58)) ([baae85e](https://github.com/yommyjooin/retrospect/commit/baae85e52d219a1bb3e1d07995aeca7bd222ef68))

## [0.2.0](https://github.com/yommyjooin/retrospect/compare/v0.1.0...v0.2.0) (2026-11-17)


### Features

* **auth:** add SMS OTP login and bearer sessions ([#11](https://github.com/yommyjooin/retrospect/issues/11)) ([0a22d3f](https://github.com/yommyjooin/retrospect/commit/0a22d3fe15b370bb95dfbb934740a62e7e2f2473))

## 0.1.0 (2026-11-16)


### ⚠ BREAKING CHANGES

* **server:** PHONE_ENC_KEY / PHONE_HASH_KEY are replaced by PHONE_AEAD_KEYSET / PHONE_MAC_KEYSET (ADR 0006).

### Features

* **server:** add server foundation with reveal-safe answers and guest claim ([#3](https://github.com/yommyjooin/retrospect/issues/3)) ([d9e9fd4](https://github.com/yommyjooin/retrospect/commit/d9e9fd4ecc78f1b0b128ae6a90d123da9c32c37e))
* **server:** encrypt phone numbers with Tink keysets and KMS envelope encryption ([#5](https://github.com/yommyjooin/retrospect/issues/5)) ([08ac54a](https://github.com/yommyjooin/retrospect/commit/08ac54aa275a11ea29d4b3fce26367efc1ce835a))
