#!/usr/bin/env python3
"""
Shared AI hook logger — works with Claude Code, Gemini CLI, Codex, Cursor, Copilot.
Reads JSON from stdin, normalizes to common format, appends to .ai-log/session.jsonl
"""
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from ai_log_store import append_entries

VN_TZ = timezone(timedelta(hours=7))
TAIL_BYTES = 256 * 1024
MODEL_CACHE = "session-models.json"
SET_MODEL_RE = re.compile(r"Set model to\s+`?([A-Za-z0-9._\-\[\]]+)")


def model_name(value) -> str:
    """Payload `model` is a string in most hosts, an object in some."""
    if isinstance(value, dict):
        return value.get("id") or value.get("name") or value.get("display_name") or ""
    return value if isinstance(value, str) else ""


def transcript_tail(path: str) -> list[dict]:
    """Last ~256 KB of a JSONL transcript, parsed, oldest first."""
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - TAIL_BYTES))
            chunk = f.read().decode("utf-8", errors="replace")
    except OSError:
        return []
    out = []
    for line in chunk.splitlines()[1 if size > TAIL_BYTES else 0:]:
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            out.append(obj)
    return out


def model_from_transcript(lines: list[dict]) -> str:
    """Most recent model in a Claude Code or Codex transcript."""
    for e in reversed(lines):
        if e.get("type") == "assistant":
            m = (e.get("message") or {}).get("model") or ""
            if m and not m.startswith("<"):
                return m
        content = (e.get("message") or {}).get("content") if e.get("type") == "user" else None
        if isinstance(content, str) and content.startswith("<local-command-stdout>"):
            switched = SET_MODEL_RE.search(content)        # `/model x` just ran
            if switched:
                return switched.group(1)
        att = e.get("attachment") or {}
        if e.get("type") == "attachment" and att.get("type") == "model":
            return (att.get("identity") or {}).get("modelId", "")
        if e.get("type") == "turn_context" and (e.get("payload") or {}).get("model"):
            return e["payload"]["model"]
    return ""


def last_assistant_text(lines: list[dict]) -> str:
    for e in reversed(lines):
        if e.get("type") == "assistant":
            for block in reversed((e.get("message") or {}).get("content") or []):
                if isinstance(block, dict) and block.get("type") == "text" and block.get("text"):
                    return block["text"]
    return ""


def cached_model(log_dir: Path, session: str, model: str = "") -> str:
    """Remember the last model per session; return the cached one if `model` is empty.

    Claude Code puts `model` only in SessionStart, and the very first prompt of
    a session has no assistant turn in the transcript yet.
    """
    path = log_dir / MODEL_CACHE
    try:
        cache = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        cache = {}
    if not model:
        return cache.get(session, "")
    if session and cache.get(session) != model:
        cache[session] = model
        cache = dict(list(cache.items())[-200:])
        try:
            tmp = path.with_suffix(f".{os.getpid()}.tmp")
            tmp.write_text(json.dumps(cache), encoding="utf-8")
            os.replace(tmp, path)
        except OSError:
            pass
    return model


def clip(value, limit: int = 500):
    if isinstance(value, str):
        return value if len(value) <= limit else value[:limit] + "…"
    if isinstance(value, dict):
        return {k: clip(v, limit) for k, v in list(value.items())[:30]}
    if isinstance(value, list):
        return [clip(v, limit) for v in value[:30]]
    return value


def git(cmd):
    try:
        return subprocess.check_output(cmd, shell=True, text=True, stderr=subprocess.DEVNULL).strip()
    except Exception:
        return ""


def detect_tool(data: dict) -> str:
    """Detect which AI tool sent this hook event.

    Priority:
      1. --tool=NAME CLI argument (cross-platform: works in cmd.exe, PowerShell, bash)
      2. AI_TOOL_NAME env var (legacy, bash-only when set inline)
      3. Heuristics from payload shape
    """
    for arg in sys.argv[1:]:
        if arg.startswith("--tool="):
            return arg.split("=", 1)[1].lower()
    tool_env = os.environ.get("AI_TOOL_NAME", "").lower()
    if tool_env:
        return tool_env
    # Heuristics
    if "transcript_path" in data:
        return "codex"
    if data.get("hook_event_name", "").startswith(("Before", "After", "Session", "Pre", "Notification")):
        return "gemini"
    if data.get("hook_event_name", "")[0:1].islower():
        # camelCase event names → Cursor or Copilot
        if "workspace_roots" in data:
            return "cursor"
        if "toolName" in data:
            return "copilot"
    if "hook_event_name" in data:
        return "claude"
    return "unknown"


def normalize(data: dict, tool: str) -> dict | None:
    """Normalize tool-specific payload to common log entry."""
    event = data.get("hook_event_name") or data.get("event", "")
    ts = datetime.now(VN_TZ).isoformat()

    # Resolve repo from git origin. When cwd is not a git working tree (or
    # origin isn't set), skip the event entirely — these entries can't be
    # tied back to a team on the server and would just clutter the pending
    # queue forever.
    origin = git("git remote get-url origin")
    if not origin:
        return None
    repo = origin.rstrip("/").split("/")[-1]
    if repo.endswith(".git"):
        repo = repo[:-4]

    base = {
        "ts": ts,
        "tool": tool,
        "event": event,
        "session_id": (
            data.get("session_id") or
            data.get("conversation_id") or
            data.get("generation_id") or ""
        ),
        "model": model_name(data.get("model")),
        "repo": repo,
        "branch": git("git rev-parse --abbrev-ref HEAD"),
        "commit": git("git rev-parse --short HEAD"),
        "student": git("git config user.email"),
    }

    if tool == "claude":
        prompt = ""
        # UserPromptSubmit: prompt is at top level
        if event == "UserPromptSubmit":
            prompt = data.get("prompt", "")[:1000]
        # Tool calls keep their input in tool_input only: copying a Write's file
        # content into `prompt` made the dashboard count it as a typed prompt.
        base.update({
            "prompt": prompt,
            "tool_name": data.get("tool_name", ""),
            "tool_input": clip(data.get("tool_input")) if event != "UserPromptSubmit" else None,
            "tool_response": str(data.get("tool_response", ""))[:500],
        })
        lines = transcript_tail(data.get("transcript_path", ""))
        if event == "PostToolUse" and data.get("tool_use_id"):
            # Same ID the transcript sweeper uses, so neither side duplicates.
            base["entry_id"] = f"claude-{base['session_id']}-tool-{data['tool_use_id']}"
        if event == "Stop":
            base["response_summary"] = (
                data.get("last_assistant_message") or last_assistant_text(lines))[:500]
        if event == "SubagentStop":
            base["agent_type"] = data.get("agent_type", "")
            sub = transcript_tail(data.get("agent_transcript_path", ""))
            base["model"] = base["model"] or model_from_transcript(sub)
            base["response_summary"] = (
                data.get("last_assistant_message") or last_assistant_text(sub))[:500]
        if event == "SessionStart":
            base["source"] = data.get("source", "")
        if event == "SessionEnd":
            base["reason"] = data.get("reason", "")
        if not base["model"] and event != "SubagentStop":
            base["model"] = model_from_transcript(lines)

    elif tool == "gemini":
        if event == "BeforeAgent":
            prompt = data.get("prompt", "")[:1000]
            base.update({"prompt": prompt})
        else:
            req = data.get("request", {})
            contents = req.get("contents", [])
            prompt = ""
            for c in reversed(contents):
                for part in c.get("parts", []):
                    if part.get("text"):
                        prompt = part["text"][:1000]
                        break
                if prompt:
                    break
            resp = data.get("response") or data.get("llm_response") or {}
            answer = ""
            try:
                answer = resp["candidates"][0]["content"]["parts"][0]["text"][:500]
            except Exception:
                answer = str(resp.get("text") or data.get("prompt_response") or "")[:500]
            base.update({"prompt": prompt, "response_summary": answer})
        if not base["model"]:
            for holder in (data.get("llm_request"), data.get("request"), data.get("llm_response")):
                if isinstance(holder, dict) and holder.get("model"):
                    base["model"] = model_name(holder["model"])
                    break
        if event == "AfterTool":
            base.update({"tool_name": data.get("tool_name", ""),
                         "tool_input": clip(data.get("tool_input"))})

    elif tool == "codex":
        base.update({
            "prompt": data.get("prompt", "")[:1000],
            "turn_id": data.get("turn_id", ""),
            "transcript_path": data.get("transcript_path", ""),
        })
        if not base["model"]:
            base["model"] = model_from_transcript(transcript_tail(data.get("transcript_path", "")))
        if event == "Stop" and base["turn_id"]:
            # Same ID as the transcript sweeper's task_complete entry.
            base["entry_id"] = f"codex-{base['session_id']}-stop-{base['turn_id']}"
            base["response_summary"] = str(data.get("last_assistant_message") or "")[:500]

    elif tool == "cursor":
        base.update({
            "prompt": data.get("prompt", "")[:1000],
            "files_context": data.get("attachments", []),
        })

    elif tool == "copilot":
        base.update({
            "prompt": data.get("prompt", "")[:1000],
            "tool_name": data.get("toolName", ""),
            "tool_args": data.get("toolArgs"),
        })

    # Skip only true noise: no prompt AND no tool-specific payload (tool_input,
    # response_summary, tool_response, tool_args, files_context). Previously
    # this only checked `prompt`, which dropped Claude Bash/Edit events (their
    # tool_input has `command` / `file_path`, not `prompt` or `content`) and
    # any Gemini/Cursor/Copilot turn that carried context but no plain prompt.
    payload_keys = ("prompt", "tool_input", "response_summary",
                     "tool_response", "tool_args", "files_context")
    lifecycle_events = ("Stop", "stop", "SessionEnd", "sessionEnd", "AfterModel",
                        "SessionStart", "sessionStart", "SubagentStop", "PreCompact",
                        "AfterAgent", "AfterTool")
    has_payload = any(base.get(k) for k in payload_keys)
    if not has_payload and event not in lifecycle_events:
        return None

    return base


def main():
    # Read stdin as UTF-8 explicitly. On Windows, sys.stdin defaults to the
    # system code page (e.g. cp1252), which corrupts non-Latin1 prompts
    # (Vietnamese, CJK, emoji) into mojibake. The hook payload is always UTF-8.
    raw = sys.stdin.buffer.read().decode("utf-8", errors="replace").strip()
    if not raw:
        sys.exit(0)

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        sys.exit(0)

    tool = detect_tool(data)
    entry = normalize(data, tool)
    if not entry:
        sys.exit(0)

    log_dir = Path(os.environ.get("AI_LOG_DIR", ".ai-log"))
    log_dir.mkdir(exist_ok=True)
    log_file = log_dir / "session.jsonl"

    entry["model"] = cached_model(log_dir, entry["session_id"], entry["model"]) \
        if entry["model"] else cached_model(log_dir, entry["session_id"])

    append_entries(log_file, [entry], deduplicate=False)

    # Turn end: let the transcript sweeper backfill anything this host's hooks
    # did not fire for (Codex prompts/tool calls, Claude tool calls whose hook
    # timed out), each with its model. Bounded to this session's transcript.
    transcript = data.get("transcript_path") or ""
    if entry["event"] == "Stop" and tool in ("claude", "codex") and transcript:
        try:
            import log_transcripts
            log_transcripts.run([tool], Path(transcript))
        except Exception:
            pass

    # Codex `Stop` hooks accept only its lifecycle-output schema.  An arbitrary
    # status object (for example {"status": "logged"}) is rejected as invalid
    # stop-hook JSON even though the entry was written successfully.  An empty
    # object is a valid no-op lifecycle response for both Codex events here.
    if tool == "codex":
        print("{}")
    elif tool == "claude":
        # Claude Code injects SessionStart/UserPromptSubmit stdout into the
        # model context; stay silent so logging never changes the conversation.
        pass
    else:
        # Output valid JSON (required by some tools like Gemini)
        print(json.dumps({"status": "logged"}))


if __name__ == "__main__":
    main()
