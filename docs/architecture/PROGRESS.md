# 架构治理进度与任务池

分支：`refactor/entropy-reduction`（隔离 worktree）。每批改进独立 commit。

## 验证方式

```bash
python3 -m unittest discover -s tests          # 单元 + 服务集成 + 架构约束
uvx ruff check --select F *.py tests/*.py      # 未使用导入/未定义名
# 浏览器验收（隔离数据目录，端口 8880）
ZHIXU_DATA_DIR=/tmp/zx python3 server.py --port 8880 --no-open &
node tests/quick-ui-check.cjs http://127.0.0.1:8880 /tmp/ev 样例/原始数据.xlsx
ZHIXU_TEST_URL=http://127.0.0.1:8880 node tests/score-edit-ui-check.cjs
ZHIXU_TEST_URL=http://127.0.0.1:8880 node tests/leader-smoke-check.cjs   # 每个脚本前换一个空数据目录
node tests/common-format-check.cjs
```

基线（治理开始时 HEAD `531665b`）：单测 60/60 通过；浏览器 `quick-ui-check`、`score-edit-ui-check`
通过；`leader-ui-check`、`history-ui-check` 在 HEAD 上即失败（断言的是改版前的页面文案，见 T-14）。
新增 `tests/leader-smoke-check.cjs`（在 HEAD 上通过）补足 leader 页各视图与班情模块的运行时覆盖。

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
| E12 | 测试夹具重复：每个服务测试文件各自起服务器、切数据目录 | tests/*.py | 待办 T-9 |
| E13 | 历史遗留未使用导入、重复字典键 | engine/s3_store/distribution/tests | ✅ 批次 2 |
| E14 | 浏览器验收脚本腐化（2/4 在 HEAD 失败；quick 脚本默认端口写死） | tests/*.cjs | 待办 T-14 |

## 任务池（按价值/风险排序）

- [x] T-1 统一表格读取 `tabular.py`（ADR-001）
- [x] T-2 统计与排序工具归一（`mean_std`、`rounded`、`subject_sort_key`）
- [x] T-3 持久化模块 `store.py`：连接、建表迁移、设置、考试/更正/教师/记录 SQL
- [x] T-4 备份契约模块 `backup.py`：构建 / 差异 / 恢复
- [x] T-5 成绩更正模块：叠加、校验、预览、文件匹配、保存/撤销/解锁
- [x] T-6 HTTP 层：路由表、上传解码、考试可变更守卫、S3 配置读取
- [x] T-7 学生检索与成长档案逻辑移出 Handler
- [x] T-8 前端格式化工具归一到 `window.Z`
- [ ] T-9 测试夹具共享 `tests/support.py`
- [x] T-10 清理 lint 遗留（`ruff --select F` 归零；纳入检查脚本见 T-11）
- [ ] T-11 一键检查脚本（单测 + 架构 + lint）
- [ ] T-12 前端学期推断 `leader.js inferTerm/TERMS` 与 `workbook.infer_term_from_name` 双实现：加跨语言契约测试
- [ ] T-13 API 差分回放脚本纳入仓库（tests/api_replay.py），作为重构回归基线
- [ ] T-14 修复或下线腐化的浏览器验收脚本

## 待确认（需要产品决策，不阻塞其他任务）

（暂无）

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
