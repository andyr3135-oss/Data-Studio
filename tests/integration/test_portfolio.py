"""Network.Log publishing tests. All Git endpoints are disposable local repositories."""

import json
import shutil
from datetime import date, timedelta

import pytest

from scripts import portfolio_sync as sync


def commit(repo, title, *paths):
    sync.git(repo, "add", "--", *paths)
    sync.git(repo, "commit", "-m", title)


@pytest.fixture
def repos(tmp_path, monkeypatch):
    if not sync.GIT.is_file():
        pytest.skip("Network.Log requires the host Git wrapper")
    src, data, remote = [tmp_path / x for x in ("src", "data", "remote")]
    for repo in (src, data, remote):
        repo.mkdir()
        sync.git(repo, "init", "-b", "main")
        sync.git(repo, "config", "user.name", "Offline")
        sync.git(repo, "config", "user.email", "offline@example.invalid")
    sync.git(remote, "config", "receive.denyCurrentBranch", "updateInstead")
    sync.git(data, "remote", "add", "origin", str(remote))
    for name, row in zip(
        sync.FILES,
        [
            {"id": "lac"},
            {"project": "lac", "recorded_on": "2025-01-01", "title": "기존"},
            {"project": "lac"},
        ],
    ):
        (data / name).write_text(json.dumps([row]))
    commit(data, "Initial", *sync.FILES)
    sync.git(data, "push", "origin", "main")
    (src / "private").write_text("not public")
    commit(src, "private", "private")
    shutil.copytree(sync.SOURCE / "portfolio", src / "portfolio")
    monkeypatch.setattr(sync, "SOURCE", src)
    monkeypatch.setattr(sync, "DATA", data)
    monkeypatch.setattr(sync, "DEST", str(remote))
    # The first publication validates the committer date of the temporary repo.
    plan = src / "portfolio/roadmap.json"
    obj = json.loads(plan.read_text())
    obj["updated_on"] = date.today().isoformat()
    plan.write_text(json.dumps(obj))
    commit(src, "private message\n\nPortfolio: 첫 공개 기록", "portfolio")
    return src, data, remote


def test_publish_retry_and_manual_edits(repos, monkeypatch):
    src, data, remote = repos
    monkeypatch.setenv("GIT_INDEX_FILE", str(src / ".git/index"))
    sync.sync()
    first = sync.git(remote, "rev-parse", "HEAD")
    assert not (remote / "private").exists()
    assert not sync.git(data, "status", "--porcelain")
    for name in sync.FILES:
        assert (
            sync.read(remote, "HEAD", name)[-1 if name == "timeline.json" else 0]
            == sync.read(remote, "HEAD^", name)[0]
        )
    items = sync.read(remote, "HEAD", "timeline.json")
    assert len(items) == 9
    assert "private" not in str(items)
    assert not any("commit" in row for row in items)
    (src / ".git/network-log.synced").unlink()
    sync.sync()
    assert sync.git(remote, "rev-parse", "HEAD") == first
    monkeypatch.setattr(sync, "DEST", "offline")
    sync.sync()  # no pending changes -> no network
    project = src / "portfolio/project.json"
    obj = json.loads(project.read_text())
    obj["summary"] = "새 소개"
    project.write_text(json.dumps(obj))
    commit(
        src,
        "local\n\nPortfolio-Change: 변경 설명\nPortfolio-Verification: 검증 대기\nPortfolio: 후속 작업",
        "portfolio/project.json",
    )
    with pytest.raises(ValueError, match="원격 주소"):
        sync.sync()
    monkeypatch.setattr(sync, "DEST", str(remote))
    dirty = data / "editing"
    dirty.write_text("editing")
    with pytest.raises(ValueError, match="작업 중"):
        sync.sync()
    dirty.unlink()
    sync.sync()
    assert sync.read(remote, "HEAD", "projects.json")[1]["summary"] == "새 소개"
    timeline = sync.read(remote, "HEAD", "timeline.json")
    assert [r["verification"] for r in timeline if r["title"] == "후속 작업"] == ["검증 대기"]
    changed = sync.read(remote, "HEAD", "projects.json")
    changed[1]["summary"] = "수동 편집"
    (remote / "projects.json").write_text(json.dumps(changed))
    commit(remote, "manual", "projects.json")
    obj["summary"] = "다른 소개"
    project.write_text(json.dumps(obj))
    commit(src, "local\n\nPortfolio: 수동 편집 충돌 검사", "portfolio/project.json")
    with pytest.raises(ValueError, match="충돌"):
        sync.sync()
    assert sync.read(remote, "HEAD", "projects.json") == changed


def test_reject_unreviewed_commit_before_network(repos):
    src, _, remote = repos
    sync.git(src, "commit", "--allow-empty", "-m", "unreviewed")
    sync.git(src, "commit", "--allow-empty", "-m", "next\n\nPortfolio: 완료")
    with pytest.raises(ValueError, match="완료 표시"):
        sync.sync()
    assert len(sync.read(remote, "HEAD", "projects.json")) == 1


def test_stale_roadmap_blocks_publication(repos):
    src, _, remote = repos
    plan = src / "portfolio/roadmap.json"
    obj = json.loads(plan.read_text())
    obj["updated_on"] = (date.today() - timedelta(days=1)).isoformat()
    plan.write_text(json.dumps(obj))
    commit(src, "local\n\nPortfolio: 갱신일 누락", "portfolio/roadmap.json")
    with pytest.raises(sync.ReviewError, match="갱신일"):
        sync.sync()
    assert len(sync.read(remote, "HEAD", "projects.json")) == 1


def test_project_controls():
    for value in (
        "test@example.invalid",
        "10.0.0.1",
        "secret",
        "C:\\Users\\sample",
        "token=1234",
        "https://example.invalid",
        "2001:db8::1",
        "/home/sample",
    ):
        with pytest.raises(ValueError):
            sync.public(value)
    project = json.loads((sync.SOURCE / "portfolio/project.json").read_text())
    plan = json.loads((sync.SOURCE / "portfolio/roadmap.json").read_text())
    plan["phases"][0]["features"][0].pop("evidence")
    with pytest.raises(ValueError, match="근거"):
        sync.validate(project, plan)


def test_offline_backlog_and_roadmap(repos):
    src, data, remote = repos
    sync.sync()
    plan = src / "portfolio/roadmap.json"
    obj = json.loads(plan.read_text())
    obj["updated_on"] = date.today().isoformat()
    obj["goal"] = "검토된 목표"
    plan.write_text(json.dumps(obj))
    commit(src, "one\n\nPortfolio: 로드맵 변경", "portfolio/roadmap.json")
    sync.git(src, "commit", "--allow-empty", "-m", "two\n\nPortfolio: 후속 검토")
    sync.git(src, "switch", "-c", "temporary")
    sync.sync()
    assert sync.read(remote, "HEAD", "roadmap.json")[1]["goal"] != obj["goal"]
    sync.git(src, "switch", "main")
    sync.sync()
    assert sync.read(remote, "HEAD", "roadmap.json")[1] == obj
    assert len(sync.read(data, "HEAD", "timeline.json")) == 11
    sync.git(
        src,
        "commit",
        "--allow-empty",
        "-m",
        "blocked\n\nPortfolio: test@example.invalid",
    )
    with pytest.raises(ValueError, match="민감정보"):
        sync.sync()
    assert len(sync.read(remote, "HEAD", "timeline.json")) == 11
