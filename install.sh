#!/usr/bin/env bash
# pdmaas-patch 安装脚本
# 本地运行: ./install.sh [--app-dir DIR] [--force] [--checksum SHA256]
# 远程运行: curl -fsSL https://raw.githubusercontent.com/lhongyan/pdmaas-patch/main/install.sh | bash
set -euo pipefail

REPO="lhongyan/pdmaas-patch"
REF="${PDMAAS_PATCH_REF:-main}"
REF_EXPLICIT=0
if [ -n "${PDMAAS_PATCH_REF:-}" ]; then
  REF_EXPLICIT=1
fi
CHECKSUM=""
SOURCE_DIR=""
ARCHIVE_FILE=""
ARCHIVE_URL="${PDMAAS_PATCH_URL:-}"
APP_ARGS=()
FORCE_ARGS=()
UNINSTALL=0

usage() {
  cat <<'EOF'
用法: install.sh [选项]

选项:
  --app-dir DIR       指定 PDMaas 安装目录（默认 /opt/PDMaas-Pro）
  --force             忽略补丁版本兼容性检查
  --ref REF           指定下载的分支或 tag（默认 main，例如 v1.4.0）
  --checksum SHA256   校验下载的压缩包 SHA256
  --source DIR        从本地仓库目录安装（离线/开发模式）
  --archive FILE      从本地 tar.gz 补丁包安装（离线）
  --url URL           从指定压缩包地址下载（离线镜像/自定义镜像）
  --uninstall         卸载已安装的 pdmaas-patch
  -h, --help          显示帮助
EOF
}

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
      REF_EXPLICIT=1
      shift 2
      ;;
    --ref=*)
      REF="${1#*=}"
      REF_EXPLICIT=1
      shift
      ;;
    --checksum)
      [ $# -ge 2 ] || { echo "错误: --checksum 缺少参数" >&2; exit 1; }
      CHECKSUM="$2"
      shift 2
      ;;
    --checksum=*)
      CHECKSUM="${1#*=}"
      shift
      ;;
    --source)
      [ $# -ge 2 ] || { echo "错误: --source 缺少参数" >&2; exit 1; }
      SOURCE_DIR="$2"
      shift 2
      ;;
    --source=*)
      SOURCE_DIR="${1#*=}"
      shift
      ;;
    --archive)
      [ $# -ge 2 ] || { echo "错误: --archive 缺少参数" >&2; exit 1; }
      ARCHIVE_FILE="$2"
      shift 2
      ;;
    --archive=*)
      ARCHIVE_FILE="${1#*=}"
      shift
      ;;
    --url)
      [ $# -ge 2 ] || { echo "错误: --url 缺少参数" >&2; exit 1; }
      ARCHIVE_URL="$2"
      shift 2
      ;;
    --url=*)
      ARCHIVE_URL="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "错误: 未知参数 $1" >&2
      usage >&2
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

verify_checksum() {
  local file="$1"
  local expected="${2,,}"
  local actual
  actual="$(sha256sum "$file" | awk '{print $1}')"
  if [ "$actual" != "$expected" ]; then
    echo "错误: SHA256 校验失败" >&2
    echo "期望: $expected" >&2
    echo "实际: $actual" >&2
    exit 1
  fi
  echo ">> SHA256 校验通过"
}

SRC=""
SCRIPT_PATH="${BASH_SOURCE[0]:-}"
if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ] \
  && [ -z "$SOURCE_DIR" ] && [ -z "$ARCHIVE_FILE" ] && [ -z "$ARCHIVE_URL" ] \
  && [ "$REF_EXPLICIT" = "0" ]; then
  CANDIDATE="$(cd "$(dirname "$SCRIPT_PATH")" && pwd)"
  if [ -f "$CANDIDATE/assets/theme.css" ] && [ -f "$CANDIDATE/bin/pdmaas-patch" ]; then
    SRC="$CANDIDATE"
  fi
fi

if [ -n "$SOURCE_DIR" ]; then
  if [ ! -f "$SOURCE_DIR/assets/theme.css" ] || [ ! -f "$SOURCE_DIR/bin/pdmaas-patch" ] || [ ! -f "$SOURCE_DIR/lib/asar_patch.py" ]; then
    echo "错误: --source 目录不完整: $SOURCE_DIR" >&2
    exit 1
  fi
  SRC="$(cd "$SOURCE_DIR" && pwd)"
fi

if [ -z "$SRC" ]; then
  TMP_DIR="$(mktemp -d)"
  ARCHIVE=""
  if [ -n "$ARCHIVE_FILE" ] || [ -n "$ARCHIVE_URL" ]; then
    if [ -n "$ARCHIVE_FILE" ]; then
      if [ ! -f "$ARCHIVE_FILE" ]; then
        echo "错误: 找不到离线补丁包: $ARCHIVE_FILE" >&2
        exit 1
      fi
      ARCHIVE="$ARCHIVE_FILE"
    else
      ARCHIVE="$TMP_DIR/pdmaas-patch-download.tar.gz"
      echo ">> 从指定地址下载补丁包"
      if ! curl -fsSL --connect-timeout 15 --max-time 600 --retry 2 --retry-delay 1 "$ARCHIVE_URL" -o "$ARCHIVE"; then
        echo "错误: 下载补丁包失败: $ARCHIVE_URL" >&2
        exit 1
      fi
    fi
    if [ -n "$CHECKSUM" ]; then
      verify_checksum "$ARCHIVE" "$CHECKSUM"
    else
      echo ">> 提示: 使用本地/指定地址补丁包，未做校验和验证" >&2
    fi
    tar -xzf "$ARCHIVE" -C "$TMP_DIR"
    SRC="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
    if [ -z "$SRC" ] || [ ! -f "$SRC/assets/theme.css" ]; then
      echo "错误: 补丁包内容不完整" >&2
      exit 1
    fi
  fi
  if [ -z "$SRC" ] && [[ "$REF" =~ ^v[0-9] ]]; then
    ASSET="pdmaas-patch-${REF#v}.tar.gz"
    RELEASE_URL="https://github.com/$REPO/releases/download/$REF/$ASSET"
    if curl -fsSL --connect-timeout 8 --max-time 30 "$RELEASE_URL" -o "$TMP_DIR/$ASSET"; then
      if [ -n "$CHECKSUM" ]; then
        verify_checksum "$TMP_DIR/$ASSET" "$CHECKSUM"
        ARCHIVE="$TMP_DIR/$ASSET"
      elif curl -fsSL --connect-timeout 8 --max-time 30 "$RELEASE_URL.sha256" -o "$TMP_DIR/$ASSET.sha256"; then
        echo ">> 校验 Release 附件 SHA256"
        (cd "$TMP_DIR" && sha256sum -c "$ASSET.sha256")
        ARCHIVE="$TMP_DIR/$ASSET"
      else
        echo ">> 警告: Release 未提供 .sha256，跳过校验和验证" >&2
        ARCHIVE="$TMP_DIR/$ASSET"
      fi
    else
      echo ">> Release 附件下载失败，回退到 GitHub 源码归档" >&2
    fi
  fi
  if [ -z "$SRC" ]; then
    if [ -z "$ARCHIVE" ]; then
      ARCHIVE="$TMP_DIR/pdmaas-patch-${REF}.tar.gz"
      URL="https://codeload.github.com/$REPO/tar.gz/${REF}"
      echo ">> 下载 pdmaas-patch ($REF)"
      curl -fsSL --connect-timeout 15 --max-time 300 --retry 2 --retry-delay 1 "$URL" -o "$ARCHIVE"
      if [ -n "$CHECKSUM" ]; then
        verify_checksum "$ARCHIVE" "$CHECKSUM"
      else
        echo ">> 提示: 当前使用 $REF 源码归档，未做校验和验证；可指定 --checksum 或使用可访问的 Release 附件" >&2
      fi
    fi
    tar -xzf "$ARCHIVE" -C "$TMP_DIR"
    SRC="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
    if [ -z "$SRC" ] || [ ! -f "$SRC/assets/theme.css" ]; then
      echo "错误: 下载内容不完整" >&2
      exit 1
    fi
  fi
fi

CONFIG_DIR="${PDMAAS_PATCH_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/pdmaas-patch}"
mkdir -p "$CONFIG_DIR/assets" "$CONFIG_DIR/lib" "$BIN_DIR"

NEED_BACKUP=0
if [ -d "$CONFIG_DIR/assets" ]; then
  for file in theme.css theme.js preload.js layout-engine.js layout-button.js layout-elk.js elk.bundled.js LICENSE-elkjs.txt sql-button.js sql-generator.js; do
    if [ -f "$CONFIG_DIR/assets/$file" ] && ! cmp -s "$SRC/assets/$file" "$CONFIG_DIR/assets/$file"; then
      NEED_BACKUP=1
    fi
  done
fi
if [ "$NEED_BACKUP" = "1" ]; then
  BACKUP_ASSETS="$CONFIG_DIR/backups/assets-$(date +%Y%m%d%H%M%S)"
  mkdir -p "$BACKUP_ASSETS"
  cp -a "$CONFIG_DIR/assets/." "$BACKUP_ASSETS/"
  KEEP_BACKUPS="${PDMAAS_PATCH_KEEP_BACKUPS:-5}"
  find "$CONFIG_DIR/backups" -mindepth 1 -maxdepth 1 -type d -name 'assets-*' -printf '%T@\t%p\n' 2>/dev/null \
    | sort -rn \
    | tail -n +$((KEEP_BACKUPS + 1)) \
    | cut -f2- \
    | while IFS= read -r old_backup; do
        rm -rf -- "$old_backup"
      done
fi

for file in theme.css theme.js preload.js layout-engine.js layout-button.js layout-elk.js elk.bundled.js LICENSE-elkjs.txt sql-button.js sql-generator.js; do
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
