# 架构治理进度与任务池

分支：`refactor/entropy-reduction`（隔离 worktree）。每批改进独立 commit。2026-11-29 经用户确认快进合并到本地 `main`（未推送）；合并后在真实数据库副本上验证全部主要接口。设计分支暂不处理，选定设计后再变基到新结构（先 `npx prettier@3 --write web/*.js`）。

## 验证方式

```bash
tests/check.sh                 # 单测 + 服务集成 + 架构约束 + ruff + JS 语法 + 格式化契约
tests/check.sh --replay        # 另加 API 差分回放（与 HEAD 比较，tests/api_replay.py --base <ref> 可换基线）
tests/check.sh --ui            # 另加 5 套浏览器验收（需本机 Chrome + Playwright；自动使用临时数据目录）
```

基线（治理开始时 HEAD `531665b`）：单测 60/60；浏览器 `quick`、`score-edit` 通过，`leader-ui-check`、
`history-ui-check` 在 HEAD 上即失败（断言改版前文案、失败时进程挂起）——批次 5 已按当前界面修复，并新增
`leader-smoke-check`。

## 熵清单（发现 → 状态）

| # | 发现 | 位置 | 状态 |
|---|---|---|---|
| E1 | 6 套平行的表格文件读取，安全守卫不一致 | workbook.py ×5、item_analysis.py | ✅ 批次 1 |
| E2 | 统计/取整工具重复：`_mean_std` ×2 + 内联 ×2，`rounded`/`_rounded`/`_r` 三套同语义 | engine/history/distribution/item_analysis/class_brief/server | ✅ 批次 2 |
| E3 | 学科排序 `SUBJECT_ORDER.index(s) if … else 999` 散落 | server ×3、class_brief | ✅ 批次 2 |
| E4 | server.py 2683 行：HTTP 路由、SQL、业务规则混杂于一个 Handler | server.py | ✅ 批次 3 |
| E5 | 同一 SQL 重复：届别考试查询 ×8、考试 upsert ×2、score_edits 插入 ×4、“重计更正数+版本号+1” ×5 | server.py | ✅ 批次 3 |
| E6 | 考试名→考试 ID 模糊匹配重复 ×2 | server.py batch-import / teachers/import | ✅ 批次 3 |
| E7 | base64 上传解码 + 体积检查重复 ×6，限制与错误处理不一致 | server.py | ✅ 批次 3 |
| E8 | 设置读写：`get_default_rules` 与 `_get_setting_json` 平行 | server.py | ✅ 批次 3 |
| E9 | S3“已配置”检查 ×4、secret_key 回填 ×2 | server.py | ✅ 批次 3 |
| E10 | `exam_summary` / `exam_analysis` 对缺列旧行的兼容分支（迁移已回填，无调用方） | server.py | ✅ 批次 3 |
| E11 | 前端格式化函数重复：`signed` ×4、`pct`/`pctText` ×5、`option` ×5、`btn` ×3、`fix` ×2 | web/leader-*.js | ✅ 批次 4 |
| E12 | 测试夹具重复：每个服务测试文件各自起服务器、切数据目录 | tests/*.py | ✅ 批次 6 |
| E13 | 历史遗留未使用导入、重复字典键 | engine/s3_store/distribution/tests | ✅ 批次 2 |
| E15 | Excel 外观（字体/色值 ~40 处）、防注入函数 ×2、版本标签 ×5、模板生成器 ×5 分散且样式分叉；模板与解析器无一致性保障 | exporter/distribution/workbook/item_analysis | ✅ 批次 7 |
| E16 | 前端“数据版本”标签拼接 ×8（措辞不一） | web/*.js | ✅ 批次 8 |
| E17 | 表头词汇在小题分/更正表解析器中复制且漂移，更正表不做表头归一化 | item_analysis/workbook | ✅ 批次 9 |
| E18 | GET/POST 两套异常处理；KeyError/TypeError 与 JSON 错误把内部信息回传用户 | server.py | ✅ 批次 10 |
| E19 | 考试时间顺序 3 种定义（rowid / 随机 id / history 自排），同日考试顺序不稳定 | store/history | ✅ 批次 10 |
| E20 | 版本号三处定义（常量 / HTTP 头 / 打包 plist） | server/打包 | ✅ 批次 11 |
| E21 | API.md 落后路由表 27 个接口；README 目录说明过时 | API.md/README | ✅ 批次 11 |
| E22 | 未校验 Host，DNS 重绑定可读取本机全部成绩 | server.py | ✅ 批次 12 |
| E23 | S3 调用无重试，单次瞬时错误即导致备份/自动同步失败 | s3_store.py | ✅ 批次 13 |
| E24 | 日志格式不一、失败行无路径、后台同步失败不可见 | server.py | ✅ 批次 13 |
| E25 | 5 个浏览器脚本各自硬编码 Playwright 路径（3 种回退写法） | tests/*.cjs | ✅ 批次 14 |
| E26 | 口径参数表文件格式（导出封装 + 导入解包）在 quick.js 与 leader-rules.js 各实现一次，快速出表侧缺形状校验 | web | ✅ 批次 15 |
| E27 | 打印窗口外壳 5 份（打开、拦截提示 4 种措辞、写入、关闭） | web | ✅ 批次 16 |
| E28 | leader.js 54 行超长单行，前端风格不一 | web | ✅ 批次 17 |
| E29 | CSS 别名令牌 7 个 + 未用令牌 1 个无调用方；27 处与令牌等值的硬编码 | web/*.css | ✅ 批次 18 |
| E30 | 成长卡“强弱标签”阈值在 JS 与 Python 两个渲染器各实现一次 | leader-cards.js / distribution.py | ✅ 批次 19 |
| E31 | 30 余个模块“常量”为可变 list/set/dict；空预览依赖 deepcopy；别名表导入时二次改写 | 多模块 | ✅ 批次 20 |
| E32 | leader.html 中 leader-brief.js 早于其依赖加载（隐式依赖惰性查找） | web | ✅ 批次 21 |
| E33 | build_class_brief 圈复杂度 434；两处小克隆（jscpd） | class_brief.py / web | ✅ 批次 22 |
| E34 | leader.js `action` 单 switch 138 个分支（复杂度 282） | web/leader.js | ✅ 批次 23 |
| E14 | 浏览器验收脚本腐化（2/4 在 HEAD 失败；quick 脚本默认端口写死） | tests/*.cjs | ✅ 批次 5 |

## 治理维度覆盖

| 维度 | 结论 | 批次 / ADR |
|---|---|---|
| UI 组件与设计系统 | 共享格式化、版本标签、打印外壳、参数表格式已归一；全部前端已统一格式（ADR-015） | 4、8、15、16 |
| 业务逻辑与领域模型 | 数值原语、学科排序、表头词汇、成绩更正、学生档案各有唯一归属 | 2、3、9 |
| API 接口与数据契约 | 路由表 + API.md 双向同步；备份契约独立模块；模板 ↔ 解析器往返 | 3、7、11 |
| 状态管理与数据流 | 服务端状态归 store；运行时可变状态仅 2 个且登记；常量不可变；缓存只读契约；浏览器存储键单一所有者；满分双持久化待确认（P-5） | 14、20 |
| 数据访问与缓存 | SQL 只在 store；版本号唯一维护点；分析缓存键含版本；恢复后清缓存 | 3 |
| 配置与环境变量 | 清单化；版本号单一来源 | 10、14 |
| 错误处理与重试 | 统一错误策略；S3 有界重试 | 10、13 |
| 日志与可观测性 | `server.log` 唯一出口，覆盖后台同步失败 | 13 |
| 权限与身份认证 | 本机单用户；回环主机校验 + 同源校验 | 12 |
| 命名、目录与模块边界 | Python 与浏览器两侧依赖均登记、无环且强制；旧代号契约保留（ADR-014） | 3、14、20、21 |
| 工具函数与公共基础设施 | tabular、exporter 原语、Z 工具 | 1、7 |
| 测试、构建与工具链 | check.sh、API 回放、共享夹具、复活腐化脚本、打包脚本修复 | 5、6、3 |

结论：可安全实施的高价值治理已收敛；剩余事项均为下方“待确认”的产品/设计决策。

## 验收标准对照（2026-11-29 最终复测，全部变更之后）

| 验收标准 | 证据 |
|---|---|
| 每种核心业务概念拥有明确的权威实现 | ARCHITECTURE.md“权威来源”表；`NumericPrimitiveRules`、`VocabularyRules`、`ExcelStyleRules`、`FileReadingRules`；满分、成长卡、颜色均单一来源（ADR-021..024） |
| 每个核心模块拥有清晰职责和公开接口 | ARCHITECTURE.md 模块图（Python 与浏览器两侧）与“新增功能放在哪里”表 |
| 同一语义不存在未经说明的多套实现 | jscpd 全库（CSS/JS/Python，≥6 行）0 处克隆；保留的双端实现仅学期推断与版本标签，均以契约测试钉住（ADR-005） |
| 核心模块间不存在未经批准的循环依赖 | `LayeringRules.test_dependency_table_is_acyclic`；`BrowserLayeringRules`（加载顺序先依赖后使用） |
| 业务逻辑与 UI、存储、框架、外部服务解耦 | SQL 只在 store；领域模块不导入 server/store；S3 只经 s3_store；渲染器不推导业务规则；模块常量不可变、缓存只读契约 |
| 新增功能可在明确模块边界内完成 | “新增功能放在哪里”表；`@route` 路由表与 `ACTIONS` 分发表；新模块未登记依赖表即失败 |
| 关键架构规范具备自动化防回归 | `tests/test_architecture.py` 32 项规则；复杂度上限（Python 80 / JS 65，只降不升）；ruff、prettier、eslint；全部由 `tests/check.sh` 执行 |
| 现有功能、数据兼容性与对外契约保留 | API 回放 44.6 万行归一化响应与上一版一致；备份 v1/v2 兼容；旧浏览器满分模板一次性迁移；6 套浏览器验收；124 项单元/集成测试 |

## 任务池（按价值/风险排序）

- [x] T-1 统一表格读取 `tabular.py`（ADR-001）
- [x] T-2 统计与排序工具归一（`mean_std`、`rounded`、`subject_sort_key`）
- [x] T-3 持久化模块 `store.py`：连接、建表迁移、设置、考试/更正/教师/记录 SQL
- [x] T-4 备份契约模块 `backup.py`：构建 / 差异 / 恢复
- [x] T-5 成绩更正模块：叠加、校验、预览、文件匹配、保存/撤销/解锁
- [x] T-6 HTTP 层：路由表、上传解码、考试可变更守卫、S3 配置读取
- [x] T-7 学生检索与成长档案逻辑移出 Handler
- [x] T-8 前端格式化工具归一到 `window.Z`
- [x] T-9 测试夹具共享 `tests/support.py`
- [x] T-10 清理 lint 遗留（`ruff --select F` 归零；纳入检查脚本见 T-11）
- [x] T-11 一键检查脚本（单测 + 架构 + lint）
- [x] T-12 前端学期推断 `leader.js inferTerm/TERMS` 与 `workbook.infer_term_from_name` 双实现：加跨语言契约测试
- [x] T-13 API 差分回放脚本纳入仓库（tests/api_replay.py），作为重构回归基线
- [x] T-14 修复或下线腐化的浏览器验收脚本

- [x] T-16 Excel 外观、版本标签与导入模板归一（ADR-006）
- [x] T-15 前端 `Z.versionLabel(meta)` 取代 8 处拼接

## 待确认（需要产品决策，不阻塞其他任务）

全部已决（2026-11-29 用户确认 P-2/P-3/P-5 及组件色全部令牌化）。仅余合并提示：设计分支合并前先运行 `npx prettier@3 --write web/*.js`；打印文档用色已于批次 27 令牌化（ADR-024，用户确认）。


- **P-1 前端设计方向未定，冻结大规模前端结构整理。** 仓库存在 12 个 `design-*` 并行工作树（8 个已有提交），
  均大幅改写 `web/leader.js`、`leader-brief.js`、`*.css`、`*.html`。`leader.js` 的 54 行超长单行重排、
  CSS 变量收敛、页面模块拆分等会与这些分支全面冲突，待选定设计方向后再做。本分支对 `web/` 的改动仅限
  批次 4/8 的单行绑定与替换，合并时冲突面很小。设计定稿后的前端任务（已清点，可直接开工）：
  1) （外壳已在批次 16 完成）；页面颜色已全部令牌化（批次 26，ADR-023）；打印文档用色是否另建打印令牌——随设计方向决定；
  2) （批次 17 已完成：全部前端格式化，语法树逐文件验证一致）；3) （批次 18 已完成可安全部分：等值硬编码改为令牌、删除别名层；剩余一次性组件色随设计定稿）；4) P-3 成长卡单一渲染。
- ~~P-3 学生成长卡两种版式~~：用户确认以浏览器打印版为准，批次 25 完成（ADR-022）。
- ~~P-4 `build_class_brief` 1100 行单函数~~：已在批次 22 拆分（ADR-019）。
- ~~P-5 满分双持久化~~：用户确认合并到服务端默认口径，批次 24 完成（ADR-021）。
- ~~P-2 S3 未配置提示~~：用户确认统一为“请先保存连接配置”（保持现状）。

## 批次记录

### 批次 1 · 统一表格读取（T-1）
- 新增 `tabular.py`；迁移 `parse_workbook`、`parse_teachers_workbook`、`inspect_multi_workbook`、
  `parse_score_edits_file`、`parse_subject_supplement_file`、`item_analysis.parse_item_scores_file`。
- 删除 `_decrypt_and_validate_xlsx`、`item_analysis._read_rows` 及 4 段内联 CSV/xlsx 读取；
  成绩页与教师页的“选最佳工作表”合并为 `_best_sheet`。
- 行为变化（有意）：更正表/补录/小题分现在也支持加密文件、展开体积守卫、256 列上限、制表符/分号 CSV；
  教师页候选同分时优先可见工作表；`.xls` 更正表从未处理异常变为明确提示。
- 验证：单测 71/71（新增 tabular 契约 10 项、架构 1 项）；浏览器 quick、score-edit 通过。

### 批次 2 · 数值原语与学科排序归一（T-2、T-10）
- `engine.mean_std` 新增为唯一均值/总体标准差实现；删除 `history._mean_std`、`distribution._mean_std`、
  server 学生档案与 class_brief 年级标准差的内联计算。
- 删除 `history._rounded`、`item_analysis._r`，统一 `engine.rounded`。
- 新增 `workbook.subject_sort_key`，替换 class_brief、server ×3、workbook ×2 的排序实现。
- 清理未使用导入与重复字典键，`ruff --select F` 全仓归零。
- 防回归：`NumericPrimitiveRules`（3 项）。验证：单测 74/74。

### 批次 3 · server.py 拆分：持久化 / 备份 / 成绩更正 / 学生档案 / 路由表（T-3..T-7）
- 新增 `store.py`（全部 SQL、建表迁移、设置、`exam_summary`）、`backup.py`、`score_edits.py`、`students.py`。
- `server.py` 2683 → 约 1230 行：if 链改为 `@route` 路由表 + 薄端点函数；上传解码统一 `read_upload`；
  考名匹配 `_match_exam_by_name`、总分科目增删 `_with_total_subject`、S3 配置读取 `configured_s3`/`_with_saved_secret` 各一处。
- 删除：重复 SQL（届别查询 ×8、upsert ×2、更正插入 ×4、版本递增 ×5）、`get_default_rules` 与 `_get_setting_json` 的平行实现、
  `exam_summary`/`exam_analysis` 旧行兼容分支、模板下载 5 个重复分支（合并为一个参数化路由）。
- 验证：单测 77/77；API 差分回放 88 个请求与 HEAD 逐字一致（仅 S3 提示统一）；浏览器 quick、score-edit 通过。
- 防回归：`LayeringRules`（模块登记、依赖方向、SQL 只在 store）。

### 批次 4 · 前端格式化工具归一（T-8）
- `window.Z` 新增 `signed / pct / fixed / option / btn`；删除 7 个页面模块中的 15 份副本。
- 新增 `FrontendRules` 架构约束、`common-format-check.cjs`（24 例）与 `leader-smoke-check.cjs`。
- 验证：单测 78/78；浏览器 quick、score-edit、leader-smoke 通过。

### 批次 5 · 验证工具链（T-11、T-13、T-14）
- `tests/check.sh`：一条命令跑全部自动化守护；`--replay` 加 API 差分，`--ui` 加 5 套浏览器验收。
- `tests/api_replay.py`：在临时 worktree 中运行基线 ref，与工作区回放同一 ~90 请求场景并逐字比较归一化响应。
- 修复腐化脚本：`history-ui-check`、`leader-ui-check` 按当前界面更新选择器/文案（班级梯队对比、班情分节、
  打印菜单、数值与单位分行），失败时进程正确退出；截图目录改为 `ZHIXU_EVIDENCE_DIR` 或系统临时目录
  （原写到仓库上两级的 `.oil-ui/`）。两套脚本均先在 HEAD 上验证通过。
- 验证：`tests/check.sh --replay --ui` 全部通过。

### 批次 6 · 测试夹具共享（T-9）
- 新增 `tests/support.py`：`LiveServer`（临时数据目录 + 本机服务）与 `LiveServerTestCase`
  （`request` / `call` / `get_raw` / `post_error`；`share_server = True` 时每类共用一个服务并在每个测试前清空所有表）。
- 7 个集成测试文件删除各自复制的起服/清理代码与 `_req/_get/_post/_get_json/_post_expect_error` 辅助函数，
  以及只为继承存在的 `ScoreEditsBaseTest`。
- 顺带修复：`test_service`、`test_s3` 原先不恢复 `store.DATA`，可能把后续测试指向已删除的临时目录；
  测试服务改用静默 Handler，输出不再夹杂请求日志。验证：单测 79/79。

### 批次 7 · Excel 外观、版本标签、导入模板（T-16）
- `exporter.py` 新增色板与样式原语、`write_table_sheet`、`safe_cell`、`version_label`、`IMPORT_TEMPLATES` / `build_import_template`。
- 删除：`generate_score/teacher/score_edits_template_xlsx`、`workbook.generate_pe_template_xlsx`、
  `item_analysis.build_item_template_xlsx`、`distribution._safe_excel_cell`、班级包的逐表样式代码、5 处版本标签拼接。
- 新增 `tests/test_templates.py`（模板 ↔ 解析器往返 7 项）与 `ExcelStyleRules`。
- 验证：`tests/check.sh --replay --ui` 全部通过（JSON API 逐字一致）。

### 批次 8 · 前端版本标签（T-15）
- `Z.versionLabel(meta)` 取代 7 个模块中的 8 处拼接（其中 leader-prompts 原为括号措辞，统一为标准标签）。
- 前后端以同一组字面量钉住（`common-format-check.cjs` 与 `CrossLanguageContracts.test_version_label_literals`），
  并禁止在 common.js 之外再拼接“处更正”。每处改动为单行替换，符合 P-1 的最小触面约束。
- 验证：`tests/check.sh --ui` 全部通过。

### 批次 9 · 表头词汇归一（ADR-007）
- `workbook.header_key` 公开；小题分与更正表解析器复用 `CLASS_HEADERS` / `NAME_HEADERS` 并做统一归一化。
- 学号语义差异保留并显式命名（`_ROW_KEY_HEADERS`），主导入词汇不扩充以保护已有学生身份键。
- 验证：单测 + 架构测试全部通过。

### 批次 10 · 错误策略与考试顺序（ADR-008、ADR-009）
- `Handler.respond` 统一 GET/POST 错误处理；畸形请求不再泄露内部异常文本。
- 考试顺序收敛到 `store._OLDEST_FIRST/_NEWEST_FIRST`（rowid 决胜），删除 `history` 自排序；API 回放场景因此变为确定性（此前同秒保存的两场考试顺序随机）。
- 验证：单测、架构测试、API 回放全部通过；新增 `ErrorPolicyTests`（3）与 `ExamOrderTests`。

### 批次 11 · 配置与文档契约（ADR-010、ADR-011）
- `server.VERSION` 为唯一版本号（HTTP 头派生、打包脚本读取、仓库 Info.plist 测试钉住）；`DEFAULT_PORT` 常量化。
- API.md 补齐 27 个接口与错误约定，`ApiDocumentationRules` 保证路由与文档双向一致；README 目录改为指向架构地图。

### 批次 12 · 回环主机校验（ADR-012）
- 所有 GET/POST 先校验 Host 为本机回环地址；新增 `HostCheckTests`。`tests/check.sh --replay --ui` 全部通过。

### 批次 13 · 重试与可观测性（ADR-013）
- S3 有界重试（瞬时错误）；`server.log` 统一诊断输出并覆盖后台同步失败。新增重试测试 2 项与 `LoggingRules`。

### 批次 14 · 状态所有权与配置清单
- 盘点浏览器持久化键（每键单一所有者）与环境变量，写入 ARCHITECTURE.md；发现满分双持久化记为 P-5。
- `tests/playwright.cjs` 统一 Playwright 解析，5 个脚本改为引用。

### 批次 15 · 口径参数表文件格式归一
- `Z.downloadRulesFile` / `Z.readRulesFile` 为唯一实现；命名空间标识（存储键、文件格式 id）单一所有者由架构测试检查（该检查首次运行即发现此重复）。
- 契约 5 例；leader 冒烟脚本新增导出→导入往返（HEAD 与本分支均通过）。

### 批次 16 · 打印窗口外壳
- `Z.openPrintDocument(html, features)` 为唯一外壳；5 处调用方迁移。各打印文档内容与版式本身是不同产物，不合并（避免为形式统一而合并语义不同的概念）。
- 防回归：`FrontendRules.test_print_windows_opened_only_by_common`。

### 批次 17 · 前端统一格式（ADR-015）
- Prettier 格式化 21 个前端/测试脚本，逐文件语法树比对一致；`check.sh` 强制 `prettier --check`。
- 学期推断契约测试改为对空白不敏感。验证：`tests/check.sh --replay --ui` 全部通过。

### 批次 18 · 设计令牌（ADR-016）
- 删除 8 个无调用方的令牌/别名，27 处硬编码改为令牌，新增 `--ink-inverse`；计算样式逐元素比对一致。

### 批次 19 · 成长卡业务规则单一来源
- `distribution.subject_strength` 计算 `subjects[].strength`，两个渲染器只显示不推导；API 仅新增字段（回放差异全为新增）。
- 原版与新版在 315 张隐藏分数卡上的标签分布完全一致；新增阈值与“渲染器不得重推导”测试。

### 批次 20 · 依赖无环证明与共享可变状态（ADR-017）
- 依赖允许表无环测试；模块常量改为不可变；`empty_preview()` 取代需 deepcopy 的全局字典；`SUBJECT_ALIASES` 一次构造。
- 新增 `SharedStateRules` 与 `AnalysisCacheIsolationTests`。API 回放逐字一致。

### 批次 21 · 浏览器端分层（ADR-018）
- 依赖图：common ← 功能模块 ← 页面控制器，无环；修正 leader.html 加载顺序；新增 `BrowserLayeringRules`。

### 批次 22 · 工具驱动的最终扫描（jscpd、radon）与班情拆分（ADR-019）
- jscpd 全库仅余 2 处克隆（临界名单文本），已消除；提示词与打印输出哈希一致。
- `build_class_brief` 按数据流拆为上下文 + 18 个分节函数，复杂度 434 → 模块最大 69；264 份班情逐一一致。
- 新增 `ComplexityRules`（上限 110）。
- 同法拆分 `engine.analyze`（106 → 78）与 `history.calculate_history`（94 → 低于 80），复杂度上限降为 80。

### 批次 23 · 前端动作分发表（ADR-020）
- `switch` → `ACTIONS` 表，语法树逐一比对一致；ESLint 复杂度上限 65 纳入 `check.sh`。
- jscpd（含 CSS/HTML，最低 4 行阈值）复扫：消除 leader-rules.js 两处局部重复；剩余命中仅为模块前导样板与 S3 参数列表，非逻辑重复。

### 批次 24 · 满分模板单一来源（ADR-021，用户确认）
- 浏览器本地模板并入服务端默认口径；旧模板一次性迁移；新增 `full-marks-ui-check.cjs` 并纳入 `check.sh --ui`。

### 批次 25 · 成长卡单一渲染器（ADR-022，用户确认）
- 浏览器生成家长版 ZIP；删除服务端卡片渲染、SVG 绘图与 ZIP 接口（distribution.py 1027 → 736 行）。

### 批次 26 · 页面颜色全部令牌化（ADR-023，用户确认）
- 44 个一次性颜色 + 25 处半透明用色令牌化；计算样式 3,936 个元素 0 差异；规则收紧为页面 CSS 无颜色字面量。

### 批次 27 · 打印与离线文档令牌化（ADR-024，用户确认）
- 161 种打印色：83 种并入页面令牌（ΔE≤5），76 种成为 `--print-*` 令牌；`Z.designTokensCSS()` 注入每份打印文档。
- 22 份文档 154,989 个元素渲染比对：0 处未经批准的差异。前端 JS 与页面 CSS 中不再有任何颜色字面量。

## 2026-11-29 产品审视后的数据正确性批次（分支 `fix/data-correctness`）

依据：真实库（7 场考试）副本上的复现，详见 ADR-009 修订、ADR-025、ADR-026、ADR-027。

| 批次 | 问题（真实数据证据） | 处理 |
|---|---|---|
| A | 初2028届考试顺序排反（三场考试共用导入日） | 学期 → 日期 → 期中先于期末 → 保存顺序；前端不再自排 |
| B | `初2028 届` / `初2029届` 写法不一；“初2029届·初三下”无提示 | 届别规范化 + 一次性迁移；学期自动推算；矛盾时提示；删除前端 inferTerm 镜像 |
| C | 初2029届两场考试 22 班 914 人 → 20 班 873 人，名次对比无提示 | `scope_change` 一处生成、`Z.scopeNotice` 一处渲染 |
| D | 同一对考试预警：趋势 178 人、班情 321 人（红色 199 人） | `student_alerts.py` 唯一规则；每班重点 ≤ `warn_focus_max`（5–10，默认 8） |
| E | 教研记录、S3 真实使用量为 0（用户确认无他人使用） | 退出一级导航，收进“数据管理 → 更多工具”；代码保留 |

待定：关注层仍较宽（初2029届 873 人中 182 人），是否收紧“降 1 档 / 退步 ≥ 阈值一半”待用户决定；
屏幕与打印两套渲染（P2-5）未处理，按“新章节只写一次”的约定逐步迁移。
