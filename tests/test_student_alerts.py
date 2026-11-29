"""ADR-027: one student decline-alert rule set shared by the class brief and the multi-exam history."""
from __future__ import annotations

import unittest

import student_alerts
from tests.support import LiveServerTestCase
from tests.test_brief_vs_prev import _make_exam, _row


def _snap(rank, level='B1', high=False, main=False, bottom=False):
    return {'rank': rank, 'level': level, 'in_high': high, 'in_main': main, 'in_bottom20': bottom}


class AlertRuleTests(unittest.TestCase):
    TIERS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

    def _eval(self, prev, curr, streak=(0, 0), thr=50):
        return student_alerts.evaluate(prev, curr, streak, tiers=self.TIERS, shift_threshold=thr,
                                       high_label='20%', main_label='40%')

    def test_focus_signals(self):
        self.assertEqual(self._eval(_snap(10, 'A1', True, True), _snap(15, 'A1', False, True))['level'], 'high')
        self.assertEqual(self._eval(_snap(100, 'A2'), _snap(200, 'B2'))['level'], 'high')  # 2 tiers + 100 places
        self.assertEqual(self._eval(_snap(100), _snap(150))['level'], 'high')
        self.assertEqual(self._eval(_snap(100), _snap(110), streak=(3, 30))['level'], 'high')

    def test_watch_signals_and_quiet_students(self):
        self.assertEqual(self._eval(_snap(100, 'B1'), _snap(110, 'B2'))['level'], 'warn')
        self.assertEqual(self._eval(_snap(100), _snap(125))['level'], 'warn')
        self.assertEqual(self._eval(_snap(100), _snap(110), streak=(2, 20))['level'], 'warn')
        self.assertEqual(self._eval(_snap(700), _snap(710, bottom=True))['reasons'], ['新跌入后20%'])
        self.assertIsNone(self._eval(_snap(100), _snap(110)))
        self.assertIsNone(self._eval(_snap(100), _snap(60)))

    def test_focus_list_is_capped_per_class(self):
        items = [{'class': '01' if i < 12 else '02', 'level': 'high', 'crossed_high': False, 'crossed_main': False,
                  'rank_drop': 60 + i, 'curr_rank': 100 + i} for i in range(14)]
        out = student_alerts.rank_and_cap(items, 8)
        self.assertEqual(sum(1 for x in out if x['class'] == '01' and x['level'] == 'high'), 8)
        self.assertEqual(sum(1 for x in out if x['class'] == '02' and x['level'] == 'high'), 2)
        kept = [x['rank_drop'] for x in out if x['class'] == '01' and x['level'] == 'high']
        self.assertEqual(kept, sorted(kept, reverse=True))  # the most serious keep the 重点 slots
        self.assertTrue(all(x.get('capped') for x in out if x['class'] == '01' and x['level'] == 'warn'))
        self.assertEqual({x['level_label'] for x in out}, {'重点', '关注'})


class SameListInBothViewsTests(LiveServerTestCase):
    def test_class_brief_and_history_agree(self):
        rows1 = [_row(i, '01' if i % 2 else '02', f'生{i}', 40 + i, 40 + i, 40 + i) for i in range(1, 61)]
        # Second exam: reverse the order of the top half so many students fall, some by a lot.
        rows2 = [_row(i, '01' if i % 2 else '02', f'生{i}', (100 - i) if i <= 30 else 40 + i,
                      (100 - i) if i <= 30 else 40 + i, 40 + i) for i in range(1, 61)]
        e1 = self.call('/api/exams', dict(dataset={**_make_exam('一', '2026-10-01', rows1), 'id': 'ds-e1'}))['id']
        e2 = self.call('/api/exams', dict(dataset={**_make_exam('二', '2026-11-01', rows2), 'id': 'ds-e2'}))['id']
        self.call(f'/api/exams/{e2}/rules', dict(rules={'shift_threshold': 10, 'warn_focus_max': 5}))
        self.call(f'/api/exams/{e1}/rules', dict(rules={'shift_threshold': 10, 'warn_focus_max': 5}))
        briefs = self.call('/api/class-brief', dict(exam_id=e2, all_classes=True))['briefs']
        from_brief = {(x['id'], x['level']) for b in briefs for x in b['student_warnings']['items']}
        history = self.call('/api/history', dict(grade='初三', exam_ids=[e1, e2]))
        from_history = {(x['id'], x['level']) for x in history['alerts']}
        self.assertTrue(from_brief)
        self.assertEqual(from_brief, from_history)
        for b in briefs:
            self.assertLessEqual(b['student_warnings']['high_count'], 5)

    def test_rule_range_is_validated(self):
        e1 = self.call('/api/exams', dict(dataset={**_make_exam('一', '2026-10-01', [_row(1, '01', '甲', 1, 2, 3)]), 'id': 'ds-e1'}))['id']
        for bad in (4, 11, '8', True):
            code, _ = self.post_error(f'/api/exams/{e1}/rules', dict(rules={'warn_focus_max': bad}))
            self.assertEqual(code, 400, bad)
