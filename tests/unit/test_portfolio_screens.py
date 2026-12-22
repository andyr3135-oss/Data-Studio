from datetime import datetime
import struct

import pytest

from scripts.network_log_check import fingerprint, install, log_run, validate_sources
from tests.e2e.portfolio_screens import check_png, check_text, fixture, ROOT, SCREENS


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
