"""Time grouping for one imported link. Rates are already in Mbps."""

import itertools
from collections import Counter, defaultdict
from statistics import fmean

from .data import date, number


def timeline(table, col):
    if col < 0:
        return [], None, "rowOrder"
    moments = [date(row[col]) for row in table["rows"]]
    if any(m is None for m in moments) or len({m.utcoffset() for m in moments}) != 1:
        return [], None, "invalidTime"
    steps = Counter((b - a).total_seconds() for a, b in itertools.pairwise(moments))
    if not steps or min(steps) <= 0:
        return [], None, "invalidTime"
    # Conservative grouping: never bridge a gap longer than the shortest step.
    return moments, min(steps), "irregular" if len(steps) > 1 else "regular"


def hourly_profile(table):
    """Only compare complete, equally sampled days. Retain the original rate units."""
    mapping = table.get("network")
    if not mapping or mapping["time"] < 0 or len(table["rows"]) < 48:
        return None
    moments, step, status = timeline(table, mapping["time"])
    if status != "regular" or not step or 3600 % step:
        return None
    days = len({m.date() for m in moments})
    if days < 2 or len(moments) != days * (86400 / step):
        return None
    overview = {"days": days}
    for direction in ("rx", "tx"):
        index = mapping[direction]
        if index < 0:
            continue
        by_hour = [[] for _ in range(24)]
        for row, stamp in zip(table["rows"], moments):
            value = number(row[index])
            if value is None or value < 0:
                return None
            by_hour[stamp.hour].append(value)
        overview[direction] = [fmean(samples) for samples in by_hour]
    return overview


def change(previous, current):
    if previous is None or previous == 0:
        return None
    return 100 * (current - previous) / previous


def periods(buckets):
    result = []
    previous = None
    for label, values in buckets.items():
        mean = fmean(values)
        result.append(
            {
                "label": label,
                "n": len(values),
                "mean": mean,
                "peak": max(values),
                "change": change(previous, mean),
            }
        )
        previous = mean
    return result[-12:]


def summarize(values, labels, moments, interval, status, threshold):
    hours = defaultdict(list)
    days, weeks, months = (defaultdict(list) for _ in range(3))
    events = []
    previous = -2
    peak_index = max(values, key=values.get)
    for i, value in values.items():
        above = value > threshold
        if moments:
            stamp = moments[i]
            hours[stamp.hour].append((stamp.date(), value))
            days[stamp.date().isoformat()].append(value)
            year, week, _ = stamp.isocalendar()
            weeks[f"{year}-W{week:02}"].append(value)
            months[stamp.strftime("%Y-%m")].append(value)
        if not above:
            continue
        adjacent = i == previous + 1 and status != "invalidTime"
        if adjacent and moments:
            adjacent = (moments[i] - moments[previous]).total_seconds() == interval
        if not adjacent:
            events.append(
                {
                    "start": labels[i],
                    "end": labels[i],
                    "n": 1,
                    "peak": value,
                    "peakAt": labels[i],
                }
            )
        else:
            event = events[-1]
            event["end"] = labels[i]
            event["n"] += 1
            if value > event["peak"]:
                event.update(peak=value, peakAt=labels[i])
        previous = i
    hourly = []
    for hour, samples in sorted(hours.items()):
        rates = [v for _, v in samples]
        hourly.append(
            {
                "hour": hour,
                "n": len(samples),
                "mean": fmean(rates),
                "peak": max(rates),
                "above": sum(v > threshold for v in rates),
                "days": len({d for d, _ in samples}),
                "aboveDays": len({d for d, v in samples if v > threshold}),
            }
        )
    events.sort(key=lambda e: (-e["n"], -e["peak"]))
    half = len(labels) // 2
    trend = None
    if status in ("regular", "rowOrder") and len(values) == len(labels) and half >= 2:
        rates = list(values.values())
        first, last = fmean(rates[:half]), fmean(rates[-half:])
        trend = {"n": half, "first": first, "last": last, "change": change(first, last)}
    return {
        "peakAt": labels[peak_index],
        "hourly": hourly,
        "trend": trend,
        "daily": periods(days),
        "weekly": periods(weeks),
        "monthly": periods(months),
        "eventCount": len(events),
        "events": events[:20],
    }


def series_indices(length, streams):
    """Use a common row axis and retain both directions' peaks in each block."""
    if length <= 600:
        return list(range(length))
    chosen = {0, length - 1}
    width = (length + 148) // 149
    for start in range(0, length, width):
        block = range(start, min(start + width, length))
        for values in streams:
            good = [i for i in block if i in values]
            if good:
                chosen.add(max(good, key=values.get))
            chosen.add(next((i for i in block if i not in values), start))
    return sorted(chosen)


def build(table, spec, streams):
    moments, interval, status = timeline(table, spec.time)
    labels = (
        [m.isoformat(sep=" ") for m in moments]
        if moments
        else [str(i + 1) for i in range(len(table["rows"]))]
    )
    threshold = spec.limit * spec.target / 100
    indices = series_indices(len(labels), [v for _, _, v, _ in streams])
    directions = []
    for key, settings, values, metrics in streams:
        details = summarize(values, labels, moments, interval, status, threshold)
        directions.append(
            {
                "key": key,
                "column": table["cols"][settings.x],
                "unit": settings.unit,
                "metrics": metrics,
                "n": len(values),
                "excluded": len(labels) - len(values),
                "series": [values.get(i) for i in indices],
                **details,
            }
        )
    return {
        "timeStatus": status,
        "stepSeconds": interval,
        "threshold": threshold,
        "labels": [labels[i] for i in indices],
        "directions": directions,
        "sampled": len(indices) < len(labels),
    }


def export_rows(patterns):
    yield [
        "Traffic",
        "Mbps",
        "Time basis",
        patterns["timeStatus"],
        "Target Mbps",
        patterns["threshold"],
    ]
    for part in patterns["directions"]:
        yield ["Direction", part["key"], part["column"], "Source unit", part["unit"]]
        yield [
            "Samples",
            part["n"],
            "Excluded",
            part["excluded"],
            "Peak at",
            part["peakAt"],
        ]
        yield from ([k, v] for k, v in part["metrics"].items())
        if part["trend"]:
            trend = part["trend"]
            yield [
                "Samples per half",
                trend["n"],
                "First mean",
                trend["first"],
                "Last mean",
                trend["last"],
                "Change %",
                trend["change"],
            ]
        yield ["Hour", "N", "Mean", "Peak", "Above", "Days above", "Observed days"]
        for h in part["hourly"]:
            yield [
                h[k]
                for k in ("hour", "n", "mean", "peak", "above", "aboveDays", "days")
            ]
        yield ["Above-target runs", part["eventCount"], "Longest 20"]
        yield ["First sample", "Last sample", "N", "Peak", "Peak at"]
        for event in part["events"]:
            yield [event[k] for k in ("start", "end", "n", "peak", "peakAt")]
        for period in ("daily", "weekly", "monthly"):
            if part[period]:
                yield [
                    period,
                    "N",
                    "Mean",
                    "Peak",
                    "Change vs previous observed period %",
                ]
                for item in part[period]:
                    yield [item[k] for k in ("label", "n", "mean", "peak", "change")]
