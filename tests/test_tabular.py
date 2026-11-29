"""Contract tests for the canonical spreadsheet reader shared by every import path."""
import io
import sys
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import openpyxl

import tabular


def xlsx_bytes(rows, title='Sheet1', extra_sheets=()):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = title
    for row in rows:
        ws.append(row)
    for name, sheet_rows in extra_sheets:
        other = wb.create_sheet(name)
        for row in sheet_rows:
            other.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


class DecodeCsvTests(unittest.TestCase):
    def test_utf8_bom_and_gb18030_are_equivalent(self):
        text = '班级,姓名,语文\n01,测试甲,90\n'
        self.assertEqual(tabular.decode_csv(text.encode('utf-8-sig')), tabular.decode_csv(text.encode('gb18030')))
        self.assertEqual(tabular.decode_csv(text.encode('utf-8'))[1], ['01', '测试甲', '90'])

    def test_tab_and_semicolon_delimiters_are_sniffed(self):
        self.assertEqual(tabular.decode_csv('班级\t语文\n01\t90\n'.encode())[1], ['01', '90'])
        self.assertEqual(tabular.decode_csv('班级;语文\n01;90\n'.encode())[1], ['01', '90'])

    def test_undecodable_bytes_raise_value_error(self):
        with self.assertRaisesRegex(ValueError, 'CSV 编码无法识别'):
            tabular.decode_csv(b'\xff\xfe\x00\xd8\x00')


class ReadRowsTests(unittest.TestCase):
    def test_xlsx_reads_active_sheet_values(self):
        rows = tabular.read_rows(xlsx_bytes([['学号', '分数'], ['001', 95.5]]), 'a.xlsx')
        self.assertEqual(rows, [['学号', '分数'], ['001', 95.5]])

    def test_csv_and_xlsx_dispatch_by_suffix_case_insensitively(self):
        self.assertEqual(tabular.read_rows('a,b\n1,2\n'.encode(), 'X.CSV')[0], ['a', 'b'])

    def test_empty_and_unsupported_files_raise_labelled_errors(self):
        with self.assertRaisesRegex(ValueError, '^小题分文件为空'):
            tabular.read_rows(b'', 'a.xlsx', label='小题分')
        with self.assertRaisesRegex(ValueError, '^更正表支持 .xlsx'):
            tabular.read_rows(b'data', 'a.xls', label='更正表')

    def test_non_zip_without_password_is_reported_as_encrypted(self):
        with self.assertRaisesRegex(ValueError, '可能已加密'):
            tabular.read_rows(b'not-a-zip', 'a.xlsx')

    def test_columns_are_capped(self):
        wide = [[f'c{i}' for i in range(tabular.MAX_COLUMNS + 10)]]
        rows = tabular.read_rows(xlsx_bytes(wide), 'wide.xlsx')
        self.assertEqual(len(rows[0]), tabular.MAX_COLUMNS)

    def test_zip_bomb_guard(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('huge.xml', b'0' * (tabular.MAX_UNZIPPED_BYTES + 1))
        with self.assertRaisesRegex(ValueError, '超过100MB'):
            tabular.read_rows(buf.getvalue(), 'bomb.xlsx')


class OpenXlsxTests(unittest.TestCase):
    def test_all_sheets_available_and_rows_can_be_limited(self):
        content = xlsx_bytes([[1], [2], [3]], extra_sheets=[('第二页', [['x']])])
        with tabular.open_xlsx(content) as wb:
            self.assertEqual([s.title for s in wb.worksheets], ['Sheet1', '第二页'])
            self.assertEqual(tabular.sheet_rows(wb.worksheets[0], max_row=2), [[1], [2]])


if __name__ == '__main__':
    unittest.main()
