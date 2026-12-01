"""SQLite persistence for 融侨学迹: data directory, schema and migrations, and every SQL statement.

Callers work with sqlite3.Row objects and plain dicts; no other module writes SQL
(enforced by tests/test_architecture.py). Functions taking `conn` join the caller's
transaction; functions without it open and commit their own connection.
"""
from __future__ import annotations

from datetime import datetime, timezone
from types import MappingProxyType
import json
import os
from pathlib import Path
import sqlite3
import uuid
from typing import Iterable

from workbook import exam_chronology_key, normalize_class, normalize_grade, resolve_term, term_conflict

DATA = Path(os.environ.get('ZHIXU_DATA_DIR', str(Path(__file__).resolve().parent / 'data'))).resolve()
DB_FILENAME = 'zhixu.sqlite3'
UNLOCK_SUBJECT = '__unlock__'

_EXAM_META_COLUMNS = (
    ('name', "TEXT NOT NULL DEFAULT ''"),
    ('grade', "TEXT NOT NULL DEFAULT ''"),
    ('term', "TEXT NOT NULL DEFAULT ''"),
    ('exam_date', "TEXT NOT NULL DEFAULT ''"),
    ('filename', "TEXT NOT NULL DEFAULT ''"),
    ('imported_at', "TEXT NOT NULL DEFAULT ''"),
    ('row_count', 'INTEGER NOT NULL DEFAULT 0'),
    ('subject_count', 'INTEGER NOT NULL DEFAULT 0'),
    ('edit_count', 'INTEGER NOT NULL DEFAULT 0'),
    ('data_version', 'INTEGER NOT NULL DEFAULT 1'),
    ('published_at', "TEXT NOT NULL DEFAULT ''"),
)
_SUMMARY_COLUMNS = (
    'id, name, grade, term, exam_date, filename, imported_at, row_count, subject_count, '
    'edit_count, data_version, published_at, rules, archived, created_at, updated_at'
)
# SQL pre-order = save order; `chronological` then applies the canonical cohort order (stable sort keeps
# save order as the final tie-breaker).
_SAVE_ORDER = 'created_at, rowid'
_ACTIVE_EDITS = f"exam_id=? AND revoked_at IS NULL AND subject != '{UNLOCK_SUBJECT}'"


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def encode(value) -> str:
    """Canonical compact JSON used for every stored document and API response."""
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def _json_dict(text) -> dict:
    try:
        value = json.loads(text) if text else {}
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


# ---------------------------------------------------------------- connection & schema

def db() -> sqlite3.Connection:
    DATA.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(DATA / DB_FILENAME), timeout=20)
    connection.row_factory = sqlite3.Row
    connection.execute('PRAGMA foreign_keys=ON')
    return connection


def init_db() -> None:
    with db() as conn:
        conn.execute('PRAGMA journal_mode=WAL')
        conn.executescript('''
          CREATE TABLE IF NOT EXISTS exams (
            id TEXT PRIMARY KEY, dataset TEXT NOT NULL, rules TEXT NOT NULL,
            archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
            name TEXT NOT NULL DEFAULT '', grade TEXT NOT NULL DEFAULT '',
            exam_date TEXT NOT NULL DEFAULT '', filename TEXT NOT NULL DEFAULT '',
            imported_at TEXT NOT NULL DEFAULT '', row_count INTEGER NOT NULL DEFAULT 0,
            subject_count INTEGER NOT NULL DEFAULT 0
          );
          CREATE TABLE IF NOT EXISTS notes (
            id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id),
            class_name TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS teachers (
            exam_id TEXT NOT NULL REFERENCES exams(id),
            class_name TEXT NOT NULL,
            homeroom TEXT NOT NULL DEFAULT '',
            subjects TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL,
            PRIMARY KEY (exam_id, class_name)
          );
          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS score_edits (
            id TEXT PRIMARY KEY,
            exam_id TEXT NOT NULL REFERENCES exams(id),
            row_id TEXT NOT NULL,
            source_row INTEGER,
            subject TEXT NOT NULL,
            old_value REAL,
            new_value REAL,
            reason TEXT NOT NULL,
            editor TEXT NOT NULL DEFAULT '',
            batch_id TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            revoked_at TEXT
          );
          CREATE INDEX IF NOT EXISTS idx_score_edits_exam_revoked ON score_edits(exam_id, revoked_at);
          CREATE INDEX IF NOT EXISTS idx_score_edits_exam_cell ON score_edits(exam_id, row_id, subject);
          CREATE TABLE IF NOT EXISTS item_analyses (
            exam_id TEXT NOT NULL REFERENCES exams(id),
            subject TEXT NOT NULL,
            filename TEXT NOT NULL DEFAULT '',
            dataset TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (exam_id, subject)
          );
          CREATE TABLE IF NOT EXISTS key_students (
            id TEXT PRIMARY KEY,
            grade TEXT NOT NULL,
            class_name TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL,
            student_no TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_key_students_grade ON key_students(grade);
        ''')
        existing_cols = {row['name'] for row in conn.execute('PRAGMA table_info(exams)').fetchall()}
        for col_name, col_def in _EXAM_META_COLUMNS:
            if col_name not in existing_cols:
                conn.execute(f'ALTER TABLE exams ADD COLUMN {col_name} {col_def}')
        note_cols = {row['name'] for row in conn.execute('PRAGMA table_info(notes)').fetchall()}
        if 'updated_at' not in note_cols:
            conn.execute("ALTER TABLE notes ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''")
            conn.execute("UPDATE notes SET updated_at=created_at WHERE updated_at=''")
        # Backfill metadata columns for legacy rows created before the columns existed.
        for row in conn.execute("SELECT id, dataset, created_at FROM exams WHERE name='' AND row_count=0").fetchall():
            d = json.loads(row['dataset'])
            conn.execute(
                'UPDATE exams SET name=?, grade=?, exam_date=?, filename=?, imported_at=?, row_count=?, subject_count=? WHERE id=?',
                (
                    d.get('name', '未命名考试'),
                    d.get('grade', '未分年级'),
                    d.get('date', ''),
                    d.get('filename', ''),
                    d.get('imported_at', row['created_at']),
                    len(d.get('rows', [])),
                    len(d.get('subjects', [])),
                    row['id'],
                ),
            )
        # Canonical cohort label and resolved term for legacy rows (idempotent: only rows that differ are rewritten).
        for row in conn.execute('SELECT id, dataset, grade, term FROM exams').fetchall():
            d = canonical_dataset(json.loads(row['dataset']))
            if (d['grade'], d.get('term', '')) != (row['grade'], row['term']):
                conn.execute(
                    'UPDATE exams SET grade=?, term=?, dataset=? WHERE id=?', (d['grade'], d.get('term', ''), encode(d), row['id'])
                )
        conn.execute(
            'CREATE INDEX IF NOT EXISTS idx_exams_archived_grade ON exams(archived, grade, exam_date, created_at)'
        )


# ---------------------------------------------------------------- settings

def get_setting(key: str) -> dict:
    with db() as conn:
        row = conn.execute('SELECT value FROM settings WHERE key=?', (key,)).fetchone()
    return _json_dict(row['value']) if row else {}


def get_setting_row(conn: sqlite3.Connection, key: str):
    """Raw (value, updated_at) row for merge decisions; None when unset."""
    return conn.execute('SELECT value, updated_at FROM settings WHERE key=?', (key,)).fetchone()


def set_setting(key: str, value: dict, *, updated_at: str | None = None, conn: sqlite3.Connection | None = None) -> None:
    sql = '''INSERT INTO settings(key, value, updated_at) VALUES(?,?,?)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at'''
    params = (key, encode(value), updated_at or now())
    if conn is not None:
        conn.execute(sql, params)
        return
    with db() as own:
        own.execute(sql, params)


def delete_settings(*keys: str) -> None:
    with db() as conn:
        conn.executemany('DELETE FROM settings WHERE key=?', [(k,) for k in keys])


# ---------------------------------------------------------------- exams

def exam_summary(row) -> dict:
    """Public summary of an exam row (any SELECT that includes the summary columns)."""
    return dict(
        id=row['id'],
        name=row['name'] or '未命名考试',
        grade=row['grade'] or '未分年级',
        term=str(row['term'] or ''),
        term_conflict=term_conflict(str(row['term'] or ''), row['grade'], row['exam_date']),
        date=row['exam_date'] or '',
        filename=row['filename'] or '',
        imported_at=row['imported_at'] or row['created_at'],
        row_count=row['row_count'],
        subject_count=row['subject_count'],
        edit_count=int(row['edit_count'] or 0),
        data_version=int(row['data_version'] or 1),
        published_at=str(row['published_at'] or ''),
        rules=json.loads(row['rules']),
        archived=bool(row['archived']),
        created_at=row['created_at'],
    )


def find_exam(conn: sqlite3.Connection, exam_id: str):
    return conn.execute('SELECT * FROM exams WHERE id=?', (exam_id,)).fetchone()


def get_exam(exam_id: str):
    """The exam row, or ValueError with a user-facing message when it does not exist."""
    with db() as conn:
        row = find_exam(conn, exam_id)
    if row is None:
        raise ValueError('找不到这场考试，请刷新考试列表。')
    return row


def exam_exists(conn: sqlite3.Connection, exam_id: str) -> bool:
    return conn.execute('SELECT 1 FROM exams WHERE id=?', (exam_id,)).fetchone() is not None


def exam_rows(
    conn: sqlite3.Connection,
    *,
    grade: str | None = None,
    archived: bool = False,
    newest_first: bool = False,
    exclude_id: str | None = None,
    summary_only: bool = False,
) -> list[sqlite3.Row]:
    """Exams filtered by archive state and optional grade, in chronological (or reverse) order."""
    clauses, params = ['archived=?'], [1 if archived else 0]
    if grade is not None:
        clauses.append('grade=?')
        params.append(normalize_grade(grade) or '未分年级')
    if exclude_id is not None:
        clauses.append('id!=?')
        params.append(exclude_id)
    columns = _SUMMARY_COLUMNS if summary_only else '*'
    rows = chronological(conn.execute(
        f'SELECT {columns} FROM exams WHERE {" AND ".join(clauses)} ORDER BY {_SAVE_ORDER}', params
    ).fetchall())
    return rows[::-1] if newest_first else rows


def chronological(rows: list) -> list:
    """The only exam order: term → date → 期中/半期 before 期末 → save order (rows must arrive in save order)."""
    return sorted(rows, key=lambda r: exam_chronology_key(r['name'], r['term'], r['exam_date']))


def has_other_active_exams(conn: sqlite3.Connection, grade: str, exclude_id: str) -> bool:
    return conn.execute(
        'SELECT 1 FROM exams WHERE archived=0 AND grade=? AND id!=? LIMIT 1', (grade, exclude_id)
    ).fetchone() is not None


def list_exam_summaries(*, archived: bool = False) -> list[dict]:
    """Exam list for the archive page: cohorts by latest exam date, each cohort newest first."""
    with db() as conn:
        rows = conn.execute(
            f'SELECT {_SUMMARY_COLUMNS} FROM exams WHERE archived=? ORDER BY {_SAVE_ORDER}',
            (1 if archived else 0,),
        ).fetchall()
    cohorts: dict[str, list] = {}
    for row in rows:
        cohorts.setdefault(row['grade'], []).append(row)
    ordered = [chronological(group)[::-1] for group in cohorts.values()]
    ordered.sort(key=lambda group: max(r['exam_date'] for r in group), reverse=True)
    return [exam_summary(r) for group in ordered for r in group]


def all_rows(conn: sqlite3.Connection, table: str, order: str = '') -> list[sqlite3.Row]:
    if table not in ('exams', 'notes', 'teachers', 'score_edits', 'key_students'):
        raise ValueError(table)
    return conn.execute(f'SELECT * FROM {table}{" ORDER BY " + order if order else ""}').fetchall()


def canonical_dataset(dataset: dict) -> dict:
    """Dataset with the canonical cohort label and a resolved term (user choice → exam name → cohort + date)."""
    grade = normalize_grade(dataset.get('grade')) or '未分年级'
    name = dataset.get('name', '未命名考试')
    term = resolve_term(name, dataset.get('term', ''), grade, dataset.get('date', ''))
    return {**dataset, 'grade': grade, **({'term': term} if term or 'term' in dataset else {})}


def dataset_meta(dataset: dict, fallback_created_at: str) -> tuple:
    """Denormalized exam columns (name, grade, term, exam_date, filename, imported_at, row_count, subject_count)."""
    dataset = canonical_dataset(dataset)
    return (
        dataset.get('name', '未命名考试'),
        dataset['grade'],
        dataset.get('term', ''),
        dataset.get('date', ''),
        dataset.get('filename', ''),
        dataset.get('imported_at', fallback_created_at),
        len(dataset.get('rows', [])),
        len(dataset.get('subjects', [])),
    )


def upsert_exam(conn: sqlite3.Connection, dataset: dict, rules: dict, timestamp: str) -> None:
    """Insert a new exam or replace dataset/rules/metadata of an existing one (keeps edits & version)."""
    conn.execute(
        '''INSERT INTO exams(
             id, dataset, rules, created_at, updated_at,
             name, grade, term, exam_date, filename, imported_at, row_count, subject_count
           ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET
             dataset=excluded.dataset, rules=excluded.rules, updated_at=excluded.updated_at,
             name=excluded.name, grade=excluded.grade, term=excluded.term, exam_date=excluded.exam_date,
             filename=excluded.filename, imported_at=excluded.imported_at,
             row_count=excluded.row_count, subject_count=excluded.subject_count''',
        (dataset['id'], encode(canonical_dataset(dataset)), encode(rules), timestamp, timestamp, *dataset_meta(dataset, timestamp)),
    )


def insert_exam_snapshot(conn: sqlite3.Connection, item: dict, *, created_at: str, updated_at: str) -> None:
    """Insert an exam exactly as captured in a backup (archive flag, version and publish state kept)."""
    conn.execute(
        '''INSERT INTO exams(
             id, dataset, rules, archived, created_at, updated_at,
             name, grade, term, exam_date, filename, imported_at, row_count, subject_count,
             edit_count, data_version, published_at
           ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)''',
        (
            item['id'], encode(canonical_dataset(item['dataset'])), encode(item.get('rules', {})), int(bool(item.get('archived'))),
            created_at, updated_at, *dataset_meta(item['dataset'], created_at),
            max(1, int(item.get('data_version') or 1)), str(item.get('published_at') or ''),
        ),
    )


def replace_exam_snapshot(conn: sqlite3.Connection, item: dict, *, created_at: str, updated_at: str, data_version: int) -> None:
    conn.execute(
        '''UPDATE exams SET
             dataset=?, rules=?, archived=?, updated_at=?,
             name=?, grade=?, term=?, exam_date=?, filename=?, imported_at=?, row_count=?, subject_count=?,
             data_version=?, published_at=?
           WHERE id=?''',
        (
            encode(canonical_dataset(item['dataset'])), encode(item.get('rules', {})), int(bool(item.get('archived'))), updated_at,
            *dataset_meta(item['dataset'], created_at), data_version, str(item.get('published_at') or ''), item['id'],
        ),
    )


_UPDATABLE_EXAM_COLUMNS = frozenset({
    'dataset', 'rules', 'name', 'grade', 'term', 'exam_date', 'archived', 'published_at',
    'subject_count', 'edit_count', 'data_version', 'updated_at',
})


def update_exam(conn: sqlite3.Connection, exam_id: str, **columns) -> None:
    """Update whitelisted exam columns; dict/list values (dataset, rules) are JSON-encoded."""
    unknown = set(columns) - _UPDATABLE_EXAM_COLUMNS
    if unknown or not columns:
        raise ValueError(f'invalid exam columns: {sorted(unknown)}')
    names = list(columns)
    values = [encode(v) if isinstance(v, (dict, list)) else v for v in columns.values()]
    conn.execute(f'UPDATE exams SET {", ".join(f"{n}=?" for n in names)} WHERE id=?', (*values, exam_id))


def delete_exam(conn: sqlite3.Connection, exam_id: str) -> None:
    for table in ('item_analyses', 'score_edits', 'teachers', 'notes'):
        conn.execute(f'DELETE FROM {table} WHERE exam_id=?', (exam_id,))
    conn.execute('DELETE FROM exams WHERE id=?', (exam_id,))


# ---------------------------------------------------------------- score edits (correction overlay)

def active_edit_rows(conn: sqlite3.Connection, exam_id: str) -> list[sqlite3.Row]:
    """Active (non-revoked, non-audit) corrections in application order."""
    return conn.execute(
        f'''SELECT id, row_id, source_row, subject, old_value, new_value, reason, created_at
            FROM score_edits WHERE {_ACTIVE_EDITS} ORDER BY created_at ASC, rowid ASC''',
        (exam_id,),
    ).fetchall()


def edit_history_rows(conn: sqlite3.Connection, exam_id: str) -> list[sqlite3.Row]:
    return conn.execute(
        'SELECT * FROM score_edits WHERE exam_id=? ORDER BY created_at DESC, rowid DESC', (exam_id,)
    ).fetchall()


def get_edit(conn: sqlite3.Connection, edit_id: str, exam_id: str | None = None):
    if exam_id is None:
        return conn.execute('SELECT * FROM score_edits WHERE id=?', (edit_id,)).fetchone()
    return conn.execute('SELECT * FROM score_edits WHERE id=? AND exam_id=?', (edit_id, exam_id)).fetchone()


def insert_edit(
    conn: sqlite3.Connection,
    *,
    edit_id: str,
    exam_id: str,
    row_id: str,
    source_row,
    subject: str,
    old_value,
    new_value,
    reason: str,
    editor: str,
    batch_id: str,
    created_at: str,
    revoked_at: str | None = None,
) -> None:
    conn.execute(
        '''INSERT INTO score_edits(
             id, exam_id, row_id, source_row, subject, old_value, new_value,
             reason, editor, batch_id, created_at, revoked_at
           ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
        (edit_id, exam_id, row_id, source_row, subject, old_value, new_value,
         reason, editor, batch_id, created_at, revoked_at),
    )


def revoke_edit(conn: sqlite3.Connection, edit_id: str, revoked_at: str) -> None:
    conn.execute('UPDATE score_edits SET revoked_at=? WHERE id=?', (revoked_at, edit_id))


def refresh_edit_count(conn: sqlite3.Connection, exam_id: str, *, timestamp: str | None, bump_version: bool) -> tuple[int, int]:
    """Recount active corrections into exams.edit_count; optionally bump data_version and updated_at.

    Returns (edit_count, data_version). Every change to the effective scores of an exam must go
    through a version bump so cached analyses and printed "数据版本 vN" labels stay truthful.
    """
    count = int(conn.execute(f'SELECT COUNT(*) AS cnt FROM score_edits WHERE {_ACTIVE_EDITS}', (exam_id,)).fetchone()['cnt'])
    row = conn.execute('SELECT data_version FROM exams WHERE id=?', (exam_id,)).fetchone()
    version = int(row['data_version'] or 1) if row else 1
    if bump_version:
        version += 1
        conn.execute(
            'UPDATE exams SET edit_count=?, data_version=?, updated_at=? WHERE id=?',
            (count, version, timestamp, exam_id),
        )
    else:
        conn.execute('UPDATE exams SET edit_count=? WHERE id=?', (count, exam_id))
    return count, version


# ---------------------------------------------------------------- teachers

def teachers_map(conn: sqlite3.Connection, exam_id: str) -> dict:
    """{class_name: {'homeroom': str, 'subjects': {subject: teacher}}} for one exam."""
    rows = conn.execute('SELECT class_name, homeroom, subjects FROM teachers WHERE exam_id=?', (exam_id,)).fetchall()
    return {row['class_name']: {'homeroom': row['homeroom'] or '', 'subjects': _json_dict(row['subjects'])} for row in rows}


def save_teachers_rows(conn: sqlite3.Connection, exam_id: str, rows: Iterable[dict]) -> int:
    timestamp = now()
    count = 0
    for item in rows:
        if not isinstance(item, dict):
            continue
        cls = normalize_class(item.get('class', ''))
        if not cls:
            continue
        homeroom = str(item.get('homeroom', '')).strip()[:60]
        raw_subs = item.get('subjects', {})
        subs = {}
        if isinstance(raw_subs, dict):
            for k, v in raw_subs.items():
                key, val = str(k).strip()[:40], str(v).strip()[:60]
                if key and val:
                    subs[key] = val
        conn.execute(
            '''INSERT INTO teachers(exam_id, class_name, homeroom, subjects, updated_at)
               VALUES(?,?,?,?,?)
               ON CONFLICT(exam_id, class_name) DO UPDATE SET
                 homeroom=excluded.homeroom, subjects=excluded.subjects, updated_at=excluded.updated_at''',
            (exam_id, cls, homeroom, encode(subs), timestamp),
        )
        count += 1
    return count


def teacher_row(conn: sqlite3.Connection, exam_id: str, class_name: str):
    return conn.execute('SELECT * FROM teachers WHERE exam_id=? AND class_name=?', (exam_id, class_name)).fetchone()


def insert_teacher_snapshot(conn, exam_id: str, class_name: str, homeroom: str, subjects: str, updated_at: str) -> None:
    conn.execute(
        'INSERT INTO teachers(exam_id, class_name, homeroom, subjects, updated_at) VALUES(?,?,?,?,?)',
        (exam_id, class_name, homeroom, subjects, updated_at),
    )


def replace_teacher_snapshot(conn, exam_id: str, class_name: str, homeroom: str, subjects: str, updated_at: str) -> None:
    conn.execute(
        'UPDATE teachers SET homeroom=?, subjects=?, updated_at=? WHERE exam_id=? AND class_name=?',
        (homeroom, subjects, updated_at, exam_id, class_name),
    )


# ---------------------------------------------------------------- notes (教研记录)

def note_rows(conn: sqlite3.Connection, exam_id: str | None = None) -> list[sqlite3.Row]:
    """Notes newest first, for one exam or all exams."""
    if exam_id is None:
        return conn.execute('SELECT * FROM notes ORDER BY created_at DESC, rowid DESC').fetchall()
    return conn.execute('SELECT * FROM notes WHERE exam_id=? ORDER BY created_at DESC, rowid DESC', (exam_id,)).fetchall()


def get_note(conn: sqlite3.Connection, note_id: str):
    return conn.execute('SELECT * FROM notes WHERE id=?', (note_id,)).fetchone()


def insert_note(conn, *, note_id: str, exam_id: str, class_name: str, text: str, created_at: str, updated_at: str) -> None:
    conn.execute(
        'INSERT INTO notes(id, exam_id, class_name, text, created_at, updated_at) VALUES(?,?,?,?,?,?)',
        (note_id, exam_id, class_name, text, created_at, updated_at),
    )


def update_note(conn, note_id: str, *, class_name: str, text: str, updated_at: str) -> None:
    conn.execute('UPDATE notes SET class_name=?, text=?, updated_at=? WHERE id=?', (class_name, text, updated_at, note_id))


def delete_note(conn, note_id: str) -> None:
    conn.execute('DELETE FROM notes WHERE id=?', (note_id,))


# ---------------------------------------------------------------- item analyses (小题分)

def item_analysis_rows(conn: sqlite3.Connection, exam_id: str) -> list[sqlite3.Row]:
    return conn.execute(
        'SELECT subject, filename, dataset, updated_at FROM item_analyses WHERE exam_id=? ORDER BY subject', (exam_id,)
    ).fetchall()


def save_item_analysis(conn, exam_id: str, subject: str, filename: str, dataset: dict, updated_at: str) -> None:
    conn.execute(
        '''INSERT INTO item_analyses(exam_id, subject, filename, dataset, updated_at)
           VALUES(?,?,?,?,?)
           ON CONFLICT(exam_id, subject) DO UPDATE SET
             filename=excluded.filename, dataset=excluded.dataset, updated_at=excluded.updated_at''',
        (exam_id, subject, filename, encode(dataset), updated_at),
    )


def delete_item_analysis(conn, exam_id: str, subject: str) -> None:
    conn.execute('DELETE FROM item_analyses WHERE exam_id=? AND subject=?', (exam_id, subject))


# ---------------------------------------------------------------- 年级重点人头

def key_students(grade: str) -> list[dict]:
    """Saved 重点人头 entries of one cohort, in entry order."""
    with db() as conn:
        rows = conn.execute(
            'SELECT * FROM key_students WHERE grade=? ORDER BY class_name, created_at, rowid', (normalize_grade(grade),)
        ).fetchall()
    return [dict(r) for r in rows]


def add_key_students(grade: str, items: Iterable[dict], *, created_at: str | None = None, ids: Iterable[str] | None = None) -> int:
    """Insert entries not yet on the cohort list (same 学号, or same 班级+姓名); returns how many were added."""
    grade = normalize_grade(grade)
    timestamp = created_at or now()
    id_iter = iter(ids) if ids is not None else None
    added = 0
    with db() as conn:
        existing = conn.execute('SELECT class_name, name, student_no FROM key_students WHERE grade=?', (grade,)).fetchall()
        seen = {('no', r['student_no']) for r in existing if r['student_no']} | {('cn', r['class_name'], r['name']) for r in existing}
        for item in items:
            name = str(item.get('name') or '').strip()
            if not name:
                continue
            cls = normalize_class(item.get('class') or item.get('class_name') or '')
            no = str(item.get('student_no') or '').strip()
            keys = {('cn', cls, name)} | ({('no', no)} if no else set())
            entry_id = next(id_iter) if id_iter is not None else uuid.uuid4().hex
            if keys & seen:
                continue
            seen |= keys
            conn.execute(
                'INSERT OR IGNORE INTO key_students(id, grade, class_name, name, student_no, note, created_at) VALUES(?,?,?,?,?,?,?)',
                (entry_id, grade, cls, name[:40], no[:40], str(item.get('note') or '')[:100], timestamp),
            )
            added += 1
    return added


def delete_key_students(grade: str, ids: Iterable[str] | None = None) -> int:
    """Delete the given entries of a cohort, or the whole cohort list when `ids` is None."""
    grade = normalize_grade(grade)
    with db() as conn:
        if ids is None:
            return conn.execute('DELETE FROM key_students WHERE grade=?', (grade,)).rowcount
        return sum(conn.execute('DELETE FROM key_students WHERE grade=? AND id=?', (grade, str(i))).rowcount for i in ids)


# ---------------------------------------------------------------- 班级目标（按届别）

CLASS_TARGETS_PREFIX = 'class_targets:'
DEFAULT_RANK_LINE = 160
DEFAULT_RANK_LINE2 = 320
DEFAULT_SCORE_LINES = MappingProxyType({'体育': 49})


def get_class_targets(grade: str) -> dict:
    """{rank_line, rank_line2, score_lines, classes: {class: {top, top2}}} for a cohort: the two total-score rank
    lines (前160 / 前320 by default) that 重点人头, class targets and the 优生 page all use, and the subjects judged by
    a score line instead of their A tiers (体育 ≥ 49 by default)."""
    value = get_setting(CLASS_TARGETS_PREFIX + normalize_grade(grade))
    line1 = int(value.get('rank_line') or DEFAULT_RANK_LINE)
    line2 = int(value.get('rank_line2') or max(DEFAULT_RANK_LINE2, line1 + 1))
    score_lines = value.get('score_lines')
    return {'rank_line': line1, 'rank_line2': line2,
            'score_lines': dict(DEFAULT_SCORE_LINES) if score_lines is None else score_lines,
            'classes': value.get('classes') or {}}


def set_class_targets(grade: str, value: dict, *, updated_at: str | None = None) -> None:
    set_setting(CLASS_TARGETS_PREFIX + normalize_grade(grade), value, updated_at=updated_at)


def settings_with_prefix(prefix: str) -> list[dict]:
    with db() as conn:
        rows = conn.execute('SELECT key, value, updated_at FROM settings WHERE key LIKE ?', (prefix + '%',)).fetchall()
    return [{'key': r['key'], 'value': _json_dict(r['value']), 'updated_at': r['updated_at']} for r in rows]

