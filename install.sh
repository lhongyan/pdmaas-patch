#!/usr/bin/env bash
# pdmaas-patch 安装脚本
# 本地运行: ./install.sh [--app-dir DIR] [--force]
# 远程运行: curl -fsSL https://raw.githubusercontent.com/lhongyan/pdmaas-patch/main/install.sh | bash
set -euo pipefail

REPO="lhongyan/pdmaas-patch"
REF="${PDMAAS_PATCH_REF:-main}"
APP_ARGS=()
FORCE_ARGS=()
UNINSTALL=0

while [ $# -gt 0 ]; do
  case "$1" in
    --app-dir)
      [ $# -ge 2 ] || { echo "错误: --app-dir 缺少参数" >&2; exit 1; }
      APP_ARGS=(--app-dir "$2")
      shift 2
      ;;
    --app-dir=*)
      APP_ARGS=(--app-dir "${1#*=}")
      shift
      ;;
    --force)
      FORCE_ARGS=(--force)
      shift
      ;;
    --uninstall)
      UNINSTALL=1
      shift
      ;;
    --ref)
      [ $# -ge 2 ] || { echo "错误: --ref 缺少参数" >&2; exit 1; }
      REF="$2"
      shift 2
      ;;
    --ref=*)
      REF="${1#*=}"
      shift
      ;;
    -h|--help)
      sed -n '2,8p' "$0"
      exit 0
      ;;
    *)
      echo "错误: 未知参数 $1" >&2
      exit 1
      ;;
  esac
done

BIN_DIR="$HOME/.local/bin"
if [ "$UNINSTALL" = "1" ]; then
  if [ ! -x "$BIN_DIR/pdmaas-patch" ]; then
    echo "错误: 未找到已安装的 pdmaas-patch" >&2
    exit 1
  fi
  exec "$BIN_DIR/pdmaas-patch" uninstall "${APP_ARGS[@]}" "${FORCE_ARGS[@]}"
fi

TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

SRC=""
SCRIPT_PATH="${BASH_SOURCE[0]:-}"
if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ]; then
  CANDIDATE="$(cd "$(dirname "$SCRIPT_PATH")" && pwd)"
  if [ -f "$CANDIDATE/assets/theme.css" ] && [ -f "$CANDIDATE/bin/pdmaas-patch" ]; then
    SRC="$CANDIDATE"
  fi
fi

if [ -z "$SRC" ]; then
  TMP_DIR="$(mktemp -d)"
  URL="https://github.com/$REPO/archive/${REF}.tar.gz"
  echo ">> 下载 pdmaas-patch ($REF)"
  if ! curl -fsSL "$URL" | tar -xz -C "$TMP_DIR"; then
    echo "错误: 下载失败: $URL" >&2
    exit 1
  fi
  SRC="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  if [ -z "$SRC" ] || [ ! -f "$SRC/assets/theme.css" ]; then
    echo "错误: 下载内容不完整" >&2
    exit 1
  fi
fi

CONFIG_DIR="${PDMAAS_PATCH_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/pdmaas-patch}"
mkdir -p "$CONFIG_DIR/assets" "$CONFIG_DIR/lib" "$BIN_DIR"

for file in theme.css theme.js preload.js layout-engine.js layout-button.js sql-button.js; do
  if [ ! -f "$SRC/assets/$file" ]; then
    echo "错误: 缺少资源文件 $SRC/assets/$file" >&2
    exit 1
  fi
  install -m 644 "$SRC/assets/$file" "$CONFIG_DIR/assets/$file"
done
install -m 644 "$SRC/versions.json" "$CONFIG_DIR/versions.json"
install -m 644 "$SRC/lib/asar_patch.py" "$CONFIG_DIR/lib/asar_patch.py"
install -m 755 "$SRC/bin/pdmaas-patch" "$BIN_DIR/pdmaas-patch"

echo ">> 已安装补丁资源到 $CONFIG_DIR"
"$BIN_DIR/pdmaas-patch" apply "${APP_ARGS[@]}" "${FORCE_ARGS[@]}"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    echo "提示: $BIN_DIR 不在 PATH 中，可直接使用 $BIN_DIR/pdmaas-patch"
    ;;
esac
