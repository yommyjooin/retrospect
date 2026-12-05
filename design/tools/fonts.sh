#!/usr/bin/env bash
# 시안 스크린샷용 무료 글꼴(SIL OFL)을 ~/.fonts에 받는다. 레포에는 넣지 않는다.
set -euo pipefail
dst="${HOME}/.fonts"; mkdir -p "$dst"
base=https://raw.githubusercontent.com/google/fonts/main/ofl
for f in blackhansans/BlackHanSans-Regular.ttf gothica1/GothicA1-Regular.ttf gothica1/GothicA1-Bold.ttf gothica1/GothicA1-Black.ttf \
         nanumpenscript/NanumPenScript-Regular.ttf gaegu/Gaegu-Regular.ttf gaegu/Gaegu-Bold.ttf instrumentserif/InstrumentSerif-Italic.ttf; do
  [ -f "$dst/$(basename "$f")" ] || curl -sfL -o "$dst/$(basename "$f")" "$base/$f" || echo "받지 못함: $f"
done
tmp=$(mktemp -d); (cd "$tmp" && npm i --silent galmuri >/dev/null 2>&1 && cp node_modules/galmuri/dist/Galmuri*.ttf "$dst/") || echo "받지 못함: Galmuri"
rm -rf "$tmp"
fc-cache -f >/dev/null 2>&1 || true
echo "글꼴 준비 끝: $dst"
