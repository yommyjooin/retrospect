# 설계 메모 #544: 다이어리 시즌 묶음에서 그 시즌 마당으로

> 독자: PM. 상태: 초안(코드·계약·테스트는 고치지 않았다).
> 쓴 날: 2026-12-17. 쓴 사람: backend-dev. 근거: `contracts/diary.md`, `contracts/seasons.md`, `contracts/answers.md`, `server/app/features/answers/service.py` `read_diary`, `server/app/features/seasons/service.py` `list_seasons`.

## 1. 비교 표

| # | 확인할 것 | ㉠ `DiarySeason.invite_code` | ㉡ 웹이 `GET /seasons`에서 찾기 |
|---|---|---|---|
| 1 | 쿼리·요청 수 | 서버 쿼리 수 그대로. 요청 수 그대로. 상한 4 안이다. 이유는 5절. | 요청이 늘어난다. 페이지는 최대 50개(`limit`)이고 시즌 수에 상한이 없다. 시즌 하나를 찾으려면 일치할 때까지 `ceil(N/50)`번까지 부른다. 정렬이 `created_at`이라 다이어리 묶음의 위치로 어느 페이지인지 알 수 없다. `GET /seasons` 한 번은 4쿼리다. |
| 1b | 맞추는 열쇠 | 없어도 된다. 묶음에 코드가 이미 있다. | `OwnedSeasonItem`에는 `id`가 있어 맞춘다. `JoinedSeasonItem`에는 `id`가 없다. 웹은 `title`+`reveal_at`으로 맞춰야 한다. 둘 다 유일하지 않아 다른 시즌을 열 수 있다. |
| 2 | 지운 시즌 | 서버가 `null`을 주면 웹이 `invite_code`만 보고 숨긴다. `is_deleted`와 두 번 판단하지 않는다. 지운 시즌의 마당은 모든 초대 코드 경로에서 404다(seasons 계약 "지운 시즌"). | 지운 시즌은 `GET /seasons`에 없다. 못 찾음과 "아직 안 받은 페이지"를 구분할 수 없다. 웹은 `is_deleted`로 숨긴다. |
| 3 | 닫힌 시즌 | 열린다. `GET /invites/{code}`와 `/summary`는 닫힌 시즌도 준다(`InviteSeason.closed`). | 같다. 닫힌 시즌도 목록에 남는다. |
| 4 | 시즌 탭에 없는 시즌 | 길이 있다. 묶음 조건(내 답 한 개 이상)만 본다. 나만 보는 답만 있는 시즌, 보관·지운 질문에만 답이 있는 시즌도 코드를 받는다. 마당은 `/invites/{code}`로 열린다. | 길이 사라진다. 그런 시즌은 `GET /seasons`에 없다(seasons 계약 "내가 함께한 시즌", #420). 내가 주인이면 있다. 마당은 코드를 알면 열리지만 웹이 코드를 얻을 수 없다. |
| 5a | 혼자 시즌, 보는 계정이 주인 | 코드를 준다. 웹은 로그인 경로 `/invites/{code}/summary`로 연다. 404가 되지 않는다. | `OwnedSeasonItem`에 있다. 같다. |
| 5b | 링크 시즌에서 답한 뒤 주인이 혼자 시즌으로 바꿈 | 생기지 않는다. 주인이 아닌 계정의 답 행(나만 보는 답 포함)이 하나라도 있으면 `PUT /seasons/{id}/visibility`가 `409 others_answered`다. 혼자 시즌에 주인 아닌 계정은 답을 못 쓴다(404). 계정 삭제도 남의 답이 있는 시즌은 주인 없는 시즌으로 남기므로 혼자 시즌이 되지 않는다. 그래서 혼자 시즌 묶음의 보는 계정은 항상 주인이다. 서버가 `null`을 줄 규칙이 필요 없다. | 같은 이유로 안 생긴다. 다만 길이 이미 사라지는 경우(4)가 있다. |
| 6 | 새는 것 | 보는 계정이 모르던 코드를 받는 경우가 없다. 답을 쓰려면 `POST /invites/{code}/answers`로 코드가 필요했다. 주인은 `SeasonDetail`에서 이미 받는다. `GET /seasons`도 같은 코드를 이미 준다. 남의 아지트(`GET /azits/...`)·남의 다이어리 길이 없다(경로·쿼리로 계정을 받지 않음). 바뀌지 않는다. | 새로 주는 것이 없다. |
| 7 | 계약·쿼리·마이그레이션 | 5절. | 계약 변경 없음. 웹만 바뀐다. 위 4번의 구멍과 1번의 비용이 남는다. |

## 2. 추천

추천: ㉠. 지운 시즌이면 `null`, 아니면 `"XXXX-XXXX"`.

이유:

1. ㉡은 길이 일부 시즌에서 사라진다(4번). 요구한 "다이어리 시즌 묶음에서 마당으로"가 나만 보는 답만 있는 시즌에서 깨진다.
2. ㉡은 `JoinedSeasonItem`에 `id`가 없어 시즌을 확실히 맞출 수 없다(1b). 페이지를 끝까지 읽어야 하고 비용에 상한이 없다.
3. ㉠은 쿼리가 늘지 않는다. 새로 드러나는 정보가 없다(6번).
4. 지운 시즌에 `null`을 주면 "마당이 404인 시즌"의 판단을 서버가 한 곳에서 한다. 웹은 `is_deleted`를 따로 보지 않아도 된다.

## 3. 계약 문장 초안 (추천안)

`contracts/diary.md` `DiarySeason`에 키를 하나 더한다(여덟 키에서 아홉 키).

```
"invite_code": str | null,   // 지운 시즌이 아니면 Season.invite_code 보여주는 형 "XXXX-XXXX". 지운 시즌이면 null
```

값 규칙:

- `is_deleted`가 `false`이면 `invite_code`는 그 시즌의 보여주는 형 문자열이다(`format_invite_code`).
- `is_deleted`가 `true`이면 `invite_code`는 `null`이다. 지운 시즌은 모든 초대 코드 경로에서 `404`이기 때문이다.
- 그 밖의 경우에 `null`이 아니다. 닫힌 시즌, 혼자 시즌, 나만 보는 답만 있는 시즌, 보관·지운 질문에만 답이 있는 시즌에도 문자열이다.
- 혼자 시즌의 묶음은 보는 계정이 그 시즌 주인인 경우뿐이다(`409 others_answered`와 혼자 시즌 답 쓰기 `404`가 보장한다). 화면은 `is_solo`가 `true`이면 로그인 경로 `/invites/{code}/summary`로 연다.
- 바꿀 문장:
  - "묶음에 시즌 주인 닉네임, 초대 코드, ... 이 없다"에서 "초대 코드"를 뺀다.
  - 실행 환경의 "새 환경 변수가 없다. 새 테이블·열·마이그레이션이 없다."는 그대로 맞다.
  - 새지 않는 것 절에 문장 하나를 더한다: "`invite_code`는 보는 계정이 이미 아는 코드뿐이다(답을 남긴 시즌). 다른 계정의 다이어리·남의 아지트 응답에 초대 코드를 더하지 않는다."
- `answers` 계약 `read_diary` 설명의 "시즌 주인·초대 코드·명단 고정 시각도 읽지 않는다"에서 초대 코드를 뺀다(서비스 docstring도 같다).

## 4. 바뀌는 쿼리

- 쿼리 수: `read_diary`의 CTE 한 문장 + 답 읽기. 문장 수가 그대로다. 계약 상한 4 안이다.
- 바뀌는 곳: `page` CTE의 SELECT 열에 `Season.invite_code`를 더한다. 바깥 SELECT에 `page.c.invite_code`를 더한다. JOIN·WHERE·ORDER BY는 그대로다. 시즌 행은 이미 읽고 있다.
- EXPLAIN 변화 예상: 계획은 같다. 열이 하나 늘 뿐이다(8글자 TEXT). 구현 뒤 테스트 DB의 `EXPLAIN`을 보고에 붙인다.
- 응답 만들기: `row.deleted`이면 `None`, 아니면 `format_invite_code(row.invite_code)`.
- 로그: 코드 원문을 남기지 않는다(기존 규칙). 새 로그 줄이 없다.
- 단위 테스트(`tests/unit/`): 지운 시즌 `null`, 아닌 시즌 형식, 쿼리 수 4 이하.
- 웹 타입: `/openapi.json`의 `DiarySeason` 모델에 필드를 더한다. `tests/unit/test_openapi.py` 스냅샷을 고친다.

## 5. 마이그레이션

필요 없다. 새 열·테이블이 없다. `Season.invite_code`는 이미 NOT NULL, UNIQUE다.

## 6. 새 공개 이름

없다. `format_invite_code`는 `app.invite_codes`의 기존 공개 이름이다.

## 7. 검토·승인

- db-reviewer: 쿼리 열 하나 추가라 짧은 검토면 된다(설계 단계 확인, 구현 뒤 `EXPLAIN`). 마이그레이션 없음.
- `contracts/diary.md`는 인수 테스트가 있는 계약이다. 키 수를 바꾸므로 `acceptance-change` 라벨과 test-designer의 인수 테스트 고침이 먼저다(`server/tests/acceptance/`는 backend-dev가 고치지 않는다). 그 뒤에 구현한다.
- `docs/architecture/overview.md`의 diary 서술을 구현 커밋에서 같이 고친다.

## 8. 열린 질문

1. 가정(확인 안 됨): 웹 `/i/[code]` 화면이 혼자 시즌 주인에게 `/invites/{code}/summary`로 열린다고 가정했다. 웹 화면 코드는 읽지 않았다. web 담당이 확인한다.
2. 지운 시즌에 `null`을 줄지, 값을 주고 웹이 `is_deleted`로 숨길지. 추천은 `null`이다. 값을 주는 쪽을 택하면 문장 3절의 둘째 항목만 바뀐다.
3. 방어용 `null`(혼자 시즌인데 보는 계정이 주인이 아닌 경우)은 넣지 않기로 했다. 그 경우가 불변식상 생기지 않고, 넣으려면 `Season.owner_user_id`를 더 읽어야 한다. 이 불변식을 계약 문장으로 못박을지 PM이 정한다.
