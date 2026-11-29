"""Canonical reader for uploaded spreadsheet files (.xlsx / .xlsm / .csv).

Every import path (scores, multi-exam workbooks, teachers, score corrections, single-subject
supplements, item scores) reads files through this module, so decryption, zip-bomb guards,
external-link safety, column caps and CSV encoding detection behave identically everywhere.
Callers receive plain rows of cell values and own all header/field interpretation.
"""
from __future__ import annotations

from contextlib import contextmanager
import csv
import io
from pathlib import Path
from typing import Any, Iterator
import zipfile

import openpyxl

XLSX_SUFFIXES = ('.xlsx', '.xlsm')
CSV_SUFFIX = '.csv'
MAX_COLUMNS = 256
MAX_UNZIPPED_BYTES = 100 * 1024 * 1024
CSV_ENCODINGS = ('utf-8-sig', 'gb18030')

Rows = list[list[Any]]


def suffix(filename: str) -> str:
    return Path(str(filename or '')).suffix.lower()


def is_supported(filename: str) -> bool:
    return suffix(filename) in XLSX_SUFFIXES or suffix(filename) == CSV_SUFFIX


def decode_csv(content: bytes) -> Rows:
    """Decode CSV bytes (UTF-8 with/without BOM, or GB18030) and sniff `,` / tab / `;` delimiters."""
    for encoding in CSV_ENCODINGS:
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError('CSV 编码无法识别，请另存为 UTF-8 编码或 Excel (.xlsx) 后重试。')
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=',\t;')
    except csv.Error:
        dialect = csv.excel
    return list(csv.reader(io.StringIO(text), dialect=dialect))


def _decrypt(content: bytes, password: str | None) -> bytes:
    if content.startswith(b'PK'):
        return content
    if not password:
        raise ValueError(
            '文件可能已加密或不是有效的 .xlsx。请提供密码，或在 Excel 中另存为未加密的 .xlsx 后导入。\n'
            '排查建议：1) 若表格有打开密码，请展开「文件有密码？」填写后重试；'
            '2) 若为 WPS/钉钉导出的加密表，先用 Excel 打开再「另存为 → Excel 工作簿 (.xlsx)」；'
            '3) 确认文件不是手动改后缀名的 .xls 或 .csv。'
        )
    try:
        import msoffcrypto
    except ImportError as exc:
        raise ValueError('当前环境未安装加密读取组件，请先运行安装依赖，或另存为未加密的 .xlsx。') from exc
    try:
        decrypted = io.BytesIO()
        office = msoffcrypto.OfficeFile(io.BytesIO(content))
        office.load_key(password=password, verify_password=True)
        office.decrypt(decrypted)
        return decrypted.getvalue()
    except Exception as exc:
        raise ValueError('未能解密文件，请核对密码与文件格式。') from exc


def _guard_unzipped_size(content: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            expanded = sum(item.file_size for item in archive.infolist())
    except Exception as exc:
        raise ValueError('无法读取工作簿，请确认文件是完整的 .xlsx 文件。') from exc
    if expanded > MAX_UNZIPPED_BYTES:
        raise ValueError('工作簿展开后超过100MB，请仅保留需要导入的工作表后重试。')


@contextmanager
def open_xlsx(content: bytes, password: str | None = None) -> Iterator[Any]:
    """Yield a read-only, values-only openpyxl workbook; always closed on exit."""
    content = _decrypt(content, password)
    _guard_unzipped_size(content)
    try:
        workbook = openpyxl.load_workbook(io.BytesIO(content), data_only=True, read_only=True, keep_links=False)
    except Exception as exc:
        raise ValueError('无法读取工作簿，请确认文件是完整的 .xlsx 文件。') from exc
    try:
        yield workbook
    finally:
        workbook.close()


def sheet_rows(sheet, *, max_row: int | None = None) -> Rows:
    """Materialize a worksheet (optionally only the first `max_row` rows), capped at MAX_COLUMNS."""
    max_col = min(sheet.max_column or MAX_COLUMNS, MAX_COLUMNS)
    return [list(row) for row in sheet.iter_rows(min_row=1, max_row=max_row, max_col=max_col, values_only=True)]


def read_rows(content: bytes, filename: str, *, password: str | None = None, label: str = '') -> Rows:
    """Read a single-table file: the CSV itself, or the active worksheet of an .xlsx/.xlsm."""
    if not isinstance(content, bytes) or not content:
        raise ValueError(f'{label}文件为空，请重新选择文件。')
    ext = suffix(filename)
    if ext == CSV_SUFFIX:
        return decode_csv(content)
    if ext in XLSX_SUFFIXES:
        with open_xlsx(content, password) as workbook:
            return sheet_rows(workbook.active)
    raise ValueError(f'{label}支持 .xlsx、.xlsm 和 .csv 格式。旧版 .xls 请先在 Excel 中另存为 .xlsx。')
