"""Publish reviewed Network.Log fields only. Never push the application repository."""

import json
import os
import re
import subprocess
import sys
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory

SOURCE = Path(__file__).resolve().parents[1]
DATA = SOURCE.parent / "Portfolio-Data"
GIT = SOURCE.parent / "scripts/lac-git"
DEST = "https://github.com/andyr3135-oss/Portfolio-Data.git"
KEY = "data-studio"
BASE = "refs/remotes/origin/main"
FILES = ("projects.json", "timeline.json", "roadmap.json")
STATES = {"planned", "in_progress", "testing", "completed"}
PRIVATE = re.compile(
    r"[@/\\<>\x00-\x1f]|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-f0-9]{0,4}:){2}"
    r"|\b(?:gh[pousr]_|github_pat_|sk-|AKIA)|[a-z0-9_-]{32,}"
    r"|password|bearer|secret|credential|token|api[ _-]?key|private key"
    r"|비밀번호|계정명|사용자명|\d{2,3}[- ]?\d{3,4}[- ]?\d{4}|https?:",
    re.IGNORECASE,
)


class ReviewError(ValueError):
    """Safe, static error message for the hook and journal."""


def require(ok, message="공개 자료 형식 또는 민감정보 검사 실패"):
    if not ok:
        raise ReviewError(message)


def git(repo, *args, content=None, index=None):
    # A hook inherits the source repository's Git variables and temporary index.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env["GIT_TERMINAL_PROMPT"] = "0"
    if index:
        env["GIT_INDEX_FILE"] = str(index)
    return subprocess.run(
        [
            str(GIT),
            "-C",
            str(repo),
            f"--git-dir={repo / '.git'}",
            f"--work-tree={repo}",
            *args,
        ],
        env=env,
        text=True,
        input=content,
        capture_output=True,
        check=True,
        timeout=90,
    ).stdout.rstrip("\n")


def public(text):
    require(
        isinstance(text, str)
        and 0 < len(text.strip()) <= 700
        and not PRIVATE.search(text)
    )
    return text


def fields(row, names, arrays="", optional=""):
    required = set(names.split())
    require(required <= row.keys() <= required | set(optional.split()))
    for key, value in row.items():
        if key in arrays.split():
            require(isinstance(value, list) and value)
        else:
            public(value)


def validate(project, plan):
    fields(
        project,
        "id name title status summary stack features verification",
        "stack features",
    )
    fields(
        plan,
        "project suite updated_on status goal verification_policy phases",
        "phases",
        "confirmed_completion_date",
    )
    require(project["id"] == plan["project"] == KEY)
    for value in project["stack"] + project["features"]:
        public(value)
    date.fromisoformat(plan["updated_on"])
    require(plan["status"] in STATES)
    phases = set()
    for phase in plan["phases"]:
        fields(
            phase,
            "id product title status features test_plan completion_criteria",
            "features test_plan completion_criteria",
            "confirmed_completion_date",
        )
        require(phase["id"] not in phases and phase["status"] in STATES)
        phases.add(phase["id"])
        for text in phase["test_plan"] + phase["completion_criteria"]:
            public(text)
        if plan["status"] == "completed":
            require(phase["status"] == "completed")
        features = set()
        for feature in phase["features"]:
            fields(
                feature,
                "id name status",
                optional="scope evidence confirmed_completion_date",
            )
            require(feature["id"] not in features and feature["status"] in STATES)
            features.add(feature["id"])
            if phase["status"] == "completed":
                require(feature["status"] == "completed")
            if feature["status"] == "completed":
                require(feature.get("evidence"), "완료 기능에 검증 근거 필요")
            for row in (plan, phase, feature):
                if "confirmed_completion_date" in row:
                    date.fromisoformat(row["confirmed_completion_date"])


def read(repo, ref, path):
    return json.loads(git(repo, "show", f"{ref}:{path}"))


def snapshots(ref):
    return [
        read(SOURCE, ref, "portfolio/" + n + ".json") for n in ("project", "roadmap")
    ]


def entry(ref):
    def tag(name):
        return git(
            SOURCE, "show", "-s", f"--format=%(trailers:key={name},valueonly)", ref
        )

    title = tag("Portfolio")
    require(title, "main에 Portfolio 완료 표시가 없는 커밋이 있어 보류")
    return {
        "recorded_on": git(SOURCE, "show", "-s", "--format=%cs", ref),
        "title": title,
        "change": tag("Portfolio-Change") or "세부 변경 내용은 별도 확인이 필요하다.",
        "verification": tag("Portfolio-Verification") or "검증 결과 별도 확인 필요",
    }


def prepare(last, tip):
    first = (
        last
        or git(
            SOURCE,
            "rev-list",
            "--first-parent",
            "--reverse",
            tip,
            "--",
            "portfolio/project.json",
        ).splitlines()[0]
    )
    old = snapshots(last) if last else [None, None]
    new = snapshots(tip)
    validate(*new)
    history = [] if last else read(SOURCE, first, "portfolio/history.json")
    parent = last or git(SOURCE, "rev-parse", first + "^")
    git(SOURCE, "merge-base", "--is-ancestor", parent, tip)
    for sha in git(
        SOURCE, "rev-list", "--first-parent", "--reverse", parent + ".." + tip
    ).splitlines():
        require(
            git(SOURCE, "show", "-s", "--format=%P", sha) == parent, "병합 커밋은 보류"
        )
        history.append(entry(sha))
        if git(
            SOURCE, "diff", "--name-only", parent, sha, "--", "portfolio/roadmap.json"
        ):
            require(
                read(SOURCE, sha, "portfolio/roadmap.json")["updated_on"]
                == history[-1]["recorded_on"],
                "로드맵 갱신일 확인 필요",
            )
        parent = sha
    require(parent == tip)
    for row in history:
        fields(row, "recorded_on title change verification")
        date.fromisoformat(row["recorded_on"])
    return old, new, history


def merge(data, old, new, history):
    for filename, key, before, after in zip(
        (FILES[0], FILES[2]), ("id", "project"), old, new
    ):
        rows = data[filename]
        matches = [i for i, row in enumerate(rows) if row[key] == KEY]
        require(len(matches) <= 1, "프로젝트 중복")
        if not matches:
            require(before is None, "원격 항목 삭제 확인 필요")
            rows.append(after)
        elif before != after:
            i = matches[0]
            require(rows[i] in (before, after), "원격 수동 편집과 충돌")
            rows[i] = after
    timeline = data[FILES[1]]
    for row in history:
        item = {"project": KEY, **row}
        same = [
            e
            for e in timeline
            if e["project"] == KEY
            and (e["recorded_on"], e["title"]) == (row["recorded_on"], row["title"])
        ]
        if same:
            require(same == [item], "같은 날짜와 제목의 기록 충돌")
            continue
        # Keep the order of every pre-existing entry, including same-day entries.
        i = next(
            (
                i
                for i, e in enumerate(timeline)
                if e["recorded_on"] < row["recorded_on"]
            ),
            len(timeline),
        )
        timeline.insert(i, item)


def clean_main():
    require(
        git(DATA, "branch", "--show-current") == "main"
        and not git(DATA, "status", "--porcelain"),
        "Portfolio-Data 작업 중으로 보류",
    )


def publish(old, new, history):
    for flags in [[], ["--push"]]:
        require(
            git(DATA, "remote", "get-url", *flags, "--all", "origin") == DEST,
            "Portfolio-Data 원격 주소 확인 필요",
        )
    clean_main()
    git(DATA, "fetch", "--no-tags", "origin", "refs/heads/main:" + BASE)
    base = git(DATA, "rev-parse", BASE)
    git(DATA, "merge-base", "--is-ancestor", "HEAD", base)
    data = {name: read(DATA, base, name) for name in FILES}
    merge(data, old, new, history)
    # A private index omits local edits. A rejected push leaves both working trees intact.
    with TemporaryDirectory() as folder:
        index = Path(folder) / "index"
        git(DATA, "read-tree", base, index=index)
        for name in FILES:
            if data[name] == read(DATA, base, name):
                continue
            content = json.dumps(data[name], ensure_ascii=False, indent=2) + "\n"
            blob = git(DATA, "hash-object", "-w", "--stdin", content=content)
            git(
                DATA,
                "update-index",
                "--cacheinfo",
                f"100644,{blob},{name}",
                index=index,
            )
        tree = git(DATA, "write-tree", index=index)
    target = base
    if tree != git(DATA, "rev-parse", base + "^{tree}"):
        target = git(
            DATA,
            "commit-tree",
            tree,
            "-p",
            base,
            "-m",
            "Update Data Studio public records\n\nPortfolio: Data Studio 개발 기록 동기화",
        )
        git(DATA, "push", "--no-follow-tags", "origin", target + ":refs/heads/main")
    git(DATA, "fetch", "--no-tags", "origin", "refs/heads/main:" + BASE)
    git(DATA, "merge-base", "--is-ancestor", target, BASE)
    clean_main()
    git(DATA, "merge", "--ff-only", BASE)


def sync():
    import fcntl  # Only the Ubuntu publisher needs a filesystem lock.

    if git(SOURCE, "branch", "--show-current") != "main":
        return
    with (SOURCE / ".git/network-log.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        checkpoint = SOURCE / ".git/network-log.synced"
        last = checkpoint.read_text().strip() if checkpoint.exists() else None
        tip = git(SOURCE, "rev-parse", "refs/heads/main")
        if last == tip:
            return
        if last:
            require(re.fullmatch("[0-9a-f]{40}", last))
        publish(*prepare(last, tip))
        temp = checkpoint.with_suffix(".tmp")
        temp.write_text(tip + "\n")
        temp.replace(checkpoint)
        print("Network.Log Data Studio 동기화 확인")


if __name__ == "__main__":
    try:
        sync()
    except (
        OSError,
        subprocess.SubprocessError,
        ValueError,
        LookupError,
        TypeError,
    ) as exc:
        reason = str(exc) if isinstance(exc, ReviewError) else type(exc).__name__
        sys.exit(
            f"Network.Log 동기화 보류 ({reason}). 공개 자료와 저장소 상태를 확인하세요."
        )
