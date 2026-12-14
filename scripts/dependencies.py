"""Resolve public version metadata. Sends only public package names and versions to PyPI."""

from pathlib import Path
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor


def examine(pkg):
    name, version = pkg.split("==")
    try:
        with urllib.request.urlopen(
            f"https://pypi.org/pypi/{name}/{version}/json", timeout=15
        ) as stream:
            metadata = json.load(stream)
        info = metadata["info"]
        license_name = (
            info.get("license_expression")
            or (info.get("license") or "").split("\n")[0][:65]
        )
        if not license_name:
            license_name = next(
                (
                    s.split(" :: ")[-1]
                    for s in info.get("classifiers", [])
                    if s.startswith("License ::") and "Approved ::" in s
                ),
                "수동 확인",
            )
        alerts = (
            ", ".join(
                v["id"]
                for v in metadata.get("vulnerabilities", [])
                if not v.get("withdrawn")
            )
            or "—"
        )
        return f"| [{name}](https://pypi.org/project/{name}/{version}/) | {version} | {license_name.replace('|', '/')} | {alerts} |"
    except Exception:
        return f"| {name} | {version} | 확인 실패 | 확인 실패 |"


def main():
    packages = sorted(
        set(
            line.split()[0]
            for path in ["requirements-win.lock", "docs/tested-linux.txt"]
            for line in Path(path).read_text().splitlines()
            if "==" in line
        ),
        key=str.lower,
    )
    with ThreadPoolExecutor(5) as pool:
        results = list(pool.map(examine, packages))
    output = [
        "# 의존성 메타데이터",
        "",
        "2026-12-14 · PyPI 버전별 공개 메타데이터. — 표시는 해당 응답에 유효한 개발사 공지가 없음을 뜻한다. 라이선스 문자열은 참고용이며 실제 배포 전 원문 검토가 필요하다.",
        "",
        "| Python | 버전 | 표기 | 공지 ID |",
        "|---|---|---|---|",
        *results,
        "",
        "| npm | 버전 | 표기 | 용도 |",
        "|---|---|---|---|",
    ]
    lock = json.loads(Path("apps/frontend/package-lock.json").read_text())
    for k, p in lock["packages"].items():
        if k:
            output.append(
                f"| {k.split('node_modules/')[-1]} | {p['version']} | {p.get('license', '검토 필요')} | {'빌드' if p.get('dev') else '앱 또는 타입'} |"
            )
    Path("docs/DEPENDENCIES.md").write_text("\n".join(output) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
