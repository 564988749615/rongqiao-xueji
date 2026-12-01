"""Local-only score analysis service: the HTTP adapter over store / backup / score_edits and the analysis modules."""
from __future__ import annotations

import argparse
import base64
import binascii
from collections import OrderedDict
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import re
import sys
import threading
from urllib.parse import parse_qs, quote, unquote, urlparse
import uuid

ROOT = Path(__file__).resolve().parent
WEB = ROOT / 'web'
VERSION = '1.2.0'
DEFAULT_PORT = 8877
MAX_REQUEST = 32 * 1024 * 1024
sys.path.insert(0, str(ROOT / '.runtime'))

import backup
from class_brief import build_class_brief, build_grade_brief
from distribution import (
    build_class_abc_workbook,
    build_class_abc_zip,
    build_class_packages_zip,
    build_student_cards,
)
from item_analysis import analyze_item_scores, parse_item_scores_file
from engine import (
    PORTABLE_RULE_KEYS,
    analyze,
    validate_dataset as _validate_dataset_core,
    validate_portable_rules,
)
from exporter import IMPORT_TEMPLATES, build_import_template, export_workbook
from history import calculate_history as _calculate_history_core, enrich_trends_scales
import s3_store
import score_edits
import store
import students
from workbook import (
    apply_name_fixes,
    check_roster_hygiene,
    inspect_multi_workbook,
    parse_key_students_file,
    parse_key_students_text,
    parse_score_edits_file,
    parse_subject_supplement_file,
    parse_teachers_workbook,
    normalize_class,
    normalize_grade,
    parse_workbook,
    subject_sort_key,
)

def log(event: str, *, error: bool = False) -> None:
    """One timestamped line in the launcher window. Never pass uploaded records, scores or passwords."""
    print(f'[{store.now()}] {event}', file=sys.stderr if error else sys.stdout, flush=True)


_CACHE_LOCK = threading.Lock()
_ANALYSIS_CACHE: OrderedDict[tuple, dict] = OrderedDict()
_CACHE_LIMIT = 64


def invalidate_cache(exam_id: str | None = None) -> None:
    with _CACHE_LOCK:
        if exam_id is None:
            _ANALYSIS_CACHE.clear()
            return
        for key in [k for k in _ANALYSIS_CACHE if k[1] == exam_id]:
            _ANALYSIS_CACHE.pop(key, None)


def validate_dataset(dataset):
    if not isinstance(dataset, dict):
        raise ValueError('请先导入原始成绩表。')
    _validate_dataset_core(dataset, require_rows=True)
    if not dataset.get('id'):
        dataset['id'] = uuid.uuid4().hex
    return dataset


def get_default_rules() -> dict:
    return store.get_setting(backup.DEFAULT_RULES_KEY)


def save_default_rules(raw: dict, *, full_marks_only: bool = False) -> dict:
    """Store the school defaults as only the keys the school set, so built-in defaults stay live.

    Full marks are the school template (ADR-021): a general save merges them by subject, so saving one
    exam's rules as default never drops the template's other subjects; full_marks_only replaces just them.
    """
    saved = get_default_rules()
    incoming = dict(raw or {})
    if full_marks_only:
        merged = {**saved, 'full_marks': incoming.get('full_marks') or {}}
    else:
        merged = {**saved, **incoming}
        if 'full_marks' in incoming:
            merged['full_marks'] = {**(saved.get('full_marks') or {}), **(incoming.get('full_marks') or {})}
    cleaned = validate_portable_rules(merged)
    store.set_setting(backup.DEFAULT_RULES_KEY, {k: cleaned[k] for k in merged if k in cleaned})
    return cleaned


def _portable_subset(rules: dict) -> dict:
    return {k: rules[k] for k in PORTABLE_RULE_KEYS if k in rules}


def get_s3_config() -> dict:
    return store.get_setting('s3_config')


def get_s3_status() -> dict:
    return store.get_setting('s3_status')


def save_s3_status(status: dict) -> None:
    store.set_setting('s3_status', status)


def _with_saved_secret(raw: dict | None) -> dict:
    """Blank secret_key in a submitted config means "keep the saved one" (the UI never receives it)."""
    merged = dict(raw or {})
    existing = get_s3_config()
    if not str(merged.get('secret_key') or '').strip() and existing.get('secret_key'):
        merged['secret_key'] = existing['secret_key']
    return merged


def save_s3_config(raw: dict) -> dict:
    cleaned = s3_store.validate_config(_with_saved_secret(raw), require_credentials=True)
    store.set_setting('s3_config', cleaned)
    return cleaned


def configured_s3() -> dict:
    cfg = get_s3_config()
    if not s3_store.mask_config(cfg).get('configured'):
        raise ValueError('尚未配置 S3 对象存储，请先保存连接配置。')
    return cfg


def _record_s3_sync(res: dict) -> None:
    save_s3_status(dict(last_sync_at=res['synced_at'], last_sync_key=res['key'], last_sync_size=res['size'], last_error=''))


def _trigger_auto_sync(label: str = 'auto') -> None:
    cfg = get_s3_config()
    if not cfg.get('auto_sync') or not s3_store.mask_config(cfg).get('configured'):
        return

    def worker():
        try:
            _record_s3_sync(s3_store.put_snapshot(cfg, backup.build_backup(), label=label))
        except Exception as exc:
            log(f'S3 auto-sync ({label}) failed: {type(exc).__name__}: {str(exc)[:180]}', error=True)
            prev = get_s3_status()
            save_s3_status(dict(
                last_sync_at=prev.get('last_sync_at', ''),
                last_sync_key=prev.get('last_sync_key', ''),
                last_sync_size=prev.get('last_sync_size', 0),
                last_error=str(exc)[:240],
            ))

    threading.Thread(target=worker, daemon=True).start()


def example_dataset() -> dict:
    """Return the local sample when present, otherwise a small synthetic demo."""
    source = ROOT / '样例' / '原始数据.xlsx'
    if source.is_file():
        return parse_workbook(
            source.read_bytes(), source.name, dict(name='初三定时练习（二）', grade='初三', date='2026-10-19')
        )
    demo = (
        '班级,学号,姓名,语文,数学,英语\n'
        '01,DEMO-001,演示甲,86,92,88\n'
        '01,DEMO-002,演示乙,78,84,81\n'
        '02,DEMO-003,演示丙,93,89,95\n'
        '02,DEMO-004,演示丁,71,76,80\n'
    ).encode('utf-8')
    return parse_workbook(demo, '演示成绩.csv', dict(name='演示成绩', grade='初三', date='2026-10-19'))


def exam_analysis(row, rules=None, *, include_tables: bool = True) -> dict:
    """Analysis of an exam's effective dataset (raw + active corrections), cached per data version."""
    effective_rules = json.loads(row['rules']) if rules is None else rules
    rules_key = row['rules'] if rules is None else store.encode(rules)
    data_version = int(row['data_version'] or 1)
    cache_key = (str(store.DATA), row['id'], row['updated_at'], data_version, rules_key, include_tables)
    with _CACHE_LOCK:
        cached = _ANALYSIS_CACHE.get(cache_key)
        if cached is not None:
            _ANALYSIS_CACHE.move_to_end(cache_key)
            return cached
    with store.db() as conn:
        eff_ds = score_edits.effective_dataset(conn, row)
        active_edits = score_edits.active_edits_map(conn, row['id'])
    result = analyze(eff_ds, effective_rules, include_tables=include_tables)
    result['metadata']['data_version'] = data_version
    result['metadata']['edit_count'] = int(row['edit_count'] or 0)
    result['metadata']['published_at'] = str(row['published_at'] or '')
    result['active_edits'] = active_edits
    with _CACHE_LOCK:
        _ANALYSIS_CACHE[cache_key] = result
        _ANALYSIS_CACHE.move_to_end(cache_key)
        while len(_ANALYSIS_CACHE) > _CACHE_LIMIT:
            _ANALYSIS_CACHE.popitem(last=False)
    return result


def grade_exam_bundle(grade: str) -> list[tuple[dict, dict, dict]]:
    """(summary, analysis, teachers) for every active exam of a grade, oldest first."""
    with store.db() as conn:
        return [
            (store.exam_summary(r), exam_analysis(r, include_tables=False), store.teachers_map(conn, r['id']))
            for r in store.exam_rows(conn, grade=grade)
        ]


def calculate_history(payload: dict) -> dict:
    with store.db() as conn:
        saved = store.exam_rows(conn, grade=str(payload.get('grade', '')))
    return _calculate_history_core(saved, payload, exam_analysis, store.exam_summary)


# ================================================================ HTTP plumbing

XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
ZIP_MIME = 'application/zip'


class FileResponse:
    """A binary download; route functions return this instead of a JSON-able dict."""

    def __init__(self, content: bytes, mime: str, filename: str | None = None):
        self.content, self.mime, self.filename = content, mime, filename


class Request:
    def __init__(self, query: dict, payload: dict, server):
        self.query, self.payload, self.server = query, payload, server

    def arg(self, name: str, default: str = '') -> str:
        return (self.query.get(name) or [default])[0].strip()


_ROUTES: dict[str, list[tuple[re.Pattern, object]]] = {'GET': [], 'POST': []}


def route(method: str, pattern: str):
    """Register `fn(request, *path_groups)` for paths fully matching `pattern`."""
    def register(fn):
        _ROUTES[method].append((re.compile(pattern), fn))
        return fn
    return register


def read_upload(payload: dict, *, default_name: str, missing: str = '文件为空，请重新选择文件。', max_mb: int = 20, label: str = '文件') -> tuple[str, bytes]:
    """Decode the base64 file of an upload request into (safe filename, bytes)."""
    raw = payload.get('content')
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(missing)
    try:
        content = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError('文件内容解码失败，请重新选择文件。') from exc
    if len(content) > max_mb * 1024 * 1024:
        raise ValueError(f'{label}超过 {max_mb}MB，请精简或拆分后导入。')
    return Path(str(payload.get('filename') or default_name)).name, content


def _float_or_none(value):
    return float(value) if value not in (None, '') else None


def _parse_date(value: str, message: str) -> str:
    try:
        datetime.strptime(value, '%Y-%m-%d')
    except ValueError:
        raise ValueError(message) from None
    return value


def _teacher_list(exam_id: str, tmap: dict) -> list[dict]:
    return [
        dict(exam_id=exam_id, **{'class': cls}, homeroom=val['homeroom'], subjects=val['subjects'])
        for cls, val in sorted(tmap.items())
    ]


def _note_dict(row) -> dict:
    return dict(id=row['id'], exam_id=row['exam_id'], **{'class': row['class_name']}, text=row['text'], created_at=row['created_at'])


def _match_exam_by_name(by_name: dict[str, str], exam_name: str) -> str | None:
    """Exam id for a teacher-sheet exam name: exact match first, then containment either way."""
    if exam_name in by_name:
        return by_name[exam_name]
    return next((eid for ename, eid in by_name.items() if exam_name in ename or ename in exam_name), None)


def _validated_rules(dataset: dict, rules: dict) -> dict:
    return analyze(dataset, rules, include_tables=False)['rules']


def _with_total_subject(rules: dict, dataset: dict, subject: str, include: bool) -> list[str]:
    """total_subjects after adding/removing one subject, in canonical subject order."""
    subjects = list(rules.get('total_subjects') or dataset['subjects'])
    if include and subject not in subjects:
        subjects = sorted([*subjects, subject], key=subject_sort_key)
    elif not include:
        subjects = [s for s in subjects if s != subject]
    return subjects


# ================================================================ GET routes

@route('GET', r'/api/health')
def get_health(req):
    return dict(ok=True, version=VERSION, storage='本机 SQLite')


@route('GET', r'/api/example')
def get_example(req):
    return example_dataset()


@route('GET', r'/api/exams')
def get_exams(req):
    return dict(exams=store.list_exam_summaries(archived=req.query.get('archived') == ['1']))


@route('GET', r'/api/exams/([^/]+)/class-packages\.zip')
def get_class_packages(req, exam_id):
    grade = store.exam_summary(store.get_exam(exam_id))['grade']
    filename, zip_bytes = build_class_packages_zip(
        grade_exam_bundle(grade), exam_id,
        high_ratio=_float_or_none(req.arg('high_ratio')), main_ratio=_float_or_none(req.arg('main_ratio')),
    )
    return FileResponse(zip_bytes, ZIP_MIME, filename)


@route('GET', r'/api/exams/([^/]+)/class-abc\.(xlsx|zip)')
def get_class_abc(req, exam_id, ext):
    analysis = exam_analysis(store.get_exam(exam_id), include_tables=False)
    mode = req.arg('mode', 'six') or 'six'
    with store.db() as conn:
        tmap = store.teachers_map(conn, exam_id)
    if ext == 'zip':
        filename, content = build_class_abc_zip(analysis, mode=mode, teachers_map=tmap)
        return FileResponse(content, ZIP_MIME, filename)
    filename, content = build_class_abc_workbook(analysis, mode=mode, class_name=req.arg('class'), teachers_map=tmap)
    return FileResponse(content, XLSX_MIME, filename)


@route('GET', r'/api/exams/([^/]+)/scores/edits')
def get_score_edits(req, exam_id):
    row = store.get_exam(exam_id)
    with store.db() as conn:
        edits = score_edits.edit_history(conn, row)
    summary = store.exam_summary(row)
    return dict(edits=edits, data_version=summary['data_version'], edit_count=summary['edit_count'], published_at=summary['published_at'])


@route('GET', r'/api/exams/([^/]+)')
def get_exam_detail(req, exam_id):
    row = store.get_exam(exam_id)
    with store.db() as conn:
        eff_ds = score_edits.effective_dataset(conn, row)
        active_edits = score_edits.active_edits_map(conn, row['id'])
    summary = store.exam_summary(row)
    return dict(
        dataset=json.loads(row['dataset']),
        effective_dataset=eff_ds,
        rules=json.loads(row['rules']),
        edit_count=summary['edit_count'],
        data_version=summary['data_version'],
        published_at=summary['published_at'],
        active_edits=active_edits,
    )


@route('GET', r'/api/templates/(%s)\.xlsx' % '|'.join(map(re.escape, IMPORT_TEMPLATES)))
def get_template(req, kind):
    filename, content = build_import_template(kind)
    return FileResponse(content, XLSX_MIME, filename)


@route('GET', r'/api/exams/([^/]+)/item-analyses')
def get_item_analyses(req, exam_id):
    store.get_exam(exam_id)
    req_sub = req.arg('subject')
    with store.db() as conn:
        rows = store.item_analysis_rows(conn, exam_id)
    active_analysis = None
    if rows:
        target = next((r for r in rows if r['subject'] == req_sub), rows[0])
        active_analysis = analyze_item_scores(json.loads(target['dataset']), class_name=req.arg('class'))
        active_analysis['updated_at'] = target['updated_at']
    return dict(
        exam_id=exam_id,
        subjects=[{'subject': r['subject'], 'filename': r['filename'], 'updated_at': r['updated_at']} for r in rows],
        analysis=active_analysis,
    )


@route('GET', r'/api/trends')
def get_trends(req):
    with store.db() as conn:
        rows = store.exam_rows(conn, grade=req.query.get('grade', [''])[0])
    data = []
    for row in rows:
        info = store.exam_summary(row)
        result = exam_analysis(row, include_tables=False)
        data.append(
            {k: info[k] for k in ('id', 'name', 'date', 'grade')}
            | {'summary': result['summary'], 'subject_stats': result['subject_stats']}
            | {'class_stats': enrich_trends_scales(result), 'rules': result['rules']}
        )
    return dict(exams=data)


@route('GET', r'/api/school')
def get_school(req):
    with store.db() as conn:
        rows = store.exam_rows(conn)
    by_grade: dict[str, list] = {}
    for row in rows:
        by_grade.setdefault(row['grade'] or '未分年级', []).append(row)
    grades = []
    for grade_name, grade_rows in sorted(by_grade.items()):
        recent_pairs = [(store.exam_summary(r), exam_analysis(r, include_tables=False)) for r in grade_rows[-2:]]
        latest_info, latest_ana = recent_pairs[-1]
        grades.append(dict(grade=grade_name, exam=latest_info, analysis=latest_ana, grade_brief=build_grade_brief(recent_pairs)))
    totals = dict(
        grades=len(grades),
        classes=sum(len(g['analysis']['classes']) for g in grades),
        registered=sum(g['analysis']['summary']['registered'] for g in grades),
        participants=sum(g['analysis']['summary']['participants'] for g in grades),
    )
    return dict(grades=grades, totals=totals, exam_count=len(rows))


def _analyses(grade: str, *, newest_first: bool) -> list[tuple[dict, dict]]:
    with store.db() as conn:
        rows = store.exam_rows(conn, grade=grade or None, newest_first=newest_first)
    return [(store.exam_summary(r), exam_analysis(r, include_tables=False)) for r in rows]


@route('GET', r'/api/students/search')
def get_student_search(req):
    query = req.arg('q')
    if not query:
        return dict(results=[])
    return dict(results=students.search(_analyses(req.arg('grade'), newest_first=True), query))


@route('GET', r'/api/students/profile')
def get_student_profile(req):
    student_id, name = req.arg('student_id'), req.arg('name')
    if not (student_id or name):
        raise ValueError('请提供学生标识或姓名。')
    with store.db() as conn:
        notes = store.note_rows(conn)
    return students.profile(
        _analyses(req.arg('grade'), newest_first=False), notes,
        student_id=student_id, name=name, class_name=req.arg('class'),
    )


@route('GET', r'/api/class-targets')
def get_class_targets(req):
    grade = normalize_grade(req.arg('grade'))
    if not grade:
        raise ValueError('请先选择届别。')
    return dict(grade=grade, **store.get_class_targets(grade))


@route('GET', r'/api/key-students')
def get_key_students(req):
    grade = normalize_grade(req.arg('grade'))
    if not grade:
        raise ValueError('请先选择届别。')
    entries = store.key_students(grade)
    bundle = grade_exam_bundle(grade)
    if not bundle:
        return dict(grade=grade, exam=None, items=[dict(e, matched=False, student_id=None, matched_class='', how='该届还没有考试') for e in entries])
    info, analysis, _ = bundle[-1]
    return dict(grade=grade, exam={'id': info['id'], 'name': info['name']}, items=students.match_key_students(entries, analysis))


@route('GET', r'/api/teachers')
def get_teachers(req):
    exam_id = req.query.get('exam_id', [''])[0]
    store.get_exam(exam_id)
    with store.db() as conn:
        tmap = store.teachers_map(conn, exam_id)
    return dict(exam_id=exam_id, teachers=_teacher_list(exam_id, tmap))


@route('GET', r'/api/notes')
def get_notes(req):
    with store.db() as conn:
        rows = store.note_rows(conn, req.query.get('exam_id', [''])[0])
    return dict(notes=[_note_dict(r) for r in rows])


@route('GET', r'/api/default-rules')
def get_default_rules_route(req):
    saved = get_default_rules()
    return dict(rules=validate_portable_rules(saved), has_custom=bool(saved))


@route('GET', r'/api/s3/config')
def get_s3_config_route(req):
    return dict(config=s3_store.mask_config(get_s3_config()), status=get_s3_status())


@route('GET', r'/api/s3/backups')
def get_s3_backups(req):
    return dict(snapshots=s3_store.list_snapshots(configured_s3()), status=get_s3_status())


@route('GET', r'/api/backup')
def get_backup(req):
    return FileResponse(store.encode(backup.build_backup()).encode(), 'application/json; charset=utf-8', '融侨学迹备份.json')


# ================================================================ POST routes · import & exams

@route('POST', r'/api/shutdown')
def post_shutdown(req):
    threading.Timer(0.2, req.server.shutdown).start()
    return dict(ok=True, message='融侨学迹本机服务正在安全关闭。')


@route('POST', r'/api/import')
def post_import(req):
    filename, content = read_upload(req.payload, default_name='成绩.xlsx', missing='文件为空，请重新选择成绩文件。')
    return validate_dataset(parse_workbook(content, filename, req.payload.get('metadata') or {}, req.payload.get('password')))


def _existing_grade_rows(grade: str) -> list:
    with store.db() as conn:
        return store.exam_rows(conn, grade=grade or None)


@route('POST', r'/api/workbook/inspect')
def post_workbook_inspect(req):
    filename, content = read_upload(req.payload, default_name='总表.xlsx')
    grade = str(req.payload.get('grade', '')).strip()
    rows = _existing_grade_rows(grade)
    inspected = inspect_multi_workbook(
        content,
        filename,
        grade=grade,
        default_date=str(req.payload.get('default_date', '')).strip(),
        existing_exams=[{'id': r['id'], 'name': r['name'], 'date': r['exam_date']} for r in rows],
        password=req.payload.get('password'),
    )
    # Roster hygiene of each sheet is checked against saved history plus the sheets before it.
    baselines = [json.loads(r['dataset']) for r in rows]
    for item in inspected['score_sheets']:
        item['hygiene'] = check_roster_hygiene(item['dataset']['rows'], baselines)
        baselines.append(item['dataset'])
    return inspected


@route('POST', r'/api/roster-check')
def post_roster_check(req):
    grade = str(req.payload.get('grade', '')).strip()
    rows = req.payload.get('rows', [])
    if not isinstance(rows, list):
        raise ValueError('学生名单格式不正确。')
    baselines = [json.loads(r['dataset']) for r in _existing_grade_rows(grade)] if grade else []
    return check_roster_hygiene(rows, baselines)


@route('POST', r'/api/analyze')
def post_analyze(req):
    if req.payload.get('exam_id'):
        return exam_analysis(store.get_exam(req.payload['exam_id']), req.payload.get('rules'))
    return analyze(validate_dataset(req.payload.get('dataset')), req.payload.get('rules'))


@route('POST', r'/api/default-rules')
def post_default_rules(req):
    if req.payload.get('reset'):
        store.delete_settings(backup.DEFAULT_RULES_KEY)
        return dict(ok=True, rules=validate_portable_rules({}), has_custom=False)
    rules = save_default_rules(req.payload.get('rules', {}), full_marks_only=bool(req.payload.get('full_marks_only')))
    return dict(ok=True, rules=rules, has_custom=True)


@route('POST', r'/api/exams')
def post_save_exam(req):
    payload = req.payload
    dataset = payload.get('dataset')
    if isinstance(dataset, dict) and payload.get('name_fixes'):
        apply_name_fixes(dataset, payload.get('name_fixes'))
    dataset = validate_dataset(dataset)
    if not dataset.get('grade') or not dataset.get('name') or not dataset.get('date'):
        raise ValueError('保存考试前，请填写考试名称、年级和日期。')
    _parse_date(dataset['date'], '考试日期应为年月日，例如2026-10-19。')
    rules = _validated_rules(dataset, payload.get('rules') or get_default_rules() or None)
    edits = score_edits.changed_items(payload['edits'], dataset, rules) if payload.get('edits') else []
    timestamp = store.now()
    with store.db() as conn:
        store.upsert_exam(conn, dataset, rules, timestamp)
        if edits:
            score_edits.record_edits(conn, dataset['id'], edits, reason='快速出表中修改', editor='', timestamp=timestamp)
    invalidate_cache(dataset['id'])
    _trigger_auto_sync('exam')
    return store.exam_summary(store.get_exam(dataset['id']))


@route('POST', r'/api/exams/batch-import')
def post_batch_import(req):
    payload = req.payload
    grade = str(payload.get('grade', '')).strip()
    items = payload.get('exams', [])
    teacher_sheets = payload.get('teacher_sheets', [])
    if not grade:
        raise ValueError('请填写这批考试所属的年级 / 届别。')
    if not isinstance(items, list) or (not items and not teacher_sheets):
        raise ValueError('请至少勾选一场考试或一张任课教师表进行导入。')
    if len(items) > 100:
        raise ValueError('单次批量导入最多支持 100 场考试。')
    default_rules = get_default_rules() or None
    fixes_applied = 0
    prepared = []
    for entry in items:
        if not isinstance(entry, dict) or not isinstance(entry.get('dataset'), dict):
            raise ValueError('批量导入的考试数据格式不正确。')
        ds = dict(entry['dataset'])
        ds['name'] = str(entry.get('name') or ds.get('name') or '').strip()
        ds['grade'] = grade
        ds['date'] = str(entry.get('date') or ds.get('date') or '').strip()
        if not ds['name'] or not ds['date']:
            raise ValueError(f"考试「{ds.get('name') or '未命名'}」缺少名称或日期。")
        _parse_date(ds['date'], f"考试「{ds['name']}」的日期格式不正确，应为 YYYY-MM-DD。")
        if entry.get('name_fixes'):
            fixes_applied += apply_name_fixes(ds, entry.get('name_fixes'))
        existing_id = str(entry.get('existing_id') or '').strip()
        is_overwrite = str(entry.get('mode') or 'create') == 'overwrite' and bool(existing_id)
        if is_overwrite:
            ds['id'] = existing_id
        ds = validate_dataset(ds)
        prepared.append((ds, _validated_rules(ds, default_rules), is_overwrite))

    timestamp = store.now()
    exam_ids = [ds['id'] for ds, _, _ in prepared]
    teachers_updated = 0
    with store.db() as conn:
        for ds, rules, _ in prepared:
            store.upsert_exam(conn, ds, rules, timestamp)
        if isinstance(teacher_sheets, list) and teacher_sheets:
            by_name = {store.exam_summary(r)['name']: r['id'] for r in store.exam_rows(conn, grade=grade, summary_only=True)}
            for sheet in teacher_sheets:
                parsed = sheet.get('parsed') if isinstance(sheet, dict) else None
                if not isinstance(parsed, dict):
                    continue
                grouped: dict[str, list[dict]] = {}
                for row in parsed.get('rows') or []:
                    exam_name = str(row.get('exam_name') or '').strip()
                    # Rows without an exam name apply to every exam of this batch.
                    targets = [_match_exam_by_name(by_name, exam_name)] if exam_name else exam_ids
                    for eid in filter(None, targets):
                        grouped.setdefault(eid, []).append(row)
                for eid, rows in grouped.items():
                    teachers_updated += store.save_teachers_rows(conn, eid, rows)

    invalidate_cache()
    _trigger_auto_sync('batch-import')
    overwritten = sum(1 for _, _, is_overwrite in prepared if is_overwrite)
    return dict(
        ok=True,
        imported=len(prepared) - overwritten,
        overwritten=overwritten,
        fixes_applied=fixes_applied,
        teachers_updated=teachers_updated,
        exam_ids=exam_ids,
    )


# ================================================================ POST routes · score corrections

@route('POST', r'/api/exams/([^/]+)/scores/import')
def post_score_import(req, exam_id):
    row = store.get_exam(exam_id)
    filename, content = read_upload(req.payload, default_name='更正表.xlsx', max_mb=10, label='更正表文件')
    parsed_rows = parse_score_edits_file(content, filename)
    with store.db() as conn:
        dataset = score_edits.effective_dataset(conn, row)
        matched, unmatched = score_edits.match_correction_rows(parsed_rows, dataset, json.loads(row['rules']))
        result = score_edits.preview(conn, row, matched) if matched else score_edits.empty_preview()
    result.update(matched_edits=matched, unmatched=unmatched, reason=str(req.payload.get('reason') or '').strip()[:200])
    return result


@route('POST', r'/api/exams/([^/]+)/scores/preview')
def post_score_preview(req, exam_id):
    row = store.get_exam(exam_id)
    with store.db() as conn:
        return score_edits.preview(
            conn, row, req.payload.get('edits'),
            revoke_edit_id=str(req.payload.get('revoke_edit_id') or '').strip() or None,
        )


@route('POST', r'/api/exams/([^/]+)/scores')
def post_save_scores(req, exam_id):
    row = store.get_exam(exam_id)
    score_edits.ensure_editable(row, 'save')
    reason = str(req.payload.get('reason') or '').strip()
    if not reason or len(reason) > 200:
        raise ValueError('请填写修改原因（1–200 字）。')
    timestamp = store.now()
    with store.db() as conn:
        changes = score_edits.changed_items(req.payload.get('edits'), score_edits.effective_dataset(conn, row), json.loads(row['rules']))
        if not changes:
            raise ValueError('没有需要保存的修改。')
        batch_id, edit_count, version = score_edits.record_edits(
            conn, exam_id, changes, reason=reason, editor=str(req.payload.get('editor') or '').strip()[:80], timestamp=timestamp,
        )
    invalidate_cache(exam_id)
    _trigger_auto_sync('score-edit')
    return dict(ok=True, batch_id=batch_id, data_version=version, edit_count=edit_count, saved_count=len(changes))


@route('POST', r'/api/exams/([^/]+)/scores/edits/([^/]+)/revoke')
def post_revoke_score(req, exam_id, edit_id):
    score_edits.ensure_editable(store.get_exam(exam_id), 'revoke')
    with store.db() as conn:
        edit_count, version = score_edits.revoke(conn, exam_id, edit_id, timestamp=store.now())
    invalidate_cache(exam_id)
    _trigger_auto_sync('score-revoke')
    return dict(ok=True, data_version=version, edit_count=edit_count)


@route('POST', r'/api/exams/([^/]+)/(publish|unlock)')
def post_publish(req, exam_id, action):
    if store.get_exam(exam_id)['archived']:
        raise ValueError('该考试已归档，无法执行发布或解锁操作。')
    timestamp = store.now()
    if action == 'unlock':
        reason = str(req.payload.get('reason') or '').strip()
        if not reason or len(reason) > 200:
            raise ValueError('解锁已发布考试必须填写解锁原因（1–200 字）。')
    with store.db() as conn:
        if action == 'publish':
            store.update_exam(conn, exam_id, published_at=timestamp, updated_at=timestamp)
        else:
            score_edits.record_unlock(conn, exam_id, reason=reason, editor=str(req.payload.get('editor') or ''), timestamp=timestamp)
    invalidate_cache(exam_id)
    _trigger_auto_sync(action)
    return store.exam_summary(store.get_exam(exam_id))


# ================================================================ POST routes · exam lifecycle

def _update_rules(row, rules: dict, *, apply_to_grade: bool, save_as_default: bool) -> dict:
    exam_id = row['id']
    validated = exam_analysis(row, rules, include_tables=False)['rules']
    portable = _portable_subset(validated)
    synced_exams = 1
    timestamp = store.now()
    with store.db() as conn:
        store.update_exam(conn, exam_id, rules=validated, updated_at=timestamp)
        if apply_to_grade:
            grade = store.exam_summary(row)['grade']
            for sib in store.exam_rows(conn, grade=grade, exclude_id=exam_id):
                sib_ds = score_edits.effective_dataset(conn, sib)
                sib_rules = json.loads(sib['rules'])
                merged = {**sib_rules, **portable}
                if 'full_marks' in portable:
                    merged['full_marks'] = {
                        **(sib_rules.get('full_marks') or {}),
                        **{s: v for s, v in portable['full_marks'].items() if s in sib_ds['subjects']},
                    }
                store.update_exam(conn, sib['id'], rules=_validated_rules(sib_ds, merged), updated_at=timestamp)
                invalidate_cache(sib['id'])
                synced_exams += 1
    if save_as_default:
        save_default_rules(portable)
    invalidate_cache(exam_id)
    _trigger_auto_sync('rules')
    summary = store.exam_summary(store.get_exam(exam_id))
    summary.update(synced_exams=synced_exams, saved_default=save_as_default)
    return summary


def _update_meta(row, payload: dict) -> dict:
    name = str(payload.get('name', '')).strip()
    grade = str(payload.get('grade', '')).strip()
    date = str(payload.get('date', '')).strip()
    explicit_term = str(payload.get('term') or '').strip()
    if not name or not grade or not date:
        raise ValueError('考试名称、届别和日期均不能为空。')
    if len(name) > 300 or len(grade) > 300:
        raise ValueError('考试名称或届别过长。')
    _parse_date(date, '考试日期应为年月日，例如2026-10-19。')
    # A blank term means automatic: exam name, else cohort + date (store.canonical_dataset).
    dataset = store.canonical_dataset({**json.loads(row['dataset']), 'name': name, 'grade': grade, 'term': explicit_term, 'date': date})
    with store.db() as conn:
        store.update_exam(
            conn, row['id'], dataset=dataset, name=name, grade=dataset['grade'], term=dataset.get('term', ''),
            exam_date=date, updated_at=store.now(),
        )
    invalidate_cache(row['id'])
    return store.exam_summary(store.get_exam(row['id']))


@route('POST', r'/api/exams/([^/]+)/(rules|meta|archive|restore|delete)')
def post_exam_action(req, exam_id, action):
    row = store.get_exam(exam_id)
    if action == 'rules':
        return _update_rules(
            row, req.payload.get('rules', {}),
            apply_to_grade=bool(req.payload.get('apply_to_grade')), save_as_default=bool(req.payload.get('save_as_default')),
        )
    if action == 'meta':
        return _update_meta(row, req.payload)
    with store.db() as conn:
        if action == 'delete':
            if not row['archived']:
                raise ValueError('请先归档该考试，再执行彻底删除。')
            store.delete_exam(conn, exam_id)
        else:
            store.update_exam(conn, exam_id, archived=1 if action == 'archive' else 0, updated_at=store.now())
    invalidate_cache(exam_id)
    return dict(ok=True)


@route('POST', r'/api/exams/([^/]+)/toggle-subject-total')
def post_toggle_subject_total(req, exam_id):
    row = store.get_exam(exam_id)
    if row['archived']:
        raise ValueError('该考试已归档，请先恢复后再操作。')
    subject = str(req.payload.get('subject') or '体育').strip()
    include = bool(req.payload.get('include'))
    dataset = json.loads(row['dataset'])
    if subject not in (dataset.get('subjects') or []):
        raise ValueError(f'本场考试尚未包含「{subject}」学科，请先补录合并该科成绩。')
    rules = json.loads(row['rules'])
    rules['total_subjects'] = _with_total_subject(rules, dataset, subject, include)
    if not rules['total_subjects']:
        raise ValueError('总分科目至少保留一门学科。')
    validated = _validated_rules(dataset, rules)
    with store.db() as conn:
        store.update_exam(conn, exam_id, rules=validated, updated_at=store.now())
    invalidate_cache(exam_id)
    _trigger_auto_sync('rules')
    return dict(ok=True, subject=subject, included=include, total_subjects=validated['total_subjects'])


@route('POST', r'/api/exams/([^/]+)/merge-subject')
def post_merge_subject(req, exam_id):
    row = store.get_exam(exam_id)
    if row['archived']:
        raise ValueError('该考试已归档，请先恢复后再操作。')
    subject = str(req.payload.get('subject') or '体育').strip()
    filename, content = read_upload(req.payload, default_name=f'{subject}补录.xlsx', missing='请先选择要合并的单科成绩文件。')
    dataset = json.loads(row['dataset'])
    parsed = parse_subject_supplement_file(content, filename, dataset, subject=subject)
    if req.payload.get('preview_only'):
        return {k: v for k, v in parsed.items() if k != 'matched_scores'}

    sub_name, matched_scores = parsed['subject'], parsed['matched_scores']
    if sub_name not in dataset['subjects']:
        dataset['subjects'] = sorted([*dataset['subjects'], sub_name], key=subject_sort_key)
        for r in dataset['rows']:
            r.setdefault('scores', {}).setdefault(sub_name, None)
    for r in dataset['rows']:
        if r['id'] in matched_scores:
            r['scores'][sub_name] = matched_scores[r['id']]
    rules = json.loads(row['rules'])
    total_subjects = _with_total_subject(rules, dataset, sub_name, bool(req.payload.get('include_in_total', True)))
    if total_subjects:
        rules['total_subjects'] = total_subjects
    validated = _validated_rules(dataset, rules)
    timestamp = store.now()
    version = int(row['data_version'] or 1) + 1
    with store.db() as conn:
        store.update_exam(
            conn, exam_id, dataset=dataset, rules=validated, subject_count=len(dataset['subjects']),
            data_version=version, updated_at=timestamp,
        )
    invalidate_cache(exam_id)
    _trigger_auto_sync('merge-subject')
    return dict(
        ok=True,
        subject=sub_name,
        matched_count=parsed['matched_count'],
        unmatched_count=parsed['unmatched_count'],
        missing_in_file_count=parsed['missing_in_file_count'],
        included_in_total=sub_name in validated['total_subjects'],
        data_version=version,
        exam=store.exam_summary(store.get_exam(exam_id)),
    )


@route('POST', r'/api/exams/([^/]+)/item-analyses/(import|delete)')
def post_item_analyses(req, exam_id, action):
    store.get_exam(exam_id)
    subject = str(req.payload.get('subject') or '').strip()
    if action == 'delete':
        if not subject:
            raise ValueError('请指定要删除的小题分学科。')
        with store.db() as conn:
            store.delete_item_analysis(conn, exam_id, subject)
        return dict(ok=True, subject=subject)
    if not subject:
        raise ValueError('请先选择或填写小题分所属学科（如数学、语文）。')
    filename, content = read_upload(req.payload, default_name='小题分.xlsx', missing='请先选择要导入的小题分文件。')
    parsed = parse_item_scores_file(filename, content, subject=subject)
    timestamp = store.now()
    with store.db() as conn:
        store.save_item_analysis(conn, exam_id, subject, filename, parsed, timestamp)
    result = analyze_item_scores(parsed)
    result['updated_at'] = timestamp
    return dict(ok=True, analysis=result)


# ================================================================ POST routes · notes & teachers

def _note_text(payload: dict) -> str:
    text = str(payload.get('text', '')).strip()
    if not text or len(text) > 20000:
        raise ValueError('跟进记录应为1至20,000字。')
    return text


@route('POST', r'/api/notes')
def post_note(req):
    exam_id = str(req.payload.get('exam_id', ''))
    store.get_exam(exam_id)
    text = _note_text(req.payload)
    timestamp = store.now()
    note = dict(
        id=uuid.uuid4().hex, exam_id=exam_id, **{'class': str(req.payload.get('class', ''))[:60]},
        text=text, created_at=timestamp, updated_at=timestamp,
    )
    with store.db() as conn:
        store.insert_note(conn, note_id=note['id'], exam_id=exam_id, class_name=note['class'], text=text, created_at=timestamp, updated_at=timestamp)
    return note


@route('POST', r'/api/notes/([^/]+)/(update|delete)')
def post_note_action(req, note_id, action):
    with store.db() as conn:
        existing = store.get_note(conn, note_id)
        if existing is None:
            raise ValueError('找不到这条教研记录，请刷新后重试。')
        if action == 'delete':
            store.delete_note(conn, note_id)
            return dict(ok=True)
        text = _note_text(req.payload)
        cls = str(req.payload.get('class', existing['class_name']))[:60]
        timestamp = store.now()
        store.update_note(conn, note_id, class_name=cls, text=text, updated_at=timestamp)
    return dict(id=existing['id'], exam_id=existing['exam_id'], **{'class': cls}, text=text, created_at=existing['created_at'], updated_at=timestamp)


def _key_grade(payload: dict) -> str:
    grade = normalize_grade(payload.get('grade'))
    if not grade:
        raise ValueError('请先选择届别。')
    return grade


def _target_number(value, label: str):
    if value in (None, ''):
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise ValueError(f'{label}应为人数。')
    try:
        number = int(float(value))
    except ValueError as exc:
        raise ValueError(f'{label}应为人数。') from exc
    if not 0 <= number <= 2000:
        raise ValueError(f'{label}应在 0 至 2000 之间。')
    return number


def _score_line(value, label: str):
    if value in (None, ''):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f'{label}应为分数。') from exc
    if isinstance(value, bool) or not 0 <= number <= 1000:
        raise ValueError(f'{label}应在 0 至 1000 之间。')
    return int(number) if number.is_integer() else number


@route('POST', r'/api/class-targets')
def post_class_targets(req):
    """Save a cohort's class targets: {grade, rank_line, rank_line2, score_lines?, classes: {class: {top, top2}}}
    — headcount targets for 前rank_line / 前rank_line2 (blank = no target); score_lines {subject: score}
    judge those subjects by score (体育 ≥ 49) instead of their A tiers (blank = back to A tiers)."""
    grade = _key_grade(req.payload)
    line1 = _target_number(req.payload.get('rank_line'), '第一条名次线')
    line2 = _target_number(req.payload.get('rank_line2'), '第二条名次线')
    if not line1 or not line2:
        raise ValueError('名次线应为大于 0 的整数，例如 170 和 320。')
    if line2 <= line1:
        raise ValueError('第二条名次线应大于第一条，例如 170 和 320。')
    raw = req.payload.get('classes') or {}
    if not isinstance(raw, dict):
        raise ValueError('班级目标格式不正确。')
    classes = {}
    for cls, item in raw.items():
        cls = normalize_class(cls)
        if cls and isinstance(item, dict):
            classes[cls] = {'top': _target_number(item.get('top'), f'{cls}班总分A1（前{line1}）目标'),
                            'top2': _target_number(item.get('top2'), f'{cls}班A1+A2（前{line2}）目标')}
    score_lines = store.get_class_targets(grade)['score_lines']
    if 'score_lines' in req.payload:
        raw_lines = req.payload.get('score_lines') or {}
        if not isinstance(raw_lines, dict):
            raise ValueError('学科分数线格式不正确。')
        score_lines = {}
        for sub, line in raw_lines.items():
            line = _score_line(line, f'{sub}分数线')
            if line is not None:
                score_lines[str(sub)] = line
    store.set_class_targets(grade, {'rank_line': line1, 'rank_line2': line2, 'score_lines': score_lines, 'classes': classes})
    invalidate_cache()
    return dict(grade=grade, **store.get_class_targets(grade))


@route('POST', r'/api/key-students')
def post_key_students(req):
    """Add 重点人头: `items` [{class, name, student_no?, note?}] (single add) or pasted `text`."""
    grade = _key_grade(req.payload)
    items = req.payload.get('items')
    if items is None:
        items = parse_key_students_text(str(req.payload.get('text') or ''))
    if not isinstance(items, list) or not items:
        raise ValueError('没有识别到学生。每行写“班级 姓名”，例如：01 张三。')
    if len(items) > 2000:
        raise ValueError('单次最多添加 2000 名学生。')
    return dict(grade=grade, received=len(items), added=store.add_key_students(grade, [i for i in items if isinstance(i, dict)]))


@route('POST', r'/api/key-students/import')
def post_key_students_import(req):
    grade = _key_grade(req.payload)
    filename, content = read_upload(req.payload, default_name='重点人头.xlsx', label='重点人头名单', max_mb=5)
    items = parse_key_students_file(content, filename)
    if not items:
        raise ValueError('名单中没有学生姓名。')
    return dict(grade=grade, received=len(items), added=store.add_key_students(grade, items))


@route('POST', r'/api/key-students/delete')
def post_key_students_delete(req):
    grade = _key_grade(req.payload)
    ids = None if req.payload.get('all') else req.payload.get('ids')
    if ids is not None and not isinstance(ids, list):
        raise ValueError('请选择要移除的学生。')
    return dict(grade=grade, deleted=store.delete_key_students(grade, ids))


@route('POST', r'/api/teachers')
def post_teachers(req):
    exam_id = str(req.payload.get('exam_id', ''))
    store.get_exam(exam_id)
    rows = req.payload.get('rows', [])
    if not isinstance(rows, list) or len(rows) > 500:
        raise ValueError('教师配置数据格式不正确。')
    with store.db() as conn:
        updated = store.save_teachers_rows(conn, exam_id, rows)
        tmap = store.teachers_map(conn, exam_id)
    return dict(ok=True, updated=updated, teachers=_teacher_list(exam_id, tmap))


@route('POST', r'/api/teachers/import')
def post_teachers_import(req):
    filename, content = read_upload(req.payload, default_name='教师基本信息.xlsx')
    parsed = parse_teachers_workbook(content, filename, req.payload.get('password'))
    fallback_exam_id = str(req.payload.get('exam_id', '')).strip()
    grade = str(req.payload.get('grade', '')).strip()
    if fallback_exam_id and not grade:
        grade = store.exam_summary(store.get_exam(fallback_exam_id))['grade']
    elif fallback_exam_id:
        store.get_exam(fallback_exam_id)
    with store.db() as conn:
        by_name = {store.exam_summary(r)['name']: r['id'] for r in store.exam_rows(conn, grade=grade or None, summary_only=True)}
        grouped: dict[str, list[dict]] = {}
        unmatched_names: list[str] = []
        for item in parsed['rows']:
            target_id = fallback_exam_id or None
            if item['exam_name']:
                target_id = _match_exam_by_name(by_name, item['exam_name'])
                if target_id is None and fallback_exam_id and not parsed['has_exam_name']:
                    target_id = fallback_exam_id
                if target_id is None:
                    if item['exam_name'] not in unmatched_names:
                        unmatched_names.append(item['exam_name'])
                    continue
            if target_id:
                grouped.setdefault(target_id, []).append(item)
        updated_total = sum(store.save_teachers_rows(conn, eid, rows) for eid, rows in grouped.items())
    if not updated_total:
        raise ValueError('未能将任课教师记录匹配到已保存的考试，请确认“考试名称”与档案一致，或上传单场教师表。')
    warnings = ['以下考试名称尚未匹配到已保存考试，已跳过：' + '、'.join(unmatched_names[:10])] if unmatched_names else []
    return dict(ok=True, sheet=parsed['sheet'], matched_exams=len(grouped), updated=updated_total, subjects=parsed['subjects'], warnings=warnings)


# ================================================================ POST routes · briefs, cards, history, export

def _grade_bundle_for(payload: dict) -> tuple[str, list]:
    exam_id = str(payload.get('exam_id', '')).strip()
    if not exam_id:
        raise ValueError('请先选择一场已保存的考试。')
    summary = store.exam_summary(store.get_exam(exam_id))
    grade = str(payload.get('grade') or summary['grade'])
    return exam_id, grade_exam_bundle(grade)


@route('POST', r'/api/class-brief')
def post_class_brief(req):
    exam_id, grade_exams = _grade_bundle_for(req.payload)
    target_analysis = next((a for info, a, _ in grade_exams if info['id'] == exam_id), None)
    if target_analysis is None:
        raise ValueError('当前考试已归档或不属于所选年级。')
    key_matches = students.match_key_students(store.key_students(grade_exams[-1][0]['grade']), target_analysis)
    options = dict(
        high_ratio=_float_or_none(req.payload.get('high_ratio')),
        main_ratio=_float_or_none(req.payload.get('main_ratio')),
        compare_exam_id=str(req.payload.get('compare_exam_id') or '').strip() or None,
        key_ids={m['student_id'] for m in key_matches if m['matched']},
        targets=store.get_class_targets(grade_exams[-1][0]['grade']),
    )
    if req.payload.get('all_classes'):
        return dict(briefs=[build_class_brief(grade_exams, exam_id, cls, **options) for cls in target_analysis['classes']])
    cls = str(req.payload.get('class', '')).strip() or target_analysis['classes'][0]
    return build_class_brief(grade_exams, exam_id, cls, **options)


@route('POST', r'/api/student-cards')
def post_student_cards(req):
    exam_id, grade_exams = _grade_bundle_for(req.payload)
    return build_student_cards(
        grade_exams, exam_id,
        class_name=str(req.payload.get('class', '')).strip(), student_id=str(req.payload.get('student_id', '')).strip(),
    )


@route('POST', r'/api/history')
def post_history(req):
    return calculate_history(req.payload)


@route('POST', r'/api/export/xlsx')
def post_export_xlsx(req):
    return FileResponse(export_workbook(req.payload.get('analysis')), XLSX_MIME, '成绩分析结果.xlsx')


# ================================================================ POST routes · backup & S3

def _restore(snapshot: dict, mode: str) -> dict:
    try:
        return backup.restore_backup(snapshot, mode=mode)
    finally:
        invalidate_cache()


@route('POST', r'/api/restore')
def post_restore(req):
    return _restore(req.payload.get('backup', {}), str(req.payload.get('mode') or 'smart_merge'))


@route('POST', r'/api/s3/config')
def post_s3_config(req):
    if req.payload.get('clear'):
        store.delete_settings('s3_config', 's3_status')
        return dict(ok=True, config=s3_store.mask_config({}), status={})
    saved = save_s3_config(req.payload.get('config', req.payload))
    return dict(ok=True, config=s3_store.mask_config(saved), status=get_s3_status())


@route('POST', r'/api/s3/test')
def post_s3_test(req):
    raw_cfg = req.payload.get('config') if isinstance(req.payload.get('config'), dict) else get_s3_config()
    return s3_store.test_connection(_with_saved_secret(raw_cfg))


@route('POST', r'/api/s3/backup')
def post_s3_backup(req):
    res = s3_store.put_snapshot(configured_s3(), backup.build_backup(), label=str(req.payload.get('label', '')).strip())
    _record_s3_sync(res)
    return res


@route('POST', r'/api/s3/diff')
def post_s3_diff(req):
    key, snapshot = s3_store.get_snapshot(configured_s3(), req.payload.get('key'))
    return dict(backup.diff_backup(snapshot), key=key)


@route('POST', r'/api/s3/restore')
def post_s3_restore(req):
    mode = str(req.payload.get('mode') or 'smart_merge')
    key, snapshot = s3_store.get_snapshot(configured_s3(), req.payload.get('key'))
    return dict(ok=True, key=key, mode=mode, **_restore(snapshot, mode))


@route('POST', r'/api/s3/delete')
def post_s3_delete(req):
    return s3_store.delete_snapshot(configured_s3(), req.payload.get('key', ''))


# ================================================================ server

class Handler(BaseHTTPRequestHandler):
    server_version = f'RongqiaoXueji/{VERSION}'

    def log_message(self, fmt, *args):
        # Request paths only; never log uploaded records or passwords.
        log(fmt % args)

    def send(self, value, status=200, mime='application/json; charset=utf-8', filename=None):
        content = value if isinstance(value, bytes) else store.encode(value).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(content)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'same-origin')
        if filename:
            self.send_header('Content-Disposition', "attachment; filename*=UTF-8''" + quote(filename))
        self.end_headers()
        self.wfile.write(content)

    def error(self, text, status=400):
        self.send({'error': str(text)}, status)

    def dispatch(self, method: str, path: str, query: dict, payload: dict) -> bool:
        for pattern, handler in _ROUTES[method]:
            match = pattern.fullmatch(path)
            if match:
                result = handler(Request(query, payload, self.server), *match.groups())
                if isinstance(result, FileResponse):
                    self.send(result.content, mime=result.mime, filename=result.filename)
                else:
                    self.send(result)
                return True
        return False

    def serve_static(self, path: str):
        target = (WEB / (path.lstrip('/') or 'index.html')).resolve()
        if WEB.resolve() not in target.parents or not target.is_file():
            return self.error('页面不存在。', 404)
        mime = (mimetypes.guess_type(target.name)[0] or 'application/octet-stream') + (
            '; charset=utf-8' if target.suffix in ('.html', '.js', '.css') else ''
        )
        return self.send(target.read_bytes(), mime=mime)

    _FAILURE_MESSAGES = {
        'GET': '读取未完成，请查看启动窗口或重试。',
        'POST': '操作未完成，原有数据已保留。请检查文件格式或重试。',
    }

    def respond(self, method: str, run) -> None:
        """Error policy for every request.

        ValueError carries a user-facing message (400). Malformed requests (bad JSON, missing keys,
        wrong types) get a generic 400 without leaking internals. Anything else is logged and is a 500.
        """
        try:
            run()
        except json.JSONDecodeError:
            self.error('请求格式不正确。')
        except ValueError as exc:
            self.error(str(exc))
        except (KeyError, TypeError) as exc:
            log(f'{method} {urlparse(self.path).path} rejected malformed request: {type(exc).__name__}: {str(exc)[:120]}', error=True)
            self.error('请求内容不完整或格式不正确，请刷新页面后重试。')
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            log(f'{method} {urlparse(self.path).path} failed: {type(exc).__name__}: {str(exc)[:180]}', error=True)
            self.error(self._FAILURE_MESSAGES[method], 500)

    def _trusted_host(self) -> bool:
        """Only loopback host names are served; blocks DNS-rebinding pages from reading local records."""
        host = (self.headers.get('Host') or '').strip().lower()
        port = self.server.server_address[1]
        return host in {f'127.0.0.1:{port}', f'localhost:{port}', f'[::1]:{port}'}

    def do_GET(self):
        if not self._trusted_host():
            return self.error('仅允许通过本机地址访问。', 403)
        self.respond('GET', self._get)

    def do_POST(self):
        if not self._trusted_host():
            return self.error('仅允许通过本机地址访问。', 403)
        self.respond('POST', self._post)

    def _get(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if self.dispatch('GET', path, parse_qs(parsed.query), {}):
            return
        if path.startswith('/api/'):
            return self.error('没有这个接口。', 404)
        self.serve_static(path)

    def _post(self):
        origin = self.headers.get('Origin')
        if origin and urlparse(origin).netloc != self.headers.get('Host'):
            return self.error('此操作仅允许从本机软件页面发起。', 403)
        if 'application/json' not in self.headers.get('Content-Type', ''):
            return self.error('请使用软件页面提交。', 415)
        raw_length = self.headers.get('Content-Length', '0')
        length = int(raw_length) if raw_length.isdigit() else 0
        if length <= 0 or length > MAX_REQUEST:
            return self.error('请求过大或为空，文件请控制在20MB以内。', 413)
        payload = json.loads(self.rfile.read(length))
        if not isinstance(payload, dict):
            raise ValueError('请求格式不正确。')
        if not self.dispatch('POST', unquote(urlparse(self.path).path), {}, payload):
            self.error('没有这个操作。', 404)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=DEFAULT_PORT)
    parser.add_argument('--no-open', action='store_true')
    parser.add_argument('--page', choices=['', 'quick.html', 'leader.html'], default='')
    args = parser.parse_args()
    store.init_db()
    base_url = f'http://127.0.0.1:{args.port}/'
    url = base_url + args.page
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    except OSError as exc:
        from urllib.request import urlopen
        try:
            with urlopen(base_url + 'api/health', timeout=2) as response:
                running = json.load(response)
            if running.get('ok') is not True or running.get('storage') != '本机 SQLite':
                raise ValueError('other service')
        except Exception:
            raise SystemExit(f'启动地址已被其他程序使用，或暂时无法启动。请关闭占用端口的程序后重试：{url}') from exc
        print(f'融侨学迹已经在运行：{url}', flush=True)
        if not args.no_open:
            import webbrowser
            webbrowser.open(url)
        return
    print(f'融侨学迹已启动：{url}\n保持此窗口打开。按 Ctrl+C 或在网页中点击“关闭本机服务”可停止。\n数据目录：{store.DATA}', flush=True)
    if not args.no_open:
        import webbrowser
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
