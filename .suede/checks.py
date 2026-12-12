"""Checks shared by hooks, the suede CLI, and CI.

Standalone on purpose: `suede init` copies this file into a project as `.suede/checks.py`
so CI and cloud sessions run the same checks without access to suede-home.
"""
import json
import os
import re
import subprocess
import sys
from typing import List, Optional

MARKER = re.compile(r"\b(TODO|FIXME|HACK|XXX)\b")
MARKER_IGNORE_DEFAULT = ["*.md", "*.lock", "*.snap"]
DETAILS = re.compile(r"<details>.*?</details>", re.S | re.I)
HTML_COMMENT = re.compile(r"<!--.*?-->", re.S)
PR_SECTIONS = ["What", "Ask", "Verified"]
PR_VISIBLE_LINES = 25
COMMENT_VISIBLE_LINES = 12


def glob_regex(pattern: str) -> "re.Pattern":
    out, index = "", 0
    while index < len(pattern):
        if pattern.startswith("**/", index):
            out, index = out + "(?:.*/)?", index + 3
        elif pattern.startswith("**", index):
            out, index = out + ".*", index + 2
        elif pattern[index] == "*":
            out, index = out + "[^/]*", index + 1
        elif pattern[index] == "?":
            out, index = out + "[^/]", index + 1
        else:
            out, index = out + re.escape(pattern[index]), index + 1
    return re.compile("^%s$" % out)


def glob_match(path: str, patterns: List[str]) -> bool:
    """Gitignore-style: a pattern without a slash matches the file name at any depth."""
    for pattern in patterns:
        target = path if "/" in pattern else os.path.basename(path)
        if glob_regex(pattern).match(target):
            return True
    return False


def find_markers(lines: List[str]) -> List[str]:
    return [line.strip()[:120] for line in lines if MARKER.search(line)]


def sh(args: List[str], cwd: str) -> str:
    proc = subprocess.run(args, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True)
    return proc.stdout


def marker_violations(root: str, base: str, ignore: Optional[List[str]] = None) -> List[str]:
    ignore = MARKER_IGNORE_DEFAULT + (ignore or [])
    merge_base = sh(["git", "merge-base", base, "HEAD"], root).strip() or base
    violations, current = [], None
    for line in sh(["git", "diff", "--unified=0", merge_base], root).splitlines():
        if line.startswith("+++ "):
            current = line[6:] if line.startswith("+++ b/") else None
        elif line.startswith("+") and current and not glob_match(current, ignore) and MARKER.search(line):
            violations.append("%s: %s" % (current, line[1:].strip()[:120]))
    for path in sh(["git", "ls-files", "--others", "--exclude-standard"], root).splitlines():
        if glob_match(path, ignore):
            continue
        try:
            with open(os.path.join(root, path), errors="replace") as handle:
                violations += ["%s: %s" % (path, hit) for hit in find_markers(handle.read().splitlines())]
        except OSError:
            continue
    return violations


def visible_lines(body: str) -> List[str]:
    stripped = HTML_COMMENT.sub("", DETAILS.sub("", body))
    return [line for line in stripped.splitlines() if line.strip()]


def lint_pr_body(body: str) -> List[str]:
    problems = []
    visible = visible_lines(body)
    headings = [line[3:].strip() for line in visible if line.startswith("## ")]
    if headings != PR_SECTIONS:
        problems.append("visible sections must be exactly `## What`, `## Ask`, `## Verified`, in that order "
                        "(found: %s)" % (", ".join(headings) or "none"))
    else:
        sections = re.split(r"^## .*$", "\n".join(visible), flags=re.M)[1:]
        for name, text in zip(PR_SECTIONS, sections):
            if not text.strip():
                problems.append("`## %s` is empty (write `None` under Ask if nothing is needed)" % name)
    if len(visible) > PR_VISIBLE_LINES:
        problems.append("%d visible lines; the limit is %d. Move detail into "
                        "<details><summary>Agent context</summary>" % (len(visible), PR_VISIBLE_LINES))
    for block in DETAILS.findall(body):
        if "<summary>Agent context</summary>" not in block:
            problems.append("collapsed blocks must start with <summary>Agent context</summary>")
    return problems


def lint_comment_body(body: str) -> List[str]:
    visible = visible_lines(body)
    if len(visible) > COMMENT_VISIBLE_LINES:
        return ["%d visible lines; the limit is %d. Move detail into "
                "<details><summary>Agent context</summary>" % (len(visible), COMMENT_VISIBLE_LINES)]
    return []


def ci(root: str) -> int:
    with open(os.path.join(root, "suede.json")) as handle:
        contract = json.load(handle)
    failures = []
    base = "origin/" + (contract.get("protected_branches") or ["main"])[0]
    violations = marker_violations(root, base, contract.get("marker_ignore"))
    if violations:
        failures.append("stub or hack markers added:\n  " + "\n  ".join(violations))
    event_path = os.environ.get("GITHUB_EVENT_PATH")
    if event_path and os.path.isfile(event_path):
        with open(event_path) as handle:
            pull_request = json.load(handle).get("pull_request")
        if pull_request:
            problems = lint_pr_body(pull_request.get("body") or "")
            if problems:
                failures.append("PR description:\n  " + "\n  ".join(problems))
    for name in ("lint_all", "test_all", "build"):
        command = (contract.get("commands") or {}).get(name)
        if command and subprocess.run(command, cwd=root, shell=True).returncode != 0:
            failures.append("`%s` failed (%s)" % (command, name))
    for failure in failures:
        print("FAIL: " + failure, file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["ci"]:
        sys.exit(ci(os.getcwd()))
    sys.exit("usage: checks.py ci")
