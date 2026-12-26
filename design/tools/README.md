# 디자인 도구

준비(한 번): `pip install playwright` (Chrome이 없으면 `python -m playwright install chromium`), `bash design/tools/fonts.sh`

점검:
```
python design/tools/check.py design/current/a4-zones.html            # 두 테마 점검
python design/tools/check.py design/current/*.html --shots /tmp/shots  # 점검 + 스크린샷(레포 밖)
```
점검 항목: 콘솔 오류, 48px 미만 터치 대상, 13px 미만 글자, WCAG AA 대비. 하나라도 있으면 종료 코드 1.
숫자로 판정되는 것만 본다. "흥미로운가, 원칙에 맞나"는 사람·에이전트가 스크린샷으로 본다.

## 오브제 공방

```
python design/tools/objects_check.py                        # 그림 데이터 점검(표준 라이브러리만)
python design/tools/objects_check.py --self-test            # objects_fixtures/의 틀린 파일을 잡는지
python design/tools/objects_preview.py -o /tmp/objects.html # 미리보기 한 장(node 22.18 이상 필요)
python design/tools/objects_preview.py -o /tmp/objects.html --sizes chair-red,puppy # 방 안 크기로 나란히 세우기
```
점검 항목: 줄 길이, 모르는 색 글자, 구역 겹침, 기준점, 같은 id, 얼굴 자리(`seats`)의 수·겹침·허공, 배경 이름(`backdrop`), 공개 전과 후가 다른지, 마당 배경의 크기·빈 칸·위쪽 밝기·공개 후 색, 벽지·바닥의 크기와 빈 칸, 기본 가구 자리(`slot`), 돌리는 법(`turn`, `faces`, `back`, `swap`), 탁자 위 물건의 크기. 형식은 `../objects/README.md`.
