#!/usr/bin/env python3
"""Patch/revert PDMaas app.asar main.js without repacking the archive."""
import argparse
import hashlib
import json
import os
import re
import shlex
import stat
import struct
import sys

LEGACY_INJECT_BLOCK = '''
  // [gruvbox-theme-patch] 注入外挂 theme.css / theme.js，文件缺失时静默跳过
  try {
    const fs = require("fs");
    const os = require("os");
    const themeDir = path.join(os.homedir(), ".config", "PDMaas-Pro");
    win.webContents.on("dom-ready", () => {
      try {
        const cssPath = path.join(themeDir, "theme.css");
        if (fs.existsSync(cssPath)) win.webContents.insertCSS(fs.readFileSync(cssPath, "utf8"));
      } catch (e) {}
      try {
        const jsPath = path.join(themeDir, "theme.js");
        if (fs.existsSync(jsPath)) win.webContents.executeJavaScript(fs.readFileSync(jsPath, "utf8"));
      } catch (e) {}
    });
  } catch (e) {}
  // [/gruvbox-theme-patch]
'''

NEW_INJECT_BLOCK = '''
  // [pdmaas-patch-inject] 注入外挂 theme.css / theme.js，文件缺失时静默跳过
  try {
    const fs = require("fs");
    const os = require("os");
    const themeDir = path.join(os.homedir(), ".config", "pdmaas-patch", "assets");
    win.webContents.on("dom-ready", () => {
      try {
        const cssPath = path.join(themeDir, "theme.css");
        if (fs.existsSync(cssPath)) win.webContents.insertCSS(fs.readFileSync(cssPath, "utf8"));
      } catch (e) {}
      try {
        const jsPath = path.join(themeDir, "theme.js");
        if (fs.existsSync(jsPath)) win.webContents.executeJavaScript(fs.readFileSync(jsPath, "utf8"));
      } catch (e) {}
    });
  } catch (e) {}
  // [/pdmaas-patch-inject]
'''

ANCHOR_ENABLE = 'require("@electron/remote/main").enable(win.webContents);'
ANCHOR_INIT = "require('@electron/remote/main').initialize();"
ANCHOR_REMOTE = 'enableRemoteModule: true,'
BACKGROUND_ORIGINAL = "backgroundColor: 'transparent',"
BACKGROUND_PATCHED = "backgroundColor: '#282828', // [pdmaas-patch-bg]"
GPU_PATCH_LINE = 'app.commandLine.appendSwitch("disable-gpu-rasterization"); // [pdmaas-patch-gpu]\n'
PRELOAD_PATCH_LINE = '      preload: require("path").join(require("os").homedir(), ".config", "pdmaas-patch", "assets", "preload.js"), // [pdmaas-patch-preload]\n'

NEW_MARKER = 'pdmaas-patch-inject'
LEGACY_MARKERS = ('gruvbox-theme-patch', 'gpu-raster-patch', 'dark-boot-patch')
INJECT_BLOCK_RE = re.compile(
    r'\n  // \[(?:gruvbox-theme-patch|pdmaas-patch-inject)\][^\n]*\n'
    r'.*?  // \[/(?:gruvbox-theme-patch|pdmaas-patch-inject)\]\n',
    re.S,
)


def detect_state(text):
    has_new = NEW_MARKER in text
    has_legacy = any(marker in text for marker in LEGACY_MARKERS)
    if has_new and has_legacy:
        return 'mixed'
    if has_new:
        return 'patched'
    if has_legacy:
        return 'legacy'
    return 'clean'


def strip_patches(text):
    text = INJECT_BLOCK_RE.sub('', text)
    out = []
    for line in text.splitlines(keepends=True):
        if 'backgroundColor' in line and ('dark-boot-patch' in line or 'pdmaas-patch-bg' in line):
            nl = '\r\n' if line.endswith('\r\n') else '\n'
            indent = line[:len(line) - len(line.lstrip())]
            out.append(indent + BACKGROUND_ORIGINAL + nl)
            continue
        if 'gpu-raster-patch' in line or 'pdmaas-patch-gpu' in line:
            continue
        if 'preload:' in line and ('dark-boot-patch' in line or 'pdmaas-patch-preload' in line):
            continue
        out.append(line)
    return ''.join(out)


def apply_patches(base_text):
    counts = {
        'enable': base_text.count(ANCHOR_ENABLE),
        'init': base_text.count(ANCHOR_INIT),
        'remote': base_text.count(ANCHOR_REMOTE),
        'background': base_text.count(BACKGROUND_ORIGINAL),
    }
    missing = [name for name, count in counts.items() if count != 1]
    if missing:
        raise RuntimeError(
            '未找到唯一的补丁锚点: ' + ', '.join(missing) + '；PDMaas 可能已升级，app.asar 未做任何修改'
        )
    out = []
    inserted = {'gpu': False, 'preload': False, 'inject': False, 'bg': False}
    for line in base_text.splitlines(keepends=True):
        if not inserted['bg'] and BACKGROUND_ORIGINAL in line:
            line = line.replace(BACKGROUND_ORIGINAL, BACKGROUND_PATCHED, 1)
            inserted['bg'] = True
        out.append(line)
        if not inserted['gpu'] and ANCHOR_INIT in line:
            out.append(GPU_PATCH_LINE)
            inserted['gpu'] = True
        elif not inserted['preload'] and ANCHOR_REMOTE in line:
            out.append(PRELOAD_PATCH_LINE)
            inserted['preload'] = True
        elif not inserted['inject'] and ANCHOR_ENABLE in line:
            out.append(NEW_INJECT_BLOCK)
            inserted['inject'] = True
    if not all(inserted.values()):
        raise RuntimeError('补丁插入失败: ' + ', '.join(k for k, v in inserted.items() if not v))
    return ''.join(out)


def read_header(path):
    with open(path, 'rb') as f:
        prefix = f.read(8)
        if len(prefix) != 8:
            raise RuntimeError('不是有效的 asar 文件: ' + path)
        first, header_size = struct.unpack('<II', prefix)
        if first != 4:
            raise RuntimeError('不支持的 asar 头部格式: ' + path)
        header_buf = f.read(header_size)
        if len(header_buf) != header_size:
            raise RuntimeError('asar 头部不完整: ' + path)
    payload_size, string_size = struct.unpack('<II', header_buf[:8])
    if 8 + string_size > len(header_buf):
        raise RuntimeError('asar 头部长度异常: ' + path)
    header = json.loads(header_buf[8:8 + string_size].decode('utf-8'))
    return header, 8 + header_size


def entry_at(header, rel_path):
    node = header
    for part in rel_path.split('/'):
        node = node.get('files', {}).get(part)
        if node is None:
            raise RuntimeError('asar 中缺少文件: ' + rel_path)
    return node


def read_entry(path, header, data_start, rel_path):
    ent = entry_at(header, rel_path)
    if 'offset' not in ent:
        raise RuntimeError('文件未打包在 app.asar 内: ' + rel_path)
    with open(path, 'rb') as f:
        f.seek(data_start + int(ent['offset']))
        data = f.read(int(ent['size']))
    if len(data) != int(ent['size']):
        raise RuntimeError('读取 asar 文件失败: ' + rel_path)
    return data


def package_main_path(archive_path, header, data_start):
    pkg = json.loads(read_entry(archive_path, header, data_start, 'package.json').decode('utf-8'))
    main = str(pkg.get('main') or 'index.js').replace('\\', '/')
    while main.startswith('./'):
        main = main[2:]
    return main.lstrip('/'), pkg


def collect_packed_entries(header):
    entries = []

    def walk(node, prefix):
        for name, ent in node.get('files', {}).items():
            rel = prefix + name
            if 'files' in ent:
                walk(ent, rel + '/')
            elif 'offset' in ent:
                entries.append((int(ent['offset']), rel, ent))

    walk(header, '')
    entries.sort(key=lambda item: item[0])
    return entries


def update_integrity(ent, data):
    integrity = ent.get('integrity')
    if not isinstance(integrity, dict):
        return
    block_size = int(integrity.get('blockSize') or 4 * 1024 * 1024)
    integrity['hash'] = hashlib.sha256(data).hexdigest()
    integrity['blocks'] = [
        hashlib.sha256(data[i:i + block_size]).hexdigest()
        for i in range(0, len(data), block_size)
    ]


def write_archive(src, dst, new_main_bytes):
    header, data_start = read_header(src)
    main_path, _ = package_main_path(src, header, data_start)
    main_entry = entry_at(header, main_path)
    if main_entry.get('unpacked') or 'offset' not in main_entry:
        raise RuntimeError('main.js 不在 asar 数据区，无法安全修改: ' + main_path)
    packed = collect_packed_entries(header)
    groups = {}
    for old_off, rel, ent in packed:
        groups.setdefault(old_off, []).append((rel, ent))

    expected = 0
    for old_off in sorted(groups):
        group = groups[old_off]
        sizes = {int(ent['size']) for _, ent in group}
        if len(sizes) != 1:
            raise RuntimeError('asar 共享数据段大小不一致: ' + group[0][0])
        if old_off != expected:
            raise RuntimeError('asar 数据区不是连续布局，拒绝修改: ' + group[0][0])
        expected += int(group[0][1]['size'])

    records = []
    new_offset = 0
    for old_off in sorted(groups):
        group = groups[old_off]
        old_size = int(group[0][1]['size'])
        has_main = any(rel == main_path for rel, _ in group)
        if has_main:
            if len(group) != 1:
                raise RuntimeError('main.js 与其他文件共享数据段，无法安全修改')
            payload = new_main_bytes
            new_size = len(new_main_bytes)
        else:
            payload = None
            new_size = old_size
        for _, ent in group:
            ent['offset'] = str(new_offset)
            if has_main:
                ent['size'] = new_size
                update_integrity(ent, new_main_bytes)
        records.append((old_off, old_size, payload))
        new_offset += new_size

    header_json = json.dumps(header, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    raw_len = 4 + len(header_json)
    pad = (-raw_len) % 4
    payload_size = raw_len + pad
    header_pickle = struct.pack('<II', payload_size, len(header_json)) + header_json + (b'\0' * pad)
    prefix = struct.pack('<II', 4, len(header_pickle))

    tmp_path = dst + '.pdmaas-patch.tmp'
    try:
        with open(src, 'rb') as inp, open(tmp_path, 'wb') as out:
            out.write(prefix)
            out.write(header_pickle)
            for old_off, old_size, payload in records:
                if payload is not None:
                    out.write(payload)
                    continue
                inp.seek(data_start + old_off)
                remaining = old_size
                while remaining > 0:
                    chunk = inp.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise RuntimeError('复制 asar 数据时提前结束')
                    out.write(chunk)
                    remaining -= len(chunk)
            out.flush()
            os.fsync(out.fileno())
        os.chmod(tmp_path, stat.S_IMODE(os.stat(src).st_mode))
        os.replace(tmp_path, dst)
    except Exception:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def cmd_inspect(args):
    if not os.path.isfile(args.asar):
        raise SystemExit('app.asar 不存在: ' + args.asar)
    header, data_start = read_header(args.asar)
    main_path, pkg = package_main_path(args.asar, header, data_start)
    main_text = read_entry(args.asar, header, data_start, main_path).decode('utf-8')
    state = detect_state(main_text)
    info = {
        'version': pkg.get('version', ''),
        'state': state,
        'mainPath': main_path,
        'mainSha256': hashlib.sha256(main_text.encode('utf-8')).hexdigest(),
        'archiveSize': os.path.getsize(args.asar),
    }
    if args.shell:
        print('APP_VERSION=' + shlex.quote(info['version']))
        print('ASAR_STATE=' + shlex.quote(info['state']))
        print('MAIN_PATH=' + shlex.quote(info['mainPath']))
        print('MAIN_SHA256=' + shlex.quote(info['mainSha256']))
    else:
        print(json.dumps(info, ensure_ascii=False, indent=2))


def cmd_base_main(args):
    header, data_start = read_header(args.asar)
    main_path, _ = package_main_path(args.asar, header, data_start)
    main_text = read_entry(args.asar, header, data_start, main_path).decode('utf-8')
    base_text = strip_patches(main_text)
    apply_patches(base_text)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'wb') as f:
        f.write(base_text.encode('utf-8'))
    print('BASE_MAIN_SHA256=' + shlex.quote(hashlib.sha256(base_text.encode('utf-8')).hexdigest()))


def cmd_apply(args):
    with open(args.base_main, 'rb') as f:
        base_text = f.read().decode('utf-8')
    patched_text = apply_patches(base_text)
    new_bytes = patched_text.encode('utf-8')
    write_archive(args.asar, args.out or args.asar, new_bytes)
    print('NEW_MAIN_SHA256=' + shlex.quote(hashlib.sha256(new_bytes).hexdigest()))


def cmd_restore(args):
    with open(args.main, 'rb') as f:
        original = f.read()
    write_archive(args.asar, args.out or args.asar, original)
    print('MAIN_SHA256=' + shlex.quote(hashlib.sha256(original).hexdigest()))


def cmd_check_patch(args):
    header, data_start = read_header(args.asar)
    main_path, _ = package_main_path(args.asar, header, data_start)
    current = read_entry(args.asar, header, data_start, main_path).decode('utf-8')
    expected = apply_patches(strip_patches(current))
    same = expected.encode('utf-8') == current.encode('utf-8')
    print('PATCH_CURRENT=' + ('1' if same else '0'))


def cmd_check(args):
    header, data_start = read_header(args.asar)
    main_path, pkg = package_main_path(args.asar, header, data_start)
    current = read_entry(args.asar, header, data_start, main_path).decode('utf-8')
    state = detect_state(current)
    anchors_ok = True
    error = ''
    try:
        apply_patches(strip_patches(current))
    except Exception as exc:
        anchors_ok = False
        error = str(exc)
    if args.shell:
        print('APP_VERSION=' + shlex.quote(str(pkg.get('version', ''))))
        print('ASAR_STATE=' + shlex.quote(state))
        print('ANCHORS_OK=' + ('1' if anchors_ok else '0'))
        print('CHECK_ERROR=' + shlex.quote(error))
    else:
        print(json.dumps({
            'version': pkg.get('version', ''),
            'state': state,
            'anchorsOk': anchors_ok,
            'error': error,
        }, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(description='pdmaas-patch asar helper')
    sub = parser.add_subparsers(dest='command', required=True)

    p_inspect = sub.add_parser('inspect')
    p_inspect.add_argument('--asar', required=True)
    p_inspect.add_argument('--shell', action='store_true')
    p_inspect.set_defaults(func=cmd_inspect)

    p_base = sub.add_parser('base-main')
    p_base.add_argument('--asar', required=True)
    p_base.add_argument('--out', required=True)
    p_base.set_defaults(func=cmd_base_main)

    p_apply = sub.add_parser('apply')
    p_apply.add_argument('--asar', required=True)
    p_apply.add_argument('--base-main', required=True)
    p_apply.add_argument('--out')
    p_apply.set_defaults(func=cmd_apply)

    p_restore = sub.add_parser('restore')
    p_restore.add_argument('--asar', required=True)
    p_restore.add_argument('--main', required=True)
    p_restore.add_argument('--out')
    p_restore.set_defaults(func=cmd_restore)

    p_check = sub.add_parser('check-patch')
    p_check.add_argument('--asar', required=True)
    p_check.set_defaults(func=cmd_check_patch)

    p_compat = sub.add_parser('check')
    p_compat.add_argument('--asar', required=True)
    p_compat.add_argument('--shell', action='store_true')
    p_compat.set_defaults(func=cmd_check)

    args = parser.parse_args()
    try:
        args.func(args)
    except Exception as error:
        print('错误: ' + str(error), file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
