"""Tests for cohort/term hierarchy (初xx届 -> 初一上..初三下) and standalone PE/subject supplement merge."""
from __future__ import annotations

import base64
import io
import json
import unittest

import openpyxl

from tests.support import LiveServerTestCase


class CohortTermAndSubjectMergeTests(LiveServerTestCase):
    def test_term_inference_meta_update_and_pe_merge_toggle(self):
        # 1. Create an exam under 初2028届 with name "初三上半期" -> auto-infers term "初三上"
        ds = {
            'id': 'exam-term-1',
            'name': '初三上半期',
            'grade': '初2028届',
            'date': '2026-11-20',
            'filename': '初三上半期.xlsx',
            'imported_at': '2026-11-20T08:00:00Z',
            'subjects': ['语文', '数学', '英语', '物理', '化学'],
            'classes': ['01'],
            'rows': [
                {'id': 'id:202801', 'source_row': 2, 'class': '01', 'name': '张一', 'scores': {'语文': 120, '数学': 130, '英语': 125, '物理': 85, '化学': 75}, 'identity_reliable': True},
                {'id': 'id:202802', 'source_row': 3, 'class': '01', 'name': '李二', 'scores': {'语文': 115, '数学': 125, '英语': 120, '物理': 80, '化学': 70}, 'identity_reliable': True},
                {'id': 'id:202803', 'source_row': 4, 'class': '01', 'name': '王三', 'scores': {'语文': 110, '数学': 120, '英语': 115, '物理': 75, '化学': 65}, 'identity_reliable': True},
            ],
            'warnings': [],
            'mapping': {},
        }
        status, raw, _ = self.request('/api/exams', {'dataset': ds})
        self.assertEqual(status, 200)
        summary = json.loads(raw)
        self.assertEqual(summary['grade'], '初2028届')
        self.assertEqual(summary['term'], '初三上')

        # 2. Update term explicitly via /meta
        status, raw, _ = self.request('/api/exams/exam-term-1/meta', {
            'name': '初三定时练习一', 'grade': '初2028届', 'term': '初三下', 'date': '2026-11-21',
        })
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw)['term'], '初三下')

        # 3. Download PE template and build a standalone PE Excel file
        status, tpl_bytes, _ = self.request('/api/templates/pe-scores.xlsx')
        self.assertEqual(status, 200)
        self.assertTrue(len(tpl_bytes) > 1000)

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.append(['班级', '姓名', '体育'])
        ws.append(['01', '张一', 48])
        ws.append(['01', '李二', 50])
        ws.append(['01', '王三', 45])
        buf = io.BytesIO()
        wb.save(buf)
        b64 = base64.b64encode(buf.getvalue()).decode('ascii')

        # 4. Preview PE merge (non-mutating)
        status, raw, _ = self.request('/api/exams/exam-term-1/merge-subject', {
            'subject': '体育', 'filename': 'pe.xlsx', 'content': b64, 'include_in_total': True, 'preview_only': True,
        })
        self.assertEqual(status, 200)
        prev = json.loads(raw)
        self.assertEqual(prev['matched_count'], 3)
        self.assertEqual(prev['unmatched_count'], 0)

        # 5. Commit PE merge with include_in_total=True -> total includes PE!
        status, raw, _ = self.request('/api/exams/exam-term-1/merge-subject', {
            'subject': '体育', 'filename': 'pe.xlsx', 'content': b64, 'include_in_total': True, 'preview_only': False,
        })
        self.assertEqual(status, 200)
        merged = json.loads(raw)
        self.assertTrue(merged['included_in_total'])
        ana_with_pe = json.loads(self.request('/api/analyze', {'exam_id': 'exam-term-1'})[1])
        self.assertIn('体育', ana_with_pe['subjects'])
        self.assertIn('体育', ana_with_pe['rules']['total_subjects'])
        s1_with = next(s for s in ana_with_pe['students'] if s['name'] == '张一')
        self.assertEqual(s1_with['total'], 120 + 130 + 125 + 85 + 75 + 48)

        # 6. One-click toggle PE out of total -> total excludes PE while keeping PE column!
        status, raw, _ = self.request('/api/exams/exam-term-1/toggle-subject-total', {'subject': '体育', 'include': False})
        self.assertEqual(status, 200)
        ana_no_pe = json.loads(self.request('/api/analyze', {'exam_id': 'exam-term-1'})[1])
        self.assertIn('体育', ana_no_pe['subjects'])
        self.assertNotIn('体育', ana_no_pe['rules']['total_subjects'])
        s1_no = next(s for s in ana_no_pe['students'] if s['name'] == '张一')
        self.assertEqual(s1_no['total'], 120 + 130 + 125 + 85 + 75)


if __name__ == '__main__':
    unittest.main()


class CohortLabelAndTermDerivationRules(unittest.TestCase):
    """Cohort labels have one canonical spelling; the term follows from cohort + date unless the user chose one."""

    def test_normalize_grade(self):
        from workbook import normalize_grade
        for raw in ('初2028届', '初2028 届', ' 初 2028届 ', '初28届', '2028届', '初２０２８届'):
            self.assertEqual(normalize_grade(raw), '初2028届', raw)
        self.assertEqual(normalize_grade('初三'), '初三')  # not a cohort label: only whitespace is removed

    def test_term_from_cohort_boundaries(self):
        from workbook import term_from_cohort
        cases = {
            ('初2028届', '2025-09-01'): '初一上', ('初2028届', '2026-01-31'): '初一上',
            ('初2028届', '2026-02-01'): '初一下', ('初2028届', '2026-08-31'): '初一下',
            ('初2028届', '2026-11-24'): '初二上', ('初2027届', '2026-11-29'): '初三上',
            ('初2027届', '2027-06-15'): '初三下',
            ('初2027届', '2027-09-01'): '', ('初2028届', '2025-08-31'): '', ('初三', '2026-01-01'): '', ('初2028届', ''): '',
        }
        for (grade, date), term in cases.items():
            self.assertEqual(term_from_cohort(grade, date), term, (grade, date))

    def test_conflict_only_when_both_sides_known(self):
        from workbook import term_conflict
        self.assertIn('初一上', term_conflict('初三下', '初2029届', '2026-10-29'))
        self.assertEqual(term_conflict('初一上', '初2029届', '2026-10-29'), '')
        self.assertEqual(term_conflict('', '初2029届', '2026-10-29'), '')
        self.assertEqual(term_conflict('初三下', '初三', '2026-10-29'), '')


class CohortLabelServiceTests(LiveServerTestCase):
    def _save(self, name, grade, date, term=None):
        csv = '班级,学号,姓名,语文\n01,001,甲,90\n01,002,乙,80\n'
        ds = self.call('/api/import', dict(filename='a.csv', content=base64.b64encode(csv.encode()).decode(),
                                           metadata=dict(name=name, grade=grade, date=date)))
        if term is not None:
            ds['term'] = term
        return self.call('/api/exams', dict(dataset=ds))['id']

    def test_spelling_variants_share_one_cohort_and_term_is_derived(self):
        a = self._save('定时练习一', '初2027 届', '2026-10-20')
        b = self._save('定时练习二', '初2027届', '2026-11-20')
        exams = {x['id']: x for x in self.call('/api/exams')['exams']}
        self.assertEqual({exams[a]['grade'], exams[b]['grade']}, {'初2027届'})
        self.assertEqual(exams[a]['term'], '初三上')  # no term in the name: cohort + date decide
        trends = self.call('/api/trends?grade=' + '%E5%88%9D2027%20%E5%B1%8A')  # '初2027 届' finds the same cohort
        self.assertEqual([x['id'] for x in trends['exams']], [a, b])

    def test_user_term_kept_but_contradiction_flagged(self):
        eid = self._save('定时练习三', '初2029届', '2026-10-29', term='初三下')
        exam = next(x for x in self.call('/api/exams')['exams'] if x['id'] == eid)
        self.assertEqual(exam['term'], '初三下')
        self.assertIn('应为初一上', exam['term_conflict'])
        fixed = self.call(f'/api/exams/{eid}/meta', dict(name='定时练习三', grade='初2027届', date='2026-10-29', term=''))
        self.assertEqual((fixed['term'], fixed['term_conflict']), ('初三上', ''))

    def test_legacy_rows_are_migrated_once(self):
        import store
        eid = self._save('初一下期末', '初2028届', '2026-06-30')
        with store.db() as conn:
            conn.execute("UPDATE exams SET grade='初2028 届' WHERE id=?", (eid,))  # simulate a pre-normalisation row
        store.init_db()
        self.assertEqual(next(x for x in self.call('/api/exams')['exams'] if x['id'] == eid)['grade'], '初2028届')
