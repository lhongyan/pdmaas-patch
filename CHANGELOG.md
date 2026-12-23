# Changelog

## [1.1.0] - 2026-12-23

### Added

- `install.sh` 支持 `--checksum SHA256` 校验下载包
- 指定 release tag（如 `--ref v1.1.0`）时自动下载 Release 附件并校验 `.sha256`
- 状态和 main.js 备份按 `app.asar` 路径哈希隔离到 `~/.config/pdmaas-patch/instances/<key>/`
- 自动迁移旧版单实例状态文件
- `pdmaas-patch --version` 支持
- Python/Node 自动化测试（asar 补丁往返、旧版迁移、缺失锚点、状态隔离、SQL 生成）
- GitHub Actions CI
- LICENSE 和 CHANGELOG

### Changed

- 提升写入安全性：补丁在用户临时目录生成，`sudo` 只负责 chown/chmod/mv/install，不再以 root 执行用户目录中的 Python 脚本
- 安装/更新前备份已有资源文件到 `backups/assets-<时间戳>/`
- 安装前检查临时目录剩余空间

## [1.0.0] - 2026-12-23

### Added

- 初始版本：Gruvbox 深色主题、画布美化、节点/连线高亮、独立图标工具条、SQL 生成辅助
- `pdmaas-patch` 命令：`apply` / `restore` / `status` / `uninstall` / `version`
- `app.asar` 的 `main.js` 增量补丁与恢复
- 支持 PDMaas 2.3.5
