"""Suggest rate columns without changing the imported measurements."""

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .data import date, number, require

Unit = Literal["Mbps", "Gbps", "Kbps", "bps", "MB/s"]
DIRECTIONS = ("rx", "tx")


class Mapping(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    time: int = Field(default=-1, ge=-1)
    rx: int = Field(default=-1, ge=-1)
    tx: int = Field(default=-1, ge=-1)
    rxUnit: Unit | Literal[""] = ""
    txUnit: Unit | Literal[""] = ""


# Treat separators and camel-case boundaries as tokens. In particular, "in"
# must not match "interface", "min" or "billing".
DIRECTION = {
    "rx": r"\b(?:in|inbound|incoming|rx|receive[ds]?|download)\b|수신|인바운드|다운로드",
    "tx": r"\b(?:out|outbound|outgoing|tx|transmit(?:ted)?|sent|upload)\b|송신|발신|아웃바운드|업로드",
}
TIME = r"\b(?:time|timestamp|datetime|date)\b|시각|시간|일시|날짜|타임스탬프"
RATE = re.compile(
    r"(?<![a-zA-Z])([kKmMgG]?)(bps|b/s|bits?\s*(?:/\s*s(?:ec)?|per second)|B/s|Bps)(?![a-zA-Z])"
)
NOT_RATE = re.compile(
    r"%|퍼센트|사용률|이용률|누적|패킷|바이트|오류|손실|지연|용량|"
    r"octet|counter|cumulative|bytes?|packets?|pps\b|discard|충돌|폐기|"
    r"utili[sz]ation|percent|errors?|drops?|loss|latency|delay|capacity|"
    r"\b(?:ms|mb|gb|kb|tb|tbps|kib|mib|gib|pkts?|discards?)\b",
    re.IGNORECASE,
)


def classify(name):
    name = re.sub(
        r"(?i)\b([kmg]?)bits?\s*/\s*s(?:ec)?\b",
        lambda m: m[1] + "bps",
        name.replace("_", " "),
    )
    name = re.sub(r"\b([kKmMgG]?)BPS\b", r"\1bps", name)
    units = set()
    unsupported = False
    for prefix, suffix in RATE.findall(name):
        if suffix.startswith("B"):
            if prefix == "M":
                units.add("MB/s")
            else:
                unsupported = True
        else:
            units.add(
                {"": "bps", "G": "Gbps", "M": "Mbps", "K": "Kbps"}[prefix.upper()]
            )
    remainder = RATE.sub(" ", name)
    blocked = unsupported or len(units) > 1 or bool(NOT_RATE.search(remainder))
    words = re.sub(r"([a-z])([A-Z])", r"\1 \2", remainder).lower()
    roles = [role for role, pattern in DIRECTION.items() if re.search(pattern, words)]
    return roles, next(iter(units), "") if not blocked else "", blocked


def suggest(quality):
    choices = {key: [] for key in ("time", *DIRECTIONS)}
    units, blocked = [], []
    for i, c in enumerate(quality["columns"]):
        name = c["name"]
        roles, unit, invalid = classify(name)
        units.append(unit)
        if c["kind"] == "date" and re.search(
            TIME, name.replace("_", " "), re.IGNORECASE
        ):
            choices["time"].append(i)
        if invalid or c["kind"] != "number":
            blocked.append(i)
        elif len(roles) == 1 and (
            unit
            or re.search(
                r"traffic|bandwidth|rate|bits?|트래픽|대역폭|전송률|수신|송신|발신|인바운드|아웃바운드|"
                r"\b(?:rx|tx|incoming|outgoing|inbound|outbound|download|upload)\b",
                name.replace("_", " "),
                re.IGNORECASE,
            )
            or name.strip().lower() in ("in", "out")
        ):
            choices[roles[0]].append(i)
    picks = {key: v[0] if len(v) == 1 else -1 for key, v in choices.items()}
    for key in DIRECTIONS:
        picks[key + "Unit"] = units[picks[key]] if picks[key] >= 0 else ""
    return {
        "mapping": picks,
        "units": units,
        "blocked": blocked,
        "detected": any(choices[k] for k in DIRECTIONS),
        "ambiguous": [k for k, v in choices.items() if len(v) > 1],
    }


def validate(table, mapping):
    cols, rows = table["cols"], table["rows"]
    selected = [i for i in (mapping.time, mapping.rx, mapping.tx) if i >= 0]
    require(
        len(selected) == len(set(selected)) and all(i < len(cols) for i in selected),
        "columns",
    )
    require(mapping.rx >= 0 or mapping.tx >= 0, "network")
    if mapping.time >= 0:
        require(rows and all(date(row[mapping.time]) for row in rows), "networktime")
    for key in DIRECTIONS:
        i, unit = getattr(mapping, key), getattr(mapping, key + "Unit")
        require(bool(unit) == (i >= 0), "network")
        if i >= 0:
            require(not classify(cols[i])[2], "network")
            values = [number(row[i]) for row in rows if row[i].strip()]
            require(bool(values), "sample")
            require(None not in values, "numeric")
            require(min(values) >= 0, "positive")
    return mapping.model_dump()
