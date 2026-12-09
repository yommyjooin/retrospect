# Changelog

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
