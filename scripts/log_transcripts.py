#!/usr/bin/env python3
"""
Transcript sweeper for Claude Code and Codex: the safety net behind the hooks.

Hooks only see what the host app chooses to fire (Claude Code's
UserPromptSubmit payload has no model; Codex project hooks stay silent until
the user trusts them in /hooks). Both apps also write a complete local
transcript, so this script reads those transcripts and appends to
.ai-log/session.jsonl every event the hooks missed, each with the model that
actually served it.

Sources
-------
claude  ~/.claude/projects/<repo-path-slug>/<session>.jsonl
        user prompts (type=user, not meta/sidechain/tool_result), slash
        commands, tool calls (assistant tool_use) and the per-turn model
        (assistant message.model or the `model` attachment).
codex   ~/.codex/sessions/**/rollout-*.jsonl (+ archived_sessions/)
        threads whose session_meta.cwd is inside this repo and whose
        thread_source is "user" (guardian auto-review and spawned subagent
        threads are agent traffic, not user prompts). UserMessage items,
        task_complete (turn end) and tool calls; model from turn_context.

What is emitted
---------------
* prompts and turn-ends: the whole history (Codex never logged them before);
* tool calls: only from the first sweep onward (state.installed_at), so the
  first run does not flood the queue with weeks of old tool traffic.

No duplicates
-------------
* every emitted entry has a stable entry_id; append_entries(deduplicate=True)
  rechecks queued + archived IDs under the shared lock;
* hook-written prompts have no transcript ID, so prompts are also matched on
  (tool, session_id, normalised text) as a multiset, per transcript file;
* .ai-log/sweep-state.json keeps a byte offset per transcript, so each run
  only reads what was appended since the last one.

Usage
-----
  python scripts/log_transcripts.py                 # claude + codex
  python scripts/log_transcripts.py --tools codex
  python scripts/log_transcripts.py --tool codex --transcript <rollout.jsonl>
  python scripts/log_transcripts.py --dry-run

Env overrides: AI_LOG_DIR, CLAUDE_PROJECTS_DIR, CODEX_HOME.
Never raises into the caller: hooks and pre-push must not break on logging.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import Counter
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ai_log_store import append_entries  # noqa: E402

VN_TZ = timezone(timedelta(hours=7))
PROMPT_LIMIT = 1000
FIELD_LIMIT = 500
STATE_VERSION = 1

COMMAND_NAME_RE = re.compile(r"<command-name>(.*?)</command-name>", re.DOTALL)
COMMAND_ARGS_RE = re.compile(r"<command-args>(.*?)</command-args>", re.DOTALL)
# Text the app injects as a "user" line but the human never typed.
SYSTEM_USER_PREFIXES = (
    "<local-command-stdout>", "<local-command-stderr>", "<local-command-caveat>",
    "<task-notification>", "<bash-stdout>", "<bash-stderr>",
    "[Request interrupted by user",
)


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def git(args: list[str], cwd: Path | None = None) -> str:
    try:
        return subprocess.check_output(
            ["git", *args], text=True, stderr=subprocess.DEVNULL, cwd=cwd,
        ).strip()
    except Exception:
        return ""


def repo_root() -> Path:
    top = git(["rev-parse", "--show-toplevel"])
    return Path(top) if top else Path.cwd()


def repo_context(root: Path) -> dict:
    origin = git(["remote", "get-url", "origin"], root).rstrip("/")
    repo = origin.split("/")[-1] if origin else root.name
    if repo.endswith(".git"):
        repo = repo[:-4]
    return {
        "repo": repo,
        "branch": git(["rev-parse", "--abbrev-ref", "HEAD"], root),
        "commit": git(["rev-parse", "--short", "HEAD"], root),
        "student": git(["config", "user.email"], root)
        or os.environ.get("USERNAME", os.environ.get("USER", "unknown")),
    }


def norm_path(p: str) -> str:
    return (p or "").strip().replace("/", "\\").rstrip("\\").lower()


def inside_repo(path: str, root_n: str) -> bool:
    p = norm_path(path)
    return bool(p) and (p == root_n or p.startswith(root_n + "\\"))


def to_vn(ts: str) -> str:
    if not ts:
        return datetime.now(VN_TZ).isoformat()
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(VN_TZ).isoformat()
    except ValueError:
        return ts


def clip(value, limit: int = FIELD_LIMIT):
    """Bound nested tool input so a Write of a big file stays a small entry."""
    if isinstance(value, str):
        return value if len(value) <= limit else value[:limit] + "…"
    if isinstance(value, dict):
        return {k: clip(v, limit) for k, v in list(value.items())[:30]}
    if isinstance(value, list):
        return [clip(v, limit) for v in value[:30]]
    return value


def prompt_key(text: str) -> str:
    """Whitespace-insensitive identity of a prompt, robust to the 1000-char cut."""
    compact = re.sub(r"\s+", "", text or "")[:300]
    return hashlib.sha1(compact.encode("utf-8")).hexdigest()[:16]


def log_file_path(root: Path) -> Path:
    log_dir = Path(os.environ.get("AI_LOG_DIR", ".ai-log"))
    if not log_dir.is_absolute():
        log_dir = root / log_dir
    return log_dir / "session.jsonl"


def iter_logged(log_file: Path):
    for source in [log_file, *sorted((log_file.parent / "archive").glob("*.jsonl"))]:
        if not source.exists():
            continue
        with open(source, encoding="utf-8-sig", errors="replace") as f:
            for line in f:
                try:
                    entry = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if isinstance(entry, dict):
                    yield entry


def load_logged(log_file: Path) -> tuple[set[str], Counter]:
    ids: set[str] = set()
    prompts: Counter = Counter()
    for e in iter_logged(log_file):
        if e.get("entry_id"):
            ids.add(e["entry_id"])
        if e.get("prompt") and e.get("tool") in ("claude", "codex"):
            key = prompt_key(e["prompt"])
            prompts[(e["tool"], e.get("session_id", ""), key)] += 1
            prompts[(e["tool"], "*", key)] += 1     # any session (forked copies)
    return ids, prompts


def load_state(path: Path) -> dict:
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
        if state.get("version") == STATE_VERSION:
            return state
    except (OSError, ValueError):
        pass
    return {"version": STATE_VERSION,
            "installed_at": datetime.now(UTC).isoformat(),
            "files": {}}


def save_state(path: Path, state: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def read_new_lines(path: Path, offset: int):
    """Yield (json, end_offset) for complete lines appended after `offset`."""
    try:
        size = path.stat().st_size
    except OSError:
        return
    if size < offset:          # file was rewritten: start over
        offset = 0
    with open(path, "rb") as f:
        f.seek(offset)
        pos = offset
        for raw in f:
            if not raw.endswith(b"\n"):
                break          # line still being written; pick it up next run
            pos += len(raw)
            try:
                yield json.loads(raw.decode("utf-8", errors="replace")), pos
            except json.JSONDecodeError:
                yield None, pos


class Sweep:
    """Collects candidate entries and filters out what is already logged."""

    def __init__(self, root: Path, state: dict, dry_run: bool):
        self.root = root
        self.root_n = norm_path(str(root))
        self.ctx = repo_context(root)
        self.state = state
        self.dry_run = dry_run
        self.log_file = log_file_path(root)
        self.logged_ids, self.logged_prompts = load_logged(self.log_file)
        self.installed_at = state["installed_at"]
        self.out: list[dict] = []

    def base(self, tool: str, event: str, entry_id: str, session: str, ts: str,
             model: str, branch: str = "") -> dict:
        return {
            "ts": to_vn(ts), "tool": tool, "event": event, "entry_id": entry_id,
            "session_id": session, "model": model or "",
            "repo": self.ctx["repo"], "branch": branch or self.ctx["branch"],
            "commit": self.ctx["commit"], "student": self.ctx["student"],
            "source": "transcript",
        }

    def add(self, entry: dict) -> None:
        if entry["entry_id"] in self.logged_ids:
            return
        self.logged_ids.add(entry["entry_id"])
        self.out.append(entry)

    def add_prompt(self, entry: dict, fstate: dict, forked: bool = False) -> None:
        """Prompt dedup: by entry_id, else consume one matching hook entry.

        A forked Claude session copies earlier prompts of its parent; those
        were typed (and hooked) once, in the parent, so a copy is only new if
        no session has logged that text at all.
        """
        hkey = prompt_key(entry["prompt"])
        if forked:
            if self.logged_prompts[(entry["tool"], "*", hkey)] == 0:
                self.add(entry)
            return
        key = (entry["tool"], entry["session_id"], hkey)
        matched = fstate.setdefault("matched", {})
        available = self.logged_prompts[key] - matched.get(hkey, 0)
        if entry["entry_id"] in self.logged_ids or available > 0:
            matched[hkey] = matched.get(hkey, 0) + 1
            return
        matched[hkey] = matched.get(hkey, 0) + 1
        self.add(entry)

    def recent(self, ts: str) -> bool:
        try:
            return (datetime.fromisoformat(ts.replace("Z", "+00:00"))
                    >= datetime.fromisoformat(self.installed_at))
        except ValueError:
            return True

    def flush(self) -> int:
        if not self.out:
            return 0
        self.out.sort(key=lambda e: e["ts"])
        if self.dry_run:
            for e in self.out:
                text = (e.get("prompt") or e.get("tool_name") or "").replace("\n", " ")
                print(f"  [{e['ts'][:19]}] {e['tool']:<6} {e['event']:<16} "
                      f"{e['model']:<20} {text[:80]}")
            return len(self.out)
        return append_entries(self.log_file, self.out, deduplicate=True)


# ---------------------------------------------------------------------------
# Claude Code
# ---------------------------------------------------------------------------

def claude_project_dirs(root: Path) -> list[Path]:
    base = Path(os.environ.get("CLAUDE_PROJECTS_DIR", Path.home() / ".claude" / "projects"))
    if not base.is_dir():
        return []
    slug = re.sub(r"[^A-Za-z0-9]", "-", str(root)).lower()
    return [d for d in base.iterdir() if d.is_dir() and d.name.lower() == slug]


def claude_prompt_text(content) -> tuple[str, str]:
    """(event, text) for a human-authored user line, or ("", "") to skip."""
    if isinstance(content, list):
        if any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
            return "", ""
        text = "\n".join(b.get("text", "") for b in content
                         if isinstance(b, dict) and b.get("type") == "text")
    elif isinstance(content, str):
        text = content
    else:
        return "", ""
    text = text.strip()
    if not text or text.startswith(SYSTEM_USER_PREFIXES):
        return "", ""
    name = COMMAND_NAME_RE.search(text)
    if text.startswith("<command-") and name:
        args = COMMAND_ARGS_RE.search(text)
        return "SlashCommand", f"{name.group(1).strip()} {args.group(1).strip() if args else ''}".strip()
    return "UserPromptSubmit", text


def claude_model_of(e: dict) -> str:
    if e.get("type") == "assistant":
        model = (e.get("message") or {}).get("model") or ""
        return "" if model.startswith("<") else model   # skip "<synthetic>"
    att = e.get("attachment") or {}
    if e.get("type") == "attachment" and att.get("type") == "model":
        return (att.get("identity") or {}).get("modelId", "")
    return ""


def sweep_claude_file(sw: Sweep, path: Path) -> None:
    fstate = sw.state["files"].setdefault(str(path), {"offset": 0})
    lines = list(read_new_lines(path, fstate.get("offset", 0)))
    if not lines:
        return
    last_model = fstate.get("model", "")
    pending: list[dict] = []        # prompts waiting for the model that answers them

    def settle(model: str) -> None:
        for p in pending:
            p["model"] = model
            sw.add_prompt(p, fstate, forked=p.pop("_forked", False))
        pending.clear()

    for e, _ in lines:
        if not isinstance(e, dict):
            continue
        model = claude_model_of(e)
        if model:
            last_model = model
            settle(model)
        if e.get("isSidechain"):
            continue
        session = e.get("sessionId") or path.stem
        ts = e.get("timestamp", "")
        if e.get("type") == "user" and not e.get("isMeta") and not e.get("isCompactSummary"):
            event, text = claude_prompt_text((e.get("message") or {}).get("content"))
            if event:
                origin = (e.get("forkedFrom") or {}).get("sessionId")
                # promptId survives forking, uuid does not: same prompt, same id.
                eid = (f"claude-p-{e['promptId']}-{prompt_key(text)}" if e.get("promptId")
                       else f"claude-{session}-{e.get('uuid', ts)}")
                entry = sw.base("claude", event, eid, origin or session, ts,
                                last_model, e.get("gitBranch", ""))
                entry["prompt"] = text[:PROMPT_LIMIT]
                entry["_forked"] = bool(origin)
                pending.append(entry)
        elif e.get("type") == "assistant" and sw.recent(ts):
            for block in (e.get("message") or {}).get("content") or []:
                if isinstance(block, dict) and block.get("type") == "tool_use":
                    entry = sw.base("claude", "PostToolUse",
                                    f"claude-{session}-tool-{block.get('id')}",
                                    session, ts, model or last_model, e.get("gitBranch", ""))
                    entry.update({"tool_name": block.get("name", ""),
                                  "tool_input": clip(block.get("input"))})
                    sw.add(entry)
    settle(last_model)              # turn still running: best known model
    fstate["offset"] = lines[-1][1]
    fstate["model"] = last_model


def sweep_claude(sw: Sweep, only: Path | None = None) -> None:
    if only:
        sweep_claude_file(sw, only)
        return
    for d in claude_project_dirs(sw.root):
        for path in sorted(d.glob("*.jsonl")):
            sweep_claude_file(sw, path)


# ---------------------------------------------------------------------------
# Codex
# ---------------------------------------------------------------------------

def codex_rollouts() -> list[Path]:
    home = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
    files: list[Path] = []
    for sub in ("sessions", "archived_sessions"):
        if (home / sub).is_dir():
            files.extend((home / sub).rglob("rollout-*.jsonl"))
    return sorted(files)


def codex_meta(path: Path) -> dict:
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            first = json.loads(f.readline())
    except (OSError, ValueError):
        return {}
    return first.get("payload") or {} if first.get("type") == "session_meta" else {}


def sweep_codex_file(sw: Sweep, path: Path) -> None:
    files = sw.state["files"]
    fstate = files.get(str(path))
    if fstate is None:
        meta = codex_meta(path)
        if not meta:
            return                      # still empty; decide next run
        mine = (inside_repo(meta.get("cwd", ""), sw.root_n)
                and meta.get("thread_source", "user") == "user"
                and not isinstance(meta.get("source"), dict))
        if not mine:
            files[str(path)] = {"skip": True}
            return
        fstate = files[str(path)] = {
            "offset": 0, "session": meta.get("id") or meta.get("session_id", ""),
            "branch": (meta.get("git") or {}).get("branch", ""), "turn_models": {},
        }
    if fstate.get("skip"):
        return
    lines = list(read_new_lines(path, fstate.get("offset", 0)))
    if not lines:
        return
    session, branch = fstate["session"], fstate.get("branch", "")
    turn_models: dict = fstate.setdefault("turn_models", {})
    last_model = fstate.get("model", "")

    for e, _ in lines:
        if not isinstance(e, dict):
            continue
        t, p, ts = e.get("type"), e.get("payload") or {}, e.get("timestamp", "")
        if t == "turn_context" and p.get("model"):
            last_model = p["model"]
            turn_models[p.get("turn_id", "")] = last_model
        elif t == "event_msg" and p.get("type") == "thread_settings_applied":
            last_model = (p.get("thread_settings") or {}).get("model") or last_model
        elif t == "event_msg" and p.get("type") == "item_completed":
            item = p.get("item") or {}
            if item.get("type") != "UserMessage":
                continue
            text = "\n".join(c.get("text", "") for c in item.get("content") or []
                             if isinstance(c, dict)).strip()
            if not text:
                continue
            turn = p.get("turn_id", "")
            entry = sw.base("codex", "UserPromptSubmit",
                            f"codex-{session}-{item.get('client_id') or e.get('ordinal')}",
                            session, ts, turn_models.get(turn, last_model), branch)
            entry.update({"prompt": text[:PROMPT_LIMIT], "turn_id": turn})
            sw.add_prompt(entry, fstate)
        elif t == "event_msg" and p.get("type") == "task_complete":
            turn = p.get("turn_id", "")
            entry = sw.base("codex", "Stop", f"codex-{session}-stop-{turn}",
                            session, ts, turn_models.get(turn, last_model), branch)
            entry.update({"turn_id": turn,
                          "response_summary": (p.get("last_agent_message") or "")[:FIELD_LIMIT]})
            sw.add(entry)
        elif (t == "response_item" and p.get("type") in ("function_call", "custom_tool_call")
              and sw.recent(ts)):
            raw = p.get("arguments") if p.get("type") == "function_call" else p.get("input")
            try:
                args = json.loads(raw) if isinstance(raw, str) and raw[:1] in "{[" else raw
            except ValueError:
                args = raw
            entry = sw.base("codex", "PostToolUse",
                            f"codex-{session}-call-{p.get('call_id') or e.get('ordinal')}",
                            session, ts, last_model, branch)
            entry.update({"tool_name": p.get("name", ""), "tool_input": clip(args)})
            sw.add(entry)

    fstate["offset"] = lines[-1][1]
    fstate["model"] = last_model
    if len(turn_models) > 200:          # keep state small; old turns are done
        fstate["turn_models"] = dict(list(turn_models.items())[-50:])


def sweep_codex(sw: Sweep, only: Path | None = None) -> None:
    for path in ([only] if only else codex_rollouts()):
        sweep_codex_file(sw, path)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def run(tools: list[str], transcript: Path | None = None, dry_run: bool = False) -> int:
    root = repo_root()
    state_path = log_file_path(root).parent / "sweep-state.json"
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state = load_state(state_path)
    sw = Sweep(root, state, dry_run)
    if "claude" in tools:
        sweep_claude(sw, transcript)
    if "codex" in tools:
        sweep_codex(sw, transcript)
    written = sw.flush()
    if not dry_run:
        save_state(state_path, state)
    return written


def main() -> None:
    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--tools", default="claude,codex")
    parser.add_argument("--tool", help="with --transcript: claude or codex")
    parser.add_argument("--transcript", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    tools = [args.tool] if args.transcript and args.tool else args.tools.split(",")
    try:
        n = run(tools, args.transcript, args.dry_run)
        verb = "would log" if args.dry_run else "logged"
        print(f"[transcript-log] {verb} {n} missed event(s) ({','.join(tools)}).",
              file=sys.stderr)
    except Exception as exc:            # logging must never break a push or hook
        print(f"[transcript-log] skipped: {exc}", file=sys.stderr)


if __name__ == "__main__":
    main()
