# 0006. 휴대폰 번호 암호화와 조회 해시: Tink 키셋 + KMS 봉투 암호화

- 상태: 결정
- 날짜: 2026-11-16
- 결정한 사람: 대표
- 구체화하는 ADR: 0003(번호 저장 방식), 0004(호스팅)

## 맥락

`users.phone_enc`(암호문)와 `users.phone_hash`(조회·중복 방지 해시)를 한 번 저장하기 시작하면 형식과 키를 바꾸기 어렵다. 키는 언젠가 교체해야 하고, 원본 키를 환경 변수로 다루면 유출 범위가 넓다. 아직 운영 데이터가 없으므로 지금 정하는 비용이 가장 낮다.

## 선택지

1. 직접 만든 형식 `버전(1) || nonce(12) || 암호문 || tag(16)`, 원본 키는 환경 변수 — 초안. 동작하지만 형식·키 교체 규칙을 우리가 직접 설계·검증해야 한다.
2. **Google Tink 키셋 + KMS 봉투 암호화** — 검증된 라이브러리가 형식(키 id prefix), 키 교체, 안전한 기본값을 맡는다. 키셋 자체는 KMS 키(KEK)로 암호화해 보관한다.
3. 메시지마다 KMS 호출(KmsEnvelopeAead) — 키가 서버 메모리에 머물지 않지만, 요청마다 KMS 왕복이 생겨 느리고 비용이 든다.

## 결정

2번.

- 라이브러리: `tink` (Python, 1.16.1 확인. Python 3.12·3.13 동작 확인).
- 번호 암호화: Tink AEAD 키셋, 키 타입 AES-256-GCM. 출력은 Tink 형식(버전 1바이트 + 키 id 4바이트 + nonce + 암호문 + 태그).
- AAD: `b"retrospect:users.phone_enc:" + user_id.bytes`. 암호문을 다른 행에 복사하면 복호화가 실패한다.
- 조회 해시: Tink MAC 키셋, HMAC-SHA256 256비트 태그. 저장 값은 prefix 포함 출력의 hex(74자). 어떤 키로 만든 해시인지 값에서 알 수 있다.
- 키셋 보관
  - 운영: 두 키셋을 Cloud KMS 키(KEK, 서울 리전)로 암호화한 JSON을 Secret Manager에 둔다. 서버는 시작할 때 KMS로 한 번 풀고, 이후 암호화·복호화는 메모리에서 한다. KEK URI는 `KMS_KEK_URI`.
  - 키셋 복호화 AAD는 용도별로 고정: `retrospect:keyset:phone-aead`, `retrospect:keyset:phone-mac`. 두 키셋을 바꿔 넣으면 실패한다.
  - 로컬·테스트: 평문 키셋. `python -m app.security.keys generate`로 만든다. 운영 키셋은 절대 평문으로 저장소·로그·채팅에 남기지 않는다.
- 클라우드 의존: KMS는 Tink의 KMS 클라이언트를 통해서만 쓴다. KMS 접근 코드는 `app/security/keys.py` 한 곳에만 둔다. 지금은 `gcp-kms://`만 지원하고, 다른 prefix는 `ValueError`로 거부한다. 다른 KMS(`aws-kms://`, `hcvault://`)로 옮길 때는 `keys.py`의 KMS 클라이언트 선택 코드와 해당 tink extra만 바꾸면 되고, 데이터와 나머지 코드는 그대로다. 따라서 ADR 0004의 "서버 코드는 클라우드 전용 API에 묶이지 않는다"와 충돌하지 않는다.

## 키 교체 절차

- **AEAD 키**: 새 키를 키셋에 추가하고 primary로 승격 → 배포. 새 암호화는 새 키, 옛 토큰은 그대로 복호화된다. 필요하면 배치로 전부 다시 암호화한 뒤 옛 키를 비활성화·삭제한다.
- **MAC 키**: 해시는 primary 키로만 계산하므로, 새 키를 primary로 바꾸기 전에 배치로 모든 행의 `phone_enc`를 복호화해 새 키로 `phone_hash`를 다시 계산한다(점검 시간이나 이중 쓰기 기간을 둔다). 끝나면 옛 키를 삭제한다.
- **KEK**: Cloud KMS의 키 버전 교체 기능을 쓰고, 키셋을 새 버전으로 다시 암호화해 Secret Manager에 새 버전으로 올린다.
- 교체 작업은 비용·개인정보와 관련된 일이므로 대표 승인 후 진행한다.

## 결과

- 계약(`docs/architecture/server-foundation.md`)의 `app.config`, `app.security.phone`, `app.security.keys`가 바뀐다. 기존 `hash_phone`/`encrypt_phone`/`decrypt_phone(key: bytes)`는 `PhoneCrypto`로 대체된다.
- 번호 관련 인수 테스트를 다시 쓴다(`acceptance-change`).
- 의존성 `tink`가 추가된다.
- 운영 배포 전에 Cloud KMS 키와 Secret Manager 설정이 필요하다(대표 진행).
