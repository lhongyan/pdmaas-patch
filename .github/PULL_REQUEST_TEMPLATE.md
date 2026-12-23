## 变更说明

## 验证方式

- [ ] `bash -n install.sh bin/pdmaas-patch`
- [ ] `python3 -m unittest discover -s tests -v`
- [ ] `tests/` 下的 Node 测试（layout-async、layout-elk、sql-generator、sql-button、canvas-selection）与浏览器测试（`theme-canvas.test.py`、`layout-worker.test.py`、`layout-elk-worker.test.py`）
- [ ] 修改 `assets/` 时已在临时 PDMaas 实例/副本中验证

## 关联 Issue
