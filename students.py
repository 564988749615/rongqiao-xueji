"""Cross-exam student lookup: quick search and the growth profile drawer (档案成长轨迹).

Pure functions over already-computed exam analyses; callers supply (summary, analysis) pairs
in chronological order and note rows, so this module never touches storage or HTTP.
"""
from __future__ import annotations

from engine import mean_std
from history import calc_pr, calc_t_score

SEARCH_LIMIT = 20
PROFILE_NOTE_LIMIT = 12


def _weak_subjects(student: dict) -> list[str]:
    return [w['subject'] for w in (student.get('weak') or []) if isinstance(w, dict) and w.get('subject')]


def search(exams_newest_first: list[tuple[dict, dict]], query: str) -> list[dict]:
    """Students whose name / class / id contains `query`, grouped per grade and identity."""
    q = query.strip().lower()
    if not q:
        return []
    grouped: dict[tuple, dict] = {}
    for info, ana in exams_newest_first:
        grade = info['grade']
        for s in ana['students']:
            if q not in f"{s.get('name', '')} {s.get('class', '')} {s.get('id', '')}".lower():
                continue
            reliable = bool(s.get('identity_reliable'))
            key = (grade, s['id']) if reliable else (grade, s.get('class', ''), s.get('name', ''))
            if key in grouped:
                grouped[key]['exam_count'] += 1
                continue
            grouped[key] = {
                'grade': grade,
                'student_id': s['id'],
                'identity_reliable': reliable,
                'name': s.get('name', ''),
                'class': s.get('class', ''),
                'exam_id': info['id'],
                'exam_name': info['name'],
                'exam_date': info['date'],
                'exam_count': 1,
                'total': s.get('total'),
                'rank': s.get('rank'),
                'class_rank': s.get('class_rank'),
                'total_level': (s.get('levels') or {}).get('总分') or '',
                'weak': _weak_subjects(s)[:3],
            }

    def relevance(item):
        name = str(item['name']).lower()
        return 0 if name == q else (1 if name.startswith(q) else 2), item['exam_date'] or ''

    return sorted(grouped.values(), key=relevance)[:SEARCH_LIMIT]


def _find_student(ana: dict, student_id: str, name: str, class_name: str) -> dict | None:
    rec = next((s for s in ana['students'] if s['id'] == student_id), None) if student_id else None
    if rec is None and name:
        rec = next(
            (s for s in ana['students'] if s.get('name') == name and (not class_name or s.get('class') == class_name)),
            None,
        )
    return rec


def _headline(history_items: list[dict], pr_delta, persistent_weak: list[dict]) -> str:
    """Deterministic one-sentence status summary shown at the top of the profile drawer."""
    latest = history_items[-1]
    parts = []
    if len(history_items) >= 2:
        prev_item = history_items[-2]
        step_pr = (
            round(latest['pr'] - prev_item['pr'], 1)
            if (prev_item.get('pr') is not None and latest.get('pr') is not None) else None
        )
        if pr_delta is not None:
            if pr_delta >= 5:
                parts.append(f'近 {len(history_items)} 场整体呈上升态势（较首考 PR +{pr_delta:.1f}）')
            elif pr_delta <= -5:
                parts.append(f'近 {len(history_items)} 场相对位次有所回落（较首考 PR {pr_delta:.1f}）')
            else:
                parts.append(f'近 {len(history_items)} 场整体表现平稳（较首考 PR {pr_delta:+.1f}）')
        if step_pr is not None and abs(step_pr) >= 3:
            parts.append(f'较上次「{prev_item["exam_name"]}」{"进步" if step_pr > 0 else "下滑"} {abs(step_pr):.1f} 个百分位')
    else:
        pr_txt = f'超越年级 {latest["pr"]:.1f}% 同学' if latest.get('pr') is not None else '暂无年级百分位'
        parts.append(f'当前已关联 1 场考试（{latest["exam_name"]}），总评 {latest["total_level"]}，{pr_txt}')
    if persistent_weak:
        pw = persistent_weak[0]
        if pw['hits'] >= 2:
            parts.append(f'{pw["subject"]}连续 {pw["hits"]}/{pw["total_exams"]} 次为薄弱项，建议优先面批补弱')
        else:
            parts.append(f'本次优先关注 {pw["subject"]} 短板')
    else:
        parts.append('各学科整体较为均衡')
    return '；'.join(parts) + '。'


def profile(
    exams_oldest_first: list[tuple[dict, dict]],
    notes_newest_first: list,
    *,
    student_id: str = '',
    name: str = '',
    class_name: str = '',
) -> dict:
    """Growth profile of one student across exams: history, PR / T trend, persistent weak subjects, notes."""
    if not (student_id or name):
        raise ValueError('请提供学生标识或姓名。')
    history_items = []
    weak_counter: dict[str, int] = {}
    matched_student = None
    matched_exam_ids = set()
    matched_classes = set()
    for info, ana in exams_oldest_first:
        rec = _find_student(ana, student_id, name, class_name)
        if rec is None:
            continue
        matched_student = rec
        matched_exam_ids.add(info['id'])
        matched_classes.add(rec.get('class', ''))
        parts = int(ana['summary'].get('participants') or 0)
        totals = [float(x['total']) for x in ana['students'] if x.get('rank') is not None and x.get('total') is not None]
        g_mean, g_std = mean_std(totals)
        weak_list = _weak_subjects(rec)
        for sub_w in weak_list[:2]:
            weak_counter[sub_w] = weak_counter.get(sub_w, 0) + 1
        history_items.append({
            'exam_id': info['id'],
            'exam_name': info['name'],
            'date': info['date'],
            'grade': info['grade'],
            'class': rec.get('class', ''),
            'total': rec.get('total'),
            'rank': rec.get('rank'),
            'class_rank': rec.get('class_rank'),
            'participants': parts,
            'pr': calc_pr(rec.get('rank'), parts),
            't_score': calc_t_score(rec.get('total'), g_mean, g_std),
            'total_grade': (rec.get('grades') or {}).get('总分') or '—',
            'total_level': (rec.get('levels') or {}).get('总分') or '—',
            'subjects': ana['subjects'],
            'scores': rec.get('scores') or {},
            'ranks': rec.get('ranks') or {},
            'levels': rec.get('levels') or {},
            'weak': weak_list,
        })
    if not history_items or matched_student is None:
        raise ValueError('未找到该学生的考试档案记录。')

    stu_name = matched_student.get('name', name)
    related_notes = []
    for nr in notes_newest_first:
        txt = nr['text'] or ''
        mentions = bool(stu_name and stu_name in txt)
        same_exam_class = nr['exam_id'] in matched_exam_ids and (nr['class_name'] in matched_classes or not nr['class_name'])
        if same_exam_class or mentions:
            related_notes.append({
                'id': nr['id'],
                'exam_id': nr['exam_id'],
                'class': nr['class_name'],
                'text': txt,
                'created_at': nr['created_at'],
                'mentions_student': mentions,
            })

    first_pr, last_pr = history_items[0].get('pr'), history_items[-1].get('pr')
    pr_delta = (
        round(last_pr - first_pr, 1)
        if (len(history_items) >= 2 and first_pr is not None and last_pr is not None) else None
    )
    persistent_weak = [
        {'subject': sub, 'hits': cnt, 'total_exams': len(history_items)}
        for sub, cnt in sorted(weak_counter.items(), key=lambda kv: (-kv[1], kv[0]))
        if cnt >= 2 or len(history_items) == 1
    ][:4]
    latest = history_items[-1]
    return dict(
        student=dict(
            id=matched_student['id'],
            name=stu_name,
            grade=latest['grade'],
            class_name=latest['class'],
            identity_reliable=bool(matched_student.get('identity_reliable')),
            latest_exam_id=latest['exam_id'],
            latest_exam_name=latest['exam_name'],
            latest_total=latest['total'],
            latest_rank=latest['rank'],
            latest_class_rank=latest['class_rank'],
            latest_pr=latest['pr'],
            latest_t=latest['t_score'],
            latest_level=latest['total_level'],
            pr_delta=pr_delta,
            exam_count=len(history_items),
            headline_summary=_headline(history_items, pr_delta, persistent_weak),
        ),
        history=history_items,
        persistent_weak=persistent_weak,
        notes=related_notes[:PROFILE_NOTE_LIMIT],
    )


def match_key_students(entries: list[dict], analysis: dict) -> list[dict]:
    """Resolve saved 重点人头 entries to students of one exam: 学号, else 班级+姓名, else a name unique in the grade.

    Ambiguous names are never guessed; unmatched entries come back with student_id None.
    """
    students = [s for s in analysis.get('students', []) if s.get('eligible', True)]
    by_id = {s['id']: s for s in students}
    by_class_name = {(s['class'], s['name']): s for s in students}
    by_name: dict[str, list] = {}
    for s in students:
        by_name.setdefault(s['name'], []).append(s)
    out = []
    for entry in entries:
        no, cls, name = entry.get('student_no') or '', entry.get('class_name') or '', entry.get('name') or ''
        hit, how = None, ''
        if no and f'student:{no}' in by_id:
            hit, how = by_id[f'student:{no}'], '学号'
        elif cls and (cls, name) in by_class_name:
            hit, how = by_class_name[(cls, name)], '班级+姓名'
        elif len(by_name.get(name, [])) == 1:
            hit, how = by_name[name][0], '全年级唯一姓名'
        out.append({**entry, 'student_id': hit['id'] if hit else None, 'matched_class': hit['class'] if hit else '',
                    'matched': hit is not None, 'how': how if hit else
                    ('全年级有重名，请补充班级或学号' if len(by_name.get(name, [])) > 1 else '本次考试中未找到')})
    return out
