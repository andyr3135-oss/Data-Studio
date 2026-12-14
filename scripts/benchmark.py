"""Synthetic benchmark. Timings describe separate paths, never an end-to-end claim."""

from time import perf_counter
from pathlib import Path
from tempfile import TemporaryDirectory
import asyncio
import platform
import numpy as np
import psutil
from apps.backend import data, store
from apps.backend.analysis import compute, Spec


def benchmark():
    out = [
        "# 성능 측정",
        "",
        f"{platform.system()} {platform.machine()} · Python {platform.python_version()} · NumPy {np.__version__} · RAM {psutil.virtual_memory().total / 2**30:.1f} GiB",
        "",
        "각 단계 1회 벽시계 측정(ms). 합성 자료를 사용했다. 표본 생성 시간은 제외한다. 마지막 열만 NumPy 독립 연산으로 앱의 지원 규모를 나타내지 않는다.",
        "",
        "| 행 | CSV 해석·진단·SQLite 저장 | R 기술통계 | Python 기술통계 | NumPy 평균·P95 |",
        "|---:|---:|---:|---:|---:|",
    ]
    for n in [1000, 10000, 100000, 1000000, 10000000]:
        arr = np.arange(n, dtype="float64")
        start = perf_counter()
        mean = arr.mean()
        p95 = np.quantile(arr, 0.95)
        duration = (perf_counter() - start) * 1000
        assert abs(mean - (n - 1) / 2) < 1e-7 and abs(p95 - (n - 1) * 0.95) < 1e-7
        del arr
        row = [str(n)]
        if n <= data.MAX_ROWS:
            csv = (
                "value,group\n" + "".join(f"{i},{i % 4}\n" for i in range(n))
            ).encode()
            with TemporaryDirectory() as folder:
                path = Path(folder) / "test.db"
                store.init(path)
                start = perf_counter()
                table, _ = data.parse(csv, "test.csv")
                with store.db(path) as c:
                    c.execute("INSERT INTO project(name) VALUES ('bench')")
                    store.commit(c, 1, 0, table, {}, csv)
                row.append(f"{1000 * (perf_counter() - start):.2f}")
                for engine in ["R", "Python"]:
                    start = perf_counter()
                    answer = asyncio.run(
                        compute(
                            table,
                            Spec(method="summary", x=0, engine=engine),
                            asyncio.Event(),
                        )
                    )
                    assert abs(answer["metrics"]["mean"] - mean) < 1e-8
                    row.append(f"{1000 * (perf_counter() - start):.2f}")
        else:
            row.extend(["입력 제한", "미지원", "미지원"])
        row.append(f"{duration:.2f}")
        out.append("| " + " | ".join(row) + " |")
    out.extend(
        [
            "",
            "두 열의 CSV와 새 분석 프로세스 시작 비용을 포함했다. 각 계산은 작업표 전체에서 수행한다. 5만 행, 25만 셀, 6 MiB 중 먼저 도달한 한도가 적용된다. 10만 행 이상은 파일 가져오기와 분석이 차단된다. 1천만 행 연산은 메모리에 있는 연속 실수 벡터로 한정했다.",
        ]
    )
    Path("docs/BENCHMARK.md").write_text("\n".join(out) + "\n", encoding="utf8")


if __name__ == "__main__":
    benchmark()
