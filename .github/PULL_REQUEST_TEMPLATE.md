## 变更说明

## 验证方式

- [ ] `bash -n install.sh bin/pdmaas-patch`
- [ ] `python3 -m unittest discover -s tests -v`
- [ ] `node tests/sql-generator.test.js` 和 `node tests/sql-button.test.js`
- [ ] 修改 `assets/` 时已在临时 PDMaas 实例/副本中验证

## 关联 Issue
