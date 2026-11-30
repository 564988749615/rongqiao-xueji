"""Excel output for 融侨学迹: the shared xlsx look, the multi-sheet analysis export and import templates.

Every workbook the app produces (analysis export, class packages, ABC tables, download templates)
takes fonts, colours and the formula-injection guard from here, so the printed look has one source.
"""
from __future__ import annotations

from types import MappingProxyType
import io
import json
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

FONT_FAMILY = 'Microsoft YaHei'
COLORS = MappingProxyType({
    'title': '684792',
    'muted': '73647F',
    'header_fill': 'EEE7F8',
    'header_text': '493559',
    'body': '302A40',
    'strong': '231E33',
    'zebra': 'FAF8FD',
    'summary_fill': 'F8F6FC',
    'border': 'DCD6E8',
})


def version_label(meta: dict) -> str:
    """Mandatory provenance stamp on every export: 数据版本 vN · 含 M 处更正 / · 原始导入."""
    ver = int(meta.get('data_version') or 1)
    edits = int(meta.get('edit_count') or 0)
    return f'数据版本 v{ver} · 含 {edits} 处更正' if edits > 0 else f'数据版本 v{ver} · 原始导入'


def safe_cell(value):
    """Cell value safe against spreadsheet formula injection; dicts/lists become JSON text."""
    if value is None or isinstance(value, (int, float, bool)):
        return value
    text = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')) if isinstance(value, (dict, list)) else str(value)
    return "'" + text if re.match(r'^\s*[=+@-]', text) else text


def font(role: str = 'body', *, size: float = 10, bold: bool = False, color: str | None = None) -> Font:
    return Font(name=FONT_FAMILY, size=size, bold=bold, color=color or COLORS[role])


def fill(color_or_role: str) -> PatternFill:
    return PatternFill('solid', fgColor=COLORS.get(color_or_role, color_or_role))


def style_header_row(cells, *, center: bool = True) -> None:
    for cell in cells:
        cell.fill = fill('header_fill')
        cell.font = font('header_text', bold=True)
        cell.alignment = Alignment(horizontal='center' if center else None, vertical='center', wrap_text=True)


def write_table_sheet(ws, *, title: str, subtitle: str, columns: list, rows: list, note: str | None = None) -> int:
    """Title, subtitle, optional note, blank line, then a styled zebra table. Returns the header row number."""
    ws.sheet_view.showGridLines = False
    ws.append([safe_cell(title)])
    ws.append([safe_cell(subtitle)])
    if note is not None:
        ws.append([safe_cell(note)])
    ws.append([])
    header_row = ws.max_row + 1
    ws.append([safe_cell(x) for x in columns])
    for line in rows:
        ws.append([safe_cell(v) for v in line])
    last = get_column_letter(len(columns))
    for r in range(1, header_row - 1):
        if len(columns) > 1:
            ws.merge_cells(f'A{r}:{last}{r}')
    ws['A1'].font = font('title', size=17, bold=True)
    ws['A2'].font = font('muted')
    ws.row_dimensions[1].height = 30
    if note is not None:
        ws['A3'].font = font('muted')
        ws['A3'].alignment = Alignment(wrap_text=True, vertical='top')
        ws.row_dimensions[3].height = 32 if note else 15
    style_header_row(ws[header_row], center=False)
    ws.row_dimensions[header_row].height = 30
    for row in ws.iter_rows(min_row=header_row + 1):
        for cell in row:
            cell.font = font()
            cell.alignment = Alignment(vertical='center')
            if isinstance(cell.value, float):
                cell.number_format = '0.##'
        if row[0].row % 2 == 0:
            for cell in row:
                cell.fill = fill('zebra')
    for index, col in enumerate(columns, 1):
        lengths = [len(str(col)) * 1.65] + [len(str(row[index - 1] or '')) * 1.5 for row in rows[:120] if len(row) >= index]
        ws.column_dimensions[get_column_letter(index)].width = min(42, max(11, max(lengths) + 2))
    ws.freeze_panes = f'C{header_row + 1}' if len(columns) > 2 else f'A{header_row + 1}'
    ws.page_setup.orientation = 'landscape'
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    return header_row


def workbook_bytes(wb) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_workbook(analysis: dict) -> bytes:
    if not isinstance(analysis, dict) or not isinstance(analysis.get('tables'), list):
        raise ValueError('请先生成分析结果。')
    if len(analysis['tables']) > 30:
        raise ValueError('报表数量超过导出范围。')
    wb = Workbook()
    wb.remove(wb.active)
    names = set()
    total_cells = 0
    meta = analysis.get('metadata', {})
    version_tag = version_label(meta)
    subtitle = f"{meta.get('grade', '')} · {meta.get('name', '')} · {meta.get('date', '')} · {version_tag}"
    for item in analysis['tables']:
        cols, rows = item.get('columns', []), item.get('rows', [])
        if not cols or len(cols) > 200 or len(rows) > 50000:
            raise ValueError('报表结构超出支持范围。')
        total_cells += len(cols) * len(rows)
        if total_cells > 2000000:
            raise ValueError('导出内容过大，请缩小统计范围。')
        title = re.sub(r'[\\/*?:\[\]]', '-', str(item.get('title', '报表')))[:29] or '报表'
        base = title
        n = 1
        while title in names:
            n += 1
            title = base[:27] + str(n)
        names.add(title)
        ws = wb.create_sheet(title)
        header_row = write_table_sheet(
            ws, title=item.get('title', '报表'), subtitle=subtitle, note=item.get('note') or '', columns=cols, rows=rows,
        )
        last = get_column_letter(len(cols))
        ws.auto_filter.ref = f'A{header_row}:{last}{ws.max_row}'
        ws.print_title_rows = f'1:{header_row}'
        ws.print_options.horizontalCentered = True
        ws.print_area = f'A1:{last}{ws.max_row}'
        ws.oddFooter.left.text = version_tag
        ws.oddFooter.center.text = '第 &P 页 / 共 &N 页'
    if not wb.sheetnames:
        raise ValueError('没有可导出的工作表。')
    return workbook_bytes(wb)


# ---------------------------------------------------------------- import templates
# Each template must round-trip through its parser (tests/test_templates.py).

IMPORT_TEMPLATES = MappingProxyType({
    'key-students': dict(
        filename='融侨学迹_年级重点人头模板.xlsx',
        sheet='重点人头',
        headers=['班级', '姓名', '学号', '备注'],
        samples=[['01', '示例同学甲', '20280101', '冲A1'], ['02', '示例同学乙', '', '家长重点关注']],
        widths=[10, 14, 16, 24],
        guide=[
            '融侨学迹 · 年级重点人头名单填写说明',
            '1. 必填：「姓名」；建议同时填「班级」。有「学号」时按学号匹配，最准确。',
            '2. 没有学号时按“班级+姓名”匹配；只有姓名时，仅当全年级没有重名才会匹配。',
            '3. 「备注」可写关注原因，如“冲A1”“家长重点关注”。',
            '4. 正式导入前请删除示例行。也可以在软件里直接粘贴“班级 姓名”多行，或逐个添加。',
        ],
    ),
    'scores': dict(
        filename='融侨学迹_成绩导入模板.xlsx',
        sheet='原始成绩（示例）',
        headers=['班级', '学号', '姓名', '语文', '数学', '英语', '物理', '化学', '政治', '历史'],
        samples=[
            ['01', '20280101', '示例同学甲', 118, 132, 126, 86, 78, 62, 64],
            ['01', '20280102', '示例同学乙', 105, 98, 114, 72, 65, 58, 60],
            ['02', '20280201', '示例同学丙', 124, 141, 134, 92, 85, 66, 67],
        ],
        widths=[10, 14, 14, 10, 10, 10, 10, 10, 10, 10],
        guide=[
            '融侨学迹 · 标准成绩导入模板填写说明',
            '1. 必填列：「班级」与至少一门学科列（如语文、数学、英语等）。',
            '2. 建议保留「学号」列：提供稳定学号后，即使学生转班、改名或全年级重名，也能精准串联历次成长轨迹。',
            '3. 缺考与空白：缺考科目请留空或填“缺考”，系统不会自动把空白当成 0 分。',
            '4. 学科列增减：可按实际考试科目自由增删列（支持语文、数学、英语、物理、化学、政治/道法、历史、地理、生物、体育等）。',
            '5. 一表多考总表：可将同一届历次考试分别放在同一个 Excel 的不同工作表（Sheet）中，并使用软件内「多考总表批量导入」一次增量建档。',
            '6. 正式导入前，请删除第 2～4 行示例数据并粘贴真实成绩。',
        ],
    ),
    'teachers': dict(
        filename='融侨学迹_任课教师模板.xlsx',
        sheet='教师基本信息',
        headers=['考试名称', '班级', '班主任', '语文', '数学', '英语', '物理', '化学', '政治', '历史'],
        samples=[
            ['初三定时练习（二）', '01', '张老师', '张老师', '李老师', '王老师', '赵老师', '陈老师', '周老师', '吴老师'],
            ['初三定时练习（二）', '02', '刘老师', '张老师', '孙老师', '王老师', '赵老师', '陈老师', '周老师', '郑老师'],
        ],
        widths=[22, 10, 11, 11, 11, 11, 11, 11, 11, 11],
        guide=[
            '融侨学迹 · 任课教师表填写说明',
            '1. 「考试名称」列可选：如果一张表记录多场考试的任课安排，请确保「考试名称」与已保存考试名称一致；如只导入单场考试，可删除该列。',
            '2. 同簿导入：也可直接把本工作表放进「多考总表」Excel 中，批量导入成绩时系统会自动识别「教师基本信息」页并按考试名自动关联。',
            '3. 同师多班对比：两位班级填相同教师姓名后，班情分析会自动生成该教师跨班双线达标对比。',
        ],
    ),
    'score-edits': dict(
        filename='融侨学迹_成绩更正模板.xlsx',
        sheet='成绩更正表',
        headers=['学号或姓名', '班级', '科目', '新分数'],
        samples=[['20280101', '01', '数学', 132], ['张三', '01', '英语', '缺考']],
        widths=[18, 10, 12, 12],
        guide=[
            '融侨学迹 · 成绩更正表填写说明',
            '1. 必填列：「学号或姓名」、「科目」、「新分数」；建议同时填写「班级」以防同名歧义。',
            '2. 匹配规则：优先按学号精确匹配；未填学号时按「班级 + 姓名」匹配。',
            '3. 缺考与 0 分：「新分数」填“缺考”或留空表示改为缺考（不计该科分）；填 0 表示真实 0 分。',
            '4. 导入后先展示影响预览，确认无误并填写原因后才正式写入修改记录。',
        ],
    ),
    'item-scores': dict(
        filename='融侨学迹_小题分导入模板.xlsx',
        sheet='小题分模板',
        headers=['学号', '姓名', '班级', '第1题(4分)', '第2题(4分)', '选择题汇总(30分)', '实验探究(12分)', '综合应用(18分)'],
        samples=[
            ['20270101', '张一', '01', 4, 4, 28, 10, 15],
            ['20270102', '李二', '01', 4, 0, 22, 7, 9],
            ['20270103', '王三', '01', 0, 4, 24, 9, 12],
        ],
        widths=[12, 10, 8, 13, 13, 17, 15, 15],
        guide=[
            '融侨学迹 · 小题分 / 板块分导入说明',
            '1. 题号或板块列名建议在括号中注明满分，如「第1题(4分)」「阅读理解(25分)」；也可以在表头下方新增一行「满分」填各题分值。',
            '2. 未提供满分的题目不会猜满分，仅计算均分；提供满分后自动计算得分率（难度）、高低分组区分度与累计失分讲评清单。',
            '3. 缺考或未作答留空即可，0 分请填 0。',
        ],
    ),
    'pe-scores': dict(
        filename='融侨学迹_体育补录模板.xlsx',
        sheet='体育补录模板',
        headers=['学号', '姓名', '班级', '体育'],
        samples=[['20270101', '张一', '01', 48], ['20270102', '李二', '01', 45.5], ['20270103', '王三', '01', 50]],
        widths=[14, 12, 10, 12],
        guide=None,
    ),
})


def build_import_template(kind: str) -> tuple[str, bytes]:
    """(filename, xlsx bytes) of a downloadable import template: sample sheet plus optional 填写说明."""
    spec = IMPORT_TEMPLATES[kind]
    wb = Workbook()
    ws = wb.active
    ws.title = spec['sheet']
    ws.append(spec['headers'])
    for sample in spec['samples']:
        ws.append(sample)
    style_header_row(ws[1])
    ws.row_dimensions[1].height = 28
    for row in ws.iter_rows(min_row=2, max_row=1 + len(spec['samples'])):
        for cell in row:
            cell.font = font()
            cell.alignment = Alignment(horizontal='center', vertical='center')
    for idx, width in enumerate(spec['widths'], 1):
        ws.column_dimensions[get_column_letter(idx)].width = width
    ws.freeze_panes = 'A2'
    if spec['guide']:
        guide = wb.create_sheet('填写说明')
        for line in spec['guide']:
            guide.append([line])
        guide['A1'].font = font('title', size=13, bold=True)
        for r_idx in range(2, len(spec['guide']) + 1):
            guide[f'A{r_idx}'].font = font()
        guide.column_dimensions['A'].width = 96
    return spec['filename'], workbook_bytes(wb)
