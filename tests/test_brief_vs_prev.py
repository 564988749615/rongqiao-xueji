"""Tests for class-brief vs-previous-exam verdict, subject deltas, queue deltas, and tiered student warnings."""
from __future__ import annotations

import unittest

from tests.support import LiveServerTestCase


def _make_exam(name: str, date: str, rows: list[dict]) -> dict:
    classes = sorted({r['class'] for r in rows})
    return {
        'id': f'ds-{name}',
        'name': name,
        'grade': '初三',
        'date': date,
        'filename': f'{name}.xlsx',
        'imported_at': f'{date}T08:00:00Z',
        'subjects': ['语文', '数学', '英语'],
        'classes': classes,
        'rows': rows,
        'warnings': [],
        'mapping': {},
    }


def _row(idx: int, cls: str, name: str, yw: float, sx: float, yy: float) -> dict:
    return {
        'id': f'S{idx:03d}',
        'source_row': idx + 1,
        'class': cls,
        'name': name,
        'scores': {'语文': yw, '数学': sx, '英语': yy},
        'identity_reliable': True,
    }


class BriefVsPrevAndWarningsTests(LiveServerTestCase):
    def test_single_exam_marks_vs_prev_and_warnings_unavailable(self):
        rows = [
            _row(1, '01', '张一', 110, 110, 110),
            _row(2, '01', '李二', 100, 100, 100),
            _row(3, '02', '王三', 95, 95, 95),
            _row(4, '02', '赵四', 85, 85, 85),
        ]
        res = self.call('/api/exams', {'dataset': _make_exam('初三一模', '2026-09-10', rows)})
        brief = self.call('/api/class-brief', {'exam_id': res['id'], 'class': '01'})
        self.assertFalse(brief['vs_prev']['available'])
        self.assertIn('1 场', brief['vs_prev']['reason'])
        self.assertFalse(brief['student_warnings']['available'])
        self.assertEqual(brief['student_warnings']['total'], 0)

    def test_multi_exam_verdict_subject_deltas_queue_and_tiered_warnings(self):
        # 3 classes × 10 students = 30 students across 3 exams (shift_threshold tuned to 6 via exam rules so small synthetic grade triggers clearly)
        def build_rows(c1_shift: list[tuple[int, int, int]], c2_shift: list[tuple[int, int, int]]):
            rows = []
            idx = 1
            for i in range(10):
                dy, dm, de = c1_shift[i]
                base = 115 - i * 4
                rows.append(_row(idx, '01', f'一班生{i+1:02d}', base + dy, base + dm, base + de))
                idx += 1
            for i in range(10):
                dy, dm, de = c2_shift[i]
                base = 110 - i * 4
                rows.append(_row(idx, '02', f'二班生{i+1:02d}', base + dy, base + dm, base + de))
                idx += 1
            for i in range(10):
                base = 108 - i * 4
                rows.append(_row(idx, '03', f'三班生{i+1:02d}', base, base, base))
                idx += 1
            return rows

        # Exam 1: 01班 strong, 02班 mid
        e1_rows = build_rows([(4, 4, 4)] * 10, [(-2, -2, -2)] * 10)
        # Exam 2: 01班 still strong, 一班生01/05 dip enough to drop in rank (so Exam 1→2→3 is 2 consecutive drops)
        e2_c1 = [(4, 4, 4)] * 10
        e2_c1[0] = (-6, -8, -6)
        e2_c1[4] = (-5, -6, -5)
        e2_rows = build_rows(e2_c1, [(-2, -2, -2)] * 10)
        # Exam 3: 01班 drops sharply (especially 数学 -25), 02班 surges (+12 across subjects)
        e3_c1 = [(-4, -22, -4)] * 10
        e3_c1[0] = (-15, -40, -15)  # top student falls out of top 20% + consecutive drop -> RED high warning
        e3_c1[4] = (-10, -30, -10)  # consecutive drop -> RED high warning
        e3_c1[7] = (-8, -28, -8)    # newly enters bottom 20% -> warning
        e3_c2 = [(12, 14, 12)] * 10
        e3_rows = build_rows(e3_c1, e3_c2)

        rules = {'shift_threshold': 6, 'high_ratio': 0.2, 'main_ratio': 0.4}
        id1 = self.call('/api/exams', {'dataset': _make_exam('九上月考一', '2026-09-20', e1_rows), 'rules': rules})['id']
        id2 = self.call('/api/exams', {'dataset': _make_exam('九上期中', '2026-10-20', e2_rows), 'rules': rules})['id']
        id3 = self.call('/api/exams', {'dataset': _make_exam('九上月考二', '2026-11-20', e3_rows), 'rules': rules})['id']

        # 01班 vs previous (期中): should clearly show downward verdict & red warnings
        b1 = self.call('/api/class-brief', {'exam_id': id3, 'class': '01'})
        vs1 = b1['vs_prev']
        self.assertTrue(vs1['available'])
        self.assertEqual(vs1['compare_exam']['id'], id2)
        self.assertTrue(vs1['is_immediate_prev'])
        self.assertIn(vs1['verdict']['code'], ('strong_down', 'down'))
        self.assertEqual(vs1['verdict']['tone'], 'alert' if vs1['verdict']['code'] == 'strong_down' else 'warn')
        self.assertLess(vs1['mean']['delta_mean_diff'], 0)
        self.assertLess(vs1['mean']['class_rank_gain'], 0)
        self.assertIn('数学', [s['subject'] for s in vs1['falling_subjects']])
        self.assertEqual(vs1['queue_deltas']['01']['trend'], 'down')
        self.assertEqual(vs1['queue_deltas']['02']['trend'], 'up')

        # Subject diagnosis enriched with delta_prev_mean_diff
        math_diag = next(s for s in b1['subject_diagnosis'] if s['subject'] == '数学')
        self.assertIsNotNone(math_diag['delta_prev_mean_diff'])
        self.assertLess(math_diag['delta_prev_mean_diff'], -10)

        # Total-score six-tier breakdown (A1 18% / A2 30% / B1 55% / B2 80% / C1 90% / C2 100%)
        tt1 = b1['total_tiers']
        self.assertTrue(tt1['has_prev'])
        self.assertEqual([(r['level'], r['cum_pct']) for r in tt1['rows']], [
            ('A1', 18.0), ('A2', 30.0), ('B1', 55.0), ('B2', 80.0), ('C1', 90.0), ('C2', 100.0)
        ])
        self.assertEqual(tt1['rows'][-1]['cum_count'], 10)
        self.assertEqual(tt1['rows'][-1]['cum_rate'], 100.0)
        self.assertTrue(tt1['rows'][4]['is_tail'] and tt1['rows'][5]['is_tail'])
        self.assertFalse(tt1['rows'][0]['is_tail'])
        self.assertIsNotNone(tt1['rows'][0]['cutoff'])
        self.assertLess(tt1['rows'][1]['delta_cum_count'], 0)

        # Tiered student warnings
        w1 = b1['student_warnings']
        self.assertTrue(w1['available'])
        self.assertLess(w1['thresholds']['moderate_drop'], w1['thresholds']['severe_drop'])
        self.assertGreaterEqual(w1['high_count'], 2)
        self.assertGreaterEqual(w1['total'], 3)
        # Red warnings sorted before yellow
        levels = [x['level'] for x in w1['items']]
        self.assertEqual(levels, sorted(levels, key=lambda lv: 0 if lv == 'high' else 1))
        top_stu = next(x for x in w1['items'] if x['name'] == '一班生01')
        self.assertEqual(top_stu['level'], 'high')
        self.assertIsNotNone(top_stu['prev_level'])
        self.assertIsNotNone(top_stu['curr_level'])
        self.assertGreater(top_stu['level_drop'], 0)
        self.assertTrue(any('掉出' in r or '降档' in r or '退步' in r for r in top_stu['reasons']))
        self.assertTrue(any('连续' in r for r in top_stu['reasons']))
        self.assertEqual(top_stu['drop_subjects'][0]['subject'], '数学')
        self.assertTrue(top_stu['action_hint'])

        # Talking points open with clear verdict and mention student warnings
        tps = b1['headline']['talking_points']
        self.assertTrue(tps[0].startswith('较上次定调：'))
        self.assertTrue(any(tp.startswith('学生预警：') for tp in tps))

        # 02班 vs previous: should clearly show upward verdict and 0 warnings
        b2 = self.call('/api/class-brief', {'exam_id': id3, 'class': '02'})
        self.assertIn(b2['vs_prev']['verdict']['code'], ('strong_up', 'up'))
        self.assertEqual(b2['vs_prev']['verdict']['tone'], 'good')
        self.assertEqual(b2['student_warnings']['total'], 0)

        # Explicit compare_exam_id switches comparison baseline to Exam 1
        b1_vs_e1 = self.call('/api/class-brief', {'exam_id': id3, 'class': '01', 'compare_exam_id': id1})
        self.assertEqual(b1_vs_e1['vs_prev']['compare_exam']['id'], id1)
        self.assertFalse(b1_vs_e1['vs_prev']['is_immediate_prev'])
        self.assertEqual(b1_vs_e1['student_warnings']['compare_exam']['id'], id1)

        # Elite-cohort erosion (previous top 20% / top 40% broadly declining classes)
        ee_brief = b1['vs_prev']['elite_erosion']
        self.assertTrue(ee_brief['available'])
        self.assertGreaterEqual(ee_brief['high_alert_count'], 1)
        self.assertEqual(ee_brief['alert_classes'][0]['class'], '01')
        self.assertEqual(ee_brief['by_class']['01']['alert_level'], 'high')
        self.assertEqual(ee_brief['by_class']['01']['main']['declined_rate'], 100.0)
        self.assertLess(ee_brief['by_class']['01']['main']['avg_rank_change'], 0)
        self.assertEqual(b1['vs_prev']['queue_deltas']['01']['elite_alert'], 'high')
        self.assertNotEqual(ee_brief['by_class']['02']['alert_level'], 'high')

        # Also exposed in /api/school grade_brief for the Grade Decision Cockpit
        school = self.call('/api/school')
        g9 = next(g for g in school['grades'] if g['grade'] == '初三')
        ee_school = g9['grade_brief']['elite_erosion']
        self.assertTrue(ee_school['available'])
        self.assertEqual(ee_school['alert_classes'][0]['class'], '01')
        self.assertIn('数学', [s['subject'] for s in ee_school['alert_classes'][0]['top_drop_subjects']])


if __name__ == '__main__':
    unittest.main()


class ScopeChangeNoticeTests(LiveServerTestCase):
    """Rank deltas across exams with different populations are flagged once, in brief.meta.scope_change."""

    def _save(self, name, date, classes):
        rows = [_row(i, cls, f'生{i}', 60 + (i * 7) % 40, 50 + (i * 11) % 50, 55 + (i * 13) % 45)
                for i, cls in enumerate(c for c in classes for _ in range(10))]
        return self.call('/api/exams', dict(dataset=_make_exam(name, date, rows)))['id']

    def test_removed_classes_produce_one_notice(self):
        self._save('练习一', '2026-10-01', ['01', '02', '03'])
        eid = self._save('练习二', '2026-11-01', ['01', '02'])
        meta = self.call('/api/class-brief', dict(exam_id=eid, **{'class': '01'}))['meta']
        sc = meta['scope_change']
        self.assertEqual((sc['prev_participants'], sc['curr_participants'], sc['removed_classes']), (30, 20, ['03']))
        self.assertIn('少了 03 班', sc['message'])

    def test_same_population_has_no_notice(self):
        self._save('练习一', '2026-10-01', ['01', '02'])
        eid = self._save('练习二', '2026-11-01', ['01', '02'])
        self.assertIsNone(self.call('/api/class-brief', dict(exam_id=eid, **{'class': '01'}))['meta']['scope_change'])
