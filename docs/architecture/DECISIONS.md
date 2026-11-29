# 架构决策记录（ADR）

每条记录：背景 → 决策 → 后果 → 防回归。状态：已采纳 / 待确认 / 已废弃。

## ADR-001 上传表格只经由 `tabular.py` 读取（已采纳）

**背景**：成绩、多考总表、任课教师、成绩更正、单科补录、小题分六条导入路径各自实现了
CSV 解码与 xlsx 打开。行为分裂：只有两条路径支持加密文件和 100MB 展开守卫；只有两条路径
识别制表符/分号分隔；`keep_links=False` 与 256 列上限只在部分路径生效；编码尝试顺序三种。

**决策**：新增 `tabular.py`，提供 `read_rows`（单表文件）、`open_xlsx`（多工作表）、
`sheet_rows`、`decode_csv`。所有调用方迁移，旧实现删除。字段/表头解释仍归各解析器。

**后果**：所有导入路径统一获得加密支持、体积守卫、列数上限与分隔符识别；
新增导入格式只需写解析逻辑。错误文案按 `label` 前缀区分来源。

**防回归**：`tests/test_architecture.py::FileReadingRules` 禁止在 `tabular.py` 之外调用
`load_workbook` / `csv.reader` / `csv.Sniffer` 或导入 `msoffcrypto`；`tests/test_tabular.py` 为契约测试。

## ADR-002 数值原语与学科排序单一归属（已采纳）

**背景**：四舍五入（half-up）有 `engine.rounded`、`history._rounded`、`item_analysis._r` 三套同语义实现；
总体标准差有 `history._mean_std`、`distribution._mean_std` 及 server、class_brief 两处内联；
学科排序有 `class_brief._subject_sort_key`、server 三处 `index … else 999` 与 workbook 两处直接 `index`。

**决策**：`engine.rounded(value, digits)` 与 `engine.mean_std(values)` 为唯一实现；
`workbook.subject_sort_key` 为唯一学科排序键（内置顺序优先，自定义学科按名称）。旧实现全部删除。
`history.py` 综合分的精确 Decimal 求均保留（Decimal 求和后量化，非取整工具的重复）。

**后果**：班情分析中年级标准差改为围绕未取整均值计算（原围绕 1 位小数均值，差异远小于展示精度）；
多门自定义补录学科之间按名称排序（原为插入顺序）。

**防回归**：`tests/test_architecture.py::NumericPrimitiveRules`。

## ADR-003 持久化单模块 + 显式依赖表；HTTP 层只做路由（已采纳）

**背景**：`server.py` 2683 行，1450 行的 if 链 Handler 同时承担路由、请求解码、SQL、业务规则。
同一 SQL 重复（届别考试查询 ×8、考试 upsert ×2、更正插入 ×4、“重计更正数 + 版本号 +1” ×5），
备份格式、成绩更正、学生档案等高内聚逻辑散落在路由分支里，任何改动都要在巨型函数里定位。

**决策**（模块与职责）：
- `store.py` 唯一持有数据目录、连接、建表迁移与全部 SQL；`refresh_edit_count` 是更正计数与
  数据版本号的唯一维护点（任何改变有效成绩的写入必须经过它递增版本）。
- `backup.py` 拥有对外契约 `zhixu-backup`（读 v1/v2、写 v2）的构建 / 差异 / 恢复。
- `score_edits.py` 拥有成绩更正叠加层：有效数据集、校验、影响预览、更正表匹配、保存/撤销/解锁审计。
- `students.py` 为学生检索与成长档案的纯函数（输入已计算的分析结果）。
- `server.py` 为 HTTP 适配层：`@route` 路由表 + 薄端点函数 + 分析缓存；上传解码统一为 `read_upload`。
- 删除 `exam_summary` / `exam_analysis` 对缺列旧行的兼容分支：`init_db` 迁移已回填所有列，无调用方。
- `infer_term_from_name` / `TERM_OPTIONS` 归入 `workbook.py`（与班级规范化同属元数据规范化）。

**后果**：API 行为经 88 个请求的差分回放与旧版逐字一致（仅 S3 未配置提示统一为一种）。
上传接口统一 base64 严格校验与默认 20MB 上限（单科补录、小题分原先无上限）。

**防回归**：`tests/test_architecture.py::LayeringRules` —— `.execute()` 只允许出现在 `store.py`；
每个模块的内部依赖必须登记在 `ALLOWED_IMPORTS` 且符合表中方向；新增模块未登记即失败。

## ADR-004 前端共享格式化只在 `web/common.js`（已采纳）

**背景**：`signed` ×4、`pct`/`pctText` ×5、`option` ×5、`btn` ×3、`fix` ×2 分别复制在各 leader-*.js 中，
且存在细微分叉：`option` 有严格相等与字符串相等两种选中判定；`leader-levels` 的 `signed('')` 输出 `0` 而其余输出 `—`。

**决策**：`window.Z` 提供 `signed / pct / fixed / option / btn` 唯一实现（选中判定统一为字符串相等；空值统一为 `—`），
页面模块以 `const { signed, pct } = Z;` 绑定，不再定义。局部短别名 `e`/`n` 保留（仅为命名，不含逻辑）。

**防回归**：`tests/test_architecture.py::FrontendRules` 禁止在 common.js 之外以箭头函数重定义上述名称；
`tests/common-format-check.cjs` 为格式化契约（24 例）；`tests/leader-smoke-check.cjs` 遍历 7 个视图、班情 11 个动作。

## ADR-005 跨语言规则以契约测试钉住（已采纳；学期推断部分已被 ADR-025 取代）

**背景**：学期推断（初一上…初三下）同时存在于 `workbook.infer_term_from_name` 与 `web/leader.js inferTerm/TERMS`。
服务端摘要已带推断后的学期，但导入表单需要在用户输入时即时推断，浏览器端副本有真实用途，不能删除。

**决策**：Python 为权威实现；前端镜像保留，由测试逐条比对学期表与正则表。凡确需双端实现的规则都按此方式登记。

**防回归**：`tests/test_architecture.py::CrossLanguageContracts`（学期推断表、版本标签字面量、浏览器端版本标签唯一来源）。

同类规则：版本标签 `exporter.version_label` ↔ `Z.versionLabel`（批次 8）。

## ADR-006 Excel 输出的统一外观、版本标签与导入模板（已采纳）

**背景**：分析导出、班主任班级包、ABC 等级表、5 个下载模板各自构造字体与底色（`Microsoft YaHei` 与 6 种色值
重复约 40 处，ABC 表已漂移为另一组近似色）；防公式注入函数两份；“数据版本 vN · 含 M 处更正”在 Python 中拼接 5 处
且有两种措辞；5 个模板生成器分散在 exporter / workbook / item_analysis，样式各异，且模板与解析器之间没有任何一致性保障。

**决策**：`exporter.py` 拥有 Excel 外观：`COLORS` 语义色板、`font()` / `fill()` / `style_header_row()`、
`write_table_sheet()`（标题 + 副标题 + 可选说明 + 斑马表格，供分析导出与班级包共用）、`safe_cell()`、
`version_label()`；导入模板改为 `IMPORT_TEMPLATES` 数据规格 + `build_import_template(kind)`，路由由规格表生成。
`workbook.py` 因此不再依赖 openpyxl（解析只经由 tabular）。ABC 等级色（A/B/C 语义色）保留为该表的专用配色。

**后果**：班级包标题字号、冻结列与列宽改为与分析导出一致；模板统一表头样式、冻结首行与说明页样式；
补录与小题分模板外观随之统一。学生卡包说明文件的版本措辞统一为标准标签。

**防回归**：`ExcelStyleRules`（`Font`/`PatternFill` 只在 exporter 构造；“处更正”文案只在 exporter）；
`tests/test_templates.py` 要求每个模板都能被其对应解析器读回（7 项）。

## ADR-007 表头词汇归 `workbook.py`，按语义扩展而非复制（已采纳）

**背景**：小题分解析自带班级/姓名/学号集合，已与主导入漂移（“教学班”“班级名称”主导入可识别、小题分不可）；
成绩更正表的班级别名也是另一份子集，且只做精确匹配（“班级（必填）”等写法无法识别）。

**决策**：`workbook.CLASS_HEADERS` / `NAME_HEADERS` 与 `header_key()`（原私有 `_header`）为权威词汇与归一化；
其他解析器以并集扩展（如 `CLASS_HEADERS | {'class'}`）。**学号集合不合并**：主导入的 `ID_HEADERS` 表示跨考试稳定身份，
不得包含考号；小题分只需单场行键，显式定义 `_ROW_KEY_HEADERS = ID_HEADERS | EXAM_ID_HEADERS | …`。
主导入词汇本身不扩充（扩充会改变已有考试的学生身份键，破坏历次关联）。

**防回归**：`VocabularyRules`（含“班级”/“姓名”的集合字面量只允许在 workbook.py）；`HeaderVocabularyTests`。

## ADR-008 统一请求错误策略（已采纳）

**背景**：GET / POST 各写一套异常处理；`KeyError` / `TypeError`（只可能来自畸形请求或缺陷）被当作用户错误原样回传
（如 `object of type 'int' has no len()`），JSON 解析失败回传英文，`Content-Length` 非数字回传 `invalid literal for int()`。

**决策**：`Handler.respond` 为唯一错误策略：`ValueError` = 面向用户的中文消息（400）；畸形 JSON = “请求格式不正确。”（400）；
`KeyError`/`TypeError` = 通用提示（400）并在启动窗口记录类型；其余异常记录并返回 500。领域代码只用 `ValueError` 表达可预期错误。

**防回归**：`tests/test_service.py::ErrorPolicyTests`。

## ADR-009 考试时间顺序只有一个定义（已采纳）

**背景**：考试列表以 `rowid` 决胜，时间线/历次/班情以随机 UUID `id` 决胜，`history.py` 又自行排序一次。
同日同秒保存的考试（批量导入很常见）在不同页面顺序不一致，且每次启动可能不同——班情“上一场”对比随之漂移。

**决策**：`store.chronological`（键 `workbook.exam_chronology_key`）是唯一顺序：学期 → 日期 → 期中/半期先于期末 →
保存顺序；`history` 与前端保持传入顺序，不再自行排序。考试列表按届别分组，组内新到旧，届别按最近考试日期排列。

**修订（2026-11-29，ADR-025）**：原定义“日期 → 保存时间 → rowid”在真实库上排错——多考总表批量导入时，工作表名里没有日期，
所有考试都被填成导入当天，并按工作表顺序保存。结果初2028届变成“初二上半期 → 初一下期末 → 初一下半期”，
班情“较上次”、历次趋势、连续下滑全部基于错误的顺序。学期是用户确认过的字段，比默认日期可靠，因此排在日期之前。

**防回归**：`ExamOrderTests`（含同日批量导入、多届别分组）；排序 SQL 只在 store.py（`LayeringRules.test_sql_only_in_store`）。

## ADR-010 版本号单一来源（已采纳）

`server.VERSION` 为唯一版本号：HTTP `Server` 头由其派生；`打包/build_mac_app.sh` 生成 Info.plist 时从 server.py 读取；
仓库内的 `融侨学迹.app/Contents/Info.plist` 由 `ConfigurationRules` 钉住。默认端口为 `server.DEFAULT_PORT`
（文档与启动脚本中的 8877 是面向用户的说明，非配置来源）。

## ADR-011 API.md 与路由表双向同步（已采纳）

`API.md` 曾落后路由表 27 个接口。现补齐，并由 `ApiDocumentationRules` 要求：每个 `@route` 都能匹配文档中的某个示例路径，
文档中的每个接口都有对应路由。新增或删除接口必须同时改文档。

## ADR-012 只服务回环主机名（已采纳）

**背景**：POST 只校验 `Origin` 与 `Host` 一致，未校验 `Host` 本身。DNS 重绑定页面可让两者都是攻击者域名，从而读写本机档案
（包括 `GET /api/backup` 全量学生成绩）。

**决策**：所有请求先校验 `Host ∈ {127.0.0.1, localhost, [::1]}:<端口>`，否则 403。原有 Origin / Content-Type / 体积校验保留。

**防回归**：`tests/test_service.py::HostCheckTests`。

## ADR-013 外部服务重试与诊断日志（已采纳）

**重试**：本应用唯一的外部调用是 S3 兼容存储。原先无任何重试，一次 503 或网络抖动就让手动备份与每次自动同步失败。
`s3_store._request` 对 429/5xx 与连接被重置做有界重试（`RETRY_DELAYS = (0.5, 1.5)`）；超时、DNS/拒绝连接/证书错误与其他 4xx 立即失败（复审后收窄：重试超时会把单次手动备份的等待放大到数分钟）；所用操作
（GET/PUT/DELETE）均幂等。前端到本机服务的请求不重试（本机回环，失败即为真实错误）。

**日志**：`server.log(event, error=)` 为唯一诊断出口——统一时间戳；失败行带请求路径（不含请求体）；后台自动同步失败
现在也写入启动窗口（原先只写入同步状态）。领域模块不打印，可预期错误以 `ValueError` 上抛。

**防回归**：`tests/test_s3.py`（瞬时失败重试、永久失败不重试）；`LoggingRules`。

## ADR-014 保留旧代号 `zhixu` 的数据契约标识（已采纳）

产品名是“融侨学迹”，但旧代号“知序 / zhixu”仍出现在数据契约中：数据库文件 `zhixu.sqlite3`、备份格式 `zhixu-backup`、
环境变量 `ZHIXU_*`、浏览器存储键 `zhixu-*`、启动脚本 `启动知序.command`。这些都是已有用户数据或脚本依赖的对外契约，
**不得为命名统一而改名**（改名会让既有数据目录、备份文件和浏览器设置失效）。新增的面向用户文案一律用“融侨学迹”；
新增的内部标识沿用现有前缀以保持一致。

## ADR-015 前端代码统一格式并强制检查（已采纳）

**背景**：`leader.js` 有 54 行超长单行（单行最长数千字符，整段渲染函数挤在一行），其余模块风格不一，人和 Agent 都难以定位与评审。

**决策**：`.prettierrc.json`（120 列、单引号、保留属性引号）为前端与浏览器测试脚本的唯一格式；全部 21 个文件已格式化，
并逐文件比对格式化前后的语法树（忽略位置信息）完全一致，即仅格式变化、零行为变化。

**防回归**：`tests/check.sh` 运行 `prettier --check`。对设计分支的影响：合并前在设计分支上运行一次 `npx prettier@3 --write web/*.js`
即可把冲突降为纯语义差异。

## ADR-016 设计令牌：无别名层、无与令牌等值的硬编码（已采纳）

**背景**：`common.css` 保留 7 个“向后兼容别名”（`--text`、`--purple`、`--accent`、`--success`、`--warning`、`--radius`、`--shadow`）
与未使用的 `--anchor-dark`，均无调用方；`leader.css`/`quick.css` 中 26 处白色与 1 处主色直接写死。

**决策**：删除无调用方的别名与令牌；与令牌等值的硬编码改为 `var(--…)`；新增 `--ink-inverse` 表示深色锚点卡上的文字色
（原 15 处 `color: #ffffff`）。逐元素比对 7 个页面约 3,900 个元素的计算颜色/背景/边框/阴影，改前改后完全一致。
其余约 40 个一次性浅色调为各组件私有色，是否提升为令牌随设计方向（P-1）决定。打印窗口是不加载 common.css 的独立文档，保留字面色值。

**防回归**：`FrontendRules.test_css_uses_tokens_for_token_colours`、`test_every_design_token_is_used`。

## ADR-017 共享可变状态：常量不可变，运行时状态登记所有者（已采纳）

**审计结果**：Python 依赖图无环（`LayeringRules.test_dependency_table_is_acyclic` 证明允许表本身无环，实际导入是其子集）。
模块级可变对象中，真正的运行时状态只有两个：`server._ANALYSIS_CACHE`（`_CACHE_LOCK` 保护，键含数据版本与口径）与
`server._ROUTES`（导入时由 `@route` 填充，之后只读）；`store.DATA` 仅由测试夹具重绑定。其余 30 余个“常量”却是 list/set/dict，
任何调用方都能意外改写全局默认值——例如 `class_brief` 以 `... or TEMPLATE1_LEADER_TOP` 把模块列表本身放进响应；
`score_edits.EMPTY_PREVIEW` 依赖服务端记得 `deepcopy`；`SUBJECT_ALIASES` 在导入时被二次 `update`。

**决策**：常量一律不可变（tuple / frozenset / `MappingProxyType`）；`EMPTY_PREVIEW` 改为 `empty_preview()` 每次返回新对象
（删除服务端的 deepcopy 补丁）；`SUBJECT_ALIASES` 一次性构造。分析缓存对象在请求间共享，所有消费者只读。

**防回归**：`SharedStateRules`（模块常量必须不可变、运行时状态须登记、禁止 `global` 重绑定）；
`AnalysisCacheIsolationTests` 调用全部分析消费接口后断言缓存对象未被修改（注入一次改写可使其失败，已验证）。
API 回放与改前逐字一致。

## ADR-018 浏览器端分层（已采纳）

三层：`common.js`（`window.Z`，不依赖任何模块）← 功能模块（`window.LeaderX`，只依赖 Z 与其他功能模块）← 页面控制器
（`leader.js`、`quick.js`，不被任何模块依赖）。页面 `<script>` 顺序必须先依赖后使用——原 `leader-brief.js` 早于其依赖的
`leader-levels.js` / `leader-print-studio.js` 加载，只因调用发生在渲染时才未出错；已调整顺序。
能满足“先依赖后使用”的加载顺序即证明依赖图无环。

**防回归**：`BrowserLayeringRules`。

## ADR-019 班情分析按分节拆分；函数复杂度设上限（已采纳，修订 P-4）

**背景**：`build_class_brief` 单函数约 1,100 行、圈复杂度 434（次高的函数为 95）；十余个分节靠约 40 个共享局部变量串联，
改任意一节都要通读全函数，多个 Agent 也无法并行修改不同分节。此前以“深模块不必强拆”为由暂缓（P-4）；在具备逐字节验证手段后实施。

**决策**：以 AST 数据流分析求出每节真实的输入/输出后机械拆分（节内代码逐字搬移）：
`_ClassContext`（一次构建、只读：口径、时间线、各场比例评估、本班名单、等级档位）+ 各节函数
（`_distribution`、`_subject_diagnosis`、`_borderline`、`_flow`、`_persistent_weak`、`_template2`、`_mentor_list`、`_headline`、
`_comparison_baseline`、`_student_comparison`、`_total_distribution`、`_subject_synergy`、`_student_levers` / `_student_lever`
及其四项判断），`build_class_brief` 只负责组装。

**验证**：264 份班情（首场/中间/末场 × 22 班 × 自定义与互换比例、指定对比考试、导师区间、任课教师）与原实现 JSON 完全一致；
错误路径一致；API 回放与浏览器验收通过。模块内最大复杂度由 434 降至 69。

**防回归**：`ComplexityRules`（上限只降不升；对原实现报 448）。随后 `engine.analyze` 拆出 `_student_record` / `_quality_warnings`，
`history.calculate_history` 拆出 `_selected_exams` / `_with_composite` / `_early_warning`（28 组口径组合、10 组历次请求含 397 条预警与错误路径，
输出均与原实现一致），全库最大复杂度 106 → 78，上限降至 80。

## ADR-020 浏览器端动作分发表（已采纳）

**背景**：`leader.js` 的 `action(name, target)` 是 138 个 `case` 的单个 `switch`（679 行，复杂度 282，第二高的前端函数为 61）。
新增一个页面动作必须插进这个巨型分支，多个 Agent 并行改动必然冲突。

**决策**：`ACTIONS` 表（`data-action` 名 → 处理函数），与服务端 `@route` 路由表同构；`action()` 只查表，未知名称返回 undefined（与原 `switch` 无匹配时一致）。
以解析器转换：审计确认无贯穿、无 `break`、无跨 case 声明、无 `default`；137 个处理函数体与原 `case` 体语法树逐一一致，1 个共享标签改为别名。

**防回归**：`eslint.config.cjs` 设前端函数复杂度上限 65（对原实现报 282），`tests/check.sh` 执行；浏览器验收 5 套通过。

## ADR-021 满分模板并入服务端默认口径（已采纳，用户确认，原 P-5）

**背景**：“满分模板”存在浏览器 localStorage（每台电脑各一份、不随备份），与服务端默认口径 `default_rules.full_marks`
（随备份、新考试自动套用）表示同一件事——“本校各科满分”。

**决策**（用户确认）：服务端默认口径为唯一来源。`Z.loadFullMarkTemplate()` 页面启动时读取并缓存，`Z.getFullMarkTemplate()` 读缓存，
`Z.setFullMarkTemplate()` 写回默认口径。默认口径接口整体替换，因此写入时带上现有默认值，只替换 `full_marks`。
兼容：旧版浏览器里已存的模板在首次打开页面时迁移到服务端（服务端尚无满分时），随后删除本地键——这是有真实数据的迁移，不是长期兼容层。

**后果**：保存模板后新考试会自动套用这套满分（提示文案已说明）；换电脑、恢复备份后模板仍在。

**防回归**：`tests/full-marks-ui-check.cjs`（迁移、保留其他默认值、跨页面可见）。

## ADR-022 学生成长卡只有一个渲染器（已采纳，用户确认，原 P-3）

**背景**：同一张卡有两套渲染：浏览器打印版（`leader-cards.js`）与服务端 ZIP 离线版（`distribution._render_standalone_student_card_html`
及两份 SVG 绘图函数，约 290 行），版式与细节各自演化。

**决策**（用户确认以浏览器打印版为准）：`leader-cards.js` 是唯一渲染器。家长版“一人一档”ZIP 改由浏览器生成：
`LeaderCards.studentCardsZipFiles`（说明文件 + `<班>班/<班>班_<姓名>_个人学业诊断卡.html`，同名自动编号）+ `Z.zipBlob`（存储式 ZIP，UTF-8 文件名）。
文件顺序仍由服务端规则决定（`cards[].surname_order`，含多音姓氏校正，`surname_sort_key` 唯一来源）。
删除服务端渲染器、SVG 绘图函数、`build_student_cards_zip` 与 `GET /api/exams/<id>/student-cards.zip`。

**后果**：家长收到的单文件与打印版同一版式（一页一生完整卡）；打印预览输出与改前逐字节一致（8 种版式/脱敏组合）。

**防回归**：`FrontendRules.test_student_card_markup_has_one_renderer`；`tests/test_browser_zip.py`（Python `zipfile` 读回、CRC 校验）；
`test_p0_upgrades`（每个文件只含本人数据、隐藏分数模式无分数）；`leader-smoke-check`（真实浏览器下载 ZIP）。

## ADR-023 页面颜色全部令牌化（已采纳，用户确认）

**决策**（用户确认“现在就全部变量化”）：页面 CSS 中余下 44 个一次性颜色全部提升为 `common.css` 语义令牌，按用途分组：
等级档位（`--tier-*`）、热力矩阵（`--heat-*`）、图表条形（`--bar-*`、`--diverge-*`）、状态圆点（`--dot-*`、`--sig-*`）、
导航与分段控件、专用表面。半透明用色改为基色通道令牌 + 就地透明度：`rgb(var(--ink-inverse-rgb) / 0.14)`（白色叠层、遮罩、阴影）。
渐变遮罩里的 `#000` 是透明度蒙版而非设计色，改为关键字 `black`。数值全部保持不变；两组近似值（中性圆点、警示圆点）按要求只令牌化、未合并。
页面内联样式改用令牌（`leader.js` 图例 2 处）。

**范围说明**：打印窗口与家长离线文件是不加载 common.css 的独立文档（ADR-016），其 `<style>` 与 SVG 用色保持字面值。

**验证**：7 个页面 3,936 个元素的计算颜色、背景、边框、阴影与原 CSS 逐一比对，0 处差异。

**防回归**：`FrontendRules.test_css_colours_only_in_tokens`（页面 CSS 在 `:root` 之外不得出现任何颜色字面量）、`test_every_design_token_is_used`。

## ADR-024 打印与离线文档共用设计令牌（已采纳，用户确认）

**背景**：打印窗口（报表、班情模板、分模块打印台、等级分组）与家长离线卡片是独立文档，不加载 common.css，
其 `<style>` 与 SVG 中写死 161 种颜色（325 处），已与页面配色漂移（同为“正文色”的就有 `#1e1b2e`、`#1e192b`、`#2b233a` 等多个值）。

**决策**（用户确认“近似色并入页面令牌，其余建打印令牌”）：common.css 仍是唯一颜色来源。
- 与页面令牌色差 ΔE ≤ 5 的 83 种直接改用页面令牌（肉眼几乎不可辨）；其余 76 种保留原值，作为 `--print-*` 令牌放入 common.css（按最接近的页面令牌分组命名）。
- `Z.designTokensCSS()` 从已加载的 common.css 读取 `:root` 令牌，所有打印文档的 `<style>` 以它开头——离线文件因此自带令牌、离线可用。
- SVG 呈现属性直接使用 `var(--token)`（Chrome 已验证可解析）；半透明色用基色通道令牌。

**验证**：22 份文档（报表、班情 4 套模板、成长卡 8 种组合与离线单文件、等级分组、打印台全部预设、对比/抓手/教师包）在 Chrome 中渲染，
154,989 个元素的颜色/背景/边框/填充/描边/阴影：14,881 个完全一致，其余全部仅为已批准的 ΔE≤5 近似色替换，0 处无法解释的差异。

**防回归**：`FrontendRules.test_no_colour_literals_in_browser_code`（前端 JS 不得出现颜色字面量）、`test_every_print_document_embeds_tokens`。

### ADR-021/022/024 复审修订（独立复审后）

- **默认口径只存学校设置过的键**：`save_default_rules` 不再把内置默认值整体写入（避免冻结内置默认、避免仅保存模板就变成“全部自定义”）；
  一般保存按学科合并 `full_marks`，因此“把某场考试口径设为默认”不会再把学校满分模板缩减为该场的科目；
  模板保存走 `full_marks_only`，只替换满分。旧浏览器模板迁移改为合并（学校已存值优先），并提示用户。（`DefaultRulesTests`）
- **家长离线文件内联色值**：导出到 ZIP 的文件经 `Z.inlineTokens` 把令牌替换为字面值，兼容不支持 CSS 变量的手机浏览器与聊天预览；
  打印预览仍用令牌。逐元素渲染比对一致。说明文件日期字段修正为 `meta.date`；班级名同样做文件名净化。
- **已知限制**：页面必须经由本机服务打开（`file://` 下浏览器禁止读取样式表规则，打印会提示令牌未加载）；启动脚本均通过本机服务打开页面。

## ADR-025 届别只有一种写法；学期由“用户选择 → 考试名称 → 届别 + 日期”决定（已采纳，2026-11-29）

**背景**：真实库里同时有 `初2028 届` 和 `初2029届` 两种写法，所有查询都按 `grade=?` 精确匹配，同一届会因为空格被拆成两个。
导入表单的学期默认是“初一上”；手工选错的学期（如“初2029届·初三下”，实为初2027届·初三上）系统不提示。
前端 `inferTerm` 是 `workbook.infer_term_from_name` 的镜像，靠契约测试维持一致（ADR-005）。

**决策**：
- `workbook.normalize_grade` 是届别唯一规范：去空格、全角转半角、`初28届`/`2028届` → `初2028届`。保存与按届别查询都经过它；
  `store.init_db` 一次性改写旧行（幂等）。
- `workbook.resolve_term`：用户选择优先，其次考试名称，最后按届别 + 日期推算（`term_from_cohort`：9 月开学，9–1 月为上学期，2–8 月为下学期）。
  学期在保存时由 `store.canonical_dataset` 写入，前端只显示 `exam.term`，删除 `inferTerm` 镜像。
- 用户选择与推算结果矛盾时不自动改写，`exam_summary.term_conflict` 给出提示，在数据管理、考试选择器、考试信息表单中显示。
- 批量导入预览显示每张工作表的学期，工作表名无日期时提示核对日期。

**防回归**：`CohortLabelAndTermDerivationRules`、`CohortLabelServiceTests`；`test_term_options_match_workbook_and_inference_stays_server_side`。


## ADR-026 参考范围变化只提示，不改写名次（已采纳，2026-11-29）

**背景**：初2029届“定时练习二”有 22 个班 914 人参考，“定时练习三”只有 20 个班 873 人（不含长江校区）。
名次是在各自参考人群里排的，人群一变，所有人的名次都会跟着变，“退步/进步 N 名”里就混进了和学业无关的因素。

**决策**：`class_brief._scope_change` 在对比基准与本次的班级集合不同，或参考人数变化超过 3% 时，在 `brief.meta.scope_change` 里给出一句提示。
`Z.scopeNotice(meta)` 是唯一的渲染入口，班情总览、分模块打印册、下滑预警专报都使用它（行内样式只引用设计令牌，打印窗口也能正确显示）。
暂不按共同学生重新排名：那样会改变全部名次口径，收益不确定，以后需要时再单独决策。

**防回归**：`ScopeChangeNoticeTests`。

## ADR-027 学生下滑预警只有一套规则（已采纳，用户确认上限 5–10 人，2026-11-29）

**背景**：同样是初2029届的两场考试，“历次趋势”（`history._early_warning`）标出 178 人，“班情分析”（`class_brief._eval_student_warning`）标出 321 人，其中红色 199 人。
两套规则各自写死了阈值（严重度权重 38/28/16/8、PR 8.0、阈值的 1.4 倍等），这些都不在口径里。

**决策**：`student_alerts.py` 是唯一规则，两处都调用：
- 重点：掉出前 high/main 线、总分连降 2 档、退步 ≥ `shift_threshold`、连续 3 次下滑（或 2 次且累计 ≥ `shift_threshold`）。
- 关注：降 1 档、退步 ≥ `shift_threshold` 的一半、连续 2 次下滑、新跌入后 20%。
- 每班重点最多 `warn_focus_max` 人（口径项，5–10，默认 8）。排序为：掉出 high 线 → 掉出 main 线 → 退步名次；超出名额的转为关注并标 `capped`。
- 级别文字统一为“重点 / 关注”；两个列表都显示 `basis` 规则说明，默认只展开重点。
- 历次趋势比较的是所选考试中的最后一场和倒数第二场；“较首考回落”和“PR 下滑”两条信号取消（与名次退步、连续下滑重复）。

**结果（真实库副本）**：初2029届两个视图都是 321 人（重点 139 人，每班 ≤8 人）；初2028届都是 426 人（重点 160 人）。

**防回归**：`tests/test_student_alerts.py`（规则、每班上限、两个视图名单一致、口径范围校验）。
