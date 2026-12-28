"""Counts and rates for one month of support tickets.

Fixed rules, no model. An unfinished month is compared with the same days of
the month before. Rates below MIN tickets are shown but never drive an action.
"""

import calendar
import re
from statistics import mean, median

from .data import number, require

COLS = ["번호", "접수일", "해결일", "분야", "우선순위", "상태", "접수 경로", "처리 시간(시간)", "목표 시간", "만족도", "다시 열림", "서버 접속"]
FIELDS = "id created ended category priority state source hours target rating reopened visits".split()
STATES = {"해결", "처리 중", "답변 없이 종료"}
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
MIN = 5
GOAL = 0.9  # share of tickets solved within their target time
TREND = 6


def read(table):
    out = []
    for row in table["rows"]:
        t = dict(zip(FIELDS, row))
        require(
            DATE.fullmatch(t["created"])
            and (not t["ended"] or DATE.fullmatch(t["ended"]))
            and t["state"] in STATES
            and (t["state"] == "처리 중") == (not t["ended"])
            and t["target"] in ("", "지킴", "넘김"),
            "piocformat",
        )
        for k in ("hours", "rating", "reopened", "visits"):
            t[k] = number(t[k])
        out.append(t)
    return out


def move(month, n):
    y, m = map(int, month.split("-"))
    k = y * 12 + m - 1 + n
    return f"{k // 12:04}-{k % 12 + 1:02}"


def last(month):
    return calendar.monthrange(*map(int, month.split("-")))[1]


def rate(part, whole):
    return round(part / whole, 4) if whole else None


def period(ts, start, end):
    """Received and solved between two days, and what was left when the second one ended."""
    came = [t for t in ts if start <= t["created"] <= end]
    solved = [t for t in ts if t["state"] == "해결" and start <= t["ended"] <= end]
    timed = [t for t in solved if t["target"]]
    hours = [t["hours"] for t in solved if t["hours"] is not None]
    rated = [t["rating"] for t in solved if t["rating"]]
    return {
        "received": len(came),
        "solved": len(solved),
        "left": sum(t["created"] <= end and (not t["ended"] or t["ended"] > end) for t in ts),
        "timed": len(timed),
        "ontime": rate(sum(t["target"] == "지킴" for t in timed), len(timed)),
        "hours": round(median(hours), 1) if hours else None,
        "rated": len(rated),
        "rating": round(mean(rated), 2) if rated else None,
        "reopened": sum((t["reopened"] or 0) > 0 for t in solved),
        "auto": sum(t["source"] == "PLAC 자동" for t in came),
        "visited": sum((t["visits"] or 0) > 0 for t in solved),
    }


def groups(ts, key, now, before):
    out = []
    for name in {t[key] for t in ts}:
        mine = [t for t in ts if t[key] == name]
        a, b = period(mine, *now), period(mine, *before)
        if a["received"] or a["solved"] or a["left"] or b["received"]:
            out.append({"name": name, "before": b["received"], **a})
    return out


def actions(cur, prev, cats, late):
    """What the numbers ask for, most pressing first. Codes only; the screen words them."""
    out = []
    if late:
        out.append({"code": "late", "n": late, "left": cur["left"]})
    slow = [c for c in cats if c["timed"] >= MIN and c["ontime"] < GOAL]
    for c in sorted(slow, key=lambda c: c["ontime"])[:2]:
        out.append({"code": "slow", "name": c["name"], "rate": c["ontime"], "n": c["timed"]})
    if cur["left"] - prev["left"] >= 3 and cur["received"] > cur["solved"]:
        out.append({"code": "backlog", "n": cur["left"], "before": prev["left"]})
    up = [c for c in cats if c["received"] >= MIN and c["received"] - c["before"] >= 3 and c["received"] >= 1.5 * c["before"]]
    for c in sorted(up, key=lambda c: c["before"] - c["received"])[:2]:
        out.append({"code": "rising", "name": c["name"], "n": c["received"], "before": c["before"]})
    if cur["auto"]:
        out.append({"code": "server", "n": cur["auto"]})
    if cur["reopened"] >= 2:
        out.append({"code": "reopened", "n": cur["reopened"], "of": cur["solved"]})
    if cur["rated"] >= MIN and cur["rating"] < 4:
        out.append({"code": "rating", "rate": cur["rating"], "n": cur["rated"]})
    top = max(cats, key=lambda c: c["received"], default=None)
    if top and top["received"] >= MIN and top["received"] >= 0.4 * cur["received"]:
        out.append({"code": "guide", "name": top["name"], "n": top["received"], "of": cur["received"]})
    return out


def build(table, month, asof):
    ts = read(table)
    today = asof[:10]
    partial = today[:7] == month
    day = int(today[8:]) if partial else last(month)
    prior = move(month, -1)
    now = (f"{month}-01", f"{month}-{day:02}")
    # A whole month is compared with a whole month, 28 days with the same 28 days.
    until = min(day, last(prior)) if partial else last(prior)
    before = (f"{prior}-01", f"{prior}-{until:02}")
    cur, prev = period(ts, *now), period(ts, *before)
    late = sum(t["state"] == "처리 중" and t["target"] == "넘김" and t["created"] <= now[1] for t in ts)
    cats = sorted(groups(ts, "category", now, before), key=lambda g: (-g["received"], g["name"]))
    trend = []
    for n in range(1 - TREND, 1):
        m = move(month, n)
        p = period(ts, f"{m}-01", f"{m}-{last(m)}")
        trend.append({"month": m, "received": p["received"], "solved": p["solved"], "ontime": p["ontime"]})
    return {
        "month": month,
        "asof": asof,
        "partial": partial,
        "days": [*now, *before],
        "goal": GOAL,
        "min": MIN,
        "current": cur,
        "previous": prev,
        "late": late,
        "trend": trend,
        "categories": cats,
        "priorities": sorted(groups(ts, "priority", now, before), key=lambda g: g["name"]),
        "actions": actions(cur, prev, cats, late),
    }
