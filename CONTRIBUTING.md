# Contributing

欢迎提交 Issue 和 PR。

## 开发环境

- Linux + bash
- Python 3（仅标准库，不需要额外依赖）
- Node.js 20+（仅用于运行 JS 测试和语法检查；补丁运行本身不需要 Node）

## 本地检查

提交前请运行：

```bash
bash -n install.sh bin/pdmaas-patch
python3 -m py_compile lib/asar_patch.py tests/test_asar_patch.py
python3 -m unittest discover -s tests -v
python3 tests/theme-canvas.test.py
python3 tests/layout-worker.test.py
python3 tests/layout-elk-worker.test.py
node tests/layout-async.test.js
node tests/layout-elk.test.js
node tests/sql-generator.test.js
node tests/sql-button.test.js
node tests/canvas-selection.test.js
for f in assets/*.js; do node --check "$f"; done
```

## 兼容性注意事项

- 修改 `lib/asar_patch.py` 时，请确保同时覆盖：
  - 干净归档 → 打补丁 → 恢复
  - 旧版 `gruvbox-theme-patch` 迁移
  - 锚点缺失时拒绝写入
  - 共享数据段和连续性校验
- 修改 `assets/` 下的脚本时，避免引入新的全局副作用；需要 DOM 兼容时保留控制台告警。
- 新功能请同步更新 `CHANGELOG.md`、`README.md` 和 `versions.json`。
- 发布前请在临时 HOME 和临时 `app.asar` 副本上验证，不要直接修改真实 PDMaas 安装做测试。
