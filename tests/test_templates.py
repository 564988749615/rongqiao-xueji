"""Every downloadable import template must be accepted by the importer it documents."""
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import openpyxl

import exporter
from item_analysis import parse_item_scores_file
from workbook import (
    parse_key_students_file,
    parse_score_edits_file,
    parse_subject_supplement_file,
    parse_teachers_workbook,
    parse_workbook,
)


def template(kind):
    filename, content = exporter.build_import_template(kind)
    return filename, content


class TemplateRoundTripTests(unittest.TestCase):
    def test_registry_covers_every_kind(self):
        self.assertEqual(sorted(exporter.IMPORT_TEMPLATES), ['item-scores', 'key-students', 'pe-scores', 'score-edits', 'scores', 'teachers'])

    def test_scores_template_parses(self):
        name, content = template('scores')
        ds = parse_workbook(content, name, {'name': '模板', 'grade': '初三', 'date': '2026-10-19'})
        self.assertEqual(len(ds['rows']), 3)
        self.assertEqual(ds['subjects'], ['语文', '数学', '英语', '物理', '化学', '政治', '历史'])
        self.assertEqual(ds['mapping']['identity'], '稳定学号')

    def test_teachers_template_parses(self):
        name, content = template('teachers')
        parsed = parse_teachers_workbook(content, name)
        self.assertTrue(parsed['has_exam_name'])
        self.assertEqual(len(parsed['rows']), 2)
        self.assertEqual(parsed['rows'][0]['homeroom'], '张老师')

    def test_score_edits_template_parses(self):
        name, content = template('score-edits')
        rows = parse_score_edits_file(content, name)
        self.assertEqual([(r['identifier'], r['subject']) for r in rows], [('20280101', '数学'), ('张三', '英语')])

    def test_key_students_template_parses(self):
        name, content = template('key-students')
        items = parse_key_students_file(content, name)
        self.assertEqual([(x['class'], x['name'], x['student_no'], x['note']) for x in items],
                         [('01', '示例同学甲', '20280101', '冲A1'), ('02', '示例同学乙', '', '家长重点关注')])

    def test_item_scores_template_parses_with_full_marks(self):
        name, content = template('item-scores')
        parsed = parse_item_scores_file(name, content, subject='数学')
        self.assertEqual(len(parsed['items']), 5)
        self.assertTrue(all(item.get('full_mark') for item in parsed['items']))

    def test_pe_template_matches_students(self):
        name, content = template('pe-scores')
        dataset = {
            'subjects': ['语文'],
            'rows': [
                {'id': f'student:2027010{i}', 'name': n, 'class': '01', 'scores': {'语文': 90}}
                for i, n in ((1, '张一'), (2, '李二'), (3, '王三'))
            ],
        }
        parsed = parse_subject_supplement_file(content, name, dataset, subject='体育')
        self.assertEqual(parsed['matched_count'], 3)

    def test_templates_share_header_style(self):
        fills = set()
        for kind in exporter.IMPORT_TEMPLATES:
            ws = openpyxl.load_workbook(io.BytesIO(template(kind)[1])).active
            fills.add(ws['A1'].fill.fgColor.rgb[-6:])
        self.assertEqual(fills, {exporter.COLORS['header_fill']})


if __name__ == '__main__':
    unittest.main()


class HeaderVocabularyTests(unittest.TestCase):
    """Parsers share workbook's class/name vocabulary and header normalization."""

    def test_item_scores_accept_every_canonical_class_header(self):
        content = '教学班,姓名,第1题(5分)\n01,甲,5\n01,乙,3\n'.encode('utf-8')
        parsed = parse_item_scores_file('items.csv', content, subject='数学')
        self.assertEqual(len(parsed['students']), 2)

    def test_correction_headers_are_normalized(self):
        content = ' 学号 , 班级（必填） ,科目,新分数\n001,01,数学,90\n'.encode('utf-8')
        rows = parse_score_edits_file(content, 'fix.csv')
        self.assertEqual((rows[0]['identifier'], rows[0]['class_raw'], rows[0]['subject']), ('001', '01', '数学'))


class SubjectStrengthTests(unittest.TestCase):
    """The score-free strength label has one source (distribution.subject_strength) used by both card renderers."""

    def test_thresholds(self):
        from distribution import subject_strength
        cases = [(None, None), (100, '明显优势'), (80, '明显优势'), (79.9, '稳健良好'), (55, '稳健良好'),
                 (54.9, '中段可提'), (35, '中段可提'), (34.9, '优先夯基'), (-5, '优先夯基'), (130, '明显优势')]
        for pr, label in cases:
            result = subject_strength(pr)
            self.assertEqual(result and result['label'], label, pr)

    def test_renderers_do_not_rederive_thresholds(self):
        root = Path(__file__).resolve().parents[1]
        for path in (root / 'web' / 'leader-cards.js', root / 'distribution.py'):
            text = path.read_text(encoding='utf-8')
            self.assertEqual(text.count('明显优势'), 1 if path.suffix == '.py' else 0, path.name)
