"""Student decline alerts: the one rule set shared by the class brief and the multi-exam history (ADR-027).

Every threshold comes from the analysis rules, so the alert basis is visible in the 口径 panel:
- 重点 (high): fell out of the top-high or top-main line, dropped two or more total-score tiers,
  rank fell by at least `shift_threshold`, or declined three times running (or twice with a cumulative
  drop of at least `shift_threshold`).
- 关注 (warn): dropped one tier, rank fell by at least half of `shift_threshold`, declined twice running,
  or newly entered the bottom 20%.
- Each class keeps at most `warn_focus_max` 重点 students (most serious first); the rest become 关注.
"""
from __future__ import annotations

from collections import Counter
import math
from types import MappingProxyType

from engine import cutoff, rank_position

FOCUS_MAX_DEFAULT = 8
LEVEL_LABELS = MappingProxyType({"high": "重点", "warn": "关注"})


def elite_ids(analysis: dict, ratio: float) -> set[str]:
    """Students at or above the total-score cutoff of the top `ratio` (boundary ties included)."""
    active = [s for s in analysis["students"] if s.get("eligible")]
    k = rank_position(len(active), ratio, (analysis.get("rules") or {}).get("cutoff_rounding", "floor"))
    score = cutoff([s["total"] for s in active], k)["score"]
    return {s["id"] for s in active if score is not None and s["total"] >= score}


def snapshots(analysis: dict, high_ratio: float, main_ratio: float) -> dict[str, dict]:
    """Per reliable, ranked student of one exam: grade rank, total-score tier and line membership."""
    eligible_n = sum(1 for s in analysis["students"] if s.get("eligible"))
    bottom_from = math.floor(eligible_n * 0.80) if eligible_n else 0
    high, main = elite_ids(analysis, high_ratio), elite_ids(analysis, main_ratio)
    return {
        s["id"]: {
            "rank": s["rank"],
            "level": (s.get("levels") or {}).get("总分"),
            "in_high": s["id"] in high,
            "in_main": s["id"] in main,
            "in_bottom20": bool(bottom_from and s["rank"] > bottom_from),
        }
        for s in analysis["students"]
        if s.get("eligible") and s.get("identity_reliable") and s.get("rank") is not None
    }


def tier_labels(rules: dict) -> list[str]:
    return [str(b.get("label")) for b in (rules.get("level_bounds") or []) if b.get("label")]


def decline_streak(ranks: list[int]) -> tuple[int, int]:
    """Consecutive rank declines ending at the last exam, and the cumulative rank drop over that streak."""
    streak = 0
    for i in range(len(ranks) - 1, 0, -1):
        if ranks[i] > ranks[i - 1]:
            streak += 1
        else:
            break
    return streak, (int(ranks[-1] - ranks[-(streak + 1)]) if streak else 0)


def evaluate(
    prev: dict,
    curr: dict,
    streak: tuple[int, int],
    *,
    tiers: list[str],
    shift_threshold: int,
    high_label: str,
    main_label: str,
) -> dict | None:
    """Alert for one student between a baseline snapshot and the current one; None when nothing triggers."""
    rank_drop = int(curr["rank"] - prev["rank"])
    moderate = max(1, shift_threshold // 2)
    index = {label: i for i, label in enumerate(tiers)}
    level_drop = index[curr["level"]] - index[prev["level"]] if prev["level"] in index and curr["level"] in index else 0
    crossed_high = prev["in_high"] and not curr["in_high"]
    crossed_main = prev["in_main"] and not curr["in_main"]
    streak_n, streak_total = streak

    focus, watch = [], []
    if crossed_high:
        focus.append(f"掉出前{high_label}")
    if crossed_main:
        focus.append(f"掉出前{main_label}")
    if level_drop >= 2:
        focus.append(f"连降{level_drop}档（{prev['level']}→{curr['level']}）")
    elif level_drop == 1:
        watch.append(f"降档（{prev['level']}→{curr['level']}）")
    if rank_drop >= shift_threshold:
        focus.append(f"退步{rank_drop}名")
    elif rank_drop >= moderate:
        watch.append(f"退步{rank_drop}名")
    if streak_n >= 3 or (streak_n >= 2 and streak_total >= shift_threshold):
        focus.append(f"连续{streak_n}次下滑")
    elif streak_n >= 2:
        watch.append(f"连续{streak_n}次下滑")
    if curr["in_bottom20"] and not prev["in_bottom20"]:
        watch.append("新跌入后20%")
    if not focus and not watch:
        return None
    return {
        "level": "high" if focus else "warn",
        "reasons": focus + watch,
        "rank_drop": rank_drop,
        "level_drop": level_drop,
        "crossed_high": crossed_high,
        "crossed_main": crossed_main,
        "consec_drops": streak_n,
        "consec_total_drop": streak_total,
    }


def _order(item: dict) -> tuple:
    return (
        item["level"] != "high",
        not item["crossed_high"],
        not item["crossed_main"],
        -item["rank_drop"],
        item.get("curr_rank") or 10**9,
    )


def rank_and_cap(items: list[dict], focus_max: int) -> list[dict]:
    """Most serious first; at most `focus_max` 重点 per class (extra ones become 关注, marked `capped`)."""
    items = sorted(items, key=_order)
    per_class: Counter = Counter()
    for item in items:
        if item["level"] == "high":
            per_class[item["class"]] += 1
            if per_class[item["class"]] > focus_max:
                item["level"], item["capped"] = "warn", True
    items.sort(key=_order)
    for item in items:
        item["level_label"] = LEVEL_LABELS[item["level"]]
    return items


def focus_max(rules: dict) -> int:
    value = rules.get("warn_focus_max", FOCUS_MAX_DEFAULT)
    return int(value) if isinstance(value, int) and not isinstance(value, bool) else FOCUS_MAX_DEFAULT


def basis_text(rules: dict, high_label: str, main_label: str) -> str:
    """One-sentence rule description shown with every alert list."""
    thr = int(rules.get("shift_threshold", 50))
    return (
        f"重点：掉出前{high_label}或前{main_label}、总分连降2档、退步≥{thr}名、连续3次下滑；"
        f"关注：降1档、退步≥{max(1, thr // 2)}名、连续2次下滑、新跌入后20%。"
        f"每班重点最多{focus_max(rules)}人，其余列为关注。"
    )
