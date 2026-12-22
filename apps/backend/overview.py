"""Whole-revision, read-only group summaries for the data editor."""

from collections import defaultdict
from math import fsum
from statistics import fmean
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .data import MAX_COLS, date, number, require


class Grouping(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    rev: int = Field(gt=0, le=2**63 - 1)
    group: int = Field(ge=0, lt=MAX_COLS)
    measure: int = Field(ge=0, lt=MAX_COLS)
    period: Literal["value", "day", "month", "year"]


def summarize(table, grouping):
    g, m = grouping.group, grouping.measure
    require(g != m and max(g, m) < len(table["cols"]), "columns")
    buckets = defaultdict(list)
    excluded = 0
    for row in table["rows"]:
        label = row[g].strip()
        value = number(row[m])
        if grouping.period != "value":
            stamp = date(label)
            length = {"year": 4, "month": 7, "day": 10}[grouping.period]
            label = stamp.date().isoformat()[:length] if stamp else ""
        if not label or value is None:
            excluded += 1
            continue
        require(label in buckets or len(buckets) < 366, "groups")
        buckets[label].append(value)
    return {
        "rev": grouping.rev,
        "excluded": excluded,
        "groups": [
            {
                "name": name,
                "count": len(values),
                "mean": fmean(values),
                "sum": fsum(values),
            }
            for name, values in sorted(buckets.items())
        ],
    }
