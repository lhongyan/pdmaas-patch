# Changelog

## [1.23.0] - 2026-12-28

### Added

- 新增「代码关联」连线（第 3 种关系语义）：用于连接通过代码关联、无数据库外键的表；紫色圆点线 + 开放箭头 + 可编辑「代码关联」标签，绑定字段 `_out`/`_in` 端口，随 `cellsData` 持久化，重启与重开项目后样式原样保留
- 自定义工具条新增代码关联入口（带图标与悬停提示）：点击进入连线模式后依次点选源字段行与目标字段行创建（连续可建、支持同表不同字段自关联），模式内点已有连线可在代码关联与普通关系间切换；Esc / 再点按钮 / 点空白处退出，全程支持 Ctrl+Z 撤销；外部点击不被拦截
- 生成 SQL 弹窗新增「包含代码关联」选项（默认勾选并持久化到本地设置），勾选后选中表的多表 SQL 会把代码关联纳入关联图；设置齿轮弹窗支持自定义工具条「代码关联」按钮显隐
- 新增 `canvas-guard.js` 画布渲染守卫：自动把非数组格式的边 `labels` 归一化为数组（`ignore: true` 不进入撤销栈），`code-link.js` 标签读写同步加固

### Fixed

- 修复历史代码关联边 `labels` 为对象 `{"0": ...}` 时 X6 `getLabels()` 展开抛错，进而导致 `Scheduler.flushJobs` 无 `try/finally` 保护、`isFlushing` 永久卡在 `true` 的死锁问题（一旦卡死，美化后节点移动但连线仍停留在旧路径、出现悬空断线，原生整理布局同样失效）。渲染守卫重写队列 flush 增加 `try/finally` 与单任务容错，自动解锁已卡死队列并排空积压任务
- 修复 `01`、`02` 等图在冷启动未滚动视图时直接点一键美化出现曲线悬空端点与竖直拼接折线的问题：虚拟渲染下未挂载节点视图的 `getPortsPosition` 返回未排版缓存坐标（相对 y 超出节点高度数百像素），`snapshot` 先通过 `ensureNodesLaidOut` 同步触发未就绪节点排版再读端口，并校验端口坐标必须落在节点高度与左右边框范围内
- 修复高节点图（如 07 归档监控及其他）一键美化后节点重叠：全曲线排布改为按每列最大宽度、每行最大高度动态计算行高列宽与坐标，并在结果校验中拒绝节点重叠
- 增强美化后视图修复 `repairRendererViews`，确保可视区域内待渲染节点与边视图完成插入与更新

### CI / Tests

- 新增 `tests/canvas-guard.test.js`（队列抛错自愈、卡死解锁、非数组标签归一化）与 `tests/code-link.test.js`（含脏 `labels` 容错），并加入 CI 与 Release 发布测试门禁
- 新增 `tests/fixtures/tall-nodes-overlap-input.json` 高节点重叠回归夹具及未挂载节点端口排版快照测试

## [1.22.0] - 2026-12-23

稳定版发布（合并 `1.20.1` 以来全部稳定性修复；ELK 实验分支 `1.21.x` 已废弃，请 `1.21.x` 用户升级到本版本）。

### Fixed

- 修复全局 `[class*="header"]` 通用规则误伤内置子标签与表头状态：`simpletab-header-item-active`、`container-type-header-active` 的文字色和下划线被强制覆盖为灰色，`simpletab-header-item-normal` 的透明下划线被刷成灰色横线，`table-body-header-filter-value` 的筛选激活色丢失；现统一恢复为主题强调色/透明底边
- 消息提示胶囊显式使用 `box-sizing: border-box`，保证外高精确 24px、在 30px 底部状态栏内上下留白一致

### Changed

- 主标签页极简扁平化（无高亮线/圆角/渐变遮罩）且宽度按标题文字自适应（88px～240px，超长省略号），替代原生按宽度均分的内联宽度
- 全局消息提示固定在底部状态栏内居中显示，不遮挡顶部工具栏与画布内容

### CI / Tests

- 新增 `tests/theme-ui.test.py` 无头浏览器回归测试：覆盖主标签自适应宽度/内联 `style.width` 覆盖/省略号截断/关闭按钮层级与透明背景/无渐变遮罩、子标签激活与透明下划线、类型切换激活态、表头筛选色、底部状态栏消息几何与截断
- Release 工作流在打包发布前强制执行完整测试门禁（语法检查、Python 单测、浏览器集成测试、Node 测试），未通过测试的 tag 不会生成 Release 产物

## [1.20.8] - 2026-12-23

### Changed

- 标签宽度由原生等宽均分改为按标题文字长度自适应（覆盖原生内联 `style.width`）：短标题窄、长标题宽，最小 88px、最大 240px，超出部分省略号截断，右侧预留关闭按钮空间不压字；标签列表支持隐藏滚动条的横向滚动以便溢出时查看

## [1.20.7] - 2026-12-23

### Changed

- 标签页改为更简洁的扁平极简风格：去掉顶部高亮线、圆角和强调色文字，深灰标签栏上普通标签透明底、悬停/激活仅浅色底区分，文字浅灰白，关闭图标为简洁小 `×` 悬停显示

## [1.20.6] - 2026-12-23

### Fixed

- 修复标签页样式问题：补丁通用 `[class*="header"]` 规则误伤 `.pdmaas-desgin-components-tab-header-item`（含 `header` 子串），把所有标签背景强制成同一颜色导致激活标签无法区分；同时旧的右侧 60px 渐变遮罩终止色与实际底色不一致，在标签右侧形成浅灰色块并遮住悬停关闭按钮
- 现在明确指定标签栏深底色、普通/悬停/激活标签独立配色（激活标签与内容区同色并带顶部高亮线与强调文字色）、文字省略号截断，移除渐变遮罩并给关闭图标设置独立透明背景与更高层级（悬停正常显示）

## [1.20.5] - 2026-12-23

### Fixed

- 修复一键美化在部分回环/交叉关系上出现线条外绕成大框、两端脱离端口的问题：`arrangeAllCurves` 会为减少交叉给部分边选择非默认方向的端口（如 `_in` 出 / `_out` 进）并据此计算曲线，但 `writePlan` 忽略了引擎返回的 `sourcePort`/`targetPort` 而强行改回 `_out`/`_in`，导致曲线顶点（在另一边框上）与实际绑定端口错位约一个表宽。现在写回时优先采用与曲线顶点匹配的计算端口

### Tests

- 回归测试新增：非默认方向端口选择用例下，模拟完整写回后断言每条边渲染路径的起点/终点与最终绑定端口坐标误差 < 0.5px

## [1.20.4] - 2026-12-23

### Changed

- 全局消息提示框改为直接显示在底部状态栏内部居中位置（横向排列的单行紧凑胶囊样式，超长文本省略号截断，不再浮在状态栏上方遮挡画布或状态栏文字）

## [1.20.3] - 2026-12-23

### Changed

- 全局消息提示框（`.pdmaas-desgin-components-message-container`）由顶部居中改为左下角展示（位于底部状态栏上方、左对齐自动堆叠、不拦截鼠标穿透点击），避免遮挡顶部工具条

## [1.20.2] - 2026-12-23

### Fixed

- 清理旧 `v1.21.x` 试验残留的边连接器引用：补丁为历史 `pdmaasElkCurve` 连接器注册指向 `normal` 的兼容别名（避免加载旧 `.pdma` 时报 `Connector with name 'pdmaasElkCurve' does not exist`），并在画布挂载时自动将残留 `pdmaasElkCurve` 连线改回 `normal`（单次批量、可撤销、幂等）；用户保存一次项目后文件中旧标记即被永久清除

## [1.20.1] - 2026-12-23

### Reverted

- 撤销 `v1.21.0` / `v1.21.1` 引入的 ELK「大图美化」实验功能（按钮、第三方 elkjs 库及适配代码），回退到 `v1.20.0` 的一键美化实现与代码状态（文件与 `v1.20.0` 完全一致）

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
