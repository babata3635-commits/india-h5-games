#!/usr/bin/env bash
# 一键重新生成四款旧游戏（Masala Match、Diya Glow、Rangoli Blocks、Rang Sort）的 v2 美术。
# 用法：bash build.sh [临时目录，默认 /tmp/classics-art] [只做哪几款，逗号分隔：masala,diya,blocks,rang]
set -e
cd "$(dirname "$0")"
TMP=${1:-/tmp/classics-art}
rm -rf "$TMP/svg" "$TMP/png"
python3 art.py "$TMP/svg" ${2:-}
node ../bazaar/render.cjs "$TMP/svg" "$TMP/png" ../../fonts
python3 pack.py "$TMP/png" ../../../..
