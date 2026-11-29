# 融侨学迹

融侨学迹是一套本机运行的成绩分析软件，服务于两种工作方式。

- 快速出表。导入一次成绩，生成排名、等级、有效分、班级统计和数据核验。
- 考试档案。保存每场考试，查看年级、班级、学科、历次趋势和学生成长轨迹。

## 运行

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py
```

启动后打开 <http://127.0.0.1:8877/>。

macOS 也可以双击 [启动融侨学迹.command](启动融侨学迹.command)，或打开 [打包/融侨学迹.app](打包/融侨学迹.app)。

## 数据边界

成绩和分析结果默认保存在本机 SQLite。仓库不包含真实成绩工作簿、学生数据库、分析结果和验收截图。导入文件只在读取和保存流程中使用，文件密码不会写入数据库或日志。

学生跨考试匹配优先使用稳定学生编码。没有可靠身份的记录只参与当前考试统计，不生成个人成长轨迹。

## 主要目录

模块职责、依赖方向、权威来源与“新功能放在哪里”见 [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md)；
架构决策见 [DECISIONS.md](docs/architecture/DECISIONS.md)，接口契约见 [API.md](API.md)。

- `server.py` 本机 HTTP 服务：路由表与端点
- `store.py` SQLite 持久化；`backup.py` 备份契约；`score_edits.py` 成绩更正
- `tabular.py` 表格文件读取；`workbook.py` 成绩表解析与字段识别
- `engine.py` 排名、等级、有效分；`history.py` `class_brief.py` `students.py` `distribution.py` `item_analysis.py` 分析与分发
- `exporter.py` Excel 输出外观、导出与导入模板
- `web/` 页面与交互；`tests/` 单元、集成、架构约束与浏览器验收

## 测试

```bash
tests/check.sh              # 单元 + 集成 + 架构约束 + lint + 前端契约
tests/check.sh --replay     # 另加 API 差分回放（与 HEAD 比较）
tests/check.sh --ui         # 另加浏览器验收（需本机 Chrome 与 Playwright）
```

浏览器验收与回放只使用临时数据目录，不会把成绩文件提交到仓库。
