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
