"""优生追踪：本次总分 A1/A2 学生 + 本次掉出 A1/A2 的上次优生，含名次进退与薄弱学科档位走势。"""
from __future__ import annotations

from tests.support import LiveServerTestCase
from tests.test_brief_vs_prev import _make_exam, _row


def _exam(eid, name, date, totals_by_idx):
    # 20 students in class 01; total = 3 × base score so ranks follow `totals_by_idx`.
    rows = []
    for idx, (yw, sx, yy) in totals_by_idx.items():
        rows.append(_row(idx, '01', f'生{idx}', yw, sx, yy))
    return {**_make_exam(name, date, rows), 'id': eid}


class EliteTrackingTests(LiveServerTestCase):
    def setUp(self):
        super().setUp()
        base = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 21)}  # 生1 best … 生20 worst
        self.call('/api/exams', dict(dataset=_exam('e1', '一', '2026-09-20', base)))
        self.call('/api/exams', dict(dataset=_exam('e2', '二', '2026-10-20', base)))
        now = dict(base)
        now[1] = (100, 20, 100)   # former top student collapses in 数学 → out of A
        now[20] = (99, 99, 99)    # bottom student jumps into A1
        self.call('/api/exams', dict(dataset=_exam('e3', '三', '2026-11-20', now)))
        self.tracking = self.call('/api/class-brief', dict(exam_id='e3', **{'class': '01'}))['elite_tracking']

    def test_members_are_current_a_tiers_plus_dropped(self):
        t = self.tracking
        self.assertTrue(t['available'])
        self.assertEqual([x['label'] for x in t['tiers']], ['A1', 'A2'])
        names = [x['name'] for x in t['elites']]
        self.assertIn('生20', names)
        self.assertNotIn('生1', names)
        self.assertEqual([x['name'] for x in t['dropped']], ['生1'])
        ranks = [x['curr_rank'] for x in t['elites']]
        self.assertEqual(ranks, sorted(ranks))
        self.assertTrue(all(x['curr_level'] in ('A1', 'A2') for x in t['elites']))

    def test_status_progress_and_weak_subject_trend(self):
        t = self.tracking
        newcomer = next(x for x in t['elites'] if x['name'] == '生20')
        self.assertEqual(newcomer['status'], '新进优生')
        self.assertGreater(newcomer['rank_change'], 0)  # positive = 进步
        dropped = t['dropped'][0]
        self.assertTrue(dropped['status'].startswith('掉出优生'))
        self.assertLess(dropped['rank_change'], 0)
        weak = dropped['weak'][0]
        self.assertEqual(weak['subject'], '数学')
        self.assertEqual([p['exam'] for p in weak['trend']], ['一', '二', '三'])
        self.assertEqual(weak['trend'][0]['level'], 'A1')
        self.assertNotEqual(weak['trend'][-1]['level'], 'A1')
        self.assertEqual(t['summary']['dropped'], 1)
        self.assertEqual(t['summary']['new_in'], 1)

    def test_single_exam_has_no_comparison(self):
        rows = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 11)}
        self.call('/api/exams', dict(dataset={**_exam('x1', '单', '2026-11-20', rows), 'grade': '初2030届'}))
        t = self.call('/api/class-brief', dict(exam_id='x1', **{'class': '01'}))['elite_tracking']
        self.assertTrue(t['available'])
        self.assertEqual(t['dropped'], [])
        self.assertTrue(all(x['prev_level'] is None and x['status'] == '本次优生' for x in t['elites']))
