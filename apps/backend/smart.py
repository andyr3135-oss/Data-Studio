"""Read-only exploration of one measure and constrained input for local briefs."""

import json
import math
import re
from collections import defaultdict
from statistics import fmean
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from . import data, insights, store
from .data import require

ID_NAME = re.compile(
    r"(?:^|[\s_-])(?:id|code|zip|phone|serial|no\.?|index)(?:$|[\s_-])|번호|식별|연락처|우편|코드|순번|아이디",
    re.IGNORECASE,
)


class Scan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    rev: int = Field(gt=0, le=2**63 - 1)
    column: int = Field(ge=0, lt=data.MAX_COLS)


def _correlation(pairs):
    # Rescale before centering to avoid overflow or underflow in the norms.
    def unit(values):
        if min(values) == max(values):
            return None
        scale = max(map(abs, values))
        scaled = [v / scale for v in values]
        center = fmean(scaled)
        delta = [v - center for v in scaled]
        norm = math.hypot(*delta)
        return [v / norm for v in delta] if norm else None

    x, y = (unit(values) for values in zip(*pairs))
    if x and y:
        r = math.fsum(a * b for a, b in zip(x, y))
        return max(-1.0, min(1.0, r))
    return None


def _split(rows, index):
    # Split distinct calendar dates, never the order in the editor or part of a day.
    days = defaultdict(list)
    for row, value in rows:
        stamp = data.date(row[index])
        if stamp:
            days[stamp.date().isoformat()].append(value)
    if len(days) < 4:
        return None
    dates = sorted(days)

    def stats(keys):
        values = [v for key in keys for v in days[key]]
        return {
            "start": keys[0],
            "end": keys[-1],
            "n": len(values),
            "mean": fmean(values),
        }

    mid = len(dates) // 2
    return {"column": index, "early": stats(dates[:mid]), "late": stats(dates[mid:])}


def _groups(rows, index):
    values = defaultdict(list)
    for row, value in rows:
        label = row[index].strip()
        if label:
            values[label].append(value)
    if not 2 <= len(values) <= 25 or any(len(v) < 2 for v in values.values()):
        return None
    groups = sorted(
        [{"name": k, "n": len(v), "mean": fmean(v)} for k, v in values.items()],
        key=lambda g: g["mean"],
        reverse=True,
    )
    return {"column": index, "groups": groups}


def explore(c, pid, req):
    require(store.project(c, pid)["head"] == req.rev, "stale")
    snapshot = store.revision(c, pid, req.rev)
    table = json.loads(snapshot["data"])
    columns = insights.current_profile(snapshot, table)["columns"]
    x = req.column
    require(
        x < len(columns)
        and columns[x]["kind"] == "number"
        and not ID_NAME.search(columns[x]["name"]),
        "columns",
    )
    rows = [(row, v) for row in table["rows"] if (v := data.number(row[x])) is not None]
    period = group = None
    relations = []
    for i, col in enumerate(columns):
        if i == x or ID_NAME.search(col["name"]):
            continue
        if col["kind"] == "date" and not period:
            period = _split(rows, i)
        elif col["kind"] == "category" and 2 <= col["unique"] <= 25 and not group:
            group = _groups(rows, i)
        elif col["kind"] == "number":
            pairs = [
                (v, y) for row, v in rows if (y := data.number(row[i])) is not None
            ]
            if len(pairs) >= 10 and (r := _correlation(pairs)) is not None:
                relations.append({"column": i, "n": len(pairs), "r": r})
    relations.sort(key=lambda item: abs(item["r"]), reverse=True)
    return {
        "rev": req.rev,
        "column": x,
        "period": period,
        "group": group,
        "relations": relations,
    }


# The browser can select only these fixed observations. No cell text, project
# names, report HTML, vendor quotes or arbitrary prompts reach the model.
SIGNALS = {
    "clean": (
        "빈칸과 형식 오류, 중복 행은 발견되지 않았습니다.",
        "No blank cells, format errors or duplicate rows were found.",
    ),
    "quality": (
        "빈칸이나 형식 오류 또는 중복 행이 있어 원본 대조가 필요합니다.",
        "Blank cells, format errors or duplicate rows need review.",
    ),
    "excluded": (
        "분석에서 빠진 기록이 있어 누락이 한쪽에 몰렸는지 확인해야 합니다.",
        "Some observations were excluded from this analysis.",
    ),
    "small": (
        "유효 표본이 적어 다른 기간에도 확인이 필요합니다.",
        "Few observations were available.",
    ),
    "outlier": (
        "다른 값과 멀리 떨어진 관측값이 있어 단위와 원본 확인이 필요합니다.",
        "Some values are unusually far from the others.",
    ),
    "flat": ("유효한 관측값이 모두 같습니다.", "All valid values are equal."),
    "higher": ("평균이 중앙값보다 높습니다.", "The mean exceeds the median."),
    "lower": ("평균이 중앙값보다 낮습니다.", "The mean is below the median."),
    "equal": ("평균과 중앙값이 같습니다.", "The mean equals the median."),
    "rise": (
        "관찰한 날짜를 나눠 보니 후반의 평균이 전반보다 높았습니다.",
        "The later dates have a higher sample mean.",
    ),
    "fall": (
        "관찰한 날짜를 나눠 보니 후반의 평균이 전반보다 낮았습니다.",
        "The later dates have a lower sample mean.",
    ),
    "stable": (
        "전반과 후반의 표본 평균이 같습니다.",
        "The two date ranges have equal sample means.",
    ),
    "groups": (
        "항목별 표본 평균에 차이가 있어 각 항목의 표본 수를 대조해야 합니다.",
        "Average values vary across categories.",
    ),
    "positive": (
        "표본에서 두 지표가 함께 커지는 방향의 선형 관계가 관찰됐습니다. 원인은 알 수 없습니다.",
        "The observed linear association is positive.",
    ),
    "negative": (
        "표본에서 두 지표가 반대 방향으로 움직이는 선형 관계가 관찰됐습니다. 원인은 알 수 없습니다.",
        "The observed linear association is negative.",
    ),
    "weak": (
        "표본의 직선 관계가 약하거나 뚜렷하지 않아 산점도 확인이 필요합니다.",
        "There is little evidence of a linear pattern in the sample.",
    ),
    "uncertain": (
        "추정 구간에 영이 포함되어 차이나 관계의 방향이 불분명합니다.",
        "The interval includes zero, so the direction remains uncertain.",
    ),
    "difference": (
        "평균 차이의 추정 구간에 영이 포함되지 않아 실무상 차이의 크기를 확인해야 합니다.",
        "The interval for the mean difference excludes zero.",
    ),
    "anova": (
        "여러 집단을 함께 비교했습니다. 개별 집단 간 차이는 별도 비교가 필요합니다.",
        "The overall group test does not identify specific pairs.",
    ),
    "traffic": (
        "수신이나 송신의 시간대별 평균을 예약 전송 일정과 대조할 수 있습니다.",
        "Hourly traffic averages can be compared to transfer schedules.",
    ),
    "check": (
        "측정 조건이나 표본의 제약이 있어 용량 판단 전에 자료 확인이 필요합니다.",
        "Verify measurements before making capacity decisions.",
    ),
    "upgrade": (
        "회선의 상위 부하가 목표에 도달했습니다. 반복 전송을 분산한 뒤 재측정이 필요합니다.",
        "Upper traffic levels reached the utilization target.",
    ),
    "peaks": (
        "회선의 상위 부하는 목표 미만이지만 순간 최대치는 목표에 도달했습니다.",
        "Only peak traffic reached the target.",
    ),
    "hold": (
        "관측한 최대 회선 부하가 목표보다 낮습니다.",
        "Observed peak traffic stayed below target.",
    ),
    "plan": (
        "입력한 성장 가정에서 검토 기간 안에 목표에 도달할 수 있습니다. 가정에 따른 시나리오입니다.",
        "The growth scenario reaches target within the planning period.",
    ),
    "repeated": (
        "여러 날 같은 시간대에 목표 부하를 초과했습니다.",
        "Loads exceeded target in the same hour on multiple days.",
    ),
    "coverage": (
        "월 전체의 관측 범위 또는 측정 조건을 확인한 뒤 기간을 비교해야 합니다.",
        "Review monthly coverage or sampling conditions before comparing months.",
    ),
}


class Brief(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    signals: list[str] = Field(min_length=1, max_length=16)
    language: Literal["ko", "en"]
    project: int | None = Field(default=None, gt=0, le=2**63 - 1)
    rev: int | None = Field(default=None, gt=0, le=2**63 - 1)
    result: int | None = Field(default=None, gt=0, le=2**63 - 1)

    def observations(self):
        require(all(code in SIGNALS for code in self.signals), "invalid")
        return {
            "method": "smart",
            "observations": [
                SIGNALS[s][0 if self.language == "ko" else 1]
                for s in dict.fromkeys(self.signals)
            ],
        }

    def verify(self, c):
        if self.project is None:
            # Monthly reports live only in this tab and are not project records.
            require(self.rev is None and self.result is None, "invalid")
        elif self.result is None:
            require(
                self.rev and store.project(c, self.project)["head"] == self.rev, "stale"
            )
        else:
            require(
                c.execute(
                    "SELECT 1 FROM analysis WHERE pid=? AND id=? AND revision=?",
                    (self.project, self.result, self.rev),
                ).fetchone(),
                "revision",
            )
