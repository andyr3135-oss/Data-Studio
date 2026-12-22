"""Local tests and portfolio screenshots. No Git operations or publication."""

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.portfolio_sync import validate
from tests.e2e.portfolio_screens import ROOT, SCREENS, check_png, fixture

KST = timezone(timedelta(hours=9))
DOCS = ROOT / "docs"
WEB = ROOT / "apps/frontend"
WATCH = (
    "apps/backend/**/*.py", "apps/frontend/src/**/*", "apps/frontend/*.json",
    "apps/frontend/*.html", "apps/frontend/vite.config.*", "engines/**/*.py",
    "engines/**/*.R", "examples/datasets/*.csv", "packages/schemas/*.json",
    "tests/**/*.py", "tests/**/*.mjs", "scripts/network_log_check.py",
    "scripts/portfolio_sync.py", "portfolio/*.json", "requirements*.txt", "run.py",
)


def fingerprint(root=ROOT):
    digest = sha256()
    for pattern in WATCH:
        for path in sorted(root.glob(pattern)):
            if path.is_file() and "__pycache__" not in path.parts:
                digest.update(path.relative_to(root).as_posix().encode())
                digest.update(sha256(path.read_bytes()).digest())
    return digest.digest()


def validate_sources():
    def read(name):
        return json.loads((ROOT / "portfolio" / name).read_text(encoding="utf-8"))

    validate(read("project.json"), read("roadmap.json"))
    fixture()


def install(stage, target, stamp):
    # Validate the entire set before touching any existing file, including the gallery.
    names = [key + ".png" for key in SCREENS]
    gallery = [f"# Data Studio · {stamp} KST", "",
               "Playwright Chromium · 1920×1080 · 한국어 · 라이트 · 연습용 합성 자료",
               "", "화면별 공개 전 육안 검토가 필요하다.", ""]
    for key, title in SCREENS.items():
        file = stage / (key + ".png")
        check_png(file.read_bytes())
        gallery.append(f"- [{title}]({file.name})")
    (stage / "latest.md").write_text("\n".join(gallery) + "\n", encoding="utf-8")
    target.mkdir(parents=True, exist_ok=True)
    names.append("latest.md")
    prior = {}
    try:
        for name in names:
            dest = target / name
            if dest.is_symlink():
                raise ValueError("Unexpected screenshot link")
            prior[dest] = dest.read_bytes() if dest.exists() else None
            (stage / name).replace(dest)
    except Exception:
        for dest, old in prior.items():
            if old is None:
                dest.unlink(missing_ok=True)
            else:
                dest.write_bytes(old)
        raise


def log_run(directory, stamp, results):
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / (stamp[:10] + ".md")
    with path.open("a", encoding="utf-8") as stream:
        if stream.tell() == 0:
            stream.write(f"# Data Studio 검증 · {stamp[:10]} KST\n")
        stream.write(f"\n## {stamp[11:]}\n\n| 검사 | 결과 |\n| --- | --- |\n")
        for label, status in results.items():
            stream.write(f"| {label} | {status} |\n")


def execute(argv, cwd=ROOT):
    env = dict(os.environ)
    local = ROOT / ".tools/node/bin"
    if local.is_dir():
        env["PATH"] = str(local) + os.pathsep + env.get("PATH", "")
    # Don't write raw test output or browser URLs to the development record.
    subprocess.run(argv, cwd=cwd, check=True, timeout=240, env=env)


def check_summary_pdf(path):
    # Inspect the PDF produced by Chromium, including the final calculation note.
    def read(*args):
        return subprocess.run(
            args, check=True, timeout=15, capture_output=True, encoding="utf-8",
            env={**os.environ, "LC_ALL": "C"},
        ).stdout

    info = read("pdfinfo", path)
    size = re.search(r"^Page size:\s+([\d.]+) x ([\d.]+) pts", info, re.MULTILINE)
    if (not re.search(r"^Pages:\s+1\s*$", info, re.MULTILINE) or not size
            or abs(float(size[1]) - 595.28) > 2 or abs(float(size[2]) - 841.89) > 2):
        raise ValueError("Expected one A4 portrait page")
    text = "".join(read("pdftotext", "-enc", "UTF-8", path, "-").split())
    for item in ("회선증설투자검토", "가상견적", "1,253Mbps", "2,208,000", "+552,000",
                 "개통대기중손실은제외합니다"):
        if item not in text:
            raise ValueError("Incomplete printed summary")


def refresh(before):
    results = {}
    stamp = datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S")
    with TemporaryDirectory(dir=ROOT / "docs", prefix=".capture-") as tmp:
        build = Path(tmp)
        stage = build / "screens"
        stage.mkdir()
        dist = build / "apps/frontend/dist"
        tests = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "tests/unit").glob("*.test.mjs"))
        stages = [
            ("공개 문구 형식 및 합성 자료", validate_sources),
            ("Python 제품·캡처 시험", lambda: execute([
                sys.executable, "-m", "pytest", "-q", "--ignore=tests/integration/test_portfolio.py"
            ])),
            ("Node 계산 시험", lambda: execute(["node", "--test", "--test-isolation=none", *tests])),
            ("R·Python 한국어·영어 보고서 HTML 20건 정적 검증", lambda: execute([
                sys.executable, "-m", "pytest", "-q", "tests/e2e/report_exports.py",
                "--basetemp", str(build / "report-tests"),
            ])),
            ("TypeScript", lambda: execute(["node", "node_modules/typescript/bin/tsc", "--noEmit"], WEB)),
            ("Vite 임시 빌드", lambda: execute([
                "node", "node_modules/vite/bin/vite.js", "build", "--outDir", str(dist)
            ], WEB)),
            ("Playwright 화면 캡처 및 보고서 HTML 5건 저장", lambda: execute([
                sys.executable, "-m", "tests.e2e.portfolio_screens", str(build), str(stage)
            ])),
            ("단일 회선 경영진 요약 A4 한 쪽 및 본문", lambda: check_summary_pdf(stage / "summary.pdf")),
        ]
        for label, action in stages:
            print(label, flush=True)
            try:
                action()
            except (ValueError, OSError, subprocess.SubprocessError) as exc:
                if isinstance(exc, subprocess.CalledProcessError) and exc.returncode == 77:
                    results[label] = "실행 차단 · 권한 제한"
                else:
                    results[label] = "실패 · " + type(exc).__name__
                break
            results[label] = "통과"
        for label, _ in stages:
            results.setdefault(label, "미실행")
        label = "PNG 갱신"
        ok = all(v == "통과" for v in results.values())
        results[label] = "보류 · 기존 파일 유지"
        if ok:
            try:
                if fingerprint() != before:
                    raise ValueError("Inputs changed during capture")
                install(stage, DOCS / "screenshots", stamp)
                results[label] = f"{len(SCREENS)}장 저장 · 육안 검토 대기"
            except (ValueError, OSError) as exc:
                results[label] = "저장 보류 · " + type(exc).__name__
                ok = False
        log_run(DOCS / "test-results", stamp, results)
        print(results)
        return ok


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--watch", action="store_true", help="Rerun after local source changes")
    args = parser.parse_args()
    previous = None
    while True:
        current = fingerprint()
        if current != previous:
            if args.watch:
                time.sleep(2)
                if current != fingerprint():
                    continue
            ok = refresh(current)
            if not args.watch:
                return 0 if ok else 1
            previous = current
        time.sleep(2)


if __name__ == "__main__":
    raise SystemExit(main())
