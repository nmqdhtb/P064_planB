#!/usr/bin/env python3
"""Xuất log sử dụng thật từ SQLite của Tri Thức phục vụ bằng chứng Pilot.

Ví dụ:
    python3 trithuc/scripts/export-pilot-log.py
    python3 trithuc/scripts/export-pilot-log.py --since 2026-12-09 --format md
    python3 trithuc/scripts/export-pilot-log.py --since 2026-12-09 --format csv -o pilot-usage-log.csv
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sqlite3
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path


def parse_iso(ts: str | None) -> datetime | None:
    if not ts or not isinstance(ts, str):
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except ValueError:
        return None


def fmt_dt(dt: datetime | None) -> str:
    if not dt:
        return "-"
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def session_key_from_scope(scope: str) -> tuple[str | None, str]:
    """Trích session_id và role từ scope dạng '<kind>/demo-<sid>/<sid>/<role>'."""
    parts = scope.split("/")
    if len(parts) >= 4:
        return parts[2], parts[3]
    if len(parts) == 2 and parts[0] == "library" and parts[1].startswith("demo-"):
        return parts[1][len("demo-") :], "teacher"
    return None, "unknown"


def load_usage(db_path: Path, since: datetime | None = None) -> list[dict]:
    if not db_path.exists():
        raise FileNotFoundError(f"Không tìm thấy cơ sở dữ liệu: {db_path}")

    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    rows = conn.execute("SELECT scope, id, data FROM workspace_records").fetchall()
    conn.close()

    sessions: dict[str, dict] = defaultdict(
        lambda: {
            "session_id": "",
            "roles": set(),
            "first_at": None,
            "last_at": None,
            "chat_threads": 0,
            "chat_turns": 0,
            "latencies_ms": [],
            "quizzes_created": 0,
            "quizzes_completed": 0,
            "quiz_answers": 0,
            "wrong_saved": 0,
            "wrong_resolved": 0,
            "revision_plans": 0,
            "revision_days_done": 0,
            "saved_docs": 0,
            "docs_submitted": 0,
            "events": [],
        }
    )

    def touch(entry: dict, dt: datetime | None, role: str | None = None) -> None:
        if role and role != "unknown":
            entry["roles"].add(role)
        if dt is None:
            return
        if entry["first_at"] is None or dt < entry["first_at"]:
            entry["first_at"] = dt
        if entry["last_at"] is None or dt > entry["last_at"]:
            entry["last_at"] = dt

    for scope, rec_id, raw in rows:
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            continue

        if scope == "sessions":
            sid = data.get("id")
            if sid:
                entry = sessions[sid]
                entry["session_id"] = sid
                if data.get("role"):
                    entry["roles"].add(data["role"])
            continue

        kind = scope.split("/", 1)[0]
        sid, role = session_key_from_scope(scope)
        if not sid:
            continue
        entry = sessions[sid]
        entry["session_id"] = sid

        if kind == "chats":
            msgs = data.get("messages") or []
            kept_msgs = []
            for m in msgs:
                dt = parse_iso(m.get("createdAt"))
                if since and dt and dt < since:
                    continue
                kept_msgs.append((m, dt))
            if kept_msgs:
                entry["chat_threads"] += 1
                entry["chat_turns"] += len(kept_msgs)
                for m, dt in kept_msgs:
                    touch(entry, dt, role)
                    ans = m.get("answer") or {}
                    lat = ans.get("latencyMs")
                    if isinstance(lat, (int, float)):
                        entry["latencies_ms"].append(lat)
                    entry["events"].append(
                        (
                            dt,
                            f"Hỏi đáp ({data.get('mode', '-')})",
                            (m.get("question") or "").replace("\n", " ")[:70],
                        )
                    )

        elif kind == "quizzes":
            dt = parse_iso(data.get("createdAt"))
            if since and dt and dt < since:
                continue
            touch(entry, dt, role)
            entry["quizzes_created"] += 1
            if data.get("result"):
                entry["quizzes_completed"] += 1
            entry["events"].append(
                (
                    dt,
                    "Tạo trắc nghiệm",
                    f"{data.get('courseName', data.get('courseId', '-'))} ({data.get('requestedCount', '?')} câu)",
                )
            )

        elif kind == "quiz-answers":
            entry["quiz_answers"] += 1
            touch(entry, None, role)

        elif kind == "wrong-answers":
            dt = parse_iso(data.get("savedAt"))
            if since and dt and dt < since:
                continue
            touch(entry, dt, role)
            entry["wrong_saved"] += 1
            if data.get("resolved"):
                entry["wrong_resolved"] += 1
                rdt = parse_iso(data.get("resolvedAt"))
                touch(entry, rdt, role)

        elif kind == "revision-materials":
            dt = parse_iso(data.get("createdAt"))
            if since and dt and dt < since:
                continue
            touch(entry, dt, role)
            entry["revision_plans"] += 1
            completed_days = data.get("completedDays")
            if isinstance(completed_days, list):
                done = len(set(completed_days))
            else:
                days = data.get("days") or []
                done = sum(1 for d in days if isinstance(d, dict) and d.get("completed"))
            entry["revision_days_done"] += done
            entry["events"].append(
                (
                    dt,
                    "Tạo lộ trình ôn",
                    f"{data.get('title', '-')}",
                )
            )

        elif kind == "saved" and isinstance(data, list):
            entry["saved_docs"] = max(entry["saved_docs"], len(data))
            touch(entry, None, role)

        elif kind == "library":
            versions = data.get("versions") or []
            for v in versions:
                dt = parse_iso(v.get("createdAt") or v.get("submittedAt"))
                if since and dt and dt < since:
                    continue
                touch(entry, dt, "teacher")
                entry["docs_submitted"] += 1
                entry["events"].append(
                    (dt, "Gửi/duyệt tài liệu", f"{v.get('title', '-')}")
                )

    active = []
    for sid, entry in sessions.items():
        total_actions = (
            entry["chat_turns"]
            + entry["quizzes_created"]
            + entry["revision_plans"]
            + entry["saved_docs"]
            + entry["docs_submitted"]
        )
        if total_actions == 0:
            continue
        if since and entry["last_at"] is None:
            continue
        active.append(entry)

    active.sort(key=lambda e: e["first_at"] or datetime.max.replace(tzinfo=timezone.utc))

    results = []
    for idx, entry in enumerate(active, start=1):
        lats = entry["latencies_ms"]
        avg_lat = round(sum(lats) / len(lats)) if lats else None
        results.append(
            {
                "participant": f"P{idx:02d}",
                "session_short": entry["session_id"][:8],
                "roles": ", ".join(sorted(entry["roles"])) or "-",
                "first_at": fmt_dt(entry["first_at"]),
                "last_at": fmt_dt(entry["last_at"]),
                "chat_turns": entry["chat_turns"],
                "avg_latency_ms": avg_lat if avg_lat is not None else "-",
                "quizzes_created": entry["quizzes_created"],
                "quizzes_completed": entry["quizzes_completed"],
                "wrong_saved": entry["wrong_saved"],
                "wrong_resolved": entry["wrong_resolved"],
                "revision_plans": entry["revision_plans"],
                "revision_days_done": entry["revision_days_done"],
                "saved_docs": entry["saved_docs"],
                "docs_submitted": entry["docs_submitted"],
                "recent_events": [
                    {
                        "time": fmt_dt(dt),
                        "action": act,
                        "detail": det,
                    }
                    for dt, act, det in sorted(
                        entry["events"],
                        key=lambda x: x[0] or datetime.min.replace(tzinfo=timezone.utc),
                    )[:10]
                ],
            }
        )
    return results


def render_markdown(records: list[dict], db_path: Path, since_str: str | None) -> str:
    lines = [
        "# Log sử dụng trích xuất từ Tri Thức",
        "",
        f"- Nguồn dữ liệu: `{db_path}`",
        f"- Bộ lọc thời gian (`--since`): `{since_str or 'toàn bộ'}`",
        f"- Tổng số phiên có hoạt động: **{len(records)}**",
        "",
    ]
    if not records:
        lines.append("_Chưa có phiên sử dụng nào khớp bộ lọc._")
        return "\n".join(lines) + "\n"

    lines.extend(
        [
            "| Mã phiên | ID rút gọn | Vai trò | Bắt đầu | Kết thúc | Lượt hỏi đáp | Trễ TB (ms) | Trắc nghiệm (tạo/xong) | Câu sai (lưu/đã sửa) | Lộ trình ôn (tạo/ngày xong) | Tài liệu lưu | Gửi duyệt |",
            "|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|",
        ]
    )
    for r in records:
        lines.append(
            f"| {r['participant']} | `{r['session_short']}` | {r['roles']} | {r['first_at']} | {r['last_at']} "
            f"| {r['chat_turns']} | {r['avg_latency_ms']} | {r['quizzes_created']}/{r['quizzes_completed']} "
            f"| {r['wrong_saved']}/{r['wrong_resolved']} | {r['revision_plans']}/{r['revision_days_done']} "
            f"| {r['saved_docs']} | {r['docs_submitted']} |"
        )
    return "\n".join(lines) + "\n"


def render_csv(records: list[dict]) -> str:
    fields = [
        "participant",
        "session_short",
        "roles",
        "first_at",
        "last_at",
        "chat_turns",
        "avg_latency_ms",
        "quizzes_created",
        "quizzes_completed",
        "wrong_saved",
        "wrong_resolved",
        "revision_plans",
        "revision_days_done",
        "saved_docs",
        "docs_submitted",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(records)
    return buf.getvalue()


def main() -> int:
    default_db = Path(__file__).resolve().parent.parent / ".data" / "workspace.sqlite"
    parser = argparse.ArgumentParser(description="Xuất usage log từ SQLite của Tri Thức.")
    parser.add_argument("--db", type=Path, default=default_db, help="Đường dẫn tới workspace.sqlite")
    parser.add_argument("--since", type=str, default=None, help="Chỉ lấy sự kiện từ ngày/giờ ISO (vd: 2026-12-09)")
    parser.add_argument("--format", choices=["md", "csv", "json"], default="md", help="Định dạng đầu ra")
    parser.add_argument("-o", "--output", type=Path, default=None, help="Ghi kết quả ra tệp thay vì stdout")
    args = parser.parse_args()

    since_dt = None
    if args.since:
        since_dt = parse_iso(args.since if "T" in args.since else f"{args.since}T00:00:00+00:00")
        if since_dt is None:
            print(f"Lỗi: định dạng --since không hợp lệ: {args.since}", file=sys.stderr)
            return 2

    records = load_usage(args.db, since=since_dt)
    if args.format == "md":
        out = render_markdown(records, args.db, args.since)
    elif args.format == "csv":
        out = render_csv(records)
    else:
        out = json.dumps(records, ensure_ascii=False, indent=2) + "\n"

    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(out, encoding="utf-8")
        print(f"Đã xuất {len(records)} phiên sử dụng ra {args.output}")
    else:
        sys.stdout.write(out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
