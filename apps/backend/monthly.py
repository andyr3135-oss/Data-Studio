"""Monthly metrics from a single link export, without changing project history."""

from collections import defaultdict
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
            )
            for d in traffic["directions"]
        }
        output.append(dict(
            month=month, start=traffic["labels"][0], end=traffic["labels"][-1],
            step=traffic["stepSeconds"], regular=traffic["timeStatus"] == "regular",
            **directions,
        ))
    return output
