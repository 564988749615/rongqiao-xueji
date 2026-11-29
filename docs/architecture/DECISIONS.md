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
