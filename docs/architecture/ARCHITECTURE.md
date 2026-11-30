# 融侨学迹 · 架构地图

本文件描述代码库**当前**的模块边界、依赖方向与状态所有权。结构变化时同步更新；
决策理由见 [DECISIONS.md](DECISIONS.md)，进行中的治理见 [PROGRESS.md](PROGRESS.md)。

## 产品形态

本机离线运行的成绩分析软件。Python 标准库 HTTP 服务（`127.0.0.1:8877`）+ SQLite + 原生 JS 页面。

- 快速出表 `web/quick.html`：导入 → 出表 → 复制/下载/打印，可转存档案。
- 考试档案 `web/leader.html`：保存考试、口径、教师、更正、教研记录、历次追踪、班情与打印。

## 模块与依赖方向（上层只依赖下层；权威表见 `tests/test_architecture.py::LayeringRules`）

```
HTTP 适配层   server.py        路由表 @route、请求解码 read_upload、分析缓存、S3 自动同步触发
                 │
应用/持久化   backup.py        备份契约 zhixu-backup：构建 / 差异 / 恢复
              score_edits.py   成绩更正叠加层：有效数据集、校验、预览、匹配、保存/撤销/解锁
              store.py         数据目录、建表迁移、全部 SQL、行 → 字典映射
                 │
领域计算      students.py  class_brief.py  distribution.py  history.py  item_analysis.py  exporter.py
              student_alerts.py（学生下滑预警唯一规则，被 class_brief 与 history 共用）
                 │
核心引擎      engine.py        排名、分界、等级、有效分、口径校验、rounded / mean_std
                 │
解析          workbook.py      表头识别、字段映射、名单核对、补录匹配、学期推断、学科/班级排序
                 │
文件读取      tabular.py       xlsx/csv → 行；解密、体积守卫、编码识别
```

外部服务：`s3_store.py`（S3 兼容对象存储签名与快照读写，仅被 server.py 调用）。

### 浏览器端

```
页面控制器    leader.js（考试档案）  quick.js（快速出表）         —— 只被页面加载，不被依赖
                 │
功能模块      leader-brief / cards / charts / edits / elite / items / levels / multi / print-studio / prompts / rules / s3
                 │                                              —— window.LeaderX，可依赖 Z 与其他功能模块
公共层        common.js（window.Z）：请求、格式化、打印外壳、参数表文件、版本标签     —— 不依赖任何模块
```

### 新增功能放在哪里

| 需求类型 | 位置 |
|---|---|
| 新 API 端点 | `server.py` 中新增 `@route` 函数，业务逻辑放到对应领域/应用模块 |
| 新页面按钮动作 | `leader.js` 的 `ACTIONS` 表新增一项（`data-action` 名 → 处理函数） |
| 新表或新查询 | `store.py`（建表/迁移写在 `init_db`） |
| 新导入格式 | 读取用 `tabular.read_rows`，解析写在 `workbook.py` 或领域模块 |
| 新统计指标 | `engine.py`（单场）或 `history.py`（跨场） |
| 新打印/导出物 | `distribution.py`（班级包、等级表）、`exporter.py`（通用工作簿）或浏览器端模块（打印与卡片） |

## 权威来源（Single Source of Truth）

| 概念 | 权威位置 | 说明 |
|---|---|---|
| 上传表格读取（xlsx/csv、解密、体积/列数上限、编码） | `tabular.py` | ADR-001；架构测试强制 |
| 学科清单与排序 | `workbook.SUBJECT_ORDER` / `subject_sort_key` | ADR-002 |
| 班级规范化与排序 | `workbook.normalize_class` / `class_sort_key` | |
| 分析口径默认值与校验 | `engine.validate_portable_rules` / `engine._validate` | |
| 排名、分界、等级 | `engine.py` | |
| 学生下滑预警（重点/关注、每班重点上限） | `student_alerts.py` | ADR-027；班情与历次趋势共用 |
| PR / T 分 | `history.calc_pr` / `history.calc_t_score` | |
| 取整、均值与标准差 | `engine.rounded` / `engine.mean_std` | ADR-002 |
| 数据库结构与迁移、全部 SQL | `store.py` | ADR-003；架构测试强制 |
| 备份格式 `zhixu-backup` v1/v2 | `backup.py` | 对外契约，需保持兼容 |
| 成绩更正与数据版本号 | `score_edits.py` + `store.refresh_edit_count` | |
| 考试时间顺序 | `store.chronological` / `workbook.exam_chronology_key` | ADR-009；学期 → 日期 → 期中先于期末 → 保存顺序 |
| 届别写法 | `workbook.normalize_grade` | ADR-025；保存、查询、迁移都经过它 |
| 学期 | `workbook.resolve_term`，保存时经 `store.canonical_dataset` 写入 | ADR-025；前端只显示，不推断 |
| 前端格式化与请求 | `web/common.js`（`window.Z`） | |
| 学生成长卡版式（打印与家长离线文件） | `web/leader-cards.js` | ADR-022 |
| 优生追踪（数据 / 屏幕与每班一页打印） | `class_brief._elite_tracking` / `web/leader-elite.js` | 屏幕与打印共用 `pageHTML` 与 `CSS`，只写一次 |
| 口径参数表文件格式 `rongqiao-rules` v1 | `Z.downloadRulesFile` / `Z.readRulesFile` | 用户可下载的文件，需保持兼容 |
| 设计变量 | `web/common.css` | 见 DESIGN.md |

## 状态所有权

| 状态 | 所有者 | 存储 |
|---|---|---|
| 考试原始数据集（不可变） | exams.dataset | SQLite |
| 成绩更正（叠加层，可撤销） | score_edits 表 | SQLite；`score_edits.effective_dataset` 叠加 |
| 口径 | exams.rules / settings.default_rules | SQLite |
| 分析结果 | `server.exam_analysis` 进程内 LRU 缓存（键含 data_version、rules） | 内存，可重算 |
| 考试档案页 UI 状态 | `leader.js` 的 `S` 对象；持久化键 `zhixu-leader-ui` | 浏览器 |
| 快速出表设置 | `quick.js`；键 `zhixu.quick.settings.v1` | 浏览器 |
| 分模块打印台选择 | `leader-print-studio.js`；键 `zhixu-print-studio-v2` | 浏览器 |
| 导出时的数据版本（过时提示） | `leader-edits.js`；键 `zhixu-export-versions-v1` | 浏览器 |
| 学校满分模板 | settings.default_rules.full_marks（`Z.load/get/setFullMarkTemplate` 读写，ADR-021） | SQLite，随备份 |
| S3 配置与同步状态 | `server.get_s3_config/get_s3_status` → settings 表 | SQLite（密钥不回传前端） |

每个 localStorage 键只由一个模块读写；成绩与档案数据从不写入浏览器存储。

## 配置与环境变量

| 名称 | 作用 | 读取位置 |
|---|---|---|
| `ZHIXU_DATA_DIR` | SQLite 数据目录（默认 `./data`；mac 应用包默认 `~/Library/Application Support/融侨学迹/data`） | `store.DATA`、打包启动脚本 |
| `--port` / `server.DEFAULT_PORT` | 本机端口（默认 8877） | `server.main` |
| `server.VERSION` | 版本号唯一来源（ADR-010） | HTTP 头、打包脚本 |
| `RONGQIAO_PYTHON` | 指定启动/打包使用的 Python | 启动与打包脚本 |
| `NO_GUI_DIALOG` | 启动失败时不弹系统对话框 | mac 启动脚本 |
| `ZHIXU_TEST_URL` / `ZHIXU_EVIDENCE_DIR` / `PLAYWRIGHT_MODULE` | 浏览器验收的服务地址、截图目录、Playwright 位置 | `tests/*.cjs`（Playwright 只经 `tests/playwright.cjs` 解析） |

## 测试

- `python3 -m unittest discover -s tests`：单元、服务集成、架构约束。
- 浏览器验收（需本机 Chrome + Playwright，见 PROGRESS.md 的“验证方式”）。
