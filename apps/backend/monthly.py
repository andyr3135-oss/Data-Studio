"""Monthly metrics from a single link export, without changing project history."""

from calendar import monthrange
from collections import defaultdict
from datetime import timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from . import data, network
from .analysis import Spec, compute
from .data import require


class MonthlyOptions(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    mapping: network.Mapping
    limit: float = Field(gt=0, le=1e12)
    target: float = Field(gt=0, le=100)
    engine: Literal["Python", "R"]
    job: str = Field(pattern=r"^[a-zA-Z0-9-]{8,64}$")


def split_months(table, mapping):
    require(mapping.time >= 0, "networktime")
    columns = network.validate(table, mapping)
    buckets = defaultdict(dict)
    offsets = set()
    for row in table["rows"]:
        stamp = data.date(row[mapping.time])
        offsets.add(stamp.utcoffset())
        require(len(offsets) == 1, "networktime")
        key = stamp.isoformat()[:7]
        require(len(buckets) < 12 or key in buckets, "months")
        require(stamp not in buckets[key], "duplicateTime")
        buckets[key][stamp] = row

    groups = []
    for month, samples in sorted(buckets.items()):
        rows = [samples[k] for k in sorted(samples)]
        for index in (mapping.rx, mapping.tx):
            if index >= 0:
                require(sum(bool(row[index].strip()) for row in rows) >= 2, "sample")
        groups.append((month, dict(cols=table["cols"], rows=rows, network=columns)))
    return groups


def covers_month(first, last, step):
    # A fixed cadence may be offset from midnight. Check for a missing
    # observation at either boundary in the timestamps' own time zone.
    start = first.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    duration = timedelta(days=monthrange(first.year, first.month)[1])
    interval = timedelta(seconds=step)
    return first - start < interval and duration - (last - start) <= interval


async def analyze_months(groups, options, cancel):
    mapping = options.mapping
    inbound = mapping.rx >= 0
    spec = Spec(
        method="capacity", engine=options.engine, limit=options.limit, target=options.target,
        time=mapping.time, x=mapping.rx if inbound else mapping.tx,
        unit=mapping.rxUnit if inbound else mapping.txUnit,
    )
    output = []
    for month, table in groups:
        require(not cancel.is_set(), "cancelled")
        result = await compute(table, spec, cancel)
        traffic = result["traffic"]
        directions = {
            d["key"]: dict(
                p95=d["metrics"]["p95"], peak=d["metrics"]["peak"],
                above=d["metrics"]["aboveTarget"], n=d["n"], excluded=d["excluded"],
                peakAt=d["peakAt"], unit=d["unit"],
                repeatedHours=[h["hour"] for h in d["hourly"] if h["aboveDays"] >= 2],
            )
            for d in traffic["directions"]
        }
        regular = traffic["timeStatus"] == "regular"
        step = traffic["stepSeconds"]
        start, end = traffic["labels"][0], traffic["labels"][-1]
        output.append(dict(
            month=month, start=start, end=end, step=step, regular=regular,
            fullMonth=regular and covers_month(data.date(start), data.date(end), step),
            version=result["version"],
            **directions,
        ))
    return output
