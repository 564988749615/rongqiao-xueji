# 融侨学迹 · 架构地图

本文件描述代码库**当前**的模块边界、依赖方向与状态所有权。结构变化时同步更新；
决策理由见 [DECISIONS.md](DECISIONS.md)，进行中的治理见 [PROGRESS.md](PROGRESS.md)。

## 产品形态

本机离线运行的成绩分析软件。Python 标准库 HTTP 服务（`127.0.0.1:8877`）+ SQLite + 原生 JS 页面。

- 快速出表 `web/quick.html`：导入 → 出表 → 复制/下载/打印，可转存档案。
- 考试档案 `web/leader.html`：保存考试、口径、教师、更正、教研记录、历次追踪、班情与打印。

## 模块与依赖方向（上层只依赖下层）

```
HTTP 适配层     server.py              路由、请求解码、响应；调用下层，不写业务规则
                   │
应用/持久化     (server.py 内，待拆分)   SQLite 访问、备份恢复、成绩更正、学生档案
                   │
领域计算        class_brief.py  distribution.py  history.py  item_analysis.py  exporter.py
                   │                 │
核心引擎        engine.py  （排名、分界、等级、有效分、口径校验）
                   │
解析            workbook.py （表头识别、字段映射、名单核对、补录匹配）
                   │
文件读取        tabular.py  （xlsx/csv → 行；解密、体积守卫、编码识别）
```

外部服务：`s3_store.py`（S3 兼容对象存储签名与快照读写，仅被 server.py 调用）。

## 权威来源（Single Source of Truth）

| 概念 | 权威位置 | 说明 |
|---|---|---|
| 上传表格读取（xlsx/csv、解密、体积/列数上限、编码） | `tabular.py` | ADR-001；架构测试强制 |
| 学科清单与排序 | `workbook.SUBJECT_ORDER` | |
| 班级规范化与排序 | `workbook.normalize_class` / `class_sort_key` | |
| 分析口径默认值与校验 | `engine.validate_portable_rules` / `engine._validate` | |
| 排名、分界、等级 | `engine.py` | |
| PR / T 分 | `history.calc_pr` / `history.calc_t_score` | |
| 数据库结构与迁移 | `server.init_db` | 待迁入持久化模块 |
| 备份格式 `zhixu-backup` v1/v2 | `server._build_backup_dict` 等 | 对外契约，需保持兼容 |
| 前端格式化与请求 | `web/common.js`（`window.Z`） | |
| 设计变量 | `web/common.css` | 见 DESIGN.md |

## 状态所有权

| 状态 | 所有者 | 存储 |
|---|---|---|
| 考试原始数据集（不可变） | exams.dataset | SQLite |
| 成绩更正（叠加层，可撤销） | score_edits | SQLite；`effective_dataset` 叠加 |
| 口径 | exams.rules / settings.default_rules | SQLite |
| 分析结果 | 进程内 LRU 缓存（键含 data_version、rules） | 内存，可重算 |
| 页面 UI 状态 | 各页面 `S` / `state` 对象 + localStorage | 浏览器 |

## 测试

- `python3 -m unittest discover -s tests`：单元、服务集成、架构约束。
- 浏览器验收（需本机 Chrome + Playwright，见 PROGRESS.md 的“验证方式”）。
