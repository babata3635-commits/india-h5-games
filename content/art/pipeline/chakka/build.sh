#!/bin/sh
# Chakka Champs 美术一键重建：SVG → PNG → 图集/背景（输出到 games/chakka/assets）
set -e
cd "$(dirname "$0")"
OUT=${1:-/tmp/chakka-art}
rm -rf "$OUT"
python3 art.py "$OUT/svg"
NODE_PATH=$(npm root -g) node render.cjs "$OUT/svg" "$OUT/png" ../../fonts/Baloo2-Variable.woff2
python3 pack.py "$OUT/png" ../../../..
python3 sfx.py ../../../../games/chakka/assets/audio
NODE_PATH=$(npm root -g) node lobby.cjs "$OUT/png" ../../fonts/Baloo2-Variable.woff2 "$OUT/lobby"
for k in cover banner poster; do
  python3 -c "from PIL import Image; Image.open('$OUT/lobby/$k.png').convert('RGB').save('../../../../apps/lobby/public/${k}s/chakka.webp', 'WEBP', quality=82, method=6)"
done
