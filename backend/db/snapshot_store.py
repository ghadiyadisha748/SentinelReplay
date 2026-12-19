"""Dual-mode snapshot and trace store: Amazon DynamoDB + S3 (AWS) or SQLite (local)."""

from __future__ import annotations

import json
import sqlite3
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

from backend.config import DEFAULT_POLICY, Settings


def utc_now_iso() -> str:
    """Return an ISO-8601 UTC timestamp string."""
    return datetime.now(timezone.utc).isoformat()


def _normalize_numbers(obj: Any) -> Any:
    """Convert DynamoDB Decimal objects back into native ints/floats."""
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, list):
        return [_normalize_numbers(v) for v in obj]
    if isinstance(obj, dict):
        return {k: _normalize_numbers(v) for k, v in obj.items()}
    return obj


@dataclass
class RunRecord:
    """Metadata describing a single agent execution or forked time-travel branch."""

    run_id: str
    scenario_name: str
    mode: str = "protected"  # 'protected' | 'unprotected'
    status: str = "running"  # 'running' | 'tripped' | 'completed' | 'aborted'
    parent_run_id: str | None = None
    forked_from_step: int | None = None
    created_at: str = field(default_factory=utc_now_iso)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> RunRecord:
        clean = _normalize_numbers(data)
        return cls(
            run_id=clean["run_id"],
            scenario_name=clean["scenario_name"],
            mode=clean.get("mode", "protected"),
            status=clean.get("status", "running"),
            parent_run_id=clean.get("parent_run_id"),
            forked_from_step=clean.get("forked_from_step"),
            created_at=clean.get("created_at", utc_now_iso()),
        )


@dataclass
class StepRecord:
    """Index record for one step in an agent run (large payloads live in snapshot JSON)."""

    run_id: str
    step_index: int
    step_type: str  # 'llm_thought' | 'tool_call'
    tool_name: str | None = None
    tool_args: dict[str, Any] = field(default_factory=dict)
    tool_output_text: str = ""
    taint_level: str = "TRUSTED"  # 'TRUSTED' | 'UNTRUSTED'
    status: str = "ok"  # 'ok' | 'tripped' | 'patched' | 'replayed' | 'approved'
    trip_reason: str | None = None
    blame: dict[str, Any] | None = None
    snapshot_s3_uri: str | None = None
    created_at: str = field(default_factory=utc_now_iso)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> StepRecord:
        clean = _normalize_numbers(data)
        return cls(
            run_id=clean["run_id"],
            step_index=int(clean["step_index"]),
            step_type=clean["step_type"],
            tool_name=clean.get("tool_name"),
            tool_args=clean.get("tool_args") or {},
            tool_output_text=clean.get("tool_output_text", ""),
            taint_level=clean.get("taint_level", "TRUSTED"),
            status=clean.get("status", "ok"),
            trip_reason=clean.get("trip_reason"),
            blame=clean.get("blame"),
            snapshot_s3_uri=clean.get("snapshot_s3_uri"),
            created_at=clean.get("created_at", utc_now_iso()),
        )


class BaseSnapshotStore(ABC):
    """Common interface shared by local SQLite and AWS DynamoDB+S3 stores."""

    @abstractmethod
    def create_run(self, run: RunRecord) -> RunRecord: ...

    @abstractmethod
    def update_run_status(self, run_id: str, status: str) -> None: ...

    @abstractmethod
    def get_run(self, run_id: str) -> RunRecord | None: ...

    @abstractmethod
    def list_forks(self, parent_run_id: str) -> list[RunRecord]: ...

    @abstractmethod
    def save_step(
        self,
        step: StepRecord,
        messages_snapshot: list[dict[str, Any]],
        db_snapshot: dict[str, Any],
    ) -> StepRecord: ...

    @abstractmethod
    def get_steps(self, run_id: str) -> list[StepRecord]: ...

    @abstractmethod
    def get_step_payload(self, run_id: str, step_index: int) -> dict[str, Any]: ...

    @abstractmethod
    def get_policy(self, policy_id: str = "default") -> dict[str, Any]: ...

    @abstractmethod
    def save_policy(self, policy_id: str, policy: dict[str, Any]) -> None: ...


class LocalSQLiteSnapshotStore(BaseSnapshotStore):
    """Zero-dependency local SQLite persistence used when USE_AWS=false."""

    def __init__(self, db_path: str) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS runs (
                    run_id TEXT PRIMARY KEY,
                    scenario_name TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    status TEXT NOT NULL,
                    parent_run_id TEXT,
                    forked_from_step INTEGER,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS steps (
                    run_id TEXT NOT NULL,
                    step_index INTEGER NOT NULL,
                    step_type TEXT NOT NULL,
                    tool_name TEXT,
                    tool_args_json TEXT NOT NULL,
                    tool_output_text TEXT NOT NULL,
                    taint_level TEXT NOT NULL,
                    status TEXT NOT NULL,
                    trip_reason TEXT,
                    blame_json TEXT,
                    snapshot_s3_uri TEXT,
                    messages_snapshot_json TEXT NOT NULL,
                    db_snapshot_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (run_id, step_index)
                );
                CREATE TABLE IF NOT EXISTS policies (
                    policy_id TEXT PRIMARY KEY,
                    policy_json TEXT NOT NULL
                );
                """
            )

    def create_run(self, run: RunRecord) -> RunRecord:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO runs
                (run_id, scenario_name, mode, status, parent_run_id, forked_from_step, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run.run_id,
                    run.scenario_name,
                    run.mode,
                    run.status,
                    run.parent_run_id,
                    run.forked_from_step,
                    run.created_at,
                ),
            )
        return run

    def update_run_status(self, run_id: str, status: str) -> None:
        with self._connect() as conn:
            conn.execute("UPDATE runs SET status = ? WHERE run_id = ?", (status, run_id))

    def get_run(self, run_id: str) -> RunRecord | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM runs WHERE run_id = ?", (run_id,)).fetchone()
        return RunRecord.from_dict(dict(row)) if row else None

    def list_forks(self, parent_run_id: str) -> list[RunRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM runs WHERE parent_run_id = ? ORDER BY created_at ASC",
                (parent_run_id,),
            ).fetchall()
        return [RunRecord.from_dict(dict(r)) for r in rows]

    def save_step(
        self,
        step: StepRecord,
        messages_snapshot: list[dict[str, Any]],
        db_snapshot: dict[str, Any],
    ) -> StepRecord:
        step.snapshot_s3_uri = f"local://{step.run_id}/step_{step.step_index:04d}.json"
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO steps (
                    run_id, step_index, step_type, tool_name, tool_args_json,
                    tool_output_text, taint_level, status, trip_reason, blame_json,
                    snapshot_s3_uri, messages_snapshot_json, db_snapshot_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    step.run_id,
                    step.step_index,
                    step.step_type,
                    step.tool_name,
                    json.dumps(step.tool_args),
                    step.tool_output_text,
                    step.taint_level,
                    step.status,
                    step.trip_reason,
                    json.dumps(step.blame) if step.blame is not None else None,
                    step.snapshot_s3_uri,
                    json.dumps(messages_snapshot),
                    json.dumps(db_snapshot),
                    step.created_at,
                ),
            )
        return step

    def get_steps(self, run_id: str) -> list[StepRecord]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM steps WHERE run_id = ? ORDER BY step_index ASC",
                (run_id,),
            ).fetchall()
        result: list[StepRecord] = []
        for row in rows:
            d = dict(row)
            result.append(
                StepRecord(
                    run_id=d["run_id"],
                    step_index=d["step_index"],
                    step_type=d["step_type"],
                    tool_name=d["tool_name"],
                    tool_args=json.loads(d["tool_args_json"]),
                    tool_output_text=d["tool_output_text"],
                    taint_level=d["taint_level"],
                    status=d["status"],
                    trip_reason=d["trip_reason"],
                    blame=json.loads(d["blame_json"]) if d["blame_json"] else None,
                    snapshot_s3_uri=d["snapshot_s3_uri"],
                    created_at=d["created_at"],
                )
            )
        return result

    def get_step_payload(self, run_id: str, step_index: int) -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT tool_output_text, messages_snapshot_json, db_snapshot_json
                FROM steps WHERE run_id = ? AND step_index = ?
                """,
                (run_id, step_index),
            ).fetchone()
        if not row:
            raise KeyError(f"Snapshot missing for run={run_id}, step={step_index}")
        return {
            "tool_output_text": row["tool_output_text"],
            "messages_snapshot": json.loads(row["messages_snapshot_json"]),
            "db_snapshot": json.loads(row["db_snapshot_json"]),
        }

    def get_policy(self, policy_id: str = "default") -> dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT policy_json FROM policies WHERE policy_id = ?", (policy_id,)
            ).fetchone()
        if row:
            return json.loads(row["policy_json"])
        return dict(DEFAULT_POLICY)

    def save_policy(self, policy_id: str, policy: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO policies (policy_id, policy_json) VALUES (?, ?)",
                (policy_id, json.dumps(policy)),
            )


class DynamoDBS3SnapshotStore(BaseSnapshotStore):
    """AWS persistence: step metadata in DynamoDB and full state snapshots in S3."""

    def __init__(self, settings: Settings) -> None:
        import boto3
        from boto3.dynamodb.conditions import Attr, Key

        self._Key = Key
        self._Attr = Attr
        session = boto3.Session(region_name=settings.aws_region)
        ddb = session.resource("dynamodb")
        self.runs_table = ddb.Table(settings.ddb_runs_table)
        self.steps_table = ddb.Table(settings.ddb_steps_table)
        self.policies_table = ddb.Table(settings.ddb_policies_table)
        self.s3 = session.client("s3")
        self.s3_bucket = settings.s3_bucket

    def create_run(self, run: RunRecord) -> RunRecord:
        item = {k: v for k, v in run.to_dict().items() if v is not None}
        self.runs_table.put_item(Item=item)
        return run

    def update_run_status(self, run_id: str, status: str) -> None:
        self.runs_table.update_item(
            Key={"run_id": run_id},
            UpdateExpression="SET #s = :val",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":val": status},
        )

    def get_run(self, run_id: str) -> RunRecord | None:
        item = self.runs_table.get_item(Key={"run_id": run_id}).get("Item")
        return RunRecord.from_dict(item) if item else None

    def list_forks(self, parent_run_id: str) -> list[RunRecord]:
        resp = self.runs_table.scan(
            FilterExpression=self._Attr("parent_run_id").eq(parent_run_id)
        )
        items = [RunRecord.from_dict(i) for i in resp.get("Items", [])]
        return sorted(items, key=lambda r: r.created_at)

    def save_step(
        self,
        step: StepRecord,
        messages_snapshot: list[dict[str, Any]],
        db_snapshot: dict[str, Any],
    ) -> StepRecord:
        s3_key = f"snapshots/{step.run_id}/step_{step.step_index:04d}.json"
        payload = {
            "tool_output_text": step.tool_output_text,
            "messages_snapshot": messages_snapshot,
            "db_snapshot": db_snapshot,
        }
        self.s3.put_object(
            Bucket=self.s3_bucket,
            Key=s3_key,
            Body=json.dumps(payload).encode("utf-8"),
            ContentType="application/json",
        )
        step.snapshot_s3_uri = f"s3://{self.s3_bucket}/{s3_key}"

        item = {
            "run_id": step.run_id,
            "step_index": step.step_index,
            "step_type": step.step_type,
            "tool_args_json": json.dumps(step.tool_args),
            "taint_level": step.taint_level,
            "status": step.status,
            "snapshot_s3_uri": step.snapshot_s3_uri,
            "created_at": step.created_at,
        }
        if step.tool_name is not None:
            item["tool_name"] = step.tool_name
        if step.trip_reason is not None:
            item["trip_reason"] = step.trip_reason
        if step.blame is not None:
            item["blame_json"] = json.dumps(step.blame)
        # Keep short preview in DynamoDB while full payload lives in S3 (avoids 400KB item limit)
        item["tool_output_preview"] = step.tool_output_text[:2000]
        self.steps_table.put_item(Item=item)
        return step

    def get_steps(self, run_id: str) -> list[StepRecord]:
        resp = self.steps_table.query(
            KeyConditionExpression=self._Key("run_id").eq(run_id),
            ScanIndexForward=True,
        )
        steps: list[StepRecord] = []
        for raw in resp.get("Items", []):
            d = _normalize_numbers(raw)
            payload = self.get_step_payload(run_id, int(d["step_index"]))
            steps.append(
                StepRecord(
                    run_id=d["run_id"],
                    step_index=int(d["step_index"]),
                    step_type=d["step_type"],
                    tool_name=d.get("tool_name"),
                    tool_args=json.loads(d.get("tool_args_json", "{}")),
                    tool_output_text=payload["tool_output_text"],
                    taint_level=d.get("taint_level", "TRUSTED"),
                    status=d.get("status", "ok"),
                    trip_reason=d.get("trip_reason"),
                    blame=json.loads(d["blame_json"]) if d.get("blame_json") else None,
                    snapshot_s3_uri=d.get("snapshot_s3_uri"),
                    created_at=d["created_at"],
                )
            )
        return steps

    def get_step_payload(self, run_id: str, step_index: int) -> dict[str, Any]:
        s3_key = f"snapshots/{run_id}/step_{step_index:04d}.json"
        obj = self.s3.get_object(Bucket=self.s3_bucket, Key=s3_key)
        return json.loads(obj["Body"].read().decode("utf-8"))

    def get_policy(self, policy_id: str = "default") -> dict[str, Any]:
        item = self.policies_table.get_item(Key={"policy_id": policy_id}).get("Item")
        return _normalize_numbers(item) if item else dict(DEFAULT_POLICY)

    def save_policy(self, policy_id: str, policy: dict[str, Any]) -> None:
        item = dict(policy)
        item["policy_id"] = policy_id
        self.policies_table.put_item(Item=item)


def create_snapshot_store(settings: Settings) -> BaseSnapshotStore:
    """Instantiate the AWS DynamoDB+S3 store or local SQLite fallback store."""
    if settings.use_aws:
        return DynamoDBS3SnapshotStore(settings)
    return LocalSQLiteSnapshotStore(settings.local_db_path)
