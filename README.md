# pdmaas-patch

PDMaas 界面增强补丁：Gruvbox 深色主题、画布一键美化、字段/连线高亮、独立图标工具条、SQL 生成辅助。

## 安装

### 一行安装

```bash
curl -fsSL https://raw.githubusercontent.com/lhongyan/pdmaas-patch/main/install.sh | bash
```

如果 Raw GitHub 访问不稳定，可使用 jsDelivr 镜像：

```bash
curl -fsSL https://cdn.jsdelivr.net/gh/lhongyan/pdmaas-patch@main/install.sh | bash
```

### 先下载再执行（推荐，便于检查脚本）

```bash
curl -fsSL https://raw.githubusercontent.com/lhongyan/pdmaas-patch/main/install.sh \
  -o /tmp/pdmaas-patch-install.sh
bash /tmp/pdmaas-patch-install.sh
```

脚本会安装资源到 `~/.config/pdmaas-patch/`，命令到 `~/.local/bin/pdmaas-patch`，并修改 `/opt/PDMaas-Pro/resources/app.asar` 中的 `build/main.js`。如果当前用户没有写权限，会通过 `sudo` 请求一次管理员权限。

重启 PDMaas 后生效。

### 指定版本和校验和

```bash
# 安装并自动校验 Release 附件的 SHA256
curl -fsSL https://raw.githubusercontent.com/lhongyan/pdmaas-patch/main/install.sh \
  | bash -s -- --ref v1.21.1

# 或手动指定压缩包 SHA256
curl -fsSL https://raw.githubusercontent.com/lhongyan/pdmaas-patch/main/install.sh \
  | bash -s -- --ref main --checksum <sha256>
```

### 指定安装目录

```bash
bash install.sh --app-dir /path/to/PDMaas-Pro
```

### 离线 / 自定义镜像

```bash
# 从本地仓库目录安装
bash install.sh --source /path/to/pdmaas-patch

# 从本地补丁包安装（可选 --checksum）
bash install.sh --archive pdmaas-patch-1.4.0.tar.gz --checksum <sha256>

# 从自定义下载地址安装（也支持环境变量 PDMAAS_PATCH_URL）
bash install.sh --url https://mirror.example/pdmaas-patch-1.4.0.tar.gz --checksum <sha256>
```

### 启动前自动检查

```bash
pdmaas-patch launch
```

如果检测到补丁未安装、内容过期或 PDMaas 升级导致失效，会先尝试自动应用补丁，再启动 PDMaas；自动应用失败时会给出警告并继续启动。

```bash
pdmaas-patch launch -- --inspect   # 透传启动参数给 PDMaas
```

如果希望应用菜单/桌面快捷方式也走自动检查入口：

```bash
pdmaas-patch install-launcher --desktop --replace-existing
```

`--replace-existing` 只会处理用户目录下 `Exec` 指向 `pdmaas-pro` 的 `.desktop` 文件，替换前会备份为 `.pdmaas-patch.bak`；`uninstall-launcher` 和 `uninstall` 都会删除新建启动项并还原这些备份。

如果执行了 `pdmaas-patch restore` 但启动项仍指向 `pdmaas-patch launch`，`launch` 会暂停自动打补丁（不会把已恢复的补丁重新打回去）；下次手动执行 `pdmaas-patch apply` 后恢复自动检查。

## 功能

- Gruvbox 深色主题及首屏深色启动
- 画布关系图双美化按钮：原「一键美化」（紧凑网格 + 曲线）与新增「大图美化(ELK)」（ELK 分层算法 + 字段端口对齐 + 自适应比例圆角大弧线（每条线选不穿节点的最大弯曲度）+ 分车道去重合，面向大图/复杂外键关系，支持超过 150 节点/350 边的画布）
- 两种美化均在 Web Worker 后台计算，复用底部阶段进度条、取消、时间预算保护与单次撤销
- 选中节点及其关联节点/连线高亮、数据流动效果
- 画布独立图标工具条：一键美化、大图美化(ELK)、生成关联查询 SQL、复制表名、查询语句、删除语句、更新语句、插入语句（均可在设置弹窗单独开关）
- 删除/更新优先按主键，无主键时回退到唯一索引；单表有多个可用键时可手动切换“定位键”
- 插入语句自动填入字段默认值，跳过自增字段
- 预览弹窗支持切换是否带 schema 前缀，以及 `?` / `:name` / `#{name}` 占位符风格
- 支持标识符引用风格切换：无引用、反引号（MySQL）、双引号（PostgreSQL/Oracle）、方括号（SQL Server）
- 单表查询支持按定位键加 WHERE；关联查询 SELECT 支持 schema、引用、LEFT/INNER JOIN、跳过无关联表、LIMIT、仅主键与关联字段模式及附加 WHERE 条件；常用选项会记住上次选择
- INSERT 支持一次生成 1/2/5/10/20/50 行批量 VALUES，并支持“仅非空/带默认值”字段范围模式
- 新增建表语句按钮：生成包含字段、默认值、注释、主键、普通/唯一索引的 MySQL CREATE TABLE
- 工具条末尾有设置按钮：可单独显示/隐藏功能按钮，配置 SQL 默认选项、关联流光开关或恢复默认
- 画布性能优化：高亮只查关联子图并按节点隔离端口、跳过未变化选区重复计算、拖拽/滚轮缩放暂停流光与阴影且松手后样式处理分帧执行、颜色映射索引缓存

## 命令

```bash
pdmaas-patch status          # 查看补丁状态、PDMaas 版本和备份
pdmaas-patch check           # 只读预检：版本、锚点、资源、补丁状态
pdmaas-patch doctor          # 环境、资源、语法、运行状态和旧版残留诊断
pdmaas-patch launch          # 启动前自动检查/补丁，然后启动 PDMaas
pdmaas-patch install-launcher    # 创建由 launch 接管的启动项
pdmaas-patch install-launcher --desktop --replace-existing  # 同时创建桌面快捷方式并替换旧启动项
pdmaas-patch uninstall-launcher  # 删除启动项并还原被替换的旧启动项
pdmaas-patch apply           # 应用补丁（已安装时不会重复修改）
pdmaas-patch apply --dry-run # 等价于 check，不写入
pdmaas-patch restore         # 恢复原始 main.js
pdmaas-patch update          # 检查 GitHub 最新版本并更新
pdmaas-patch update --check  # 只检查是否有新版本，不执行更新
pdmaas-patch cleanup-legacy  # 清理旧版 pdmaas-theme 命令和配置资源
pdmaas-patch uninstall       # 恢复并删除已安装的补丁资源
pdmaas-patch version         # 查看补丁版本
pdmaas-patch --version       # 查看补丁版本
```

公共选项：

```bash
--app-dir DIR   指定 PDMaas 安装目录（不指定时自动探测）
--force         忽略版本检查、回滚保护或强制清理旧 asar 备份
--dry-run       只读检查，不写入
--check         仅检查更新（用于 update）
```

`update` 会优先获取对应 tag 的安装脚本，并尝试使用 Release 的 `install.sh.sha256` 校验；Raw GitHub 不可用时自动回退 jsDelivr。

未指定 `--app-dir` 时，会依次检查 `PDMAAS_APP_DIR`、PATH 中的 `pdmaas-pro`、`/opt/PDMaas-Pro`、`/usr/local/PDMaas-Pro`、`/opt/pdmaas-pro`、`~/.local/share/PDMaas-Pro`、`~/Applications/PDMaas-Pro`。

## 升级与回滚

- PDMaas 升级后 `app.asar` 会被替换，补丁会失效；重新运行 `install.sh` 或 `pdmaas-patch apply` 即可。
- 默认只支持 `versions.json` 中列出的 PDMaas 版本；未验证版本会拒绝修改，确认风险后可加 `--force`。
- 补丁只修改 `build/main.js`，不会重打包整个 `app.asar`；原始 `main.js` 备份按安装路径隔离保存在 `~/.config/pdmaas-patch/instances/<key>/original-main.js`。
- 需要写入 `/opt/PDMaas-Pro` 时，补丁先在用户临时目录生成，`sudo` 只用于最终文件替换，不会以 root 身份执行用户目录中的脚本。
- `pdmaas-patch restore` 只有在 `app.asar` 仍与安装记录一致时才会执行，避免 PDMaas 升级后误覆盖新版本。
- 旧版 `pdmaas-theme` 补丁和旧状态文件可以自动检测并迁移为 `pdmaas-patch`。
- 安装/更新前，如果资源有变化会备份到 `~/.config/pdmaas-patch/backups/assets-<时间戳>/`，默认保留最近 5 份（可用 `PDMAAS_PATCH_KEEP_BACKUPS` 调整）。
- 旧版 `pdmaas-theme` 命令和旧主题文件可用 `pdmaas-patch cleanup-legacy` 清理；清理不会删除 PDMaas 用户数据目录下的其他内容。
- PDMaas 升级后，`status/check` 会通过历史安装记录检测到补丁失效并提示重新 `apply`；也可在启动前运行 `pdmaas-patch doctor` 做完整诊断。
- GitHub tag `v*` 会触发自动化工作流生成 `pdmaas-patch-<version>.tar.gz`、`.sha256` 和 `install.sh.sha256` 发布到 Release。

## 目录结构

```text
assets/          注入到 ~/.config/pdmaas-patch 的主题和脚本
  theme.css      主题样式
  theme.js       页面增强、高亮、滚动等逻辑
  preload.js     首屏深色背景
  layout-engine.js / layout-button.js  一键美化（含 ELK 新按钮接入）
  layout-elk.js  ELK 适配与分车道去重合
  elk.bundled.js / LICENSE-elkjs.txt  第三方 ELK(elkjs 0.12.2) 原样库与 EPL-2.0 许可证
  sql-generator.js  纯 SQL 生成逻辑（无 DOM 依赖）
  sql-button.js  工具条、SQL 弹窗和画布数据读取
bin/pdmaas-patch 管理命令
lib/asar_patch.py  asar main.js 读写与补丁逻辑（仅依赖 python3）
versions.json    补丁版本和兼容的 PDMaas 版本
install.sh       安装引导脚本
tests/           自动化测试（Python asar 测试、Node SQL 生成测试）
.github/         CI 配置
CHANGELOG.md     版本变更记录
LICENSE          许可证
THIRD_PARTY_NOTICES.md  第三方开源组件声明
SECURITY.md      安全与校验说明
CONTRIBUTING.md  贡献与开发测试说明
```

## 开发测试

```bash
python3 -m unittest discover -s tests -v
python3 tests/theme-canvas.test.py
python3 tests/layout-worker.test.py
python3 tests/layout-elk-worker.test.py
node tests/layout-async.test.js
node tests/layout-elk.test.js
node tests/sql-generator.test.js
node tests/sql-button.test.js
node tests/canvas-selection.test.js
bash -n install.sh bin/pdmaas-patch
```

## 第三方开源组件

`assets/elk.bundled.js` 为未修改的 [elkjs](https://github.com/kieler/elkjs) 0.12.2（Eclipse Public License 2.0），许可证原文随附于 `assets/LICENSE-elkjs.txt` 并见 `THIRD_PARTY_NOTICES.md`。运行时 ELK 在 Blob Web Worker 中执行，无需联网或额外依赖。

## 注意

- 目前主要面向 Linux 的 `/opt/PDMaas-Pro` 安装方式；其他路径可用 `--app-dir` 指定。
- 补丁需要 `python3` 和 `curl`（远程安装时）；不需要 Node.js 或网络下载 npm 依赖。
- 使用前请确认符合 PDMaas 的许可条款；本仓库只分发补丁脚本和主题资源，不包含 PDMaas 应用本体。
