"""20%/40% dual-line class situation analysis and printable templates for 融侨学迹."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
import math
from typing import Any

from engine import cutoff as calc_cutoff, mean_std, rank_position, rounded
from workbook import class_sort_key, normalize_class, subject_sort_key

TEMPLATE1_LEADER_TOP = (50, 100, 200, 300, 400, 500, 600, 700, 800)
TEMPLATE1_TEACHER_TOP = (200, 300, 400, 500, 600, 700, 800)
TEMPLATE2_SUBJECT_TOP = (100, 150, 200, 250, 300, 350, 400, 450, 500)
ALL_TRACKED_TOP = tuple(sorted(set(TEMPLATE1_LEADER_TOP) | set(TEMPLATE2_SUBJECT_TOP)))
WEAK_RANK_CUTOFFS = (200, 400, 600)


def _eval_ratio(analysis: dict, ratio: float) -> dict:
    active = [s for s in analysis["students"] if s.get("eligible")]
    n = len(active)
    rounding = (analysis.get("rules") or {}).get("cutoff_rounding", "floor")
    k = rank_position(n, ratio, rounding)
    totals = [s["total"] for s in active]
    total_cut = calc_cutoff(totals, k)
    elite_ids = {s["id"] for s in active if total_cut["score"] is not None and s["total"] >= total_cut["score"]}
    subject_cutoffs = {}
    subject_achievers = {}
    for sub in analysis["subjects"]:
        values = [s["scores"][sub] for s in active if s["scores"].get(sub) is not None]
        cut = calc_cutoff(values, k)
        subject_cutoffs[sub] = cut
        subject_achievers[sub] = {
            s["id"] for s in active
            if s["scores"].get(sub) is not None and cut["score"] is not None and s["scores"][sub] >= cut["score"]
        }
    return {
        "ratio": ratio,
        "k": k,
        "total_cutoff": total_cut,
        "elite_ids": elite_ids,
        "subject_cutoffs": subject_cutoffs,
        "subject_achievers": subject_achievers,
    }


def _pct(part: int, whole: int) -> float | None:
    if not whole:
        return None
    return rounded(part / whole * 100, 1)


def _diff(curr: float | int | None, base: float | int | None, digits: int = 1):
    if curr is None or base is None:
        return None
    val = curr - base
    return int(val) if digits == 0 else rounded(val, digits)


def _quantile(sorted_vals: list[float], p: float) -> float | None:
    if not sorted_vals:
        return None
    n = len(sorted_vals)
    if n == 1:
        return rounded(sorted_vals[0], 1)
    pos = (n - 1) * p
    lo = int(math.floor(pos))
    hi = min(n - 1, lo + 1)
    frac = pos - lo
    return rounded(sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * frac, 1)


def _classify_distribution_shape(
    totals: list[float],
    *,
    mean: float | None,
    std: float | None,
    grade_std: float | None,
    high_rate: float | None,
    bottom20_rate: float | None,
) -> dict:
    """Classify class total-score distribution shape using mean vs median and tail shares."""
    vals = sorted(float(v) for v in totals if v is not None)
    n = len(vals)
    median = _quantile(vals, 0.5)
    q25 = _quantile(vals, 0.25)
    q75 = _quantile(vals, 0.75)
    iqr = rounded(q75 - q25, 1) if (q75 is not None and q25 is not None) else None
    gap = rounded(mean - median, 1) if (mean is not None and median is not None) else None

    if n < 5 or mean is None or median is None:
        return {
            "type": "insufficient",
            "label": "样本偏少",
            "focus": "有效样本不足 5 人，暂不作分布形态判型",
            "tone": "neutral",
            "median": median,
            "q25": q25,
            "q75": q75,
            "iqr": iqr,
            "mean_median_gap": gap,
            "summary": "",
        }

    h_rate = float(high_rate or 0.0)
    b_rate = float(bottom20_rate or 0.0)
    skew_thr = max(3.0, (float(std) * 0.12) if std else 3.0)
    wide_std = bool(std is not None and grade_std and grade_std > 0 and std >= grade_std * 1.15)
    narrow_std = bool(std is not None and grade_std and grade_std > 0 and std <= grade_std * 0.88)

    if (h_rate >= 24.0 and b_rate >= 24.0) or (wide_std and h_rate >= 20.0 and b_rate >= 20.0):
        shape_type = "bimodal"
        label = "两极分化"
        focus = "分层施教（培优拔高与低分兜底并行）"
        tone = "alert"
        summary = (
            f"分布形态判型：两极分化（前段占比 {h_rate:.1f}%、后20%占 {b_rate:.1f}%，中位数 {median:.1f}、标准差 {std or 0:.1f}），"
            f"建议工作重心放在分层施教，尖优拓展与基础兜底同步推进。"
        )
    elif (gap is not None and gap <= -skew_thr) or (b_rate >= 25.0 and gap is not None and gap < 0):
        shape_type = "tail_heavy"
        label = "左偏·尾部拖累"
        focus = "重心捞尾巴（排查低分段断层与基础过关）"
        tone = "warn"
        summary = (
            f"分布形态判型：左偏·尾部拖累（均分 {mean:.1f} 低于中位数 {median:.1f} 达 {abs(gap):.1f} 分，后20%占 {b_rate:.1f}%），"
            f"说明多数学生高于均分、低分尾部拉低了班级大盘，建议重心放在捞尾巴与基础过关。"
        )
    elif gap is not None and gap >= skew_thr:
        shape_type = "top_pulled"
        label = "右偏·尖子拉高"
        focus = "防均分虚高（重心推中段、夯基础）"
        tone = "warn"
        summary = (
            f"分布形态判型：右偏·尖子拉高（均分 {mean:.1f} 高于中位数 {median:.1f} 达 {gap:.1f} 分，后20%占 {b_rate:.1f}%），"
            f"说明尖子拉高了班级均分、中后段偏弱，建议警惕均分掩盖结构问题，重心推中段与夯基础。"
        )
    elif (h_rate < 16.0 and b_rate <= 16.0) or (narrow_std and h_rate < 18.0 and b_rate <= 20.0):
        shape_type = "clustered_mid"
        label = "中段密集·缺冒尖"
        focus = "重心推中段与培优拔尖"
        tone = "warn"
        summary = (
            f"分布形态判型：中段密集·缺冒尖（中位数 {median:.1f}，后20%仅占 {b_rate:.1f}%，但高分段占比仅 {h_rate:.1f}%），"
            f"说明底部稳但缺少领跑尖子，建议重心放在推中段冲线与培优拔尖。"
        )
    else:
        shape_type = "balanced"
        label = "分布均衡"
        focus = "整体稳步推进，按学科抓临界转化"
        tone = "good"
        summary = (
            f"分布形态判型：分布均衡（均分 {mean:.1f} 与中位数 {median:.1f} 接近，后20%占 {b_rate:.1f}%），整体稳步推进。"
        )

    return {
        "type": shape_type,
        "label": label,
        "focus": focus,
        "tone": tone,
        "median": median,
        "q25": q25,
        "q75": q75,
        "iqr": iqr,
        "mean_median_gap": gap,
        "summary": summary,
    }


def _diagnose_mismatch(
    high_gap: int,
    main_gap: int,
    main_conc_rate: float | None,
    *,
    main_rate_gap: float | None = None,
    warn_gap_pct: float = 5.0,
) -> tuple[str, str]:
    if high_gap >= 0 and main_gap >= 0:
        if main_conc_rate is not None and main_conc_rate < 65:
            return "单科达线·集中偏低", "warn"
        return "双线托举", "good"
    if main_gap >= 0 and high_gap <= -2:
        return "40%稳·20%缺拔高", "warn"
    if high_gap >= 0 and main_gap <= -2:
        return "20%亮·40%中层薄", "warn"
    if high_gap <= -2 and main_gap <= -2:
        return "双线预警", "alert"
    if main_rate_gap is not None and warn_gap_pct > 0 and main_rate_gap <= -warn_gap_pct:
        return f"达标率偏低（{main_rate_gap:+.1f}%）", "warn"
    if main_conc_rate is not None and main_conc_rate < 65:
        return "集中偏低·防偏科", "warn"
    return "均衡平稳", "neutral"


@dataclass(frozen=True)
class _ClassContext:
    """Everything a class brief section may read: resolved options, the grade timeline, ratio evaluations
    of every exam, the current class roster and the level-tier scheme. Built once per brief; read-only."""
    grade_exams: Any
    target_index: Any
    cls: Any
    curr_info: Any
    curr_analysis: Any
    curr_teachers_map: Any
    curr_rules: Any
    high_ratio: Any
    main_ratio: Any
    high_pct_label: Any
    main_pct_label: Any
    borderline_band: Any
    shift_threshold: Any
    warn_gap_pct: Any
    weak_rank_index: Any
    weak_cutoffs: Any
    mentor_range: Any
    leader_top_cols: Any
    teacher_top_cols: Any
    tracked_top_nodes: Any
    all_subjects: Any
    timeline: Any
    evals_by_exam: Any
    curr_tl: Any
    prev_tl: Any
    entry_tl: Any
    curr_ev_high: Any
    curr_ev_main: Any
    curr_active_all: Any
    curr_n: Any
    curr_cls_active: Any
    tiers: Any
    tier_index: Any
    tier_expected: Any
    a_tiers: Any
    a_set: Any
    c_tiers: Any
    c_set: Any
    good_set: Any
    top_tier: Any
    second_tier: Any
    tier_upper_rank: Any
    push_margin: Any


def _timeline(grade_exams, cls, curr_info, high_ratio, main_ratio, tracked_top_nodes):
    """Per-exam class statistics on both lines (and the fixed 30% line), plus every exam's ratio evaluations."""
    # Pre-evaluate ratios for all exams in the grade timeline
    timeline = []
    evals_by_exam = {}
    for seq, (info, analysis, teachers_map) in enumerate(grade_exams, start=1):
        ev_high = _eval_ratio(analysis, high_ratio)
        ev_main = _eval_ratio(analysis, main_ratio)
        ev_30 = _eval_ratio(analysis, 0.30)
        evals_by_exam[info["id"]] = (ev_high, ev_main, ev_30)

        cls_stat = next((c for c in analysis["class_stats"] if c["class"] == cls), None)
        if cls_stat is None:
            continue
        cls_active = [s for s in analysis["students"] if s["class"] == cls and s.get("eligible")]
        cls_ids = {s["id"] for s in cls_active}
        participants = len(cls_active)
        t_info = teachers_map.get(cls, {})
        homeroom = t_info.get("homeroom", "")
        t_subs = t_info.get("subjects", {})

        high_count = len(cls_ids & ev_high["elite_ids"])
        main_count = len(cls_ids & ev_main["elite_ids"])
        mid30_count = len(cls_ids & ev_30["elite_ids"])

        top_total = {str(n): sum(1 for s in cls_active if s["rank"] is not None and s["rank"] <= n) for n in tracked_top_nodes}
        subj_entries = {}
        for sub in analysis["subjects"]:
            st = cls_stat["subjects"][sub]
            sub_high_ach = len(cls_ids & ev_high["subject_achievers"][sub])
            sub_high_conc = len(cls_ids & ev_high["subject_achievers"][sub] & ev_high["elite_ids"])
            sub_main_ach = len(cls_ids & ev_main["subject_achievers"][sub])
            sub_main_conc = len(cls_ids & ev_main["subject_achievers"][sub] & ev_main["elite_ids"])
            sub_30_ach = len(cls_ids & ev_30["subject_achievers"][sub])
            sub_30_conc = len(cls_ids & ev_30["subject_achievers"][sub] & ev_30["elite_ids"])
            sub_top = {
                str(n): sum(1 for s in cls_active if s["ranks"].get(sub) is not None and s["ranks"][sub] <= n)
                for n in tracked_top_nodes
            }
            subj_entries[sub] = {
                "teacher": t_subs.get(sub, ""),
                "count": st["count"],
                "mean": st["mean"],
                "max": st["max"],
                "min": st["min"],
                "high_achievers": sub_high_ach,
                "high_concentrated": sub_high_conc,
                "main_achievers": sub_main_ach,
                "main_concentrated": sub_main_conc,
                "mid30_achievers": sub_30_ach,
                "mid30_concentrated": sub_30_conc,
                "top": sub_top,
            }

        grade_mean = analysis["summary"].get("mean")
        cls_mean = cls_stat.get("mean")
        timeline.append({
            "seq": seq,
            "exam_id": info["id"],
            "name": info["name"],
            "date": info["date"],
            "is_current": info["id"] == curr_info["id"],
            "homeroom": homeroom,
            "registered": cls_stat["registered"],
            "participants": participants,
            "mean": cls_mean,
            "grade_mean": grade_mean,
            "mean_diff": _diff(cls_mean, grade_mean, 1),
            "std": cls_stat.get("std"),
            "high_cutoff": ev_high["total_cutoff"]["score"],
            "high_count": high_count,
            "high_rate": _pct(high_count, participants),
            "main_cutoff": ev_main["total_cutoff"]["score"],
            "main_count": main_count,
            "main_rate": _pct(main_count, participants),
            "mid30_cutoff": ev_30["total_cutoff"]["score"],
            "mid30_count": mid30_count,
            "mid30_rate": _pct(mid30_count, participants),
            "top_total": top_total,
            "subjects": subj_entries,
        })
    return timeline, evals_by_exam


def _tier_scheme(curr_rules: dict, curr_analysis: dict, borderline_band: int) -> dict:
    """Level tiers (A1..C2 or custom), expected shares, A/C groupings and per-tier rank bounds for push targets."""
    raw_bounds = curr_rules.get("level_bounds") or [
        {"label": "A1", "ratio": 0.18}, {"label": "A2", "ratio": 0.30},
        {"label": "B1", "ratio": 0.55}, {"label": "B2", "ratio": 0.80},
        {"label": "C1", "ratio": 0.90}, {"label": "C2", "ratio": 1.0},
    ]
    tier_pairs = []
    for item in raw_bounds:
        if isinstance(item, dict) and item.get("label") and item.get("ratio") is not None:
            tier_pairs.append((str(item["label"]), float(item["ratio"])))
        elif isinstance(item, (list, tuple)) and len(item) >= 2:
            tier_pairs.append((str(item[0]), float(item[1])))
    if not tier_pairs:
        tier_pairs = [("A1", 0.18), ("A2", 0.30), ("B1", 0.55), ("B2", 0.80), ("C1", 0.90), ("C2", 1.0)]
    tiers = [lbl for lbl, _ in tier_pairs]
    tier_index = {lbl: idx for idx, lbl in enumerate(tiers)}
    tier_expected: dict[str, float] = {}
    prev_cum = 0.0
    for lbl, cum in tier_pairs:
        tier_expected[lbl] = rounded((cum - prev_cum) * 100.0, 1)
        prev_cum = cum

    a_tiers = [t for t in tiers if t.upper().startswith("A")] or tiers[:max(1, min(2, len(tiers)))]
    a_set = set(a_tiers)
    c_tiers = [t for t in tiers if t.upper().startswith("C")] or tiers[max(1, len(tiers) - 2):]
    c_set = set(c_tiers)
    good_set = set(a_tiers) | {t for t in tiers if t.upper() in ("B1", "B")}
    if len(good_set) == len(tiers) and len(tiers) > 2:
        good_set = set(tiers[: (len(tiers) + 1) // 2])
    top_tier = tiers[0] if tiers else "A1"
    second_tier = tiers[1] if len(tiers) > 1 else top_tier

    # Compute rank boundary per tier internally ONLY to identify "升档临界" without ever exposing scores/ranks
    grade_n = int(curr_analysis["summary"]["participants"] or 0)
    tier_upper_rank: dict[str, int] = {}
    rounding_mode = curr_rules.get("cutoff_rounding", "floor")
    for lbl, cum in tier_pairs:
        tier_upper_rank[lbl] = rank_position(grade_n, cum, rounding_mode) if grade_n else 0
    push_margin = max(12, min(borderline_band, max(12, int(grade_n * 0.05)))) if grade_n else 15
    return {"tiers": tiers, "tier_index": tier_index, "tier_expected": tier_expected, "a_tiers": a_tiers, "a_set": a_set, "c_tiers": c_tiers, "c_set": c_set, "good_set": good_set, "top_tier": top_tier, "second_tier": second_tier, "tier_upper_rank": tier_upper_rank, "push_margin": push_margin}


def _class_context(grade_exams, target_exam_id, class_name, high_ratio, main_ratio) -> _ClassContext:
    """Resolve options from the current exam's rules, evaluate both ratio lines for every exam, and build the timeline."""
    if not grade_exams:
        raise ValueError("当前年级还没有已保存的考试。")

    cls = normalize_class(class_name)
    target_index = next((i for i, (info, _, _) in enumerate(grade_exams) if info["id"] == target_exam_id), len(grade_exams) - 1)
    curr_info, curr_analysis, curr_teachers_map = grade_exams[target_index]
    if cls not in curr_analysis["classes"]:
        raise ValueError(f"当前考试不包含 {cls} 班，请重新选择班级。")

    curr_rules = curr_analysis.get("rules") or {}
    high_ratio = float(curr_rules.get("high_ratio", 0.20) if high_ratio is None else high_ratio)
    main_ratio = float(curr_rules.get("main_ratio", 0.40) if main_ratio is None else main_ratio)
    if not (0 < high_ratio <= 1) or not (0 < main_ratio <= 1):
        raise ValueError("双线比例必须大于0且不超过100%。")
    if high_ratio > main_ratio:
        high_ratio, main_ratio = main_ratio, high_ratio

    borderline_band = int(curr_rules.get("borderline_band", 30))
    shift_threshold = int(curr_rules.get("shift_threshold", 50))
    warn_gap_pct = float(curr_rules.get("warn_gap_pct", 5))
    weak_rank_index = max(1, int(curr_rules.get("weak_rank_index", 1)))
    weak_cutoffs = list(curr_rules.get("weak_cutoffs") or WEAK_RANK_CUTOFFS)
    mentor_range = curr_rules.get("mentor_range")
    custom_top_nodes = list(curr_rules.get("top_nodes") or TEMPLATE1_LEADER_TOP)
    leader_top_cols = [n for n in custom_top_nodes if n in (50, 100) or n >= 150] or TEMPLATE1_LEADER_TOP
    teacher_top_cols = [n for n in leader_top_cols if n >= 200] or TEMPLATE1_TEACHER_TOP
    tracked_top_nodes = sorted(set(ALL_TRACKED_TOP) | set(custom_top_nodes))

    all_subjects = sorted(
        {sub for _, analysis, _ in grade_exams for sub in analysis["subjects"]},
        key=subject_sort_key,
    )

    timeline, evals_by_exam = _timeline(grade_exams, cls, curr_info, high_ratio, main_ratio, tracked_top_nodes)

    curr_tl_idx = next(i for i, item in enumerate(timeline) if item["exam_id"] == curr_info["id"])
    curr_tl = timeline[curr_tl_idx]
    prev_tl = timeline[curr_tl_idx - 1] if curr_tl_idx > 0 else None
    entry_tl = timeline[0] if curr_tl_idx > 0 else None

    curr_ev_high, curr_ev_main, _ = evals_by_exam[curr_info["id"]]
    curr_active_all = [s for s in curr_analysis["students"] if s.get("eligible")]
    curr_n = len(curr_active_all)
    curr_cls_active = [s for s in curr_active_all if s["class"] == cls]
    high_pct_label = f"{high_ratio * 100:g}%"
    main_pct_label = f"{main_ratio * 100:g}%"
    scheme = _tier_scheme(curr_rules, curr_analysis, borderline_band)
    return _ClassContext(
        **scheme,
        grade_exams=grade_exams,
        target_index=target_index,
        cls=cls,
        curr_info=curr_info,
        curr_analysis=curr_analysis,
        curr_teachers_map=curr_teachers_map,
        curr_rules=curr_rules,
        high_ratio=high_ratio,
        main_ratio=main_ratio,
        high_pct_label=high_pct_label,
        main_pct_label=main_pct_label,
        borderline_band=borderline_band,
        shift_threshold=shift_threshold,
        warn_gap_pct=warn_gap_pct,
        weak_rank_index=weak_rank_index,
        weak_cutoffs=weak_cutoffs,
        mentor_range=mentor_range,
        leader_top_cols=leader_top_cols,
        teacher_top_cols=teacher_top_cols,
        tracked_top_nodes=tracked_top_nodes,
        all_subjects=all_subjects,
        timeline=timeline,
        evals_by_exam=evals_by_exam,
        curr_tl=curr_tl,
        prev_tl=prev_tl,
        entry_tl=entry_tl,
        curr_ev_high=curr_ev_high,
        curr_ev_main=curr_ev_main,
        curr_active_all=curr_active_all,
        curr_n=curr_n,
        curr_cls_active=curr_cls_active,
    )



def _distribution(c: _ClassContext):
    """Bottom-20% share and distribution shape of the class total scores."""
    curr_tl, curr_active_all, curr_n, curr_cls_active = c.curr_tl, c.curr_active_all, c.curr_n, c.curr_cls_active
    bottom20_rank = math.floor(curr_n * 0.80) if curr_n else 0
    bottom20_count = sum(1 for s in curr_cls_active if s["rank"] is not None and s["rank"] > bottom20_rank)
    bottom20_rate = _pct(bottom20_count, curr_tl["participants"])
    grade_totals = [float(s["total"]) for s in curr_active_all if s.get("total") is not None]
    grade_std = rounded(mean_std(grade_totals)[1], 1) if curr_tl["grade_mean"] is not None else None
    dist_shape = _classify_distribution_shape(
        [float(s["total"]) for s in curr_cls_active if s.get("total") is not None],
        mean=curr_tl["mean"],
        std=curr_tl["std"],
        grade_std=grade_std,
        high_rate=curr_tl["high_rate"],
        bottom20_rate=bottom20_rate,
    )
    return {"bottom20_count": bottom20_count, "bottom20_rate": bottom20_rate, "shape": dist_shape}


def _subject_diagnosis(c: _ClassContext):
    """Per-subject dual-line contribution, mismatch label and same-teacher cross-class comparison."""
    cls, curr_analysis, curr_teachers_map, warn_gap_pct = c.cls, c.curr_analysis, c.curr_teachers_map, c.warn_gap_pct
    curr_tl, prev_tl, curr_ev_high, curr_ev_main = c.curr_tl, c.prev_tl, c.curr_ev_high, c.curr_ev_main
    curr_active_all = c.curr_active_all
    # Same-teacher cross-class stats for current exam
    all_class_metrics = {}
    for other_cls in curr_analysis["classes"]:
        other_active = [s for s in curr_active_all if s["class"] == other_cls]
        other_ids = {s["id"] for s in other_active}
        other_stat = next(c for c in curr_analysis["class_stats"] if c["class"] == other_cls)
        all_class_metrics[other_cls] = {
            "participants": len(other_active),
            "ids": other_ids,
            "stat": other_stat,
        }

    # Subject diagnosis for current exam
    prev_teachers_subs = prev_tl["subjects"] if prev_tl else {}
    subject_diagnosis = []
    for sub in curr_analysis["subjects"]:
        grade_sub = next(x for x in curr_analysis["subject_stats"] if x["subject"] == sub)
        curr_sub = curr_tl["subjects"][sub]
        teacher = curr_sub["teacher"]
        prev_teacher = prev_teachers_subs.get(sub, {}).get("teacher", "")
        teacher_changed = bool(prev_tl and teacher and prev_teacher and teacher != prev_teacher)

        h_ach, h_conc = curr_sub["high_achievers"], curr_sub["high_concentrated"]
        m_ach, m_conc = curr_sub["main_achievers"], curr_sub["main_concentrated"]
        h_gap = h_ach - curr_tl["high_count"]
        m_gap = m_ach - curr_tl["main_count"]
        h_conc_rate = _pct(h_conc, curr_tl["high_count"])
        m_conc_rate = _pct(m_conc, curr_tl["main_count"])
        m_ach_rate = _pct(m_ach, curr_tl["participants"])
        m_rate_gap = _diff(m_ach_rate, curr_tl["main_rate"], 1)
        label, tone = _diagnose_mismatch(
            h_gap, m_gap, m_conc_rate, main_rate_gap=m_rate_gap, warn_gap_pct=warn_gap_pct
        )

        same_teacher_others = []
        if teacher:
            for other_cls in sorted(curr_analysis["classes"], key=class_sort_key):
                if other_cls == cls:
                    continue
                other_t = curr_teachers_map.get(other_cls, {}).get("subjects", {}).get(sub, "")
                if other_t != teacher:
                    continue
                om = all_class_metrics[other_cls]
                o_sub = om["stat"]["subjects"][sub]
                o_h_ach = len(om["ids"] & curr_ev_high["subject_achievers"][sub])
                o_m_ach = len(om["ids"] & curr_ev_main["subject_achievers"][sub])
                same_teacher_others.append({
                    "class": other_cls,
                    "mean": o_sub["mean"],
                    "mean_diff": _diff(o_sub["mean"], grade_sub["mean"], 1),
                    "high_achievers": o_h_ach,
                    "high_rate": _pct(o_h_ach, om["participants"]),
                    "main_achievers": o_m_ach,
                    "main_rate": _pct(o_m_ach, om["participants"]),
                })

        subject_diagnosis.append({
            "subject": sub,
            "teacher": teacher,
            "prev_teacher": prev_teacher if teacher_changed else "",
            "teacher_changed": teacher_changed,
            "count": curr_sub["count"],
            "mean": curr_sub["mean"],
            "grade_mean": grade_sub["mean"],
            "mean_diff": _diff(curr_sub["mean"], grade_sub["mean"], 1),
            "max": curr_sub["max"],
            "min": curr_sub["min"],
            "high": {
                "cutoff": curr_ev_high["subject_cutoffs"][sub]["score"],
                "achievers": h_ach,
                "concentrated": h_conc,
                "achieve_rate": _pct(h_ach, curr_tl["participants"]),
                "conc_rate": h_conc_rate,
                "gap": h_gap,
            },
            "main": {
                "cutoff": curr_ev_main["subject_cutoffs"][sub]["score"],
                "achievers": m_ach,
                "concentrated": m_conc,
                "achieve_rate": _pct(m_ach, curr_tl["participants"]),
                "conc_rate": m_conc_rate,
                "gap": m_gap,
            },
            "mismatch_label": label,
            "mismatch_tone": tone,
            "same_teacher_other_classes": same_teacher_others,
        })
    return subject_diagnosis


def _borderline(c: _ClassContext, ev: dict) -> list[dict]:
    """Students just below one line (rank band or within 20 points), single-subject gaps first."""
    curr_analysis, borderline_band, curr_cls_active = c.curr_analysis, c.borderline_band, c.curr_cls_active
    total_subjects = curr_analysis["rules"]["total_subjects"]

    line_score = ev["total_cutoff"]["score"]
    if line_score is None:
        return []
    rank_limit = ev["k"] + max(borderline_band, 1)
    candidates = []
    for s in curr_cls_active:
        if s["id"] in ev["elite_ids"]:
            continue
        gap = rounded(line_score - s["total"], 1)
        if gap <= 0:
            continue
        if (s["rank"] is not None and s["rank"] <= rank_limit) or gap <= 20:
            missing = []
            for sub in total_subjects:
                sub_cut = ev["subject_cutoffs"][sub]["score"]
                sc = s["scores"].get(sub)
                if sub_cut is not None and (sc is None or sc < sub_cut):
                    missing.append({
                        "subject": sub,
                        "score": sc,
                        "cutoff": sub_cut,
                        "gap": rounded(sub_cut - sc, 1) if sc is not None else None,
                    })
            missing.sort(key=lambda x: -(x["gap"] if x["gap"] is not None else 999))
            candidates.append({
                "id": s["id"],
                "name": s["name"],
                "source_row": s.get("source_row"),
                "total": s["total"],
                "rank": s["rank"],
                "score_gap": gap,
                "missing_subjects": missing,
                "single_lame": len(missing) == 1,
            })
    candidates.sort(key=lambda x: (not x["single_lame"], x["score_gap"], x["rank"] or 999999))
    return candidates[:15]


def _flow(c: _ClassContext):
    """Movement across both lines since the previous exam, with drop alerts and breakthroughs."""
    grade_exams, curr_analysis, high_ratio, main_ratio = c.grade_exams, c.curr_analysis, c.high_ratio, c.main_ratio
    shift_threshold, evals_by_exam, prev_tl, curr_ev_high = c.shift_threshold, c.evals_by_exam, c.prev_tl, c.curr_ev_high
    curr_ev_main, curr_cls_active = c.curr_ev_main, c.curr_cls_active
    # Dual-line flow matrix + drop alerts + breakthroughs (previous exam -> current exam)
    flow = {"available": False, "reason": "至少导入两场同年级考试并包含稳定学号或姓名后，可追踪双线人员流动。"}
    drop_alerts = []
    breakthroughs = []
    if prev_tl is not None:
        prev_exam_tuple = next(item for item in grade_exams if item[0]["id"] == prev_tl["exam_id"])
        prev_info, prev_analysis, _ = prev_exam_tuple
        prev_ev_high, prev_ev_main, _ = evals_by_exam[prev_info["id"]]
        prev_by_id = {
            s["id"]: s for s in prev_analysis["students"]
            if s.get("eligible") and s.get("identity_reliable")
        }
        matched = [
            (prev_by_id[s["id"]], s)
            for s in curr_cls_active
            if s.get("identity_reliable") and s["id"] in prev_by_id
        ]
        if matched:
            high_prev = high_keep = high_drop = high_rise = 0
            main_prev = main_keep = main_drop = main_rise = 0
            for ps, cs in matched:
                p_in_h = ps["id"] in prev_ev_high["elite_ids"]
                c_in_h = cs["id"] in curr_ev_high["elite_ids"]
                p_in_m = ps["id"] in prev_ev_main["elite_ids"]
                c_in_m = cs["id"] in curr_ev_main["elite_ids"]
                if p_in_h:
                    high_prev += 1
                    if c_in_h:
                        high_keep += 1
                    else:
                        high_drop += 1
                elif c_in_h:
                    high_rise += 1
                if p_in_m:
                    main_prev += 1
                    if c_in_m:
                        main_keep += 1
                    else:
                        main_drop += 1
                elif c_in_m:
                    main_rise += 1

                rank_diff = (cs["rank"] - ps["rank"]) if (cs["rank"] and ps["rank"]) else None
                crossed_down = (p_in_h and not c_in_h) or (p_in_m and not c_in_m)
                crossed_up = (not p_in_h and c_in_h) or (not p_in_m and c_in_m)
                big_drop = rank_diff is not None and rank_diff >= shift_threshold
                big_gain = rank_diff is not None and (-rank_diff) >= shift_threshold
                if crossed_down or big_drop:
                    common_subs = [sub for sub in curr_analysis["subjects"] if sub in prev_analysis["subjects"]]
                    sub_drops = []
                    for sub in common_subs:
                        pr = ps["ranks"].get(sub)
                        cr = cs["ranks"].get(sub)
                        if pr is not None and cr is not None and cr > pr:
                            sub_drops.append({"subject": sub, "prev_rank": pr, "curr_rank": cr, "drop": cr - pr})
                    sub_drops.sort(key=lambda x: -x["drop"])
                    prev_tier = f"前{int(round(high_ratio * 100))}%" if p_in_h else (f"前{int(round(main_ratio * 100))}%" if p_in_m else f"前{int(round(main_ratio * 100))}%外")
                    curr_tier = f"前{int(round(high_ratio * 100))}%" if c_in_h else (f"前{int(round(main_ratio * 100))}%" if c_in_m else f"前{int(round(main_ratio * 100))}%外")
                    if not crossed_down:
                        curr_tier = f"{curr_tier}（退步≥{shift_threshold}名）"
                    drop_alerts.append({
                        "id": cs["id"],
                        "name": cs["name"],
                        "prev_tier": prev_tier,
                        "curr_tier": curr_tier,
                        "prev_rank": ps["rank"],
                        "curr_rank": cs["rank"],
                        "rank_drop": rank_diff,
                        "biggest_drop_subjects": sub_drops[:2],
                    })
                elif crossed_up or big_gain:
                    target_label = (
                        f"冲进前{int(round(high_ratio * 100))}%" if (not p_in_h and c_in_h)
                        else f"冲进前{int(round(main_ratio * 100))}%" if (not p_in_m and c_in_m)
                        else f"显著进步（≥{shift_threshold}名）"
                    )
                    breakthroughs.append({
                        "id": cs["id"],
                        "name": cs["name"],
                        "target": target_label,
                        "prev_rank": ps["rank"],
                        "curr_rank": cs["rank"],
                        "rank_gain": (-rank_diff) if rank_diff is not None else None,
                    })
            drop_alerts.sort(key=lambda x: -(x["rank_drop"] or 0))
            breakthroughs.sort(key=lambda x: -(x["rank_gain"] or 0))
            flow = {
                "available": True,
                "prev_exam_name": prev_info["name"],
                "matched_count": len(matched),
                "high_prev": high_prev,
                "high_keep": high_keep,
                "high_keep_rate": _pct(high_keep, high_prev),
                "high_drop_count": high_drop,
                "high_rise_count": high_rise,
                "main_prev": main_prev,
                "main_keep": main_keep,
                "main_keep_rate": _pct(main_keep, main_prev),
                "main_drop_count": main_drop,
                "main_rise_count": main_rise,
            }
        else:
            flow = {"available": False, "reason": "当前或上次考试缺少稳定学号/姓名，无法追踪跨次人员流动。"}
    return flow, drop_alerts, breakthroughs


def _persistent_weak(c: _ClassContext):
    """Students whose same subject was among their weakest in at least two of the last three exams."""
    grade_exams, target_index, curr_cls_active = c.grade_exams, c.target_index, c.curr_cls_active
    # Persistent weak subjects across recent up to 3 exams ending at target_index
    persistent_weak = []
    recent_slice = grade_exams[max(0, target_index - 2): target_index + 1]
    if len(recent_slice) >= 2:
        exam_student_maps = []
        for info, analysis, _ in recent_slice:
            exam_student_maps.append((
                info["name"],
                {s["id"]: s for s in analysis["students"] if s.get("eligible") and s.get("identity_reliable")},
            ))
        for cs in curr_cls_active:
            if not cs.get("identity_reliable"):
                continue
            weak_counter = Counter()
            appearances = 0
            for _, smap in exam_student_maps:
                st = smap.get(cs["id"])
                if not st or not st.get("weak"):
                    continue
                appearances += 1
                for item in st["weak"][:2]:
                    weak_counter[item["subject"]] += 1
            if appearances >= 2 and weak_counter:
                top_sub, hits = weak_counter.most_common(1)[0]
                if hits >= 2:
                    persistent_weak.append({
                        "id": cs["id"],
                        "name": cs["name"],
                        "rank": cs["rank"],
                        "total": cs["total"],
                        "subject": top_sub,
                        "hits": hits,
                        "exams_checked": appearances,
                        "curr_score": cs["scores"].get(top_sub),
                        "curr_sub_rank": cs["ranks"].get(top_sub),
                    })
        persistent_weak.sort(key=lambda x: (-x["hits"], x["rank"] or 999999))
        persistent_weak = persistent_weak[:15]
    return persistent_weak


def _template2(c: _ClassContext):
    """Data for print template 2: subject statistics matrix and weak-subject counts per rank cutoff."""
    curr_analysis, weak_rank_index, weak_cutoffs, curr_tl = c.curr_analysis, c.weak_rank_index, c.weak_cutoffs, c.curr_tl
    curr_cls_active = c.curr_cls_active
    # Template 2 current subject statistics matrix (rows: 实考/均分/最高/最低/前100..500)
    curr_subject_matrix = {
        "subjects": curr_analysis["subjects"],
        "rows": [
            ["实考人数"] + [curr_tl["subjects"][s]["count"] for s in curr_analysis["subjects"]],
            ["平均分"] + [curr_tl["subjects"][s]["mean"] for s in curr_analysis["subjects"]],
            ["最高分"] + [curr_tl["subjects"][s]["max"] for s in curr_analysis["subjects"]],
            ["最低分"] + [curr_tl["subjects"][s]["min"] for s in curr_analysis["subjects"]],
        ] + [
            [f"前{top_n}名"] + [curr_tl["subjects"][s]["top"][str(top_n)] for s in curr_analysis["subjects"]]
            for top_n in TEMPLATE2_SUBJECT_TOP
        ],
    }

    # Template 2 current weak subject counts for configured cutoffs & weak rank index
    weak_summary_rows = []
    weak_idx = weak_rank_index - 1
    for limit in weak_cutoffs:
        counts = Counter(
            s["weak"][weak_idx]["subject"]
            for s in curr_cls_active
            if s["rank"] is not None and s["rank"] <= limit and len(s.get("weak") or []) > weak_idx
        )
        weak_summary_rows.append({
            "cutoff": limit,
            "counts": {sub: counts.get(sub, 0) for sub in curr_analysis["subjects"]},
            "total": sum(counts.values()),
        })
    return curr_subject_matrix, weak_summary_rows


def _mentor_list(c: _ClassContext):
    """Students whose total rank falls inside the configured mentor range."""
    mentor_range, curr_cls_active = c.mentor_range, c.curr_cls_active
    # Mentor list (导师制名单：总分名次落在 mentor_range 内)
    mentor_list = []
    if mentor_range and len(mentor_range) == 2:
        m_lo, m_hi = mentor_range
        for s in curr_cls_active:
            if s["rank"] is not None and m_lo <= s["rank"] <= m_hi:
                mentor_list.append({
                    "id": s["id"],
                    "name": s["name"],
                    "total": s["total"],
                    "rank": s["rank"],
                    "class_rank": s.get("class_rank"),
                    "weak": [w["subject"] for w in (s.get("weak") or [])[:2]],
                })
        mentor_list.sort(key=lambda x: (x["rank"] or 999999, x["name"]))
    return mentor_list


def _headline(c: _ClassContext, subject_diagnosis, borderline_high, borderline_main, distribution):
    """Headline numbers, diagnostic tags and leadership talking points."""
    bottom20_count, bottom20_rate, dist_shape = (
        distribution["bottom20_count"], distribution["bottom20_rate"], distribution["shape"]
    )
    cls, high_ratio, main_ratio, high_pct_label = c.cls, c.high_ratio, c.main_ratio, c.high_pct_label
    main_pct_label, curr_tl, prev_tl, entry_tl = c.main_pct_label, c.curr_tl, c.prev_tl, c.entry_tl
    h_delta_prev = _diff(curr_tl["high_count"], prev_tl["high_count"], 0) if prev_tl else None
    m_delta_prev = _diff(curr_tl["main_count"], prev_tl["main_count"], 0) if prev_tl else None
    h_delta_entry = _diff(curr_tl["high_count"], entry_tl["high_count"], 0) if entry_tl else None
    m_delta_entry = _diff(curr_tl["main_count"], entry_tl["main_count"], 0) if entry_tl else None
    h_rate_delta_entry = _diff(curr_tl["high_rate"], entry_tl["high_rate"], 1) if entry_tl else None
    m_rate_delta_entry = _diff(curr_tl["main_rate"], entry_tl["main_rate"], 1) if entry_tl else None

    tags = []
    talking_points = []

    if m_delta_entry is not None:
        if m_delta_entry >= 3:
            tags.append({"tone": "good", "text": f"{main_pct_label}较首考净增+{m_delta_entry}人（高增值）"})
            talking_points.append(
                f"先肯定增值：{cls}班前{main_pct_label}人数从首考的 {entry_tl['main_count']} 人增至 {curr_tl['main_count']} 人（+{m_delta_entry}人，占比{m_rate_delta_entry:+.1f}%），班级整体处于上升通道。"
            )
        elif m_delta_entry <= -3:
            tags.append({"tone": "alert", "text": f"{main_pct_label}较首考减少{m_delta_entry}人"})
            talking_points.append(
                f"关注大盘走势：{cls}班前{main_pct_label}人数较首考减少 {abs(m_delta_entry)} 人（占比变化{m_rate_delta_entry:+.1f}%），需排查中优层持续流失原因。"
            )
    if h_delta_prev is not None:
        if h_delta_prev >= 2:
            tags.append({"tone": "good", "text": f"{high_pct_label}较上次+{h_delta_prev}人"})
            talking_points.append(
                f"尖优发力：前{high_pct_label}人数较上次（{prev_tl['name']}）净增 {h_delta_prev} 人，达到 {curr_tl['high_count']} 人。"
            )
        elif h_delta_prev <= -2:
            tags.append({"tone": "alert", "text": f"{high_pct_label}较上次{h_delta_prev}人（尖子流失）"})
            talking_points.append(
                f"尖优预警：前{high_pct_label}人数较上次减少 {abs(h_delta_prev)} 人，建议重点复盘掉出{high_pct_label}线的老优生失分学科。"
            )

    if subject_diagnosis:
        best_sub = max(subject_diagnosis, key=lambda x: (x["main"]["gap"] + x["high"]["gap"], x["mean_diff"] or -999))
        worst_sub = min(subject_diagnosis, key=lambda x: (x["main"]["gap"] + x["high"]["gap"], x["mean_diff"] or 999))
        if best_sub["main"]["gap"] > 0 or best_sub["high"]["gap"] > 0:
            t_name = f"（{best_sub['teacher']}）" if best_sub["teacher"] else ""
            tags.append({"tone": "good", "text": f"托举科：{best_sub['subject']}"})
            talking_points.append(
                f"点名表扬托举学科：{best_sub['subject']}{t_name}在{high_pct_label}线贡献差 {best_sub['high']['gap']:+d} 人、{main_pct_label}线贡献差 {best_sub['main']['gap']:+d} 人，有效托住了班级总分。"
            )
        if worst_sub["main"]["gap"] <= -2 or worst_sub["high"]["gap"] <= -2:
            t_name = f"（{worst_sub['teacher']}）" if worst_sub["teacher"] else ""
            tags.append({"tone": "alert", "text": f"短板科：{worst_sub['subject']}（{worst_sub['mismatch_label']}）"})
            talking_points.append(
                f"重点会诊短板：{worst_sub['subject']}{t_name}表现为“{worst_sub['mismatch_label']}”（{high_pct_label}贡献差 {worst_sub['high']['gap']:+d}，{main_pct_label}贡献差 {worst_sub['main']['gap']:+d}），建议针对对应分层精准调整讲评坡度。"
            )

    single_lame_main = [s for s in borderline_main if s["single_lame"]]
    single_lame_high = [s for s in borderline_high if s["single_lame"]]
    if single_lame_main or single_lame_high:
        parts = []
        if single_lame_high:
            names = "、".join(s["name"] for s in single_lame_high[:4])
            parts.append(f"冲{high_pct_label}单科短板生 {len(single_lame_high)} 人（如 {names}）")
        if single_lame_main:
            names = "、".join(s["name"] for s in single_lame_main[:4])
            parts.append(f"冲{main_pct_label}单科短板生 {len(single_lame_main)} 人（如 {names}）")
        tags.append({"tone": "warn", "text": f"可速提单科短板生 {len(single_lame_high) + len(single_lame_main)} 人"})
        talking_points.append("现场派活抓手：" + "；".join(parts) + "，可由对应薄弱科任课老师直接认领面批。")

    if dist_shape["type"] not in ("balanced", "insufficient"):
        tags.append({"tone": dist_shape["tone"], "text": f"形态：{dist_shape['label']}"})
        if dist_shape.get("summary"):
            talking_points.append(dist_shape["summary"])

    if not talking_points:
        talking_points.append(
            f"{cls}班本次前{high_pct_label}达线 {curr_tl['high_count']} 人（{curr_tl['high_rate'] or 0}%），前{main_pct_label}达线 {curr_tl['main_count']} 人（{curr_tl['main_rate'] or 0}%），各学科表现整体平稳。"
        )

    headline = {
        "registered": curr_tl["registered"],
        "participants": curr_tl["participants"],
        "mean": curr_tl["mean"],
        "grade_mean": curr_tl["grade_mean"],
        "mean_diff": curr_tl["mean_diff"],
        "std": curr_tl["std"],
        "median": dist_shape["median"],
        "q25": dist_shape["q25"],
        "q75": dist_shape["q75"],
        "iqr": dist_shape["iqr"],
        "mean_median_gap": dist_shape["mean_median_gap"],
        "bottom20_count": bottom20_count,
        "bottom20_rate": bottom20_rate,
        "distribution_shape": dist_shape,
        "elite_ratio": _pct(curr_tl["high_count"], curr_tl["main_count"]),
        "high": {
            "ratio": high_ratio,
            "label": f"前{high_pct_label}",
            "cutoff": curr_tl["high_cutoff"],
            "count": curr_tl["high_count"],
            "rate": curr_tl["high_rate"],
            "delta_prev_count": h_delta_prev,
            "delta_prev_rate": _diff(curr_tl["high_rate"], prev_tl["high_rate"], 1) if prev_tl else None,
            "delta_entry_count": h_delta_entry,
            "delta_entry_rate": h_rate_delta_entry,
        },
        "main": {
            "ratio": main_ratio,
            "label": f"前{main_pct_label}",
            "cutoff": curr_tl["main_cutoff"],
            "count": curr_tl["main_count"],
            "rate": curr_tl["main_rate"],
            "delta_prev_count": m_delta_prev,
            "delta_prev_rate": _diff(curr_tl["main_rate"], prev_tl["main_rate"], 1) if prev_tl else None,
            "delta_entry_count": m_delta_entry,
            "delta_entry_rate": m_rate_delta_entry,
        },
        "tags": tags,
        "talking_points": talking_points,
    }
    return headline


def _comparison_baseline(c: _ClassContext, compare_exam_id):
    """The exam each student is compared with (chosen, else the previous one) and its reliable students."""
    grade_exams, curr_info, curr_analysis, prev_tl = c.grade_exams, c.curr_info, c.curr_analysis, c.prev_tl
    default_prev_id = prev_tl["exam_id"] if prev_tl is not None else None
    compare_options = [
        {
            "id": info["id"],
            "name": info["name"],
            "date": info["date"],
            "is_prev": info["id"] == default_prev_id,
        }
        for info, _, _ in reversed(grade_exams)
        if info["id"] != curr_info["id"]
    ]
    chosen_compare_tuple = None
    if compare_exam_id:
        chosen_compare_tuple = next(
            (item for item in grade_exams if item[0]["id"] == compare_exam_id and item[0]["id"] != curr_info["id"]),
            None,
        )
    if chosen_compare_tuple is None and default_prev_id:
        chosen_compare_tuple = next(
            (item for item in grade_exams if item[0]["id"] == default_prev_id),
            None,
        )

    compare_info = None
    compare_by_id = {}
    compare_common_subs: list[str] = []
    if chosen_compare_tuple is not None:
        c_info, c_analysis, _ = chosen_compare_tuple
        compare_info = {"id": c_info["id"], "name": c_info["name"], "date": c_info["date"]}
        compare_by_id = {
            s["id"]: s
            for s in c_analysis["students"]
            if s.get("eligible") and s.get("identity_reliable")
        }
        compare_common_subs = [sub for sub in curr_analysis["subjects"] if sub in c_analysis["subjects"]]
    return {"options": compare_options, "exam": chosen_compare_tuple, "info": compare_info, "by_id": compare_by_id, "common_subjects": compare_common_subs}


def _student_comparison(c: _ClassContext, baseline, borderline_high, borderline_main, mentor_list, drop_alerts, persistent_by_student):
    """Per-student change versus the baseline exam, with list memberships for the UI filters."""
    compare_options, compare_info, compare_by_id, compare_common_subs = (
        baseline["options"], baseline["info"], baseline["by_id"], baseline["common_subjects"]
    )
    curr_rules, high_pct_label, main_pct_label, shift_threshold = c.curr_rules, c.high_pct_label, c.main_pct_label, c.shift_threshold
    curr_ev_high, curr_ev_main, curr_cls_active = c.curr_ev_high, c.curr_ev_main, c.curr_cls_active
    bh_ids = {x["id"] for x in borderline_high}
    bm_ids = {x["id"] for x in borderline_main}
    mentor_ids = {x["id"] for x in mentor_list}
    drop_ids = {x["id"] for x in drop_alerts}
    weak_display_limit = min(max(1, int(curr_rules.get("weak_count", 3))), 3)

    student_comp_rows = []
    rank_gains_list: list[int] = []
    big_gain_count = 0
    big_drop_count = 0
    sorted_cls_students = sorted(
        curr_cls_active,
        key=lambda s: (
            s.get("class_rank") if s.get("class_rank") is not None else 999999,
            s.get("rank") if s.get("rank") is not None else 999999,
            s.get("name", ""),
        ),
    )
    for cs in sorted_cls_students:
        sid = cs["id"]
        in_high = sid in curr_ev_high["elite_ids"]
        in_main = sid in curr_ev_main["elite_ids"]
        tier = "high" if in_high else ("main" if in_main else "below")
        tier_label = f"前{high_pct_label}" if in_high else (f"前{main_pct_label}" if in_main else "—")

        ps = compare_by_id.get(sid) if cs.get("identity_reliable") else None
        prev_total = ps.get("total") if ps else None
        prev_rank = ps.get("rank") if ps else None
        total_delta = _diff(cs.get("total"), prev_total, 1)
        rank_gain = int(prev_rank - cs["rank"]) if (prev_rank is not None and cs.get("rank") is not None) else None
        is_big_gain = rank_gain is not None and rank_gain >= shift_threshold
        is_big_drop = rank_gain is not None and (-rank_gain) >= shift_threshold
        if rank_gain is not None:
            rank_gains_list.append(rank_gain)
            if is_big_gain:
                big_gain_count += 1
            if is_big_drop:
                big_drop_count += 1

        prev_weak_names = [w["subject"] for w in (ps.get("weak") or [])[:2]] if ps else []
        persist_set = persistent_by_student.get(sid, set()) | set(prev_weak_names)
        curr_weak_items = [
            {
                "subject": w["subject"],
                "score": (cs.get("scores") or {}).get(w["subject"]),
                "rank": (cs.get("ranks") or {}).get(w["subject"]),
                "persistent": w["subject"] in persist_set,
            }
            for w in (cs.get("weak") or [])[:weak_display_limit]
        ]

        biggest_drop_sub = None
        biggest_gain_sub = None
        sub_mover_text = "—"
        if ps and compare_common_subs:
            drops = []
            gains = []
            for sub in compare_common_subs:
                pr = (ps.get("ranks") or {}).get(sub)
                cr = (cs.get("ranks") or {}).get(sub)
                if pr is None or cr is None:
                    continue
                delta = int(pr - cr)  # positive = improved, negative = dropped
                if delta < 0:
                    drops.append((abs(delta), sub))
                elif delta > 0:
                    gains.append((delta, sub))
            if drops:
                drops.sort(reverse=True)
                biggest_drop_sub = {"subject": drops[0][1], "delta": drops[0][0]}
            if gains:
                gains.sort(reverse=True)
                biggest_gain_sub = {"subject": gains[0][1], "delta": gains[0][0]}
            if rank_gain is not None and rank_gain <= -10 and biggest_drop_sub and biggest_drop_sub["delta"] >= 15:
                sub_mover_text = f"{biggest_drop_sub['subject']}↓{biggest_drop_sub['delta']}"
            elif rank_gain is not None and rank_gain >= 10 and biggest_gain_sub and biggest_gain_sub["delta"] >= 15:
                sub_mover_text = f"{biggest_gain_sub['subject']}↑{biggest_gain_sub['delta']}"
            else:
                d_val = biggest_drop_sub["delta"] if biggest_drop_sub else 0
                g_val = biggest_gain_sub["delta"] if biggest_gain_sub else 0
                if max(d_val, g_val) >= 25:
                    if d_val >= g_val and biggest_drop_sub:
                        sub_mover_text = f"{biggest_drop_sub['subject']}↓{d_val}"
                    elif biggest_gain_sub:
                        sub_mover_text = f"{biggest_gain_sub['subject']}↑{g_val}"
                else:
                    sub_mover_text = "平稳"

        student_comp_rows.append({
            "id": sid,
            "name": cs["name"],
            "class_rank": cs.get("class_rank"),
            "total": cs.get("total"),
            "rank": cs.get("rank"),
            "tier": tier,
            "tier_label": tier_label,
            "prev_total": prev_total,
            "prev_rank": prev_rank,
            "total_delta": total_delta,
            "rank_gain": rank_gain,
            "is_big_gain": is_big_gain,
            "is_big_drop": is_big_drop,
            "weak": curr_weak_items,
            "prev_weak": prev_weak_names,
            "biggest_drop_sub": biggest_drop_sub,
            "biggest_gain_sub": biggest_gain_sub,
            "sub_mover_text": sub_mover_text,
            "in_borderline_high": sid in bh_ids,
            "in_borderline_main": sid in bm_ids,
            "in_mentor": sid in mentor_ids,
            "in_drop_alert": sid in drop_ids,
        })

    student_comparison = {
        "compare_exam": compare_info,
        "compare_options": compare_options,
        "matched_count": len(rank_gains_list),
        "big_gain_count": big_gain_count,
        "big_drop_count": big_drop_count,
        "avg_rank_gain": rounded(sum(rank_gains_list) / len(rank_gains_list), 1) if rank_gains_list else None,
        "rows": student_comp_rows,
    }
    return student_comparison


def _total_distribution(c: _ClassContext, baseline):
    """Class share per total-score tier versus the grade-wide expectation, and the resulting structure label."""
    chosen_compare_tuple = baseline["exam"]
    cls, curr_cls_active, tiers, tier_expected = c.cls, c.curr_cls_active, c.tiers, c.tier_expected
    a_set, c_set = c.a_set, c.c_set
    curr_level_counts = Counter((s.get("levels") or {}).get("总分") for s in curr_cls_active)
    prev_cls_active = []
    if chosen_compare_tuple is not None:
        _, cmp_ana, _ = chosen_compare_tuple
        prev_cls_active = [s for s in cmp_ana["students"] if s["class"] == cls and s.get("eligible")]
    prev_level_counts = Counter((s.get("levels") or {}).get("总分") for s in prev_cls_active)

    cls_n = len(curr_cls_active)
    total_distribution = []
    for lbl in tiers:
        cnt = curr_level_counts.get(lbl, 0)
        rate = _pct(cnt, cls_n)
        exp = tier_expected.get(lbl, 0.0)
        p_cnt = prev_level_counts.get(lbl, 0) if prev_cls_active else None
        total_distribution.append({
            "level": lbl,
            "count": cnt,
            "rate": rate,
            "expected_rate": exp,
            "rate_diff": _diff(rate, exp, 1),
            "prev_count": p_cnt,
            "delta_count": (cnt - p_cnt) if p_cnt is not None else None,
        })

    a_cls_rate = _pct(sum(curr_level_counts.get(t, 0) for t in a_set), cls_n) or 0.0
    a_exp_rate = sum(tier_expected.get(t, 0.0) for t in a_set)
    c_cls_rate = _pct(sum(curr_level_counts.get(t, 0) for t in c_set), cls_n) or 0.0
    c_exp_rate = sum(tier_expected.get(t, 0.0) for t in c_set)
    if a_cls_rate >= a_exp_rate + 4 and c_cls_rate >= c_exp_rate + 4:
        structure_tag = "哑铃分化（优生强 · 尾段偏厚）"
    elif a_cls_rate >= a_exp_rate + 4 and c_cls_rate <= c_exp_rate:
        structure_tag = "尖优引领（整体高位）"
    elif c_cls_rate >= c_exp_rate + 5:
        structure_tag = "尾段偏厚 · 优先抓基础兜底"
    elif a_cls_rate <= a_exp_rate - 5 and c_cls_rate <= c_exp_rate + 2:
        structure_tag = "纺锤偏中 · 缺拔高冲优"
    else:
        structure_tag = "结构均衡"
    return total_distribution, structure_tag


def _subject_synergy(c: _ClassContext):
    """Per-subject tier counts, total-A/subject-non-A mismatches and four classroom teaching groups (no scores)."""
    cls, curr_analysis, curr_teachers_map, curr_cls_active = c.cls, c.curr_analysis, c.curr_teachers_map, c.curr_cls_active
    tiers, a_set, c_tiers, c_set = c.tiers, c.a_set, c.c_tiers, c.c_set
    good_set, top_tier, second_tier = c.good_set, c.top_tier, c.second_tier
    # Subject desensitized synergy + 4-tier classroom teaching groups (NO mean, NO cutoff, NO rank)
    subject_synergy = []
    for sub in curr_analysis["subjects"]:
        sub_cnts = Counter()
        valid_sub_n = 0
        mismatch_a = []
        grp_top, grp_push, grp_steady, grp_support = [], [], [], []
        for s in sorted(curr_cls_active, key=lambda x: x.get("name", "")):
            slvl = (s.get("levels") or {}).get(sub)
            tlvl = (s.get("levels") or {}).get("总分")
            if not slvl:
                continue
            sub_cnts[slvl] += 1
            valid_sub_n += 1
            if tlvl in a_set and slvl not in a_set:
                mismatch_a.append({"name": s["name"], "total_level": tlvl, "sub_level": slvl})
            if slvl == top_tier:
                grp_top.append(s["name"])
            elif slvl == second_tier or (tlvl in a_set and slvl not in a_set):
                grp_push.append(s["name"])
            elif slvl in c_set:
                grp_support.append(s["name"])
            else:
                grp_steady.append(s["name"])

        sub_a_rate = _pct(sum(sub_cnts.get(t, 0) for t in a_set), valid_sub_n)
        sub_good_rate = _pct(sum(sub_cnts.get(t, 0) for t in good_set), valid_sub_n)
        sub_c_rate = _pct(sum(sub_cnts.get(t, 0) for t in c_set), valid_sub_n)
        subject_synergy.append({
            "subject": sub,
            "teacher": curr_teachers_map.get(cls, {}).get("subjects", {}).get(sub, ""),
            "counts": {lbl: sub_cnts.get(lbl, 0) for lbl in tiers},
            "a_rate": sub_a_rate,
            "good_rate": sub_good_rate,
            "c_rate": sub_c_rate,
            "mismatch_a_count": len(mismatch_a),
            "mismatch_a_students": mismatch_a,
            "teaching_groups": [
                {"id": "top", "label": f"拔尖拓展组（{top_tier}）", "hint": "拓展思维与压轴题，鼓励自主探究", "names": grp_top},
                {"id": "push", "label": f"冲优提质组（{second_tier} / 总评A未达A）", "hint": "规范答题与中难题突破，重点冲高档", "names": grp_push},
                {"id": "steady", "label": "夯基稳中组（中层）", "hint": "抓中档得分点与错题二次过关", "names": grp_steady},
                {"id": "support", "label": f"基础兜底组（{'/'.join(c_tiers)}）", "hint": "抓核心概念、基础题面批与信心建立", "names": grp_support},
            ],
        })
    return subject_synergy


def _lever_status(comp_rec, level_step, shift_threshold):
    """Qualitative trend signal from tier steps and big rank swings (never exposes the rank itself)."""
    # Qualitative status signal (derived internally without leaking any numeric rank!)
    rk_gain = comp_rec.get("rank_gain")
    if (level_step is not None and level_step >= 2) or (level_step is not None and level_step >= 1 and comp_rec.get("is_big_gain")) or comp_rec.get("is_big_gain"):
        status_code, status_label = "surge", "🚀 显著跃升"
    elif (level_step is not None and level_step <= -2) or (level_step is not None and level_step <= -1 and comp_rec.get("is_big_drop")) or comp_rec.get("is_big_drop"):
        status_code, status_label = "slide", "⚠️ 明显滑坡·优先谈心"
    elif (level_step is not None and level_step > 0) or (rk_gain is not None and rk_gain >= max(15, shift_threshold // 3)):
        status_code, status_label = "rise", "↗ 稳步上行"
    elif (level_step is not None and level_step < 0) or (rk_gain is not None and rk_gain <= -max(15, shift_threshold // 3)):
        status_code, status_label = "dip", "↘ 略有回落"
    else:
        status_code, status_label = "steady", "● 稳定守档"
    return status_code, status_label


def _push_target(curr_idx, tiers, tier_upper_rank, curr_analysis, cs, push_margin, tier_index):
    """Next-tier target when the student is within the push margin of its bound, with blocking subjects."""
    # Upper-tier push target ("临门一脚" — without revealing exact rank or score gap!)
    push_target = None
    if curr_idx > 0 and curr_idx < len(tiers) and cs.get("rank") is not None:
        target_lvl = tiers[curr_idx - 1]
        upper_bound_rank = tier_upper_rank.get(target_lvl, 0)
        if upper_bound_rank > 0 and cs["rank"] <= upper_bound_rank + push_margin:
            target_idx = curr_idx - 1
            blocks = []
            for sub in curr_analysis["subjects"]:
                sl = (cs.get("levels") or {}).get(sub)
                if sl in tier_index and tier_index[sl] > target_idx:
                    blocks.append({"subject": sub, "level": sl, "gap_steps": tier_index[sl] - target_idx})
            blocks.sort(key=lambda x: -x["gap_steps"])
            push_target = {
                "target_level": target_lvl,
                "label": f"冲 {target_lvl}",
                "single_block": len(blocks) == 1,
                "block_subjects": [f"{b['subject']}({b['level']})" for b in blocks[:2]],
            }
    return push_target


def _drag_and_strength(persistent_subjects, curr_analysis, curr_idx, tier_index, tiers, comp_rec, cs):
    """Subjects lagging behind / leading the total tier; falls back to the weakest subjects."""
    # Drag subjects (sub level strictly worse than total level, prioritizing >= 2 steps & persistent)
    prev_weak_names = set(comp_rec.get("prev_weak") or [])
    persist_set = persistent_subjects | prev_weak_names
    drag_list = []
    strength_list = []
    sub_lvls_map = {}
    for sub in curr_analysis["subjects"]:
        sl = (cs.get("levels") or {}).get(sub)
        if not sl:
            continue
        sub_lvls_map[sub] = sl
        s_idx = tier_index.get(sl, len(tiers))
        step_diff = s_idx - curr_idx  # positive = subject lags behind total tier
        if step_diff >= 1:
            drag_list.append({
                "subject": sub,
                "level": sl,
                "drag_steps": step_diff,
                "persistent": sub in persist_set,
            })
        elif step_diff <= 0:
            strength_list.append({"subject": sub, "level": sl, "lead_steps": -step_diff})
    drag_list.sort(key=lambda x: (-x["drag_steps"], not x["persistent"], x["subject"]))
    # If no subject lags in tier (e.g. all C2), fall back to top 2 weak subjects with their levels (zero scores!)
    if not drag_list:
        for w in (cs.get("weak") or [])[:2]:
            sub = w["subject"]
            sl = sub_lvls_map.get(sub)
            if sl:
                drag_list.append({
                    "subject": sub,
                    "level": sl,
                    "drag_steps": 0,
                    "persistent": sub in persist_set,
                })
    strength_list.sort(key=lambda x: (-x["lead_steps"], tier_index.get(x["level"], 99), x["subject"]))
    return drag_list, strength_list, sub_lvls_map


def _lever_driver(ps, compare_common_subs, status_code, tier_index, cs):
    """Which subjects changed tier most versus the baseline, in words."""
    # Qualitative driver (no numeric rank delta!)
    driver_parts = []
    if ps and compare_common_subs:
        sub_step_drops = []
        sub_step_ups = []
        for sub in compare_common_subs:
            pl = (ps.get("levels") or {}).get(sub)
            cl = (cs.get("levels") or {}).get(sub)
            if pl in tier_index and cl in tier_index:
                sd = tier_index[pl] - tier_index[cl]  # >0 improved, <0 dropped
                if sd < 0:
                    sub_step_drops.append((abs(sd), sub))
                elif sd > 0:
                    sub_step_ups.append((sd, sub))
        sub_step_drops.sort(reverse=True)
        sub_step_ups.sort(reverse=True)
        if status_code in ("slide", "dip") and sub_step_drops:
            driver_parts.append("、".join(s for _, s in sub_step_drops[:2]) + "降档")
        elif status_code in ("surge", "rise") and sub_step_ups:
            driver_parts.append("、".join(s for _, s in sub_step_ups[:2]) + "升档")
        elif sub_step_drops and sub_step_drops[0][0] >= 2:
            driver_parts.append(f"{sub_step_drops[0][1]}降档明显")
        elif sub_step_ups and sub_step_ups[0][0] >= 2:
            driver_parts.append(f"{sub_step_ups[0][1]}升档明显")
    driver_text = "；".join(driver_parts) if driver_parts else ("各科均衡" if ps else "—")
    return driver_text


def _student_lever(c: _ClassContext, cs: dict, ps: dict | None, comp_rec: dict, persistent_subjects: set, compare_common_subs: list) -> dict:
    """One student's tier movement, status signal, push target, drag/strength subjects and driver (no scores, no ranks)."""
    curr_analysis, shift_threshold, tiers = c.curr_analysis, c.shift_threshold, c.tiers
    tier_index, tier_upper_rank, push_margin = c.tier_index, c.tier_upper_rank, c.push_margin
    sid = cs["id"]
    lvl = (cs.get("levels") or {}).get("总分") or (tiers[-1] if tiers else "—")
    abc = (cs.get("grades") or {}).get("总分") or "—"
    curr_idx = tier_index.get(lvl, len(tiers))

    prev_lvl = (ps.get("levels") or {}).get("总分") if ps else None
    prev_idx = tier_index.get(prev_lvl) if prev_lvl in tier_index else None

    level_step = (prev_idx - curr_idx) if (prev_idx is not None and curr_idx < len(tiers)) else None
    if level_step is not None:
        if level_step > 0:
            transition_text = f"{prev_lvl}→{lvl}（升{level_step}档）"
        elif level_step < 0:
            transition_text = f"{prev_lvl}→{lvl}（降{abs(level_step)}档）"
        else:
            transition_text = f"守档（{lvl}）"
    else:
        transition_text = "—"

    status_code, status_label = _lever_status(comp_rec, level_step, shift_threshold)
    push_target = _push_target(curr_idx, tiers, tier_upper_rank, curr_analysis, cs, push_margin, tier_index)
    drag_list, strength_list, sub_lvls_map = _drag_and_strength(persistent_subjects, curr_analysis, curr_idx, tier_index, tiers, comp_rec, cs)
    driver_text = _lever_driver(ps, compare_common_subs, status_code, tier_index, cs)

    is_drag = any(d["drag_steps"] >= 2 or d["persistent"] for d in drag_list)
    return {
        "id": sid,
        "name": cs["name"],
        "level": lvl,
        "abc": abc,
        "prev_level": prev_lvl,
        "level_step": level_step,
        "transition_text": transition_text,
        "status_code": status_code,
        "status_label": status_label,
        "push_target": push_target,
        "drag_subjects": drag_list[:3],
        "strength_subjects": strength_list[:2],
        "driver_text": driver_text,
        "subject_levels": sub_lvls_map,
        "is_slide": status_code in ("slide", "dip") or (level_step is not None and level_step < 0),
        "is_push": push_target is not None,
        "is_drag": is_drag,
        "is_surge": status_code in ("surge", "rise") or (level_step is not None and level_step > 0),
    }


def _student_levers(c: _ClassContext, baseline, persistent_by_student, student_comp_rows):
    """Per-student teaching levers plus class-level tier movement counts versus the baseline exam."""
    compare_by_id, compare_common_subs = baseline["by_id"], baseline["common_subjects"]
    tier_index = c.tier_index
    up_count = same_count = down_count = 0
    flow_pair_counts = Counter()
    student_levers = []
    comp_by_sid = {r["id"]: r for r in student_comp_rows}
    for cs in c.curr_cls_active:
        sid = cs["id"]
        ps = compare_by_id.get(sid) if cs.get("identity_reliable") else None
        lever = _student_lever(c, cs, ps, comp_by_sid.get(sid) or {}, persistent_by_student.get(sid, set()), compare_common_subs)
        step = lever["level_step"]
        if step is not None:
            if step > 0:
                up_count += 1
            elif step < 0:
                down_count += 1
            else:
                same_count += 1
            if step != 0:
                flow_pair_counts[f"{lever['prev_level']}→{lever['level']}"] += 1
        student_levers.append(lever)

    # CRITICAL PRIVACY INVARIANT: Sort by (tier_index, name), NEVER by exact score or rank!
    student_levers.sort(key=lambda x: (tier_index.get(x["level"], 99), x["name"]))
    return student_levers, (up_count, same_count, down_count), flow_pair_counts


def build_class_brief(
    grade_exams: list[tuple[dict, dict, dict]],
    target_exam_id: str,
    class_name: str,
    *,
    high_ratio: float | None = None,
    main_ratio: float | None = None,
    compare_exam_id: str | None = None,
) -> dict:
    """Build a complete dual-line class brief from real saved exam analyses.

    grade_exams: chronologically ordered list of (exam_summary, analysis, teachers_by_class).
    """
    c = _class_context(grade_exams, target_exam_id, class_name, high_ratio, main_ratio)
    cls, curr_info, curr_analysis, curr_rules, curr_tl = c.cls, c.curr_info, c.curr_analysis, c.curr_rules, c.curr_tl
    high_ratio, main_ratio, timeline = c.high_ratio, c.main_ratio, c.timeline

    distribution = _distribution(c)
    subject_diagnosis = _subject_diagnosis(c)
    borderline_high = _borderline(c, c.curr_ev_high)
    borderline_main = _borderline(c, c.curr_ev_main)
    flow, drop_alerts, breakthroughs = _flow(c)
    persistent_weak = _persistent_weak(c)
    curr_subject_matrix, weak_summary_rows = _template2(c)
    mentor_list = _mentor_list(c)
    headline = _headline(c, subject_diagnosis, borderline_high, borderline_main, distribution)

    baseline = _comparison_baseline(c, compare_exam_id)
    persistent_by_student: dict[str, set[str]] = {}
    for pw in persistent_weak:
        persistent_by_student.setdefault(pw["id"], set()).add(pw["subject"])
    student_comparison = _student_comparison(
        c, baseline, borderline_high, borderline_main, mentor_list, drop_alerts, persistent_by_student
    )
    student_comp_rows = student_comparison["rows"]

    total_distribution, structure_tag = _total_distribution(c, baseline)
    subject_synergy = _subject_synergy(c)
    student_levers, (up_count, same_count, down_count), flow_pair_counts = _student_levers(
        c, baseline, persistent_by_student, student_comp_rows
    )
    tiers, a_tiers, c_tiers, compare_info = c.tiers, c.a_tiers, c.c_tiers, baseline["info"]
    borderline_band, shift_threshold, warn_gap_pct = c.borderline_band, c.shift_threshold, c.warn_gap_pct
    weak_rank_index, mentor_range, all_subjects = c.weak_rank_index, c.mentor_range, c.all_subjects
    leader_top_cols, teacher_top_cols = c.leader_top_cols, c.teacher_top_cols

    level_profile = {
        "tiers": tiers,
        "a_tiers": a_tiers,
        "c_tiers": c_tiers,
        "structure_tag": structure_tag,
        "total_distribution": total_distribution,
        "transitions": {
            "available": bool(compare_info and (up_count + same_count + down_count) > 0),
            "compare_exam": compare_info,
            "matched_count": up_count + same_count + down_count,
            "up_count": up_count,
            "same_count": same_count,
            "down_count": down_count,
            "top_flows": [
                {"flow": k, "count": v}
                for k, v in flow_pair_counts.most_common(6)
            ],
        },
        "subject_synergy": subject_synergy,
        "student_levers": student_levers,
        "counts": {
            "all": len(student_levers),
            "slide": sum(1 for x in student_levers if x["is_slide"]),
            "push": sum(1 for x in student_levers if x["is_push"]),
            "drag": sum(1 for x in student_levers if x["is_drag"]),
            "surge": sum(1 for x in student_levers if x["is_surge"]),
        },
    }

    return {
        "meta": {
            "grade": curr_info["grade"],
            "class": cls,
            "exam_id": curr_info["id"],
            "exam_name": curr_info["name"],
            "exam_date": curr_info["date"],
            "data_version": int(curr_analysis.get("metadata", {}).get("data_version") or curr_info.get("data_version") or 1),
            "edit_count": int(curr_analysis.get("metadata", {}).get("edit_count") or curr_info.get("edit_count") or 0),
            "homeroom": curr_tl["homeroom"],
            "exam_count": len(timeline),
            "high_ratio": high_ratio,
            "main_ratio": main_ratio,
            "cutoff_rounding": curr_rules.get("cutoff_rounding", "floor"),
            "tie_mode": curr_rules.get("tie_mode", "competition"),
            "borderline_band": borderline_band,
            "shift_threshold": shift_threshold,
            "warn_gap_pct": warn_gap_pct,
            "weak_rank_index": weak_rank_index,
            "mentor_range": mentor_range,
            "classes": curr_analysis["classes"],
            "all_subjects": all_subjects,
        },
        "headline": headline,
        "subject_diagnosis": subject_diagnosis,
        "flow": flow,
        "action_lists": {
            "borderline_high": borderline_high,
            "borderline_main": borderline_main,
            "drop_alerts": drop_alerts[:15],
            "persistent_weak": persistent_weak,
            "breakthroughs": breakthroughs[:15],
            "mentor_list": mentor_list,
        },
        "student_comparison": student_comparison,
        "level_profile": level_profile,
        "timeline": timeline,
        "current_subject_matrix": curr_subject_matrix,
        "current_weak_summary": weak_summary_rows,
        "template_columns": {
            "leader_top": leader_top_cols,
            "teacher_top": teacher_top_cols,
        },
    }


def build_grade_brief(grade_exams: list[tuple[dict, dict]]) -> dict | None:
    """Build an executive one-page '本次三件事' brief for a grade's latest exam (vs previous exam if present)."""
    if not grade_exams:
        return None
    curr_info, curr_ana = grade_exams[-1]
    prev_info, prev_ana = grade_exams[-2] if len(grade_exams) >= 2 else (None, None)

    rules = curr_ana.get("rules") or {}
    high_ratio = float(rules.get("high_ratio") or 0.20)
    main_ratio = float(rules.get("main_ratio") or 0.40)
    border_band = int(rules.get("borderline_band") or 30)
    high_pct = f"{int(round(high_ratio * 100))}%"
    main_pct = f"{int(round(main_ratio * 100))}%"

    curr_high = _eval_ratio(curr_ana, high_ratio)
    curr_main = _eval_ratio(curr_ana, main_ratio)
    prev_main = _eval_ratio(prev_ana, main_ratio) if prev_ana else None
    prev_high = _eval_ratio(prev_ana, high_ratio) if prev_ana else None

    # 1. 进步最大 & 退步最大的班 (based on main_ratio rate delta vs previous exam, or curr main_rate if single exam)
    def _class_rates(ana: dict, ev: dict) -> dict[str, dict]:
        out = {}
        by_cls: dict[str, list[dict]] = {}
        for s in ana["students"]:
            if s.get("eligible"):
                by_cls.setdefault(s["class"], []).append(s)
        for c in ana["classes"]:
            sts = by_cls.get(c, [])
            cnt = len(sts)
            hit = sum(1 for s in sts if s["id"] in ev["elite_ids"])
            rate = rounded(100.0 * hit / cnt, 1) if cnt else 0.0
            mean_v = rounded(sum(s["total"] for s in sts) / cnt, 1) if cnt else None
            out[c] = {"class": c, "count": cnt, "hit": hit, "rate": rate, "mean": mean_v}
        return out

    curr_cls = _class_rates(curr_ana, curr_main)
    prev_cls = _class_rates(prev_ana, prev_main) if (prev_ana and prev_main) else {}
    compared_classes = []
    for c, item in curr_cls.items():
        if c in prev_cls and item["count"] > 0 and prev_cls[c]["count"] > 0:
            compared_classes.append({
                **item,
                "prev_rate": prev_cls[c]["rate"],
                "delta_rate": rounded(item["rate"] - prev_cls[c]["rate"], 1),
                "delta_hit": item["hit"] - prev_cls[c]["hit"],
            })

    if compared_classes:
        best_c = max(compared_classes, key=lambda x: (x["delta_rate"], x["rate"]))
        lag_c = min(compared_classes, key=lambda x: (x["delta_rate"], x["rate"]))
        class_mover = {
            "has_prev": True,
            "compare_name": prev_info["name"],
            "ratio_label": main_pct,
            "best": best_c,
            "lag": lag_c if lag_c["class"] != best_c["class"] else None,
        }
    else:
        valid_c = [v for v in curr_cls.values() if v["count"] > 0]
        best_c = max(valid_c, key=lambda x: (x["rate"], x["mean"] or 0)) if valid_c else None
        lag_c = min(valid_c, key=lambda x: (x["rate"], x["mean"] or 0)) if valid_c else None
        class_mover = {
            "has_prev": False,
            "compare_name": "",
            "ratio_label": main_pct,
            "best": best_c,
            "lag": lag_c if (lag_c and best_c and lag_c["class"] != best_c["class"]) else None,
        }

    # 2. 最需要会诊的学科 (widest class spread / lowest concentration rate / most lagging classes)
    sub_candidates = []
    sub_stats_map = {st["subject"]: st for st in curr_ana.get("subject_stats") or []}
    for sub in curr_ana.get("subjects") or []:
        st = sub_stats_map.get(sub) or {}
        g_mean = st.get("mean")
        ach_ids = curr_main["subject_achievers"].get(sub, set())
        conc_cnt = len(ach_ids & curr_main["elite_ids"])
        ach_cnt = len(ach_ids)
        conc_rate = rounded(100.0 * conc_cnt / ach_cnt, 1) if ach_cnt else None
        cls_means = []
        lag_classes = []
        for cs in curr_ana.get("class_stats") or []:
            sm = (cs.get("subjects") or {}).get(sub, {}).get("mean")
            if sm is not None:
                cls_means.append((cs["class"], sm))
                if g_mean is not None and g_mean > 0 and (g_mean - sm) / g_mean >= 0.035:
                    lag_classes.append((cs["class"], rounded(sm - g_mean, 1)))
        spread = rounded(max(m for _, m in cls_means) - min(m for _, m in cls_means), 1) if len(cls_means) >= 2 else 0.0
        rel_spread = (spread / g_mean * 100.0) if (g_mean and g_mean > 0) else 0.0
        # Priority score: lower concentration rate + more lagging classes + wider relative spread
        alert_score = (100.0 - (conc_rate if conc_rate is not None else 75.0)) + len(lag_classes) * 6.0 + rel_spread * 0.8
        lag_classes.sort(key=lambda x: x[1])
        sub_candidates.append({
            "subject": sub,
            "conc_rate": conc_rate,
            "mean": g_mean,
            "spread": spread,
            "weak_class_count": len(lag_classes),
            "weak_classes": [c for c, _ in lag_classes[:4]],
            "alert_score": round(alert_score, 2),
        })
    subject_alert = max(sub_candidates, key=lambda x: x["alert_score"]) if sub_candidates else None

    # 3. 临界生与单科短板盘面
    total_subs = list(rules.get("total_subjects") or curr_ana.get("subjects") or [])
    active_students = [s for s in curr_ana["students"] if s.get("eligible") and s.get("rank") is not None]
    main_k = curr_main["k"]
    high_k = curr_high["k"]
    border_main_ids = set()
    border_high_ids = set()
    single_short_ids = set()
    border_by_class: Counter = Counter()

    for s in active_students:
        rk = s["rank"]
        sid = s["id"]
        in_h = high_k < rk <= high_k + border_band
        in_m = main_k < rk <= main_k + border_band
        if in_h:
            border_high_ids.add(sid)
            miss = [sub for sub in total_subs if sid not in curr_high["subject_achievers"].get(sub, set())]
            if len(miss) == 1:
                single_short_ids.add(sid)
        if in_m:
            border_main_ids.add(sid)
            miss = [sub for sub in total_subs if sid not in curr_main["subject_achievers"].get(sub, set())]
            if len(miss) == 1:
                single_short_ids.add(sid)
        if in_h or in_m:
            border_by_class[s["class"]] += 1

    top_border_cls = border_by_class.most_common(1)[0] if border_by_class else None
    borderline_focus = {
        "high_label": f"前{high_pct}",
        "main_label": f"前{main_pct}",
        "high_count": len(curr_high["elite_ids"]),
        "main_count": len(curr_main["elite_ids"]),
        "high_delta": (len(curr_high["elite_ids"]) - len(prev_high["elite_ids"])) if prev_high else None,
        "main_delta": (len(curr_main["elite_ids"]) - len(prev_main["elite_ids"])) if prev_main else None,
        "borderline_high_count": len(border_high_ids),
        "borderline_main_count": len(border_main_ids),
        "borderline_total": len(border_high_ids | border_main_ids),
        "single_short_count": len(single_short_ids),
        "top_class": top_border_cls[0] if top_border_cls else (curr_ana["classes"][0] if curr_ana["classes"] else ""),
        "top_class_count": top_border_cls[1] if top_border_cls else 0,
    }

    return {
        "exam_id": curr_info["id"],
        "exam_name": curr_info["name"],
        "exam_date": curr_info["date"],
        "grade": curr_info["grade"],
        "class_mover": class_mover,
        "subject_alert": subject_alert,
        "borderline_focus": borderline_focus,
    }
