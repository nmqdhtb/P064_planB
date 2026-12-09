"""Serialize JSONL appends from independent AI hook processes."""

import json
import os
from pathlib import Path


def append_entries(log_file: Path, entries: list[dict], *, deduplicate: bool = False) -> int:
    """Append complete records under a process lock; optionally recheck entry IDs."""
    log_file.parent.mkdir(parents=True, exist_ok=True)
    with open(log_file.with_suffix(log_file.suffix + ".lock"), "a+b") as lock:
        if os.name == "nt":
            import msvcrt

            lock.seek(0, os.SEEK_END)
            if lock.tell() == 0:
                lock.write(b"\0")
                lock.flush()
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl

            fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        try:
            known = set()
            if deduplicate:
                sources = [log_file, *sorted((log_file.parent / "archive").glob("*.jsonl"))]
                for source in sources:
                    if not source.exists():
                        continue
                    with open(source, encoding="utf-8-sig") as existing:
                        for line in existing:
                            try:
                                entry = json.loads(line)
                            except json.JSONDecodeError:
                                continue
                            if isinstance(entry, dict) and entry.get("entry_id"):
                                known.add(entry["entry_id"])
            written = 0
            with open(log_file, "a", encoding="utf-8") as target:
                for entry in entries:
                    entry_id = entry.get("entry_id")
                    if deduplicate and entry_id and entry_id in known:
                        continue
                    target.write(json.dumps(entry, ensure_ascii=False) + "\n")
                    if entry_id:
                        known.add(entry_id)
                    written += 1
            return written
        finally:
            if os.name == "nt":
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(lock.fileno(), fcntl.LOCK_UN)
