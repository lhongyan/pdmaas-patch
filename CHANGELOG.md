# Changelog

## [1.21.1] - 2026-12-23

### Changed

- 「大图美化(ELK)」连线由固定 28px 小倒角改为**按段长比例弯曲的自适应三次贝塞尔曲线**（优先采用大弧度平滑弯曲，逐条线从不穿节点的最大弯曲度向下自适应选择，纯直线兜底保证 0 穿框），消除原先看起来接近直线的问题
- 去重合后处理同步在比例曲线空间中选择偏移与弯曲度，候选用密采样曲线复核穿框；SVG 输出弯段为 `C` 曲线、纯直段为 `L`

### Tests

- 更新曲线断言以区分含弯路径与笔直路径，并检查多数路径包含三次贝塞尔 `C` 段

## [1.21.0] - 2026-12-23

### Added

- 新增独立「大图美化(ELK)」按钮（分支曲线图标，位于原美化按钮右侧）：基于 ELK Layered 分层算法（端口 `FIXED_POS` 对齐字段行 + 正交路由 + 圆角三次贝塞尔曲线）与分车道去重合后处理；原「一键美化」按钮保持不变
- 新按钮复用 Web Worker 后台计算（Blob 内嵌 ELK 核心与适配器，兼容 `file://` 环境）、150ms 延迟显示的进度条、取消（取消后不写回画布）、5s 默认后处理软预算与 12s 硬超时、画布修改丢弃结果保护及单次 `batchUpdate` 撤销
- 自定义 `pdmaasElkCurve` X6 连接器通过原生 `connector.args` 渲染精确三次贝塞尔 SVG 路径；工具条设置弹窗新增独立的「大图美化(ELK)」显隐开关
- 原美化按钮与 ELK 美化按钮互斥执行（任一运行期间另一个按钮禁用），互不干扰写回方式

### Third-party

- 集成未修改的 `elkjs` 0.12.2 `elk.bundled.js`（EPL-2.0），随附许可证文件 `assets/LICENSE-elkjs.txt` 与根目录 `THIRD_PARTY_NOTICES.md`

### Tests

- 新增 `tests/layout-elk.test.js`（适配器排布/曲线/去重合/锁定节点/Worker 源码与连接器）与 `tests/layout-elk-worker.test.py`（真实 Chrome `file://` Blob Worker 内运行 ELK、`pdmaasElkCurve` 写回、取消保护、双按钮 UI 与 V1 独立工作），接入 CI

## [1.20.0] - 2026-12-23

### Added

- 一键美化改为 Web Worker 后台异步计算（Blob 内嵌引擎，兼容 `file://` 环境；Worker 不可用时自动回退带预算的主线程计算）
- 画布底部新增美化进度条：显示当前阶段、百分比和已用时间，150ms 延迟显示避免小图闪烁，支持一键取消（取消后不写回画布）
- 美化软预算默认 2 秒（引擎内部检查点主动停止并保留原布局），硬超时默认 5 秒自动终止 Worker
- 计算期间若用户修改了画布（移动/增删节点或连线），自动丢弃计算结果，不覆盖用户操作

### Changed

- 进度消息按 80ms 节流，避免 Worker 与主线程间高频消息开销；引擎极端用例在 1.5s 预算下可从原先 11～20+ 秒收敛到约 1.5s 返回
- 美化结果只在主线程校验通过后一次性 `batchUpdate` 写回（单次撤销），`zoomToFit` 延后到下一帧执行

### Tests

- 新增 `tests/layout-async.test.js`（软预算、进度节流、单次写回、画布改动丢弃、取消、硬超时、回退路径）与 `tests/layout-worker.test.py`（真实 Chrome Blob Worker、主线程心跳、进度条 UI、取消与小图成功写回），并接入 CI

## [1.19.0] - 2026-12-23

### Performance

- 关联高亮只查询选中关联的边模型和端点节点 DOM 视图，不再每次遍历整张图的节点/边视图
- 高亮端口索引改为「节点 ID + 端口 ID」，修复不同节点同名端口（如 `more_in`）相互覆盖导致字段行高亮错位的问题
- 高亮签名纳入关联边的源/目标端口与折点信息，选中不变但边几何变化时也能更新流光路径
- 拖拽/滚轮缩放结束后，累计的内联样式重写不再在 mouseup 中同步阻塞：先去重被祖先覆盖的子节点任务，再按 `requestAnimationFrame` 分帧执行（每帧最多 4 个任务或 8ms 预算）

### Tests

- 浏览器回归测试新增：子图按需视图查询、同名端口隔离、选中不变时边几何变化刷新、拖拽结束延迟分帧处理断言

## [1.18.0] - 2026-12-23

### Performance

- 关联高亮从“边几何长度/采样点 × 全量端口距离匹配”改为按边模型端点 `port` ID 直接查 DOM 端口，再映射字段行；完全去掉 `getTotalLength`、`getPointAtLength`、`getScreenCTM` 调用
- 高亮刷新拆为“先统一读取布局、后统一写 class”两阶段，减少布局抖动；字段行识别不再使用 `:has()` 查询选择器
- 增加选中/缩放/平移签名缓存，选中状态未变化时重复 click/keyup 不读端口与行布局；class 更新改为差量增删
- `buildRgbIndex` 和 `hex2rgb` 增加缓存，避免每次替换颜色都重建 RGB 索引
- `rewriteInline` 合并为单次 `querySelectorAll` 扫描；表头亮度直接按自身背景色计算（半透明时才向上合成），`entityTitleObserver.observe` 去重

### Added / Changed

- 滚轮缩放（wheel）和任意鼠标键拖动画布也进入 `.g-er-dragging` 拖拽态；拖拽/缩放期间同时关闭连线 `drop-shadow` 滤镜与流光动画
- 设置弹窗新增“启用选中关联流光效果”开关（关闭后保留静态连线和字段高亮），配置持久化
- 新增无第三方依赖的 Headless Chrome 画布高亮/拖拽态/流光回归测试 `tests/theme-canvas.test.py` 并接入 CI

## [1.17.0] - 2026-12-23

### Added

- 关联查询 SELECT 新增“字段范围”：全部字段，或“仅主键与关联字段”（只输出各表主键和出现在关系两端的字段，减少宽表 SQL 长度）
- “字段范围”选项支持持久化；若某表未匹配到主键或关联字段则回退保留原字段并给出警告
- 关联查询 SELECT 新增“附加 WHERE 条件”输入框，自动包裹括号，位于 LIMIT 之前
- 增加相关字段筛选、附加 WHERE 与 LIMIT 组合顺序测试

## [1.16.1] - 2026-12-23

### Fixed

- 多表生成 SELECT 时，重名的结果字段默认自动加唯一别名（如 `t1_id`、`t2_id`），避免结果集出现同名表头导致客户端/ORM 取值混淆；生成别名时也会避开原有字段名
- INSERT、UPDATE、CREATE TABLE 在字段元数据重复时自动按 `defKey` 去重，防止生成重复字段清单或重复列定义
- 已用真实 MySQL 执行生成的多表 INNER JOIN SQL 验证可执行且返回列名唯一，并补充对应单元测试

## [1.16.0] - 2026-12-23

### Added

- 新增“建表语句”工具条图标按钮，支持生成 MySQL `CREATE TABLE` DDL
- 包含字段类型和长度（VARCHAR 等长度、DECIMAL 精度/小数位）、非空、自增、默认值
- 支持主键、普通索引、唯一索引（含索引字段 DESC）和跳过 PRIMARY 重复定义
- 支持字段注释与表注释（带引号转义），弹窗可用“包含注释”开关控制
- 支持 schema 前缀和标识符引用风格；支持多选表批量生成建表语句
- 建表按钮纳入工具条显示/隐藏设置；补充完整 DDL 单元测试

## [1.15.0] - 2026-12-23

### Added

- 单表“查询语句”支持勾选“按定位键加 WHERE”，并支持切换主键/唯一索引作为查询条件
- INSERT 新增“字段范围”模式：全部可用字段，或仅非空/带默认值字段（可进一步叠加字段选择）
- 关联查询 SELECT 新增 LIMIT 行数选项（不限/10/50/100/500/1000）
- 增加 WHERE 查询、字段范围模式和 LIMIT 的测试

## [1.14.0] - 2026-12-23

### Added

- 关联查询 SELECT 支持 `LEFT JOIN` / `INNER JOIN` 切换
- 关联查询 SELECT 支持勾选“跳过无关联表”，跳过与驱动表无关联的表而不是生成 CROSS JOIN
- 设置弹窗可配置默认 JOIN 类型（LEFT/INNER）；JOIN 与跳过无关联表选项会持久化
- INSERT 支持批量行数选择（1/2/5/10/20/50），一次生成多行 VALUES
- 标识符引用新增 SQL Server 方括号 `[name]` 风格，并正确转义 `]`

### Tests

- 增加批量 INSERT、方括号引用转义、INNER JOIN 与跳过无关联表的测试

## [1.13.0] - 2026-12-23

### Added

- 单表生成 INSERT/UPDATE 语句时，弹窗提供“字段选择”折叠面板，支持全选、清空和单独勾选字段
- 字段选择为空时给出提示并禁用复制按钮；默认行为仍为生成全部可用字段
- 增加字段选择与空选择提示测试

## [1.12.0] - 2026-12-23

### Added

- 单表生成删除/更新语句时，如果存在主键或多个唯一索引，弹窗提供“定位键”下拉框手动切换
- 支持切换为 `自动选择`、主键或指定唯一索引，生成 SQL 实时更新
- 新增 `listRowKeys` 并在 `sql-generator.js` 和 `sql-button.js` 导出
- 增加多键选择与未知 keyId 回退测试

## [1.11.2] - 2026-12-23

### Fixed

- 测试环境显式隔离 `XDG_CONFIG_HOME` 和 `XDG_DATA_HOME`，避免 CI 设置环境变量时写入测试目录以外的位置

## [1.11.1] - 2026-12-23

### Fixed

- 修复在本地仓库目录执行 `install.sh --archive` 或 `--ref` 时，本地目录自动检测优先导致显式指定参数被忽略的问题；现在显式 `--source`、`--archive`、`--url`、`--ref` 均优先生效

### Added

- 增加 `install.sh` CLI 集成测试：本地源码安装/卸载、离线归档正确 SHA256 安装、错误 SHA256 拒绝且不写入
- 增加画布选区与关联范围（`collectSelection`/`buildScope`）的 Node 测试
- CI 纳入新增测试文件

## [1.11.0] - 2026-12-23

### Changed

- 将纯 SQL 生成逻辑从 `sql-button.js` 拆分到独立模块 `sql-generator.js`（无 DOM 依赖）
- `sql-button.js` 保留原有导出接口并负责画布读取、工具条和弹窗，降低维护复杂度
- 安装脚本、资源诊断和 CI 同步包含新模块

### Added

- 新增独立的 `tests/sql-generator.test.js` 模块测试，验证独立加载与兼容导出

## [1.10.1] - 2026-12-23

### Fixed

- 修复执行 `restore` 后，桌面入口经 `pdmaas-patch launch` 启动会立刻重新应用补丁的问题：`restore` 现在会写入暂停标记，`launch` 不再自动打补丁；再次执行 `apply` 会恢复自动检查
- 修复 `uninstall` 遗留由 `install-launcher` 创建的桌面/菜单启动项及 `pdmaas-patch` 引用的问题，卸载时会先还原被替换的启动项并清理自建启动项
- 增加对应回归测试

## [1.10.0] - 2026-12-23

### Added

- 工具条末尾新增设置图标按钮
- 设置弹窗支持单独显示/隐藏每个功能按钮（设置按钮本身保持显示）
- 设置弹窗可直接配置 SQL 默认选项（schema、占位符、引用风格）
- 支持“恢复默认”一键重置
- 按钮显示配置与 SQL 默认选项通过 localStorage 持久化
- 增加按钮可见性配置测试

## [1.9.1] - 2026-12-23

### Fixed

- 修复启动项测试在 CI 干净环境下找不到已安装 `pdmaas-patch` 命令的问题，测试改为显式传入脚本路径

## [1.9.0] - 2026-12-23

### Added

- `pdmaas-patch install-launcher`：创建由 `pdmaas-patch launch` 接管的桌面启动项
- `--desktop` 同时创建桌面快捷方式
- `--replace-existing` 更新现有直连 `pdmaas-pro` 的 `.desktop` 启动项，并自动备份原文件
- `pdmaas-patch uninstall-launcher`：删除启动项并还原被替换的旧启动项
- 增加启动项替换与还原测试

## [1.8.0] - 2026-12-23

### Added

- 生成关联查询 SELECT 弹窗也支持 schema 前缀和标识符引用风格
- SQL 预览选项（schema、占位符、引用风格）保存到 localStorage，下次打开自动沿用
- 增加 SELECT schema/引用风格的测试

## [1.7.0] - 2026-12-23

### Added

- SQL 预览弹窗增加标识符引用风格：无、`` `name` ``（MySQL）、`"name"`（PostgreSQL/Oracle）
- `pdmaas-patch launch -- <args>` 支持向 PDMaas 透传启动参数
- 增加损坏 asar 归档的错误处理测试

## [1.6.0] - 2026-12-23

### Added

- SQL 预览弹窗增加“带 schema 前缀”选项
- 删除/更新/插入语句支持占位符风格切换：`?`、`:name`、`#{name}`
- 增加 schema 前缀和占位符风格的测试

## [1.5.0] - 2026-12-23

### Added

- SQL 弹窗增加 `role="dialog"`、`aria-modal` 和 Tab 焦点循环
- 新增 `SECURITY.md`、`CONTRIBUTING.md`、Issue/PR 模板

### Changed

- `theme.js` 移除每秒定时扫描，改为 MutationObserver 事件驱动刷新首页操作提示
- 唯一索引选择优先使用全部非空字段的索引，其次选择列数更少的索引
- 增加唯一索引选择策略的回归测试

## [1.4.0] - 2026-12-23

### Added

- `pdmaas-patch launch`：启动前自动检查，必要时自动应用补丁，再启动 PDMaas
- `install.sh` 支持 `--source DIR`、`--archive FILE`、`--url URL` 和 `PDMAAS_PATCH_URL`，支持离线/自定义镜像安装
- `doctor` 增加资源 JS 语法检查、运行中的 PDMaas 进程检查，以及“进程早于 app.asar 修改”的重启提示
- `update` 下载安装脚本时尝试获取 Release 的 `install.sh.sha256` 并校验，优先使用对应 tag 的脚本

### Fixed

- 整理安装脚本离线/在线分支，避免离线安装时重复解压

## [1.3.2] - 2026-12-23

### Fixed

- `update` 在 jsDelivr `@main` 缓存滞后时，改用 jsDelivr package 元数据计算最新版本并拉取对应 tag 的安装脚本

## [1.3.1] - 2026-12-23

### Fixed

- `update` 在 Raw GitHub 不可用时回退 jsDelivr 镜像，避免更新检查被网络超时卡住
- README 增加 jsDelivr 安装命令

## [1.3.0] - 2026-12-23

### Added

- 自动探测 PDMaas 安装目录，未指定 `--app-dir` 时按常见路径查找
- `pdmaas-patch doctor`：环境、资源、旧版残留、备份和补丁状态诊断
- `pdmaas-patch update --check`：只检查新版本，不执行更新
- `status`/`check` 通过历史安装记录检测 PDMaas 升级导致的补丁失效
- `update` 升级时优先使用对应 release tag，获得 Release 校验能力

### Changed

- 资源备份只在内容确实变化时生成，并默认仅保留最近 5 份（`PDMAAS_PATCH_KEEP_BACKUPS` 可调）

## [1.2.0] - 2026-12-23

### Added

- `pdmaas-patch check` 只读预检：版本兼容性、补丁锚点、资源和当前状态
- `pdmaas-patch apply --dry-run` 和 `restore --dry-run`
- `pdmaas-patch update`：检查 GitHub 最新版本并自动更新
- `pdmaas-patch cleanup-legacy`：清理旧版 `pdmaas-theme` 命令和旧主题文件；`--force` 可清理旧 asar 备份
- GitHub Actions tag 自动发布 Release 附件（补丁包、`.sha256`、`install.sh.sha256`）
- PDMaas 升级后 `status/check` 给出重新应用补丁的提示
- 工具条 DOM 锚点缺失时在控制台给出一次明确告警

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
