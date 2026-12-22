"""Explicit offline test of the installed Korean model through the application API."""

import re
from pathlib import Path
from time import monotonic

from apps.backend import insights
from tests.e2e.report_exports import single
from tests.integration.test_app import client


def test_installed_korean_model(tmp_path, monkeypatch):
    monkeypatch.delenv("DATA_STUDIO_GGUF", raising=False)
    assert insights.model_path() == insights.KOREAN_MODEL, (
        "Verified Korean model is required"
    )
    with client(tmp_path) as c:

        def read(path, **selection):
            before = c.get(path).json()
            assert before["localAI"] and before["koreanModel"]
            start = monotonic()
            response = c.post(
                path + "/explain",
                json={
                    "rev": before["head"],
                    "language": "ko",
                    **selection,
                },
            )
            assert response.is_success, response.text
            answer = response.json()
            assert answer["rev"] == before["head"]
            for field in ("meaning", "next"):
                assert re.fullmatch(r"[가-힣][가-힣 ,]*\.", answer[field])
            assert answer["meaning"] != answer["next"]
            assert before == c.get(path).json()
            print(
                f"{monotonic() - start:.1f}s",
                answer["meaning"],
                answer["next"],
                flush=True,
            )
            return answer

        record = single(c, "Python")
        profile = read("/api/projects/1", column=1)
        assert all(s in profile["meaning"] for s in ("수신", "오후", "송신", "새벽"))
        assert "일정" in profile["next"]
        capacity = read("/api/projects/1", result=record["id"])
        assert "목표" in capacity["meaning"] and "측정" in capacity["next"]
        samples = Path(__file__).resolve().parents[2] / "examples/datasets"
        for csv, index in [
            ((samples / "sales.csv").read_bytes(), 1),
            ("측정값,구분\n10,A\n11,B\n,A\n11,B\n12,C\n14,C".encode(), 0),
        ]:
            pid = c.post("/api/projects", json={"name": "Synthetic data"}).json()["id"]
            path = f"/api/projects/{pid}"
            assert c.post(
                path + "/import",
                files={"file": ("data.csv", csv)},
                data={"mode": "replace"},
            ).is_success
            answer = read(path, column=index)
            if index:
                assert "평균" in answer["meaning"] and "중앙값" in answer["meaning"]
            else:
                assert "중복" in answer["meaning"] and "원본" in answer["next"]
