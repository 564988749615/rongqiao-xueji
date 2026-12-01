"""领导一页纸：前N1/前N2 人数与班级目标、名次段人数变化、各科学科A档升降与对优生的贡献、4 门薄弱学科。"""
from __future__ import annotations

from tests.support import LiveServerTestCase
from tests.test_brief_vs_prev import _make_exam, _row


def _exam(eid, name, date, scores):
    rows = [_row(i, '01' if i % 2 else '02', f'生{i}', *s) for i, s in scores.items()]
    return {**_make_exam(name, date, rows), 'id': eid, 'grade': '初2028届'}


class ClassOverviewTests(LiveServerTestCase):
    def setUp(self):
        super().setUp()
        self.call('/api/class-targets', dict(grade='初2028届', rank_line=4, rank_line2=6, classes={}))
        base = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 21)}  # 01班 = odd 生, 02班 = even 生
        self.call('/api/exams', dict(dataset=_exam('o1', '一', '2026-10-20', base)))
        now = dict(base)
        now[1] = (100, 85, 100)  # 01班 top student stays elite overall, but 数学 falls out of the A tier
        self.call('/api/exams', dict(dataset=_exam('o2', '二', '2026-11-20', now)))

    def overview(self, cls='01'):
        return self.call('/api/class-brief', dict(exam_id='o2', **{'class': cls}))['elite_tracking']['overview']

    def test_targets_round_trip_and_comparison(self):
        self.assertIsNone(self.overview()['targets']['top']['target'])
        self.call('/api/class-targets', dict(grade='初2028 届', rank_line=5, rank_line2=10, classes={'01': {'top': 4, 'top2': 6}, '2': {'top': 1}}))
        saved = self.call('/api/class-targets?grade=%E5%88%9D2028%E5%B1%8A')
        self.assertEqual((saved['rank_line'], saved['rank_line2']), (5, 10))
        self.assertEqual(saved['classes']['02'], {'top': 1, 'top2': None})
        t = self.overview()['targets']
        self.assertEqual((t['rank_line'], t['rank_line2']), (5, 10))
        self.assertEqual((t['top']['prev'], t['top']['target']), (3, 4))  # 生1/3/5 were in the top 5
        self.assertLessEqual(t['top']['curr'], 3)
        self.assertEqual(t['top']['vs_target'], t['top']['curr'] - 4)
        self.assertEqual((t['top2']['prev'], t['top2']['target']), (5, 6))  # 生1/3/5/7/9 were in the top 10
        with self.assertRaises(Exception):
            self.call('/api/class-targets', dict(grade='初2028届', rank_line=0, rank_line2=10, classes={}))
        with self.assertRaises(Exception):  # the second line must lie below the first
            self.call('/api/class-targets', dict(grade='初2028届', rank_line=10, rank_line2=10, classes={}))

    def test_tier_counts_cover_the_class(self):
        o = self.overview()
        counts = [x for x in o['tier_counts'] if not x.get('combined')]
        self.assertEqual(sum(x['count'] for x in counts), 10)
        self.assertEqual(sum(x['prev'] for x in counts), 10)
        combined = next(x for x in o['tier_counts'] if x.get('combined'))
        self.assertEqual(combined['label'], 'A1+A2')
        self.assertEqual([x['label'] for x in o['tier_counts']], ['A1', 'A2', 'A1+A2', 'A档外'])
        self.assertEqual([x['range'] for x in o['tier_counts']], ['前4', '5–6', '前6', '6名后'])
        self.assertEqual(combined['count'], sum(x['count'] for x in counts[:2]))

    def test_subject_rows_count_a_tiers_and_elite_concentration(self):
        rows = {r['subject']: r for r in self.overview()['subjects']}
        for r in rows.values():
            self.assertLessEqual(r['conc'], r['elite_n'])
            self.assertEqual(r['a_delta'], (r['a1'] + r['a2']) - (r['prev_a1'] + r['prev_a2']))
            self.assertNotIn('contribution', r)
        self.assertLess(rows['数学']['conc'], rows['语文']['conc'])  # 生1 is an elite whose 数学 left the A tier
        self.assertEqual(self.overview()['subjects'][0]['subject'], '数学')  # biggest A-tier loss first

    def test_score_line_subject_counts_by_score(self):
        # 英语 judged like 体育: at or above 95 points, not by its A tiers. 01班 = 生1 (100), 生3 (97), 生5 (95).
        self.call('/api/class-targets', dict(grade='初2028届', rank_line=4, rank_line2=6, score_lines={'英语': 95}, classes={}))
        o = self.overview()
        self.assertEqual(o['targets']['score_lines'], {'英语': 95})
        en = next(r for r in o['subjects'] if r['subject'] == '英语')
        self.assertEqual((en['score_line'], en['a1'], en['a2'], en['prev_a1']), (95, 3, None, 3))
        self.assertEqual(en['a_delta'], 0)
        elites = [r for r in self.call('/api/class-brief', dict(exam_id='o2', **{'class': '01'}))['elite_tracking']['elites']]
        self.assertEqual(en['conc'], sum(1 for r in elites if r['name'] in ('生1', '生3', '生5')))
        self.assertTrue(all('英语' not in r['off_line'] for r in elites if r['name'] in ('生1', '生3', '生5')))

    def test_default_lines_are_160_320_and_pe_49(self):
        saved = self.call('/api/class-targets?grade=%E5%88%9D2099%E5%B1%8A')
        self.assertEqual((saved['rank_line'], saved['rank_line2'], saved['score_lines']), (160, 320, {'体育': 49}))
        self.call('/api/class-targets', dict(grade='初2099届', rank_line=160, rank_line2=320, score_lines={'体育': ''}, classes={}))
        self.assertEqual(self.call('/api/class-targets?grade=%E5%88%9D2099%E5%B1%8A')['score_lines'], {})  # blank = back to A tiers

    def test_rows_carry_four_weak_subjects_with_level_score_rank(self):
        t = self.call('/api/class-brief', dict(exam_id='o2', **{'class': '01'}))['elite_tracking']
        r = t['elites'][0]
        self.assertEqual(len(r['weak']), 3)  # every subject of this 3-subject exam (up to 4)
        for w in r['weak']:
            self.assertIn(w['level'], ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'))
            self.assertIsNotNone(w['score'])
            self.assertIsNotNone(w['rank'])
