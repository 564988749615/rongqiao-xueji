"""API replay: run one fixed scenario of ~90 requests against two checkouts and diff the responses.

Behaviour-preserving refactors must produce identical normalized output (ids and timestamps are
normalized). Usage:
    python3 tests/api_replay.py                 # compare HEAD with the working tree
    python3 tests/api_replay.py --base main~3   # compare another ref
Exit status 0 when identical, 1 with a unified diff otherwise. Uses throwaway data directories only.
"""
from __future__ import annotations

import argparse
import base64
import difflib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = Path('样例') / '原始数据.xlsx'


def run_scenario(repo: Path, port: int) -> str:
    data = tempfile.mkdtemp(prefix='zx-replay-')
    proc = subprocess.Popen(
        [sys.executable, 'server.py', '--port', str(port), '--no-open'], cwd=repo,
        env=dict(os.environ, ZHIXU_DATA_DIR=data), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    base = f'http://127.0.0.1:{port}'
    for _ in range(50):
        try:
            urlopen(base + '/api/health', timeout=1)
            break
        except OSError:
            time.sleep(0.1)
    log = []

    def call(path, body=None, raw=False):
        req = Request(base + quote(path, safe='/?=&:'), headers={'Content-Type': 'application/json'},
                      data=json.dumps(body, ensure_ascii=False).encode() if body is not None else None)
        try:
            with urlopen(req, timeout=60) as r:
                val, status = r.read(), r.status
        except HTTPError as e:
            val, status = e.read(), e.code
        if raw:
            log.append([path, status, len(val) > 0])
            return val
        parsed = json.loads(val)
        log.append([path, status, parsed])
        return parsed

    def b64(text):
        return base64.b64encode(text.encode('utf-8')).decode()

    import openpyxl
    try:
        ex = call('/api/example')
        call('/api/exams', dict(dataset=ex))
        # Named copy of the sample so cross-exam identity features (flow, drops, growth) engage.
        named = json.loads(json.dumps(ex))
        named.pop('id', None)
        named.update(name='初三定时练习（二·实名）', date='2026-10-20')
        for i, row in enumerate(named['rows']):
            row.update(name=f'学生{i:04d}', id=f"name:{row['class']}:学生{i:04d}", identity_reliable=True)
        e1 = call('/api/exams', dict(dataset=named))
        ex = named
        # A second, deterministically perturbed sitting of the same cohort exercises timelines,
        # drop/breakthrough lists, baselines and growth on realistic volumes.
        ex2 = json.loads(json.dumps(ex))
        ex2.pop('id', None)
        ex2.update(name='初三定时练习（三）', date='2026-11-16')
        for i, row in enumerate(ex2['rows']):
            for j, sub in enumerate(ex2['subjects']):
                if isinstance(row['scores'].get(sub), (int, float)):
                    slump = 35 if i % 10 == 3 else 0
                    row['scores'][sub] = max(0, row['scores'][sub] + ((i * 7 + j * 13) % 23) - 11 - slump)
        e2 = call('/api/exams', dict(dataset=ex2))
        call('/api/class-brief', dict(exam_id=e2['id'], all_classes=True))
        call('/api/class-brief', dict(exam_id=e2['id'], **{'class': ex['classes'][0]}, compare_exam_id=e1['id'], high_ratio=0.25, main_ratio=0.5))
        call('/api/student-cards', dict(exam_id=e2['id'], **{'class': ex['classes'][1]}))
        call('/api/history', dict(grade=ex['grade'], exam_ids=[e1['id'], e2['id']]))
        call(f"/api/trends?grade={ex['grade']}")
        csv1 = '班级,学号,姓名,语文,数学,英语\n01,S1,甲,90,80,70\n01,S2,乙,60,85,75\n02,S3,丙,88,92,64\n02,S4,丁,0,50,40\n03,S5,戊,,77,66\n'
        csv2 = '班级,学号,姓名,语文,数学,英语\n01,S1,甲,95,82,71\n01,S2,乙,58,80,79\n02,S3,丙,85,95,60\n02,S4,丁,40,55,45\n03,S5,戊,70,70,70\n'
        d1 = call('/api/import', dict(filename='a.csv', content=b64(csv1), metadata=dict(name='初二上 期中', grade='初二', date='2026-09-01')))
        d2 = call('/api/import', dict(filename='b.csv', content=b64(csv2), metadata=dict(name='初二上 期末', grade='初二', date='2026-12-01')))
        call('/api/import', dict(filename='bad.xls', content=b64('x')))
        call('/api/import', dict(filename='a.csv', content=''))
        a = call('/api/exams', dict(dataset=d1)); b = call('/api/exams', dict(dataset=d2, edits=[{'row_id': 'student:S1', 'subject': '语文', 'value': 99}]))
        call('/api/exams'); call('/api/exams?archived=1')
        call('/api/analyze', dict(exam_id=a['id']))
        call('/api/analyze', dict(dataset=d1, rules={'cutoff_ratio': 0.4}))
        call(f"/api/exams/{a['id']}")
        call(f"/api/exams/{a['id']}/rules", dict(rules={**a['rules'], 'cutoff_ratio': 0.4}, apply_to_grade=True, save_as_default=True))
        call('/api/default-rules')
        call(f"/api/exams/{a['id']}/meta", dict(name='初二上 期中（修）', grade='初二', date='2026-09-02'))
        call(f"/api/exams/{a['id']}/meta", dict(name='八年级下 月考', grade='初二', date='2026-09-02', term=''))
        call('/api/teachers', dict(exam_id=a['id'], rows=[{'class': '1', 'homeroom': '张老师', 'subjects': {'语文': '李'}}]))
        call(f"/api/teachers?exam_id={a['id']}")
        n = call('/api/notes', dict(exam_id=a['id'], **{'class': '01'}, text='关注甲的语文'))
        call(f"/api/notes/{n['id']}/update", dict(text='关注甲的语文（更新）'))
        call(f"/api/notes?exam_id={a['id']}")
        call(f"/api/exams/{b['id']}/scores/preview", dict(edits=[{'row_id': 'student:S2', 'subject': '数学', 'value': 100}]))
        call(f"/api/exams/{b['id']}/scores/preview", dict(edits=[{'row_id': 'student:S2', 'subject': '数学', 'value': 999}]))
        call(f"/api/exams/{b['id']}/scores", dict(edits=[{'row_id': 'student:S2', 'subject': '数学', 'value': 100}], reason='复核'))
        call(f"/api/exams/{b['id']}/scores", dict(edits=[{'row_id': 'student:S2', 'subject': '数学', 'value': 100}], reason='复核'))
        hist = call(f"/api/exams/{b['id']}/scores/edits")
        first = hist['edits'][0]['id']
        call(f"/api/exams/{b['id']}/scores/preview", dict(revoke_edit_id=first))
        call(f"/api/exams/{b['id']}/scores/edits/{first}/revoke", {})
        call(f"/api/exams/{b['id']}/scores/edits/{first}/revoke", {})
        wb = openpyxl.Workbook(); ws = wb.active; ws.append(['学号或姓名', '班级', '科目', '新成绩']); ws.append(['S3', '', '英语', 61]); ws.append(['丁', '02', '语文', 41]); ws.append(['无此人', '', '语文', 1]); ws.append(['S1', '', '物理', 1])
        buf = io.BytesIO(); wb.save(buf)
        call(f"/api/exams/{b['id']}/scores/import", dict(filename='fix.xlsx', content=base64.b64encode(buf.getvalue()).decode(), reason='批量'))
        call(f"/api/exams/{b['id']}/publish", {})
        call(f"/api/exams/{b['id']}/scores", dict(edits=[{'row_id': 'student:S2', 'subject': '数学', 'value': 90}], reason='x'))
        call(f"/api/exams/{b['id']}/unlock", dict(reason=''))
        call(f"/api/exams/{b['id']}/unlock", dict(reason='更正'))
        pe = '学号,姓名,班级,体育\nS1,甲,01,45\nS2,乙,01,40\nS9,无,05,30\n'
        call(f"/api/exams/{b['id']}/merge-subject", dict(subject='体育', filename='pe.csv', content=b64(pe), preview_only=True))
        call(f"/api/exams/{b['id']}/merge-subject", dict(subject='体育', filename='pe.csv', content=b64(pe), include_in_total=False))
        call(f"/api/exams/{b['id']}/toggle-subject-total", dict(subject='体育', include=True))
        call(f"/api/exams/{b['id']}/toggle-subject-total", dict(subject='历史', include=True))
        items = '学号,姓名,班级,第1题(5),第2题(10)\nS1,甲,01,5,8\nS2,乙,01,3,10\nS3,丙,02,4,6\nS4,丁,02,1,2\nS5,戊,03,5,9\nS6,己,03,2,4\n'
        call(f"/api/exams/{b['id']}/item-analyses/import", dict(subject='数学', filename='items.csv', content=b64(items)))
        call(f"/api/exams/{b['id']}/item-analyses?subject=数学")
        call(f"/api/exams/{b['id']}/item-analyses/delete", dict(subject='数学'))
        call('/api/trends?grade=初二'); call('/api/school')
        call('/api/students/search?q=甲'); call('/api/students/search?q=甲&grade=初二'); call('/api/students/search?q=')
        call('/api/students/profile?grade=初二&student_id=student:S1'); call('/api/students/profile?name=丁&class=02'); call('/api/students/profile')
        call('/api/history', dict(grade='初二', exam_ids=[a['id'], b['id']]))
        call('/api/class-brief', dict(exam_id=b['id'], **{'class': '01'}))
        call('/api/class-brief', dict(exam_id=b['id'], all_classes=True, high_ratio=0.2, main_ratio=0.4))
        call('/api/student-cards', dict(exam_id=b['id'], **{'class': '01'}))
        call('/api/roster-check', dict(grade='初二', rows=d2['rows']))
        for t in ('scores', 'teachers', 'score-edits', 'item-scores', 'pe-scores'):
            call(f'/api/templates/{t}.xlsx', raw=True)
        call(f"/api/exams/{b['id']}/class-packages.zip", raw=True); call(f"/api/exams/{b['id']}/class-abc.xlsx?class=01", raw=True)
        call(f"/api/exams/{b['id']}/class-abc.zip", raw=True); call(f"/api/exams/{b['id']}/student-cards.zip", raw=True)
        an = call('/api/analyze', dict(exam_id=b['id']))
        call('/api/export/xlsx', dict(analysis=an), raw=True)
        tw = openpyxl.Workbook(); ws = tw.active; ws.title = '教师基本信息'; ws.append(['考试名称', '班级', '班主任', '语文']); ws.append(['初二上 期末', '01', '王', '赵']); ws.append(['不存在的考试', '02', '钱', '孙'])
        buf = io.BytesIO(); tw.save(buf)
        call('/api/teachers/import', dict(filename='t.xlsx', content=base64.b64encode(buf.getvalue()).decode(), grade='初二'))
        mw = openpyxl.Workbook(); w1 = mw.active; w1.title = '初二第一次月考 2026-10-08'
        for r in [['班级', '学号', '姓名', '语文', '数学'], ['01', 'S1', '甲', 80, 70], ['01', 'S2', '已', 60, 50]]: w1.append(r)
        w2 = mw.create_sheet('任课教师'); [w2.append(r) for r in [['考试名称', '班级', '班主任', '数学'], ['初二第一次月考 2026-10-08', '01', '周', '吴']]]
        buf = io.BytesIO(); mw.save(buf)
        insp = call('/api/workbook/inspect', dict(filename='m.xlsx', content=base64.b64encode(buf.getvalue()).decode(), grade='初二'))
        call('/api/exams/batch-import', dict(grade='初二', exams=[dict(dataset=x['dataset'], name=x['exam_name'], date=x['exam_date'] or '2026-10-08') for x in insp['score_sheets']], teacher_sheets=insp['teacher_sheets']))
        bk = json.loads(urlopen(base + '/api/backup').read())
        log.append(['backup-keys', sorted(bk.keys()), len(bk['exams']), len(bk['score_edits']), len(bk['notes']), len(bk['teachers'])])
        call('/api/restore', dict(backup=bk)); call('/api/restore', dict(backup=bk, mode='append_only')); call('/api/restore', dict(backup={'format': 'x'}))
        call(f"/api/notes/{n['id']}/delete", {})
        call(f"/api/exams/{a['id']}/delete", {}); call(f"/api/exams/{a['id']}/archive", {}); call('/api/exams?archived=1')
        call(f"/api/exams/{a['id']}/restore", {}); call(f"/api/exams/{a['id']}/archive", {}); call(f"/api/exams/{a['id']}/delete", {})
        call('/api/exams/nope/rules', {}); call('/api/nope'); call('/api/nope', {})
        call('/api/s3/config'); call('/api/s3/backups'); call('/api/s3/backup', {}); call('/api/default-rules', dict(reset=True))
        call('/api/health')
    finally:
        proc.terminate()
        proc.wait()
        shutil.rmtree(data, ignore_errors=True)

    text = json.dumps(log, ensure_ascii=False, sort_keys=True, indent=1)
    mapping = {}
    def norm(m):
        return mapping.setdefault(m.group(0), f'<ID{len(mapping)}>')
    text = re.sub(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32}', norm, text)
    text = re.sub(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[+-]\d{2}:\d{2}|Z)?', '<TS>', text)
    return text


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--base', default='HEAD', help='git ref to compare against (default HEAD)')
    args = parser.parse_args()
    base_dir = Path(tempfile.mkdtemp(prefix='zx-replay-base-'))
    subprocess.run(['git', 'worktree', 'add', '--detach', '-q', str(base_dir), args.base], cwd=ROOT, check=True)
    try:
        if (ROOT / SAMPLE).is_file():  # gitignored local sample: both sides must see the same input
            shutil.copy2(ROOT / SAMPLE, base_dir / SAMPLE)
        expected = run_scenario(base_dir, 8897)
        actual = run_scenario(ROOT, 8898)
    finally:
        subprocess.run(['git', 'worktree', 'remove', '--force', str(base_dir)], cwd=ROOT, check=False)
    if expected == actual:
        print(f'API replay identical to {args.base} ({expected.count(chr(10)) + 1} normalized lines).')
        return 0
    sys.stdout.writelines(difflib.unified_diff(
        expected.splitlines(True), actual.splitlines(True), fromfile=args.base, tofile='working tree', n=2,
    ))
    return 1


if __name__ == '__main__':
    sys.exit(main())
