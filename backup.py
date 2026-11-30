"""Backup snapshot contract `zhixu-backup` (reads v1/v2, writes v2): build, diff and restore.

The JSON produced by `build_backup` is an external contract — it is downloaded by users and
stored in S3 snapshots — so field names and merge semantics must stay backward compatible.
Merge rule everywhere: newer `updated_at` wins in `smart_merge`; `append_only` never overwrites.
"""
from __future__ import annotations

import json

from engine import analyze, validate_dataset, validate_portable_rules
import store
from workbook import normalize_class

FORMAT = 'zhixu-backup'
VERSION = 2
READABLE_VERSIONS = (1, 2)
DEFAULT_RULES_KEY = 'default_rules'


def build_backup() -> dict:
    with store.db() as conn:
        exams = [
            dict(
                id=r['id'],
                dataset=json.loads(r['dataset']),
                rules=json.loads(r['rules']),
                archived=bool(r['archived']),
                created_at=r['created_at'],
                updated_at=r['updated_at'],
                edit_count=int(r['edit_count'] or 0),
                data_version=int(r['data_version'] or 1),
                published_at=str(r['published_at'] or ''),
            )
            for r in store.all_rows(conn, 'exams')
        ]
        notes = [dict(r) for r in store.all_rows(conn, 'notes')]
        teachers = [dict(r) for r in store.all_rows(conn, 'teachers')]
        score_edits = [dict(r) for r in store.all_rows(conn, 'score_edits', 'created_at, rowid')]
        key_students = [dict(r) for r in store.all_rows(conn, 'key_students', 'grade, created_at, rowid')]
        def_row = store.get_setting_row(conn, DEFAULT_RULES_KEY)
    return dict(
        format=FORMAT,
        version=VERSION,
        exported_at=store.now(),
        exams=exams,
        notes=notes,
        teachers=teachers,
        score_edits=score_edits,
        key_students=key_students,  # optional in readers: older snapshots have none
        class_targets=store.settings_with_prefix(store.CLASS_TARGETS_PREFIX),  # optional, like key_students
        default_rules=store.get_setting(DEFAULT_RULES_KEY),
        default_rules_updated_at=def_row['updated_at'] if def_row else '',
    )


def _validate_payload(backup: dict) -> tuple[list, list]:
    if not isinstance(backup, dict) or backup.get('format') != FORMAT or backup.get('version') not in READABLE_VERSIONS:
        raise ValueError('这不是本软件支持的备份文件。')
    exams = backup.get('exams', [])
    notes = backup.get('notes', [])
    if not isinstance(exams, list) or len(exams) > 2000 or not isinstance(notes, list) or len(notes) > 50000:
        raise ValueError('备份记录格式或数量不正确。')
    score_edits = backup.get('score_edits', [])
    if not isinstance(score_edits, list) or len(score_edits) > 200000:
        raise ValueError('备份中的成绩更正记录格式不正确。')
    return exams, notes


def _note_class(item: dict) -> str:
    return item.get('class_name', item.get('class', ''))


def _teacher_subjects_text(item: dict) -> str:
    subs = item.get('subjects', '{}')
    return store.encode(subs) if isinstance(subs, dict) else str(subs)


def _cloud_default_rules_updated_at(backup: dict, fallback: str = '') -> str:
    return str(backup.get('default_rules_updated_at') or backup.get('exported_at') or fallback)


def diff_backup(backup: dict) -> dict:
    """Compare a snapshot against the local database without writing anything."""
    exams, notes = _validate_payload(backup)
    with store.db() as conn:
        local_exams = {r['id']: r for r in store.all_rows(conn, 'exams')}
        local_notes = {r['id']: r for r in store.all_rows(conn, 'notes')}
        local_teachers = {(r['exam_id'], r['class_name']): r for r in store.all_rows(conn, 'teachers')}
        local_def_row = store.get_setting_row(conn, DEFAULT_RULES_KEY)

    only_cloud_exams = []
    updated_exams = []
    same_exams = 0
    cloud_exam_ids = set()

    for item in exams:
        eid = item.get('id')
        ds = item.get('dataset') or {}
        if not eid:
            continue
        cloud_exam_ids.add(eid)
        cloud_upd = str(item.get('updated_at') or item.get('created_at') or '')
        if eid not in local_exams:
            only_cloud_exams.append({
                'id': eid,
                'name': ds.get('name', '未命名考试'),
                'grade': ds.get('grade', ''),
                'date': ds.get('date', ''),
                'row_count': len(ds.get('rows') or []),
            })
            continue
        loc = local_exams[eid]
        loc_upd = str(loc['updated_at'] or loc['created_at'] or '')
        changes = []
        if store.encode(item.get('rules') or {}) != loc['rules']:
            changes.append('口径')
        if (
            ds.get('name', '') != loc['name']
            or ds.get('grade', '') != loc['grade']
            or ds.get('date', '') != loc['exam_date']
            or bool(item.get('archived')) != bool(loc['archived'])
        ):
            changes.append('信息/状态')
        if len(ds.get('rows') or []) != loc['row_count']:
            changes.append('成绩记录')
        if changes and (not loc_upd or cloud_upd > loc_upd):
            updated_exams.append({
                'id': eid,
                'name': ds.get('name', loc['name']),
                'grade': ds.get('grade', loc['grade']),
                'date': ds.get('date', loc['exam_date']),
                'changes': changes,
                'cloud_updated_at': cloud_upd,
                'local_updated_at': loc_upd,
            })
        else:
            same_exams += 1

    only_local_exams = [
        {'id': r['id'], 'name': r['name'] or '未命名考试', 'grade': r['grade'] or '', 'date': r['exam_date'] or ''}
        for eid, r in local_exams.items()
        if eid not in cloud_exam_ids
    ]

    notes_only_cloud = 0
    notes_updated = 0
    cloud_note_ids = set()
    for item in notes:
        nid = item.get('id')
        if not nid:
            continue
        cloud_note_ids.add(nid)
        if nid not in local_notes:
            notes_only_cloud += 1
            continue
        loc_n = local_notes[nid]
        c_upd = str(item.get('updated_at') or item.get('created_at') or '')
        l_upd = str(loc_n['updated_at'] or loc_n['created_at'] or '')
        if (item.get('text') != loc_n['text'] or _note_class(item) != loc_n['class_name']) and c_upd > l_upd:
            notes_updated += 1
    notes_only_local = sum(1 for nid in local_notes if nid not in cloud_note_ids)

    teachers_only_cloud = 0
    teachers_updated = 0
    for item in backup.get('teachers', []):
        if not isinstance(item, dict) or not item.get('exam_id'):
            continue
        key = (item['exam_id'], normalize_class(_note_class(item)))
        if key not in local_teachers:
            teachers_only_cloud += 1
            continue
        loc_t = local_teachers[key]
        c_upd = str(item.get('updated_at') or '')
        l_upd = str(loc_t['updated_at'] or '')
        if (str(item.get('homeroom', '')) != loc_t['homeroom'] or _teacher_subjects_text(item) != loc_t['subjects']) and c_upd > l_upd:
            teachers_updated += 1

    cloud_def = backup.get('default_rules')
    def_changed = False
    def_cloud_newer = False
    if isinstance(cloud_def, dict) and cloud_def:
        cleaned = store.encode(validate_portable_rules(cloud_def))
        if local_def_row is None:
            def_changed = def_cloud_newer = True
        elif cleaned != local_def_row['value']:
            def_changed = True
            def_cloud_newer = _cloud_default_rules_updated_at(backup) > str(local_def_row['updated_at'] or '')

    return dict(
        exported_at=backup.get('exported_at', ''),
        cloud_exam_count=len(exams),
        local_exam_count=len(local_exams),
        exams=dict(only_cloud=only_cloud_exams, only_local=only_local_exams, updated_in_cloud=updated_exams, same_count=same_exams),
        notes=dict(only_cloud=notes_only_cloud, only_local=notes_only_local, updated_in_cloud=notes_updated),
        teachers=dict(only_cloud=teachers_only_cloud, updated_in_cloud=teachers_updated),
        default_rules_diff=dict(changed=def_changed, cloud_newer=def_cloud_newer),
    )


def restore_backup(backup: dict, *, mode: str = 'append_only') -> dict:
    """Merge a snapshot into the local database. Validates everything before writing anything."""
    exams, notes = _validate_payload(backup)
    smart = mode == 'smart_merge'
    for item in exams:
        if not isinstance(item, dict) or not isinstance(item.get('dataset'), dict):
            raise ValueError('备份中的考试记录格式不正确。')
        validate_dataset(item['dataset'], require_rows=True)
        if not item.get('id') or item['id'] != item['dataset'].get('id'):
            raise ValueError('备份的考试标识不一致。')
        analyze(item['dataset'], item.get('rules'), include_tables=False)
    for item in notes:
        if not isinstance(item, dict) or not all(isinstance(item.get(k), str) for k in ('id', 'exam_id', 'text', 'created_at')) or len(item['text']) > 20000:
            raise ValueError('备份中的跟进记录格式不正确。')

    stats = dict(
        exams_added=0, exams_updated=0, notes_added=0, notes_updated=0, teachers_added=0,
        teachers_updated=0, score_edits_added=0, score_edits_updated=0, default_rules_updated=False,
    )
    timestamp = store.now()
    touched_exam_ids: set[str] = set()
    newly_inserted_exam_ids: set[str] = set()

    with store.db() as conn:
        for item in exams:
            created = item.get('created_at', timestamp)
            cloud_upd = str(item.get('updated_at') or created)
            existing = store.find_exam(conn, item['id'])
            if existing is None:
                store.insert_exam_snapshot(conn, item, created_at=created, updated_at=cloud_upd)
                stats['exams_added'] += 1
                newly_inserted_exam_ids.add(item['id'])
            elif smart:
                loc_upd = str(existing['updated_at'] or existing['created_at'] or '')
                if not loc_upd or cloud_upd > loc_upd:
                    next_ver = max(int(existing['data_version'] or 1), max(1, int(item.get('data_version') or 1)))
                    store.replace_exam_snapshot(conn, item, created_at=created, updated_at=cloud_upd, data_version=next_ver)
                    stats['exams_updated'] += 1

        for item in notes:
            if not store.exam_exists(conn, item['exam_id']):
                continue
            cloud_upd = str(item.get('updated_at') or item['created_at'])
            existing_n = store.get_note(conn, item['id'])
            if existing_n is None:
                store.insert_note(
                    conn, note_id=item['id'], exam_id=item['exam_id'], class_name=_note_class(item),
                    text=item['text'], created_at=item['created_at'], updated_at=cloud_upd,
                )
                stats['notes_added'] += 1
            elif smart and cloud_upd > str(existing_n['updated_at'] or existing_n['created_at'] or ''):
                store.update_note(conn, item['id'], class_name=_note_class(item), text=item['text'], updated_at=cloud_upd)
                stats['notes_updated'] += 1

        for item in backup.get('teachers', []):
            if not isinstance(item, dict) or not item.get('exam_id') or not store.exam_exists(conn, item['exam_id']):
                continue
            cls = normalize_class(_note_class(item))
            homeroom = str(item.get('homeroom', ''))[:60]
            subjects = _teacher_subjects_text(item)
            cloud_upd = str(item.get('updated_at') or timestamp)
            existing_t = store.teacher_row(conn, item['exam_id'], cls)
            if existing_t is None:
                store.insert_teacher_snapshot(conn, item['exam_id'], cls, homeroom, subjects, cloud_upd)
                stats['teachers_added'] += 1
            elif smart and cloud_upd > str(existing_t['updated_at'] or ''):
                store.replace_teacher_snapshot(conn, item['exam_id'], cls, homeroom, subjects, cloud_upd)
                stats['teachers_updated'] += 1

        for item in backup.get('score_edits', []) or []:
            if not isinstance(item, dict) or not item.get('id') or not item.get('exam_id'):
                continue
            eid = str(item['exam_id'])
            if not store.exam_exists(conn, eid):
                continue
            existing_e = store.get_edit(conn, str(item['id']))
            inc_rev = item.get('revoked_at') or None
            if existing_e is None:
                store.insert_edit(
                    conn,
                    edit_id=str(item['id']),
                    exam_id=eid,
                    row_id=str(item.get('row_id') or ''),
                    source_row=item.get('source_row'),
                    subject=str(item.get('subject') or ''),
                    old_value=item.get('old_value'),
                    new_value=item.get('new_value'),
                    reason=str(item.get('reason') or '同步恢复')[:200],
                    editor=str(item.get('editor') or '')[:80],
                    batch_id=str(item.get('batch_id') or ''),
                    created_at=str(item.get('created_at') or timestamp),
                    revoked_at=inc_rev,
                )
                stats['score_edits_added'] += 1
                touched_exam_ids.add(eid)
            elif smart and inc_rev and not existing_e['revoked_at']:
                store.revoke_edit(conn, str(item['id']), str(inc_rev))
                stats['score_edits_updated'] += 1
                touched_exam_ids.add(eid)

        for eid in touched_exam_ids:
            # Exams inserted from this snapshot already carry their version; only merged ones advance.
            store.refresh_edit_count(conn, eid, timestamp=timestamp, bump_version=eid not in newly_inserted_exam_ids)

        cloud_def = backup.get('default_rules')
        if isinstance(cloud_def, dict) and cloud_def:
            cleaned_def = validate_portable_rules(cloud_def)
            cloud_def_upd = _cloud_default_rules_updated_at(backup, timestamp)
            existing_def = store.get_setting_row(conn, DEFAULT_RULES_KEY)
            if existing_def is None or (smart and cloud_def_upd > str(existing_def['updated_at'] or '')):
                store.set_setting(DEFAULT_RULES_KEY, cleaned_def, updated_at=cloud_def_upd, conn=conn)
                stats['default_rules_updated'] = True

    stats.update(_restore_cohort_lists(backup, smart))
    return dict(count=stats['exams_added'] + stats['exams_updated'], **stats)

def _restore_cohort_lists(backup: dict, smart: bool) -> dict:
    """Optional per-cohort lists (class targets, 重点人头); older snapshots have neither. Runs after the main
    transaction because the store helpers open their own connection."""
    local_targets = {x['key']: x['updated_at'] for x in store.settings_with_prefix(store.CLASS_TARGETS_PREFIX)}
    targets_updated = 0
    for item in backup.get('class_targets') or []:
        key = str(item.get('key') or '') if isinstance(item, dict) else ''
        if not key.startswith(store.CLASS_TARGETS_PREFIX) or not isinstance(item.get('value'), dict):
            continue
        if key not in local_targets or (smart and str(item.get('updated_at') or '') > str(local_targets[key] or '')):
            store.set_setting(key, item['value'], updated_at=str(item.get('updated_at') or '') or None)
            targets_updated += 1
    # 重点人头: add entries the local cohort list lacks.
    by_grade: dict[str, list[dict]] = {}
    for item in backup.get('key_students') or []:
        if isinstance(item, dict) and item.get('grade') and item.get('name') and item.get('id'):
            by_grade.setdefault(str(item['grade']), []).append(item)
    key_added = sum(
        store.add_key_students(grade, items, ids=[str(i['id']) for i in items]) for grade, items in by_grade.items()
    )
    return {'class_targets_updated': targets_updated, 'key_students_added': key_added}
