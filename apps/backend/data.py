import csv
import io
import json
import math
import re
import statistics as stat
import zipfile
from collections import Counter
from datetime import datetime
from pathlib import Path
from defusedxml import ElementTree as xml
from openpyxl import load_workbook, Workbook
from openpyxl.utils.cell import coordinate_to_tuple

MAX_ROWS, MAX_COLS, MAX_CELLS = 50000, 128, 250000
MAX_BYTES = 6 * 1024**2


def require(ok, code="invalid"):
    if not ok:
        raise ValueError(code)


def cell(value):
    s = "" if value is None else str(value)
    require(
        len(s) <= 8192 and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", s), "cell"
    )
    s.encode("utf-8")
    return s


def number(s):
    if not s.strip() or "_" in s:
        return None
    try:
        x = float(s)
        return x if math.isfinite(x) and abs(x) <= 1e100 else None
    except (ValueError, OverflowError):
        return None


def date(s):
    try:
        return datetime.fromisoformat(
            s.strip().replace("/", "-").replace("Z", "+00:00")
        )
    except ValueError:
        return None


def check_grid(cols, rows):
    require(
        0 < len(cols) <= MAX_COLS
        and len(rows) <= MAX_ROWS
        and len(rows) * len(cols) <= MAX_CELLS,
        "size",
    )
    require(
        all(c.strip() and len(c) <= 100 for c in cols) and len(set(cols)) == len(cols),
        "header",
    )
    require(all(len(r) == len(cols) for r in rows), "width")
    require(sum(sum(map(len, r)) for r in rows) <= MAX_BYTES, "size")


def excel(raw, sheet):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        files = z.infolist()
        require(
            len(files) <= 512 and sum(f.file_size for f in files) <= 24 * 1024**2,
            "size",
        )
        require(len(set(z.namelist())) == len(files), "unsafe")
        for f in files:
            path = f.filename.lower()
            require(
                not (
                    f.flag_bits & 1
                    or ".." in path
                    or path.startswith(("/", "\\"))
                    or "vba" in path
                    or "externallinks" in path
                    or "embeddings" in path
                    or path.endswith(".bin")
                ),
                "unsafe",
            )
            if path.endswith((".xml", ".rels")):
                for _, e in xml.iterparse(z.open(f)):
                    if e.tag.endswith("}Relationship"):
                        require(e.get("TargetMode") != "External", "unsafe")
                    if e.tag.endswith("}c") and e.get("r"):
                        a, b = coordinate_to_tuple(e.get("r"))
                        require(
                            a <= MAX_ROWS + 1
                            and b <= MAX_COLS
                            and a * b <= MAX_CELLS + MAX_COLS,
                            "size",
                        )
                    if e.tag.endswith("}row") and e.get("r"):
                        # openpyxl fills every gap before a row, up to its number
                        require(1 <= float(e.get("r")) <= MAX_ROWS + 1, "size")
                    if e.tag.endswith("}f"):
                        raise ValueError("formula")
                    e.clear()
    book = load_workbook(
        io.BytesIO(raw), read_only=True, data_only=False, keep_links=False
    )
    try:
        require(sheet in book.sheetnames or not sheet, "sheet")
        ws = book[sheet] if sheet else book.worksheets[0]
        # Only .xml parts were checked above, but a sheet part may have any name.
        require(ws._worksheet_path.lower().endswith(".xml"), "unsafe")
        ws.reset_dimensions()
        return bounded(ws.values), book.sheetnames, ws.title
    finally:
        book.close()


def bounded(records):
    rows = []
    width = 0
    chars = 0
    for r in records:
        width = max(width, len(r))
        require(
            width <= MAX_COLS
            and len(rows) <= MAX_ROWS
            and len(rows) * width <= MAX_CELLS,
            "size",
        )
        if r or rows:
            values = [cell(x) for x in r]
            chars += sum(map(len, values))
            require(chars <= MAX_BYTES, "size")
            rows.append(values)
    return rows


def parse(raw, name, encoding="auto", sep="auto", header="auto", sheet=""):
    require(0 < len(raw) <= MAX_BYTES, "size")
    suffix = Path(name).suffix.lower()
    require(suffix in (".csv", ".tsv", ".txt", ".xlsx", ".json"), "format")
    require(
        encoding in ("auto", "utf-8", "cp949", "euc-kr")
        and sep in ("auto", ",", "\t", ";", "|")
        and header in ("auto", "yes", "no")
    )
    sheets = []
    if suffix == ".xlsx":
        grid, sheets, sheet = excel(raw, sheet)
        encoding = "xlsx"
    else:
        for enc in ["utf-8", "cp949", "euc-kr"] if encoding == "auto" else [encoding]:
            try:
                text = raw.decode("utf-8-sig" if enc == "utf-8" else enc)
                encoding = enc
                break
            except UnicodeError:
                continue
        else:
            raise ValueError("encoding")
        if suffix == ".json":
            items = json.loads(text)
            require(
                isinstance(items, list)
                and 0 < len(items) <= MAX_ROWS
                and all(isinstance(r, dict) for r in items),
                "json",
            )
            cols = list(dict.fromkeys(k for r in items for k in r))
            require(
                all(not isinstance(x, (list, dict)) for r in items for x in r.values()),
                "json",
            )
            require(
                len(cols) <= MAX_COLS and len(items) * len(cols) <= MAX_CELLS, "size"
            )
            grid = [[cell(c) for c in cols]] + bounded(
                ([r.get(c) for c in cols] for r in items)
            )
            header = "yes"
        else:
            if sep == "auto":
                try:
                    sep = csv.Sniffer().sniff(text[:8192], delimiters=",\t;|").delimiter
                except csv.Error:
                    sep = "\t" if suffix == ".tsv" else ","
            grid = bounded(
                csv.reader(io.StringIO(text, newline=""), delimiter=sep, strict=True)
            )
    require(bool(grid) and any(grid), "empty")
    width = max(map(len, grid))
    if header == "auto":
        header = (
            "yes" if all(number(s) is None and not date(s) for s in grid[0]) else "no"
        )
    cols = grid.pop(0) if header == "yes" else [f"C{i + 1}" for i in range(width)]
    require(len(cols) == width, "width")
    short = sum(len(r) != width for r in grid)
    rows = [r + [""] * (width - len(r)) for r in grid]
    check_grid(cols, rows)
    return dict(cols=cols, rows=rows), dict(
        encoding=encoding,
        sep=sep,
        header=header,
        sheets=sheets,
        sheet=sheet,
        short=short,
    )


def split_levels(ordered):
    """Exact one-dimensional two-means fit. Do not split equal observations."""
    n = len(ordered)
    if n < 10 or ordered[0] == ordered[-1]:
        return None
    # Minimizing within-group scatter is equivalent to maximizing the
    # between-group scatter. Rescale for very small or very large observations.
    scale = ordered[-1] - ordered[0]
    average = stat.fmean((v - ordered[0]) / scale for v in ordered)
    cumulative = 0.0
    best = -1.0
    cut = 0
    for i in range(1, n):
        cumulative += (ordered[i - 1] - ordered[0]) / scale - average
        if ordered[i - 1] == ordered[i]:
            continue
        score = cumulative**2 / (i * (n - i))
        if score > best:
            best, cut = score, i
    return {
        "lower": {"count": cut, "mean": stat.fmean(ordered[:cut]), "max": ordered[cut - 1]},
        "upper": {"count": n - cut, "mean": stat.fmean(ordered[cut:]), "min": ordered[cut]},
    }


def distribution(values):
    """Full-column statistics, using the same linear interpolation as R and NumPy."""
    if not values:
        return None
    ordered = sorted(values)
    low, remainder = divmod((len(ordered) - 1) * 95, 100)
    p95 = ordered[low]
    if remainder:
        p95 += (ordered[low + 1] - p95) * (remainder / 100)
    return {
        "min": ordered[0],
        "median": stat.median(ordered),
        "max": ordered[-1],
        "p95": p95,
        "levels": split_levels(ordered),
    }


def profile(table):
    cols, rows = table["cols"], table["rows"]
    info = []
    for i, c in enumerate(cols):
        a = [r[i] for r in rows if r[i].strip()]
        unique = len(set(a))
        nums = [n for v in a if (n := number(v)) is not None]
        times = [d for v in a if (d := date(v)) is not None]
        kind = "text"
        bad = out = 0
        if a and len(nums) >= len(a) * 0.8:
            kind = "number"
            bad = len(a) - len(nums)
            if len(nums) >= 4:
                lo, _, hi = stat.quantiles(nums, n=4, method="inclusive")
                span = 1.5 * (hi - lo)
                out = sum(v < lo - span or v > hi + span for v in nums)
        elif times and len(times) >= len(a) * 0.7:
            kind = "date"
            bad = len(a) - len(times)
        elif unique < max(len(a) * 0.5, 3):
            kind = "category"
        manual = table.get("types", {}).get(str(i))
        if manual:
            kind = manual
            bad = len(a) - (
                len(nums)
                if kind == "number"
                else len(times)
                if kind == "date"
                else len(a)
            )
            if kind != "number":
                out = 0
        info.append(
            dict(
                name=c,
                kind=kind,
                missing=len(rows) - len(a),
                unique=unique,
                bad=bad,
                outliers=out,
                mean=stat.fmean(nums) if nums and kind == "number" else None,
                distribution=distribution(nums) if kind == "number" else None,
            )
        )
    return dict(
        count=len(rows),
        columns=info,
        duplicates=len(rows) - len(set(map(tuple, rows))),
        missing=sum(f["missing"] for f in info),
    )


def mutate(table, op):
    cols, rows = table["cols"], table["rows"]
    c, r, k = op.col, op.row, op.kind
    require(0 <= c < len(cols))
    if k == "type":
        require(op.value in ("number", "date", "category", "text", "auto"))
        table.setdefault("types", {})[str(c)] = None if op.value == "auto" else op.value
    elif k == "calculate":
        require(0 <= r < len(cols) and op.find in ("+", "-", "*", "/"))
        require(
            len(cols) < MAX_COLS and len(rows) * (len(cols) + 1) <= MAX_CELLS, "size"
        )
        cols.append(cell(op.value))
        for row in rows:
            if not row[r].strip() or not row[c].strip():
                row.append("")
                continue
            x, y = number(row[c]), number(row[r])
            require(x is not None and y is not None, "numeric")
            require(op.find != "/" or y != 0, "zero")
            v = {
                "+": lambda: x + y,
                "-": lambda: x - y,
                "*": lambda: x * y,
                "/": lambda: x / y,
            }[op.find]()
            require(number(str(v)) is not None, "numeric")
            row.append(str(v))
    elif k == "edit":
        require(0 <= r < len(rows))
        rows[r][c] = cell(op.value)
    elif k == "paste":
        block = bounded(csv.reader(io.StringIO(op.value), delimiter="\t"))
        require(
            0 <= r < len(rows)
            and r + len(block) <= len(rows)
            and all(c + len(a) <= len(cols) for a in block),
            "width",
        )
        for j, values in enumerate(block):
            rows[r + j][c : c + len(values)] = values
    elif k == "addRow":
        rows.append([""] * len(cols))
    elif k == "dropRow":
        require(0 <= r < len(rows))
        rows.pop(r)
    elif k == "rename":
        cols[c] = cell(op.value)
    elif k == "addCol":
        cols.append(cell(op.value))
        for row in rows:
            row.append("")
    elif k == "dropCol":
        cols.pop(c)
        table["types"] = {
            str(int(i) - (int(i) > c)): v
            for i, v in table.get("types", {}).items()
            if int(i) != c
        }
        for row in rows:
            row.pop(c)
    elif k == "dedup":
        table["rows"] = [list(row) for row in dict.fromkeys(map(tuple, rows))]
    elif k == "remove":
        table["rows"] = [row for row in rows if row[c].strip()]
    elif k in ("mean", "median", "mode", "scale", "normalize", "log"):
        vals = [row[c] for row in rows if row[c].strip()]
        require(vals, "empty")
        if k == "mode":
            value = Counter(vals).most_common(1)[0][0]
        else:
            nums = list(map(number, vals))
            require(None not in nums, "numeric")
            avg, lo, hi = stat.fmean(nums), min(nums), max(nums)
            value = str(stat.median(nums) if k == "median" else avg)
            if k in ("scale", "normalize"):
                require(hi != lo, "constant")
                sd = stat.stdev(nums)
            if k == "log":
                require(lo > 0, "positive")
        for row in rows:
            if k in ("mean", "median", "mode"):
                if not row[c].strip():
                    row[c] = value
            elif row[c].strip():
                x = number(row[c])
                row[c] = str(
                    (x - avg) / sd
                    if k == "scale"
                    else (x - lo) / (hi - lo)
                    if k == "normalize"
                    else math.log(x)
                )
    elif k == "replace":
        require(op.find)
        for row in rows:
            if row[c] == op.find:
                row[c] = cell(op.value)
    else:
        raise ValueError("invalid")
    # A transformed column no longer represents a rate in the imported unit.
    mapping = table.get("network")
    if mapping and k in ("dropCol", "scale", "normalize", "log"):
        for key in ("time", "rx", "tx"):
            if mapping[key] == c:
                mapping[key] = -1
                if key != "time":
                    mapping[key + "Unit"] = ""
            elif k == "dropCol" and mapping[key] > c:
                mapping[key] -= 1
        if mapping["rx"] == mapping["tx"] == -1:
            table["network"] = None
    check_grid(cols, table["rows"])


def safe(value):
    if (
        isinstance(value, str)
        and value.lstrip().startswith(("=", "+", "-", "@"))
        and number(value) is None
    ):
        return "'" + value
    return value


def export(rows, fmt):
    if fmt == "csv":
        f = io.StringIO(newline="")
        csv.writer(f).writerows([safe(v) for v in row] for row in rows)
        return f.getvalue().encode("utf-8-sig")
    require(fmt == "xlsx")
    f = io.BytesIO()
    wb = Workbook(write_only=True)
    sheet = wb.create_sheet("Data Studio")
    for row in rows:
        sheet.append([safe(v) for v in row])
    wb.save(f)
    return f.getvalue()
