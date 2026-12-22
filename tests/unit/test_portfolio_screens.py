import struct
from datetime import datetime
from subprocess import CompletedProcess
from unittest.mock import patch

import pytest

from scripts.network_log_check import (
    check_summary_pdf,
    fingerprint,
    install,
    log_run,
    validate_sources,
)
from tests.e2e.portfolio_screens import (
    ROOT,
    SCREENS,
    check_png,
    check_report,
    check_text,
    fixture,
)


def test_reviewed_synthetic_data_and_public_schema():
    validate_sources()
    assert len(fixture().splitlines()) == 337


def test_screen_privacy_does_not_echo_matched_text():
    check_text("2026-12-15 12:00:00 · P95 871 Mbps · 고정 IP", "dummy-session")
    for text in ("user@example.invalid", "192.0.2.42", "2001:db8::1", "API_KEY", "Bearer xyz",
                 "dummy-session", "010-0000-0000", "/home/example", "access=demo"):
        with pytest.raises(ValueError) as exc:
            check_text(text, "dummy-session")
        assert text not in str(exc.value)


def test_report_checks_visible_scope_and_rejects_sensitive_or_interactive_content():
    html = ("""<html lang="ko"><head><meta content="default-src 'none'"></head>"""
            '<body class="engineering"><h1>월별 운영 상세</h1>2026-01 피크 시각</body></html>')
    args = ("dummy-session", "operations-engineering-2026-01.html")
    check_report(html, *args)
    for value in ("2026-02", "+552,000원", "82,000", "dummy-session", "user@example.invalid", "<input>", "<script>"):
        with pytest.raises(ValueError) as exc:
            check_report(html.replace("</body>", value + "</body>"), *args)
        assert value not in str(exc.value)
    with pytest.raises(ValueError):
        check_report(html.replace("2026-01", ""), *args)
    with pytest.raises(ValueError):
        check_report(html.replace("default-src 'none'", ""), *args)


def test_print_requires_one_portrait_a4_page_with_amounts_and_final_note():
    info = "Pages:  1\nPage size: 595.3 x 841.89 pts (A4)\n"
    text = ("회선 증설 투자 검토\n가상 견적 · 1,253 Mbps · 2,208,000원 · "
            "+552,000원\n개통 대기 중 손실은\n제외합니다.")

    def check(metadata, content):
        outputs = [CompletedProcess([], 0, stdout=s) for s in (metadata, content)]
        with patch("scripts.network_log_check.subprocess.run", side_effect=outputs):
            check_summary_pdf("summary.pdf")

    check(info, text)
    for size in ("612 x 792", "842 x 595", "invalid"):
        with pytest.raises(ValueError):
            check(info.replace("595.3 x 841.89", size), text)
    with pytest.raises(ValueError):
        check(info.replace("Pages:  1", "Pages:  11"), text)
    for part in ("552,000", "제외합니다"):
        with pytest.raises(ValueError):
            check(info, text.replace(part, ""))


def test_incomplete_capture_keeps_previous_files(tmp_path):
    stage, target = tmp_path / "stage", tmp_path / "gallery"
    stage.mkdir()
    target.mkdir()
    home = target / "home.png"
    home.write_bytes(b"old")
    png = (ROOT / "docs/screenshots/2026-12-14-home.png").read_bytes()
    for key in SCREENS:
        (stage / (key + ".png")).write_bytes(png)
    (stage / "projects.png").write_bytes(b"truncated")
    with pytest.raises(ValueError):
        install(stage, target, "2026-01-01 00:00:00")
    assert home.read_bytes() == b"old"
    assert not (target / "latest.md").exists()


def test_dimensions_and_gallery(tmp_path):
    stage, target = tmp_path / "stage", tmp_path / "gallery"
    stage.mkdir()
    # Reuse a reviewed historical Playwright PNG only inside the temporary test directory.
    framed = (ROOT / "docs/screenshots/2026-12-14-home.png").read_bytes()
    with pytest.raises(ValueError):
        check_png(framed[:-15] + framed[-12:])
    with pytest.raises(ValueError):
        check_png(framed.replace(struct.pack(">I",1920),struct.pack(">I",1280)))
    for key in SCREENS:
        (stage / (key + ".png")).write_bytes(framed)
    install(stage, target, "2026-01-01 00:00:00")
    assert len(list(target.glob("*.png"))) == len(SCREENS)
    assert "육안 검토" in (target / "latest.md").read_text(encoding="utf-8")


def test_watch_ignores_output_and_journal_appends(tmp_path):
    old = fingerprint(tmp_path)
    directory = tmp_path / "docs/test-results"
    for hour in (8,9):
        stamp = datetime(2026,1,1,hour).strftime("%Y-%m-%d %H:%M:%S")
        log_run(directory, stamp, {"Playwright":"미실행"})
    assert (directory / "2026-01-01.md").read_text(encoding="utf-8").count("미실행") == 2
    assert old == fingerprint(tmp_path)
    src = tmp_path / "apps/frontend/src"
    src.mkdir(parents=True)
    (src / "App.tsx").write_text("test",encoding="utf-8")
    assert old != fingerprint(tmp_path)
