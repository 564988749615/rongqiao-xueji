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


class EliteDeclineVerdictTests(LiveServerTestCase):
    def test_declined_flag_groups_and_counts(self):
        base = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 21)}
        self.call('/api/exams', dict(dataset=_exam('e1', '一', '2026-10-20', base)))
        now = dict(base)
        now[2], now[3] = (100 - 3, 100 - 3, 100 - 3), (100 - 2, 100 - 2, 100 - 2)  # 生2 slips one place, 生3 gains one
        self.call('/api/exams', dict(dataset=_exam('e2', '二', '2026-11-20', now)))
        t = self.call('/api/class-brief', dict(exam_id='e2', **{'class': '01'}))['elite_tracking']
        by_name = {r['name']: r for g in t['groups'] for r in g['students']}
        self.assertTrue(by_name['生2']['declined'])
        self.assertEqual(by_name['生2']['change_text'], '退步1名')
        self.assertFalse(by_name['生3']['declined'])
        self.assertEqual(by_name['生3']['change_text'], '进步1名')
        self.assertFalse(by_name['生1']['declined'])
        self.assertEqual(by_name['生1']['change_text'], '持平')
        self.assertEqual([g['label'] for g in t['groups']], ['A1', 'A2'])
        for g in t['groups']:
            self.assertEqual(g['declined'] + g['held'] + g['new_in'], len(g['students']))
            self.assertTrue(all(r['curr_level'] == g['label'] for r in g['students']))
        self.assertEqual(t['summary']['declined'], sum(g['declined'] for g in t['groups']))

    def test_tier_drop_counts_as_decline_even_without_rank_loss(self):
        from class_brief import _elite_change
        self.assertEqual(_elite_change('A1', 'A2', 0, ['A1', 'A2'], {'A1': 0, 'A2': 1}), (True, '降档 A1→A2'))
        self.assertEqual(_elite_change('A1', 'A2', -5, ['A1', 'A2'], {'A1': 0, 'A2': 1}), (True, '降档 A1→A2，退步5名'))
        self.assertEqual(_elite_change('B1', 'A2', 30, ['A1', 'A2'], {'A1': 0, 'A2': 1, 'B1': 2}), (False, '新进（B1→A2），进步30名'))
        self.assertEqual(_elite_change(None, 'A1', None, ['A1', 'A2'], {'A1': 0}), (None, '无上次成绩'))


class LeaderViewTests(LiveServerTestCase):
    """Leader questions: more or fewer elites? which subject drags them? whom to talk to?"""

    def setUp(self):
        super().setUp()
        base = {i: (100 - i, 100 - i, 100 - i) for i in range(1, 21)}
        self.call('/api/exams', dict(dataset=_exam('e1', '一', '2026-10-20', base)))
        now = dict(base)
        now[1] = (100, 20, 100)          # top student fails 数学 → out of A, 数学 the culprit
        now[2] = (99, 85, 99)            # still elite (5th) but 数学 below the 30% line
        now[20] = (99, 99, 99)           # newcomer
        self.call('/api/exams', dict(dataset=_exam('e2', '二', '2026-11-20', now)))
        self.t = self.call('/api/class-brief', dict(exam_id='e2', **{'class': '01'}))['elite_tracking']

    def test_subject_gaps_point_at_the_dragging_subject(self):
        gaps = self.t['subject_gaps']
        math = next(g for g in gaps if g['subject'] == '数学')
        self.assertIn('生2', math['names'])
        self.assertTrue(all(g['off_line'] == len(g['names']) for g in gaps))
        counts = [g['off_line'] for g in gaps]
        self.assertEqual(counts, sorted(counts, reverse=True))
        self.assertTrue(all(g['off_line'] or g['first_weak'] for g in gaps))

    def test_focus_and_stable_partition_the_page(self):
        focus = [r['name'] for r in self.t['focus']]
        stable = [r['name'] for r in self.t['stable']]
        self.assertEqual(focus[0], '生1')                       # dropped students come first
        self.assertTrue(set(focus).isdisjoint(stable))
        listed = {r['name'] for r in self.t['elites']} | {r['name'] for r in self.t['dropped']}
        self.assertEqual(set(focus) | set(stable), listed)
        self.assertIn('生20', stable)
        thr = self.t['talk_threshold']
        for r in self.t['focus']:
            if r['curr_level'] in ('A1', 'A2'):
                self.assertTrue(r['declined'])
                self.assertTrue(r['change_text'].startswith('降档') or -r['rank_change'] >= thr)
        small = [r for r in self.t['stable'] if r['declined']]
        self.assertTrue(all(0 < -r['rank_change'] < thr for r in small if not r['change_text'].startswith('降档')))

    def test_headline_answers_more_or_fewer(self):
        h = self.t['headline']
        self.assertIn('优生', h)
        self.assertIn('掉出 1 人', h)
        self.assertIn('拖后腿学科', h)
        share = self.t['share']
        self.assertEqual(share['expected_pct'], 30)
        self.assertEqual(share['count'], len(self.t['elites']))
