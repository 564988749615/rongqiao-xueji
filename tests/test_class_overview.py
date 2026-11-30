"""领导一页纸：前N名/A1 人数与班级目标、总分等级人数变化、各科 A 档升降与对优生的贡献、4 门薄弱学科。"""
from __future__ import annotations

from tests.support import LiveServerTestCase
from tests.test_brief_vs_prev import _make_exam, _row


def _exam(eid, name, date, scores):
    rows = [_row(i, '01' if i % 2 else '02', f'生{i}', *s) for i, s in scores.items()]
    return {**_make_exam(name, date, rows), 'id': eid, 'grade': '初2028届'}


class ClassOverviewTests(LiveServerTestCase):
    def setUp(self):
        super().setUp()
        base = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 21)}  # 01班 = odd 生, 02班 = even 生
        self.call('/api/exams', dict(dataset=_exam('o1', '一', '2026-10-20', base)))
        now = dict(base)
        now[1] = (100, 85, 100)  # 01班 top student stays elite overall, but 数学 falls out of the A tier
        self.call('/api/exams', dict(dataset=_exam('o2', '二', '2026-11-20', now)))

    def overview(self, cls='01'):
        return self.call('/api/class-brief', dict(exam_id='o2', **{'class': cls}))['elite_tracking']['overview']

    def test_targets_round_trip_and_comparison(self):
        self.assertIsNone(self.overview()['targets']['top']['target'])
        self.call('/api/class-targets', dict(grade='初2028 届', rank_line=5, classes={'01': {'top': 4, 'a1': 2}, '2': {'top': 1}}))
        saved = self.call('/api/class-targets?grade=%E5%88%9D2028%E5%B1%8A')
        self.assertEqual(saved['rank_line'], 5)
        self.assertEqual(saved['classes']['02'], {'top': 1, 'a1': None})
        t = self.overview()['targets']
        self.assertEqual(t['rank_line'], 5)
        self.assertEqual((t['top']['prev'], t['top']['target']), (3, 4))  # 生1/3/5 were in the top 5
        self.assertLessEqual(t['top']['curr'], 3)
        self.assertEqual(t['top']['vs_target'], t['top']['curr'] - 4)
        self.assertEqual(t['a1']['target'], 2)
        with self.assertRaises(Exception):
            self.call('/api/class-targets', dict(grade='初2028届', rank_line=0, classes={}))

    def test_tier_counts_cover_the_class(self):
        o = self.overview()
        counts = [x for x in o['tier_counts'] if not x.get('combined')]
        self.assertEqual(sum(x['count'] for x in counts), 10)
        self.assertEqual(sum(x['prev'] for x in counts), 10)
        combined = next(x for x in o['tier_counts'] if x.get('combined'))
        self.assertEqual(combined['label'], 'A1+A2')

    def test_subject_contribution_shows_the_dragging_subject(self):
        rows = {r['subject']: r for r in self.overview()['subjects']}
        for r in rows.values():
            self.assertLessEqual(r['conc'], r['elite_n'])
            self.assertEqual(r['a_delta'], (r['a1'] + r['a2']) - (r['prev_a1'] + r['prev_a2']))
        self.assertLess(rows['数学']['contribution'], rows['语文']['contribution'])
        self.assertEqual(self.overview()['subjects'][0]['subject'], '数学')  # biggest A-tier loss first

    def test_rows_carry_four_weak_subjects_with_level_score_rank(self):
        t = self.call('/api/class-brief', dict(exam_id='o2', **{'class': '01'}))['elite_tracking']
        r = t['elites'][0]
        self.assertEqual(len(r['weak']), 3)  # every subject of this 3-subject exam (up to 4)
        for w in r['weak']:
            self.assertIn(w['level'], ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'))
            self.assertIsNotNone(w['score'])
            self.assertIsNotNone(w['rank'])
