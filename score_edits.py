"""Score corrections (成绩更正): an append-only, revocable overlay on the immutable raw dataset.

Raw datasets are never rewritten by corrections. The effective scores of an exam are
`raw dataset + active edits in creation order`; every write bumps the exam's data_version.
This module owns overlay, validation, impact preview, correction-file matching and the
record / revoke / unlock audit trail.
"""
from __future__ import annotations

from types import MappingProxyType
from collections import OrderedDict
from decimal import Decimal, InvalidOperation
import json
import math
import sqlite3
import uuid

from engine import analyze
import store
from workbook import normalize_class

MAX_EDITS_PER_REQUEST = 500


def empty_preview() -> dict:
    """Preview payload when a correction file matched no student (a fresh dict each call)."""
    return {
        'students': [],
        'cutoffs': {},
        'classes': [],
        'summary': {'edited_cells': 0, 'students_rank_changed': 0, 'students_grade_changed': 0, 'cutoffs_changed': 0},
        'warnings': [],
    }


def effective_dataset(
    conn: sqlite3.Connection,
    exam_row,
    *,
    extra_edits: list[dict] | None = None,
    exclude_edit_id: str | None = None,
) -> dict:
    """Overlay active score_edits (plus optional pending ones) onto a fresh copy of the raw dataset."""
    dataset = json.loads(exam_row['dataset'])
    rows_by_id = {r['id']: r for r in dataset.get('rows') or []}
    valid_subjects = set(dataset.get('subjects') or [])
    pending = [(e['row_id'], e['subject'], e['value']) for e in extra_edits or []]
    applied = [
        (er['row_id'], er['subject'], er['new_value'])
        for er in store.active_edit_rows(conn, exam_row['id'])
        if er['id'] != exclude_edit_id
    ]
    for row_id, subject, value in applied + pending:
        stu = rows_by_id.get(row_id)
        if stu is not None and subject in valid_subjects:
            stu['scores'][subject] = value
    return dataset


def active_edits_map(conn: sqlite3.Connection, exam_id: str) -> dict[str, dict]:
    """Latest active edit per cell keyed by 'row_id||subject' (UI markers on edited cells)."""
    return {
        f"{r['row_id']}||{r['subject']}": {
            k: r[k] for k in ('id', 'row_id', 'source_row', 'subject', 'old_value', 'new_value', 'reason', 'created_at')
        }
        for r in store.active_edit_rows(conn, exam_id)
    }


def edit_history(conn: sqlite3.Connection, exam_row) -> list[dict]:
    """All edits (including revoked and unlock audits), newest first, with student labels."""
    stu_map = {r['id']: r for r in json.loads(exam_row['dataset']).get('rows') or []}
    edits = []
    for er in store.edit_history_rows(conn, exam_row['id']):
        stu = stu_map.get(er['row_id']) or {}
        edits.append({
            'id': er['id'],
            'exam_id': er['exam_id'],
            'row_id': er['row_id'],
            'source_row': er['source_row'],
            'name': stu.get('name') or (f"第{er['source_row']}行" if er['source_row'] else er['row_id']),
            'class': stu.get('class') or '',
            'subject': er['subject'],
            'old_value': er['old_value'],
            'new_value': er['new_value'],
            'reason': er['reason'],
            'editor': er['editor'],
            'batch_id': er['batch_id'],
            'created_at': er['created_at'],
            'revoked_at': er['revoked_at'],
        })
    return edits


def _revocable_edit(conn: sqlite3.Connection, exam_id: str, edit_id: str):
    er = store.get_edit(conn, edit_id, exam_id)
    if er is None:
        raise ValueError('找不到这条修改记录。')
    if er['revoked_at'] is not None:
        raise ValueError('这条修改记录已经被撤销。')
    if er['subject'] == store.UNLOCK_SUBJECT:
        raise ValueError('解锁审计记录不支持撤销。')
    return er


_LOCK_WORDING = MappingProxyType({'save': ('修改成绩', '更正成绩'), 'revoke': ('撤销修改', '撤销更正')})


def ensure_editable(exam_row, action: str) -> None:
    """Archived or published exams are read-only for corrections; `action` is 'save' or 'revoke'."""
    blocked, needed = _LOCK_WORDING[action]
    if exam_row['archived']:
        raise ValueError(f'该考试已归档，无法{blocked}。请先恢复后再操作。')
    if str(exam_row['published_at'] or '').strip():
        raise ValueError(f'本场考试已发布，如需{needed}请先解锁。')


def validate_score_value(value, subject: str, full_marks: dict) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError(f'「{subject}」成绩必须为数字或留空（缺考）。')
    if isinstance(value, str):
        text = value.strip()
        if not text or text in {'缺考', '缺', '-', '—', 'null', 'None'}:
            return None
        try:
            dec = Decimal(text)
        except InvalidOperation:
            raise ValueError(f'「{subject}」成绩格式不正确，请输入数字或留空表示缺考。')
    elif isinstance(value, (int, float)):
        if not math.isfinite(float(value)):
            raise ValueError(f'「{subject}」成绩不是有效数字。')
        dec = Decimal(str(value))
    else:
        raise ValueError(f'「{subject}」成绩必须为数字或留空（缺考）。')

    if dec < 0:
        raise ValueError(f'「{subject}」成绩不能小于 0。')
    # Check at most 1 decimal place
    if dec.as_tuple().exponent < -1 and (dec * 10) != int(dec * 10):
        raise ValueError(f'「{subject}」成绩最多保留 1 位小数。')
    num_val = float(dec)
    max_mark = full_marks.get(subject)
    if max_mark is not None:
        if num_val > float(max_mark):
            raise ValueError(f'「{subject}」成绩 {num_val:g} 超过所设满分 {max_mark:g}。')
    elif num_val > 1000:
        raise ValueError(f'「{subject}」成绩 {num_val:g} 超过上限 1000 分。')
    return num_val


def validate_edit_items(raw_edits, eff_ds: dict, rules: dict) -> list[dict]:
    if not isinstance(raw_edits, list) or not raw_edits:
        raise ValueError('请至少提供一条成绩修改。')
    if len(raw_edits) > MAX_EDITS_PER_REQUEST:
        raise ValueError('单次最多修改 500 条成绩记录。')
    subjects = set(eff_ds.get('subjects') or [])
    rows_by_id = {r['id']: r for r in eff_ds.get('rows') or []}
    full_marks = (rules or {}).get('full_marks') or {}
    deduped: OrderedDict[tuple[str, str], dict] = OrderedDict()
    for item in raw_edits:
        if not isinstance(item, dict):
            raise ValueError('成绩修改项格式不正确。')
        row_id = str(item.get('row_id') or '').strip()
        subject = str(item.get('subject') or '').strip()
        if not row_id or row_id not in rows_by_id:
            raise ValueError(f'找不到对应的学生记录（{row_id or "空"}）。')
        if not subject or subject not in subjects:
            raise ValueError(f'科目「{subject or "空"}」在当前考试中不存在。')
        val = validate_score_value(item.get('value'), subject, full_marks)
        stu = rows_by_id[row_id]
        deduped[(row_id, subject)] = {
            'row_id': row_id,
            'source_row': stu.get('source_row'),
            'subject': subject,
            'value': val,
            'old_value': stu['scores'].get(subject),
        }
    return list(deduped.values())


def values_equal(a, b) -> bool:
    if a is None and b is None:
        return True
    if a is None or b is None:
        return False
    return abs(float(a) - float(b)) < 1e-9


def preview(
    conn: sqlite3.Connection,
    exam_row,
    raw_edits: list[dict] | None = None,
    *,
    revoke_edit_id: str | None = None,
) -> dict:
    """Compute non-mutating before/after impact diff of pending score edits or a single revoke."""
    rules = json.loads(exam_row['rules'])
    before_ds = effective_dataset(conn, exam_row)
    edited_row_ids: set[str] = set()
    edited_subjects: set[str] = set()
    edited_cells = 0

    if revoke_edit_id:
        er = _revocable_edit(conn, exam_row['id'], revoke_edit_id)
        edited_row_ids.add(er['row_id'])
        edited_subjects.add(er['subject'])
        edited_cells = 1
        after_ds = effective_dataset(conn, exam_row, exclude_edit_id=revoke_edit_id)
    else:
        cleaned = validate_edit_items(raw_edits, before_ds, rules)
        for item in cleaned:
            edited_row_ids.add(item['row_id'])
            edited_subjects.add(item['subject'])
        edited_cells = len(cleaned)
        after_ds = effective_dataset(conn, exam_row, extra_edits=cleaned)

    before_ana = analyze(before_ds, rules, include_tables=False)
    after_ana = analyze(after_ds, rules, include_tables=False)

    before_stu = {s['id']: s for s in before_ana['students']}
    after_stu = {s['id']: s for s in after_ana['students']}
    students_diff = []
    rank_changed_cnt = 0
    grade_changed_cnt = 0

    for sid, ast in after_stu.items():
        bst = before_stu.get(sid)
        if bst is None:
            continue
        diff: dict[str, list] = {}
        is_edited = sid in edited_row_ids
        for sub in edited_subjects:
            old_sc = bst['scores'].get(sub)
            new_sc = ast['scores'].get(sub)
            if not values_equal(old_sc, new_sc):
                diff[f'scores.{sub}'] = [old_sc, new_sc]
        for field in ('total', 'rank', 'class_rank', 'eligible'):
            if bst.get(field) != ast.get(field):
                diff[field] = [bst.get(field), ast.get(field)]
        if bst.get('grades', {}).get('总分') != ast.get('grades', {}).get('总分'):
            diff['grades.总分'] = [bst.get('grades', {}).get('总分'), ast.get('grades', {}).get('总分')]
        if bst.get('levels', {}).get('总分') != ast.get('levels', {}).get('总分'):
            diff['levels.总分'] = [bst.get('levels', {}).get('总分'), ast.get('levels', {}).get('总分')]
        for sub in edited_subjects:
            if bst.get('grades', {}).get(sub) != ast.get('grades', {}).get(sub):
                diff[f'grades.{sub}'] = [bst.get('grades', {}).get(sub), ast.get('grades', {}).get(sub)]
            if bst.get('levels', {}).get(sub) != ast.get('levels', {}).get(sub):
                diff[f'levels.{sub}'] = [bst.get('levels', {}).get(sub), ast.get('levels', {}).get(sub)]
        if diff or is_edited:
            if 'rank' in diff:
                rank_changed_cnt += 1
            if any(k.startswith('grades.') or k.startswith('levels.') for k in diff):
                grade_changed_cnt += 1
            students_diff.append({
                'row_id': sid,
                'name': ast['name'],
                'class': ast['class'],
                'edited': is_edited,
                'diff': diff,
            })

    students_diff.sort(key=lambda x: (not x['edited'], not any(k.startswith('grades.') or k.startswith('levels.') for k in x['diff']), x['class'], x['name']))

    cutoffs_diff: dict[str, list] = {}
    cutoffs_changed = 0
    for key in ('总分', *after_ana['subjects']):
        old_c = (before_ana['cutoffs'].get(key) or {}).get('score')
        new_c = (after_ana['cutoffs'].get(key) or {}).get('score')
        changed = not values_equal(old_c, new_c)
        if changed:
            cutoffs_changed += 1
            cutoffs_diff[key] = [old_c, new_c]
        elif key == '总分':
            cutoffs_diff[key] = [old_c, new_c]

    before_cls = {c['class']: c for c in before_ana['class_stats']}
    after_cls = {c['class']: c for c in after_ana['class_stats']}
    classes_diff = []
    for cls_name, ac in after_cls.items():
        bc = before_cls.get(cls_name)
        if bc is None:
            continue
        cdiff = {}
        for fld in ('elite_count', 'participants', 'mean'):
            if bc.get(fld) != ac.get(fld):
                cdiff[fld] = [bc.get(fld), ac.get(fld)]
        for sub in edited_subjects:
            bsub = (bc.get('subjects') or {}).get(sub) or {}
            asub = (ac.get('subjects') or {}).get(sub) or {}
            for fld in ('achievers', 'concentrated'):
                if bsub.get(fld) != asub.get(fld):
                    cdiff[f'{sub}.{fld}'] = [bsub.get(fld), asub.get(fld)]
        if cdiff:
            classes_diff.append({'class': cls_name, 'diff': cdiff})

    warnings_list = []
    summary_info = store.exam_summary(exam_row)
    if store.has_other_active_exams(conn, summary_info['grade'], exam_row['id']):
        warnings_list.append('本场考试同年级存在多场考试，保存后历次分析与综合名次也会随之变化。')
    if cutoffs_changed > 0:
        warnings_list.append(f'本次修改将引起 {cutoffs_changed} 项有效分分界线变动，请核对达标人数变化。')

    return {
        'students': students_diff,
        'cutoffs': cutoffs_diff,
        'classes': classes_diff,
        'summary': {
            'edited_cells': edited_cells,
            'students_rank_changed': rank_changed_cnt,
            'students_grade_changed': grade_changed_cnt,
            'cutoffs_changed': cutoffs_changed,
        },
        'warnings': warnings_list,
    }


def changed_items(raw_edits, dataset: dict, rules: dict) -> list[dict]:
    """Validated edits that actually change a value (no-op edits are dropped)."""
    return [item for item in validate_edit_items(raw_edits, dataset, rules) if not values_equal(item['old_value'], item['value'])]


def record_edits(
    conn: sqlite3.Connection, exam_id: str, items: list[dict], *, reason: str, editor: str, timestamp: str
) -> tuple[str, int, int]:
    """Persist one correction batch and bump the data version. Returns (batch_id, edit_count, data_version)."""
    batch_id = uuid.uuid4().hex
    for item in items:
        store.insert_edit(
            conn,
            edit_id=uuid.uuid4().hex,
            exam_id=exam_id,
            row_id=item['row_id'],
            source_row=item['source_row'],
            subject=item['subject'],
            old_value=item['old_value'],
            new_value=item['value'],
            reason=reason,
            editor=editor,
            batch_id=batch_id,
            created_at=timestamp,
        )
    edit_count, version = store.refresh_edit_count(conn, exam_id, timestamp=timestamp, bump_version=True)
    return batch_id, edit_count, version


def revoke(conn: sqlite3.Connection, exam_id: str, edit_id: str, *, timestamp: str) -> tuple[int, int]:
    _revocable_edit(conn, exam_id, edit_id)
    store.revoke_edit(conn, edit_id, timestamp)
    return store.refresh_edit_count(conn, exam_id, timestamp=timestamp, bump_version=True)


def record_unlock(conn: sqlite3.Connection, exam_id: str, *, reason: str, editor: str, timestamp: str) -> None:
    """Unlocking a published exam is audited as a non-revocable pseudo-edit."""
    store.insert_edit(
        conn,
        edit_id=uuid.uuid4().hex,
        exam_id=exam_id,
        row_id='__exam__',
        source_row=None,
        subject=store.UNLOCK_SUBJECT,
        old_value=None,
        new_value=None,
        reason=reason,
        editor=editor[:80],
        batch_id=uuid.uuid4().hex,
        created_at=timestamp,
    )
    store.update_exam(conn, exam_id, published_at='', updated_at=timestamp)


def match_correction_rows(parsed_rows: list[dict], dataset: dict, rules: dict) -> tuple[list[dict], list[dict]]:
    """Resolve rows of an uploaded correction file to students.

    Identifier precedence: row id → stable code (`student:<code>`) → unique code → unique
    class+name → unique name. Ambiguous or invalid rows are returned as `unmatched` with a reason.
    """
    full_marks = (rules or {}).get('full_marks') or {}
    subjects = set(dataset.get('subjects') or [])
    by_id = {r['id']: r for r in dataset.get('rows') or []}
    by_code: dict[str, list[dict]] = {}
    by_cls_name: dict[tuple[str, str], list[dict]] = {}
    by_name: dict[str, list[dict]] = {}
    for stu in dataset.get('rows') or []:
        sid = str(stu['id'])
        if sid.startswith('student:'):
            by_code.setdefault(sid[8:], []).append(stu)
        name = str(stu.get('name') or '').strip()
        by_cls_name.setdefault((normalize_class(stu.get('class', '')), name), []).append(stu)
        by_name.setdefault(name, []).append(stu)

    matched: list[dict] = []
    unmatched: list[dict] = []
    for item in parsed_rows:
        rno, ident, sub = item['row'], item['identifier'], item['subject']
        cls_norm = normalize_class(item['class_raw']) if item['class_raw'] else ''
        if not ident:
            unmatched.append({'row': rno, 'reason': '缺少学号或姓名'})
            continue
        if sub not in subjects:
            unmatched.append({'row': rno, 'reason': f'科目「{sub or "空"}」在当前考试中不存在'})
            continue
        target = by_id.get(ident) or by_id.get(f'student:{ident}')
        if target is None and len(by_code.get(ident, [])) == 1:
            target = by_code[ident][0]
        if target is None:
            name_cand = item['name'] or ident
            hits = by_cls_name.get((cls_norm, name_cand), []) if cls_norm else by_name.get(name_cand, [])
            if len(hits) > 1:
                scope = f'{cls_norm}班存在多名「{name_cand}」，请改用学号定位' if cls_norm else f'全年级存在多名「{name_cand}」，请补充班级或学号'
                unmatched.append({'row': rno, 'reason': scope})
                continue
            target = hits[0] if hits else None
        if target is None:
            unmatched.append({'row': rno, 'reason': f'找不到匹配学生（{ident}{" / " + cls_norm + "班" if cls_norm else ""}）'})
            continue
        try:
            val = validate_score_value(item['raw_value'], sub, full_marks)
        except ValueError as exc:
            unmatched.append({'row': rno, 'reason': str(exc)})
            continue
        matched.append({'row_id': target['id'], 'name': target.get('name', ''), 'class': target.get('class', ''), 'subject': sub, 'value': val})
    return matched, unmatched
