"""年级重点人头：按届别保存名单，表格/粘贴/单个添加，按学号或班级+姓名匹配本次考试，进入优生追踪。"""
from __future__ import annotations

import base64
import io
import unittest

import openpyxl

from tests.support import LiveServerTestCase
from tests.test_brief_vs_prev import _make_exam, _row


class KeyStudentParsingRules(unittest.TestCase):
    def test_paste_accepts_common_layouts(self):
        from workbook import parse_key_students_text
        items = parse_key_students_text('班级\t姓名\t学号\n01\t张三\t20280101\n2班 李四\n王五 03\n\n 04，赵六，重点关注')
        self.assertEqual([(x['class'], x['name'], x['student_no']) for x in items],
                         [('01', '张三', '20280101'), ('02', '李四', ''), ('03', '王五', ''), ('04', '赵六', '')])
        self.assertEqual(items[3]['note'], '重点关注')

    def test_table_rows_use_header_vocabulary(self):
        from workbook import parse_key_students_rows
        rows = [['届别重点人头名单'], ['序号', '班级', '学生姓名', '学号', '备注'], [1, '1班', '张三', 20280101, '冲A1'], [2, '', '', '', '']]
        items = parse_key_students_rows(rows)
        self.assertEqual(items, [{'class': '01', 'name': '张三', 'student_no': '20280101', 'note': '冲A1'}])
        with self.assertRaises(ValueError):
            parse_key_students_rows([['甲', '乙'], [1, 2]])

    def test_matching_prefers_student_no_then_class_name_then_unique_name(self):
        from students import match_key_students
        analysis = {'students': [
            {'id': 'student:20280101', 'class': '01', 'name': '张三', 'eligible': True},
            {'id': 'name:02:李四', 'class': '02', 'name': '李四', 'eligible': True},
            {'id': 'name:03:王五', 'class': '03', 'name': '王五', 'eligible': True},
            {'id': 'name:04:王五', 'class': '04', 'name': '王五', 'eligible': True},
        ]}
        entries = [
            {'id': 'a', 'class_name': '09', 'name': '错名', 'student_no': '20280101'},
            {'id': 'b', 'class_name': '02', 'name': '李四', 'student_no': ''},
            {'id': 'c', 'class_name': '', 'name': '李四', 'student_no': ''},
            {'id': 'd', 'class_name': '', 'name': '王五', 'student_no': ''},
            {'id': 'e', 'class_name': '05', 'name': '不存在', 'student_no': ''},
        ]
        got = {m['id']: (m['student_id'], m['how']) for m in match_key_students(entries, analysis)}
        self.assertEqual(got['a'], ('student:20280101', '学号'))
        self.assertEqual(got['b'], ('name:02:李四', '班级+姓名'))
        self.assertEqual(got['c'], ('name:02:李四', '全年级唯一姓名'))
        self.assertEqual(got['d'][0], None)   # two 王五 → ambiguous, never guessed
        self.assertEqual(got['e'][0], None)


def _exam(eid, name, date, scores):
    rows = [_row(i, '01' if i <= 10 else '02', f'生{i}', *s) for i, s in scores.items()]
    return {**_make_exam(name, date, rows), 'id': eid, 'grade': '初2028届'}


class KeyStudentServiceTests(LiveServerTestCase):
    def setUp(self):
        super().setUp()
        base = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 21)}
        self.call('/api/exams', dict(dataset=_exam('k1', '一', '2026-10-20', base)))
        now = dict(base)
        now[15] = (70, 70, 70)  # a weak student who slides further
        self.call('/api/exams', dict(dataset=_exam('k2', '二', '2026-11-20', now)))

    def test_add_paste_import_list_delete_and_backup(self):
        add = self.call('/api/key-students', dict(grade='初2028 届', items=[{'class': '02', 'name': '生15', 'note': '家长重点'}]))
        self.assertEqual(add['added'], 1)
        again = self.call('/api/key-students', dict(grade='初2028届', items=[{'class': '2', 'name': '生15'}]))
        self.assertEqual(again['added'], 0)  # duplicates are ignored
        pasted = self.call('/api/key-students', dict(grade='初2028届', text='01 生3\n02 查无此人'))
        self.assertEqual(pasted['added'], 2)
        wb = openpyxl.Workbook()
        wb.active.append(['班级', '姓名'])
        wb.active.append(['01', '生1'])
        buf = io.BytesIO()
        wb.save(buf)
        imported = self.call('/api/key-students/import', dict(grade='初2028届', filename='名单.xlsx',
                                                               content=base64.b64encode(buf.getvalue()).decode()))
        self.assertEqual(imported['added'], 1)
        listing = self.call('/api/key-students?grade=%E5%88%9D2028%E5%B1%8A')
        self.assertEqual(len(listing['items']), 4)
        self.assertEqual(sum(1 for x in listing['items'] if not x['matched']), 1)
        self.assertEqual(self.call('/api/backup')['key_students'][0]['grade'], '初2028届')
        gone = next(x['id'] for x in listing['items'] if not x['matched'])
        self.call('/api/key-students/delete', dict(grade='初2028届', ids=[gone]))
        self.assertEqual(len(self.call('/api/key-students?grade=%E5%88%9D2028%E5%B1%8A')['items']), 3)

    def test_key_students_enter_elite_tracking(self):
        self.call('/api/class-targets', dict(grade='初2028届', rank_line=4, rank_line2=6, classes={}))  # 20-student grade
        self.call('/api/key-students', dict(grade='初2028届', items=[{'class': '02', 'name': '生15'}, {'class': '01', 'name': '生1'}]))
        t = self.call('/api/class-brief', dict(exam_id='k2', **{'class': '02'}))['elite_tracking']
        extra = {r['name']: r for r in t['key_extra']}
        self.assertIn('生15', extra)                      # not an elite, still tracked
        self.assertTrue(extra['生15']['is_key'])
        self.assertTrue(extra['生15']['declined'])
        t1 = self.call('/api/class-brief', dict(exam_id='k2', **{'class': '01'}))['elite_tracking']
        self.assertTrue(next(r for r in t1['elites'] if r['name'] == '生1')['is_key'])
        self.assertEqual(t1['key_extra'], [])
